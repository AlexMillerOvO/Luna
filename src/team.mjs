#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { readTasks, activeRun, recoverTaskLog, migrateTaskLog, eventHash } from './runs.mjs';
import { proof, artifactHash } from './evidence.mjs';
// team.mjs —— 跨 agent 的共享任务板（零依赖）
//
// 设计要点（与 DSH agent-team 对齐的部分）：
//   1. 追加式日志是唯一真相，state.json 只是缓存，可随时删掉重建
//   2. 每次修改都带 expectedRevision，不匹配就拒绝（CAS）
//   3. 只有 blockedBy 全部 completed 的任务才 ready
//   4. 同一时刻只有一个写者（文件锁）
//
// 用法见 README.md；退出码 0 成功 / 1 业务拒绝 / 2 用法错误。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safePath } from './core/paths.mjs';
import { isDeepStrictEqual as equal } from 'node:util';
import { basis } from './basis.mjs';
import { assertInputs, snapshot, outputRevs, resolver, runIssue } from './lineage.mjs';
import { withBusLock, latest, atRevision } from './bus.mjs';
import { probeReport } from './gates.mjs';
import { inbox, registry, loadProject, plan } from './planning.mjs';
import { withFileLock } from './lock.mjs';

// 基准目录与文件清单在运行时确定，便于被 luna 以任意项目根调用
let BASE = process.cwd();
let DIR = '.team';
let WIKI;
let F = {};
function setBase(dir, teamDir = process.env.TEAM_DIR || '.team', wikiRoot) {
  WIKI = wikiRoot;
  BASE = dir || process.cwd();
  DIR = path.resolve(BASE, teamDir);
  F = {
    log: path.join(DIR, 'tasks.jsonl'),
    state: path.join(DIR, 'state.json'),
    lock: path.join(DIR, 'lock'),
    lead: path.join(DIR, 'lead'),
    inbox: path.join(DIR, 'inbox'),
  };
}
setBase(process.cwd());

class CliError extends Error {
  constructor(message, code = 1) { super(message); this.code = code; }
}
// 抛错而不是 process.exit：process.exit 会跳过 finally，导致文件锁泄漏
const die = (msg, code = 1) => { throw new CliError(msg, code); };
const ok = (msg) => console.log(`✓ ${msg}`);
const now = () => new Date().toISOString();

function withLock(fn) {
  return withFileLock(F.lock, fn);
}

// ── 回放 ─────────────────────────────────────────────
const replay = () => readTasks(F.log);

function saveState(state) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(F.state, JSON.stringify(state, null, 1) + '\n');
}

function append(rec) {
  fs.mkdirSync(path.dirname(F.log), { recursive: true });
  let previous=null;
  if (fs.existsSync(F.log)) {
    const lines=fs.readFileSync(F.log,'utf8').split('\n').filter(Boolean);
    if (lines.length) {
      try {
        const last=JSON.parse(lines.at(-1));
        if (!last.hash) throw new Error('旧版任务日志尚未迁移，请先执行 team migrate-log');
        previous=last.hash;
      } catch (e) { if (e.message.includes('尚未迁移')) throw e; /* replay 会在写操作前报告损坏 */ }
    }
  }
  const body={...rec,previous};
  const record={...body,hash:eventHash(body)};
  const fd=fs.openSync(F.log,'a',0o600);
  try { fs.writeSync(fd,JSON.stringify(record)+'\n'); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}

// ── 视图 ─────────────────────────────────────────────
const normalize = x => path.posix.normalize(x.replaceAll('\\', '/')).replace(/\/$/, '').toLowerCase();
// 写范围比较用同一化的路径：去尾斜杠/反斜杠，但不改大小写（POSIX 路径区分大小写）。
const canonicalScope = x => path.posix.normalize(x.replaceAll('\\', '/')).replace(/\/$/, '');
function overlap(a, b) {
  const x = normalize(a), y = normalize(b);
  return x === y || x.startsWith(y + '/') || y.startsWith(x + '/');
}

function strictScopes() {
  return fs.existsSync(path.join(BASE, 'roles'));
}

function blockers(state, task) {
  return Object.values(state.tasks).filter(o => o.id !== task.id && !o.deleted && ['in_progress','awaiting_review'].includes(o.status) &&
    ((task.role && task.role === o.role) || task.writeScopes.some(x => o.writeScopes.some(y => overlap(x, y)))));
}

function checkRole(project, task) {
  const role = project.roles.get(task.role);
  if (!role) die('找不到任务角色 ' + task.role);
  const scopes = task.writeScopes.map(canonicalScope);
  if (role.scope.length !== scopes.length || role.scope.some(x => !scopes.includes(x))) {
    die(task.id + ' 的角色写范围已变，请重新派工');
  }
  if (inbox(project, task.role).some(item => !item.ready)) die(task.id + ' 缺少上游产物');
  return role;
}

function receipt(project, t) {
  const issue=runIssue(project,t);
  if (issue) die(issue);
  const m = checkRole(project, t);
  assertInputs(project, t.role, t.inputs);
  const outputs = outputRevs(project, t.role);
  const digests = {};
  for (const out of outputs) {
    const base = t.baseline?.find(x => x.interface === out.interface && x.version === out.version);
    const item = latest(project.root, project.interfaces.get(out.interface));
    if (!base || out.rev <= base.rev || !item || !t.runId || item.runId !== t.runId ||
        item.taskId !== t.id || !equal(item.inputs, t.inputs)) {
      die(t.id + ' 缺少本次有效交付 ' + out.interface + '，请提交后再完成');
    }
    digests[out.interface] = artifactHash(item);
  }
  const inputsHash = artifactHash(t.inputs.map(ref => atRevision(project.root,project.interfaces.get(ref.interface),ref.rev).artifact));
  return { runId: t.runId, inputs: t.inputs, inputsHash, outputs, digests, probes: m.probes,
    scopeProof: proof(project.root, false, m), basis:t.basis };
}

// blockedBy 描述流程先后。输入与当前版本的比较只沿 consumes 边传播。
function finished(state, id) {
  const t = state.tasks[id];
  return !!t && !t.deleted && t.status === 'completed';
}

function fresh(state, id, project) {
  const t = state.tasks[id];
  if (!finished(state, id)) return false;
  if (!t.role) return true;
  try { return resolver(project).current(t); }
  catch { return false; }
}

export function withRun(root, args, fn, wikiRoot) {
  return withFileLock(safePath(root, '.team/lock'), () => {
    const run = activeRun(root, args.role);
    if (run.taskId !== args.taskId || run.runId !== args.runId) die('taskId / runId 与当前认领不符，请获取最新角色包');
    if (run.taskId) {
      const t = readTasks(safePath(root, '.team/tasks.jsonl')).tasks[run.taskId];
      const issue=runIssue(registry(root,wikiRoot),t);
      if (issue) die(issue);
      for (const ref of t.basis.knowledge) {
        const given = args.knowledge?.find(p => p.id === ref.id);
        if (!given) die('缺少必引知识 ' + ref.id + ' rev ' + ref.rev);
        if (given.rev !== ref.rev) die('必引知识版本不符 ' + ref.id);
      }
      if (!equal(t.inputs, args.inputs ?? [])) die('认领输入已过期，请重新认领');
    }
    return fn(run);
  });
}

function view(state) {
  const all = Object.values(state.tasks);
  const strict = strictScopes();
  let project;
  const ready = (t) => t.status === 'pending' && (!strict || !blockers(state, t).length) && t.blockedBy.every(
    (id) => finished(state, id));

  return all.filter((t) => !t.deleted).map((t) => {
    const warn = [];
    let eligible = ready(t);
    if (eligible && t.role) {
      try { checkRole(project ??= registry(BASE,WIKI), t); }
      catch (e) { eligible = false; warn.push(e.message); }
    }
    if (t.role && ['in_progress','awaiting_review'].includes(t.status)) {
      const issue=runIssue(project ??= registry(BASE,WIKI),t);
      if (issue) warn.push(issue);
    }
    if (t.status === 'in_progress') {
      for (const o of all) {
        if (o.id === t.id || o.deleted || o.status !== 'in_progress') continue;
        if (t.writeScopes.some((x) => o.writeScopes.some((y) => overlap(x, y)))) {
          warn.push(`与 ${o.id} 的写范围重叠`);
        }
      }
    }
    return {
      id: t.id, runId:t.runId, role: t.role, reviewer: t.reviewer, rev: t.revision,
      status: t.status === 'completed' && !fresh(state, t.id, strict ? project ??= registry(BASE,WIKI) : null) ? 'stale' : t.status,
      owner: t.owner,
      subject: t.subject, blockedBy: t.blockedBy, writeScopes: t.writeScopes,
      ready: eligible, warnings: warn,
    };
  });
}

// ── 命令 ─────────────────────────────────────────────
function need(state, id) {
  const t = state.tasks[id];
  if (!/^task-[0-9]+$/.test(id) || !t || t.deleted) die(`没有任务 ${id}`);
  return t;
}

function checkRev(t, expected) {
  if (expected === undefined || expected === true || String(expected).trim() === '') die('缺少 --rev（用 list 查当前 revision）', 2);
  if (!/^\d+$/.test(String(expected).trim())) die('--rev 需要一个非负整数', 2);
  if (Number(expected) !== t.revision) {
    die(`${t.id} 版本已变：期望 rev ${expected}，实际 rev ${t.revision}（别人先改了，先 list 再看）`);
  }
}

function who(name) {
  if (!name) die('缺少 --by <你的名字>', 2);
  return String(name);
}

const CMD = {
  init(args, flags) {
    const lead = who(flags.by || flags.lead);
    withLock(() => {
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(F.lead, lead + '\n');
      if (!fs.existsSync(F.log)) fs.writeFileSync(F.log, '');
    });
    ok(`已初始化，lead = ${lead}（目录 ${DIR}）`);
  },

  create(args, flags) {
    const subject = args[0] || die('用法：create "标题" --by <名字>', 2);
    const by = who(flags.by);
    return withLock(() => {
      const state = replay();
      const blockedBy = (flags['blocked-by'] || '').split(',').filter(Boolean);
      for (const id of blockedBy) need(state, id);
      const id = `task-${state.next}`;
      if (flags.scopes === true) die('--scopes 需要一个逗号分隔的目录列表', 2);
      const rawScopes = Array.isArray(flags.scopes) ? flags.scopes : (flags.scopes || '').split(',').filter(Boolean);
      const rec = {
        op: 'create', id, role: flags.manifestRole, reviewer: flags.reviewer, subject, description: flags.desc || '',
        blockedBy, writeScopes: rawScopes.map(canonicalScope).filter(Boolean),
        by, ts: now(),
      };
      append(rec);
      const next = replay();
      saveState(next);
      return { task: next.tasks[id], message: `${id} 已创建${blockedBy.length ? `，依赖 ${blockedBy.join(' ')}` : ''}` };
    });
  },

  claim(args, flags) {
    const id = args[0] || die('用法：claim task-1 --by <名字> --rev N', 2);
    const by = who(flags.by);
    return withLock(() => {
      const state = replay();
      const t = need(state, id);
      checkRev(t, flags.rev);
      const project = strictScopes() ? loadProject(BASE,WIKI,t.role ?? null) : null;
      if (t.status !== 'pending' && !(t.status === 'completed' && !fresh(state, id, project))) die(`${id} 当前 ${t.status}，不能认领`);
      if (t.role) {
        const m = checkRole(project, t);
        if (!t.owner && m.owner && m.owner !== by) die(id + ' 已指定给 ' + m.owner);
      }
      if (strictScopes() && blockers(state, t).length) die(id + ' 写范围与执行中任务重叠');
      if (t.reviewer === by) die('执行人与复核人必须不同');
      if (t.owner && t.owner !== by) die(id + ' 已指定给 ' + t.owner);
      const missing = t.blockedBy.filter((x) => !finished(state, x));
      if (missing.length) die(`${id} 未就绪：依赖 ${missing.join(' ')} 未完成`);
      const baseline = t.role ? outputRevs(project, t.role) : undefined;
      const inputs = t.role ? snapshot(inbox(project, t.role)) : undefined;
      const runId=randomBytes(16).toString('hex');
      if (t.role) {
        const pack=plan(project,t.role,{taskId:id,runId});
        if (!equal(pack.inputs,inputs)) die('认领期间上游变化，请重试');
      }
      append({ op: 'claim', id, basis:t.role ? basis(project,t.role) : undefined, runId, baseline, inputs, revision: t.revision + 1, by, ts: now() });
      const next = replay();
      saveState(next);
      return { task: next.tasks[id], message: `${id} 已认领（rev ${t.revision + 1}）` };
    });
  },

  complete(args, flags) {
    const id = args[0] || die('缺少任务 id', 2);
    const by = who(flags.by);
    function validate(state) {
      const t = need(state, id);
      checkRev(t, flags.rev);
      if (t.status !== 'in_progress') die(id + ' 当前 ' + t.status + '，不能完成');
      if (t.owner !== by) die(id + ' 的所有者是 ' + t.owner + '，不是 ' + by);
      return t;
    }
    // 浏览器验收可达数十秒，不在执行探针期间占用整个任务板写锁。
    const initial = withLock(() => validate(replay()));
    let evidence;
    if (initial.role) {
      const project = registry(BASE,WIKI);
      const before = receipt(project, initial);
      const result = probeReport(project, { role: initial.role, runProbes: flags.runProbes === true });
      if (result.errors.length) die(result.errors.join('，'));
      evidence = { ...before, results: result.probes };
    }
    return withLock(() => {
      const state = replay();
      const t = validate(state);
      const finish = () => append({ op: t.reviewer ? 'review' : 'complete', id, evidence,
        revision: t.revision + 1, by, ts: now() });
      if (!t.role) finish();
      else withBusLock(BASE, () => {
        const project = registry(BASE,WIKI);
        const { results, ...before } = evidence;
        if (!equal(before, receipt(project, t)) || t.blockedBy.some(x => !finished(state, x))) {
          die(id + ' 验收期间依赖发生变化，请重新验收');
        }
        finish();
      });
      const next = replay();
      saveState(next);
      return { task: next.tasks[id], message: id + (t.reviewer ? ' 等待复核' : ' 已完成') };
    });
  },

  approve(args, flags) {
    const id = args[0] || die('缺少任务 id', 2);
    const by = who(flags.by);
    return withLock(() => {
      const state = replay(), t = need(state, id);
      checkRev(t, flags.rev);
      if (t.status !== 'awaiting_review' || t.reviewer !== by || t.owner === by) die('无权复核或任务未送审');
      withBusLock(BASE, () => {
        const project = t.role ? registry(BASE,WIKI) : null;
        if (t.role) {
          const { results, ...before } = t.evidence;
          if (!equal(before, receipt(project, t)) || t.blockedBy.some(x => !finished(state, x))) {
            die('复核资料已过期，请释放并重新认领');
          }
        }
        append({ op: 'approve', id, revision: t.revision + 1, by, ts: now() });
      });
      const next = replay();
      saveState(next);
      return { task: next.tasks[id], message: id + ' 已复核' };
    });
  },

  release(args, flags) {
    const id = args[0] || die('用法：release task-1 --by <名字> --rev N', 2);
    const by = who(flags.by);
    return withLock(() => {
      const state = replay();
      const t = need(state, id);
      checkRev(t, flags.rev);
      if (!['in_progress','awaiting_review'].includes(t.status)) die(`${id} 当前 ${t.status}，不能释放`);
      if (t.owner !== by) die(`${id} 的所有者是 ${t.owner}，不是 ${by}`);
      append({ op: 'release', id, revision: t.revision + 1, by, ts: now() });
      const next = replay();
      saveState(next);
      return { task: next.tasks[id], message: `${id} 已释放回 pending（rev ${t.revision + 1}）` };
    });
  },

  reassign(args, flags) {
    const id = args[0] || die('用法：reassign task-1 --to <名字> --by <lead> --rev N', 2);
    const by = who(flags.by);
    const to = flags.to || die('缺少 --to <名字>', 2);
    withLock(() => {
      const lead = fs.existsSync(F.lead) ? fs.readFileSync(F.lead, 'utf8').trim() : '';
      if (!lead) die('没有 lead，先 init');
      if (by !== lead) die(`只有 lead（${lead}）能重新分配，你是 ${by}`);
      const state = replay();
      const t = need(state, id);
      checkRev(t, flags.rev);
      append({ op: 'reassign', id, revision: t.revision + 1, to, by, ts: now() });
      saveState(replay());
      ok(`${id} 已改派给 ${to}（rev ${t.revision + 1}）`);
    });
  },

  send(args, flags) {
    const to = args[0] || die('用法：send <收件人> "内容" --by <名字>', 2);
    if (/[\\/:]/.test(to)) die('收件人名称非法', 2);
    const text = args[1] || die('缺少消息内容', 2);
    const by = who(flags.by);
    withLock(() => {
      fs.mkdirSync(F.inbox, { recursive: true });
      fs.appendFileSync(path.join(F.inbox, `${to}.jsonl`),
        JSON.stringify({ from: by, text, at: now() }) + '\n');
    });
    ok(`已投递给 ${to}`);
  },

  inbox(args, flags) {
    const name = args[0] || flags.by || die('用法：inbox <名字>', 2);
    if (/[\\/:]/.test(name)) die('收件人名称非法', 2);
    const p = path.join(F.inbox, `${name}.jsonl`);
    if (!fs.existsSync(p)) { console.log('（空）'); return; }
    const lines = fs.readFileSync(p, 'utf8').split('\n').filter(Boolean);
    for (const l of lines) {
      const m = JSON.parse(l);
      console.log(`${m.at.slice(11, 19)}  ${m.from}: ${m.text}`);
    }
    console.log(`[END] ${lines.length} 条`);
  },

  list(args, flags) {
    const state = replay();
    let rows = view(state);
    if (flags.ready) rows = rows.filter((r) => r.ready);
    if (flags.owner) rows = rows.filter((r) => r.owner === flags.owner);
    if (flags.json) { console.log(JSON.stringify(rows, null, 1)); return; }
    if (!rows.length) { console.log('（无任务）'); return; }
    console.log('ID        REV  STATUS       OWNER       READY  标题');
    for (const r of rows) {
      const sub = r.subject.length > 28 ? r.subject.slice(0, 27) + '…' : r.subject;
      console.log(
        `${r.id.padEnd(9)} ${String(r.rev).padEnd(4)} ${r.status.padEnd(12)} ` +
        `${(r.owner || '-').padEnd(11)} ${(r.ready ? '✓' : '-').padEnd(6)} ${sub}`);
      for (const w of r.warnings) console.log(`          ! ${w}`);
    }
    console.log(`[END] ${rows.length} 条`);
  },

  show(args) {
    const id = args[0] || die('用法：show task-1', 2);
    const state = replay();
    const t = need(state, id);
    console.log(JSON.stringify({ ...t, ready: view(state).find((x) => x.id === id)?.ready }, null, 1));
  },

  rebuild() {
    withLock(() => {
      const recovered=recoverTaskLog(F.log);
      const s = replay();
      saveState(s);
      ok(`${recovered.recovered ? `已移除损坏尾记录（第 ${recovered.removedLine} 行），` : ''}已从日志重建 state.json（${Object.keys(s.tasks).length} 个任务）`);
    });
  },

  recover() { return CMD.rebuild(); },

  'migrate-log'() {
    withLock(() => {
      const result=migrateTaskLog(F.log);
      if (!result.migrated) { ok(result.reason); return; }
      const s=replay(); saveState(s);
      ok(`已迁移 ${result.events} 条任务事件，旧日志备份 ${result.backup}`);
    });
  },
};

// MCP 只开放任务操作，不暴露 init、消息文件、改派或任意 CLI 参数。
export function board(root, action, input, wikiRoot, runProbes = false) {
  setBase(root, '.team', wikiRoot);
  for (const file of ['tasks.jsonl', 'state.json', 'lock']) safePath(root, '.team/' + file);
  if (action === 'list') return { tasks: view(replay()) };
  if (!['create', 'claim', 'release', 'complete', 'approve'].includes(action)) die('不支持的任务操作');
  const { subject, by, id, rev, scopes, blockedBy, description } = input;
  const result = CMD[action]([action === 'create' ? subject : id], {
    by, rev, scopes, runProbes, desc: description, reviewer: input.reviewer, manifestRole: input.role, 'blocked-by': blockedBy?.join(','),
  });
  const {runs, ...task} = result.task;
  return { task };
}

// ── 解析 ─────────────────────────────────────────────
export function main(argv, opts = {}) {
setBase(opts.baseDir || process.cwd());
const cmd = argv[0];
if (!cmd || !Object.prototype.hasOwnProperty.call(CMD, cmd)) {
  console.error(`用法：team <命令> [参数] [--by 名字] [--rev N]

  init --by <lead>                 初始化，登记 lead
  create "标题" [--desc 文本] [--blocked-by task-1,task-2] [--scopes src/a,src/b] --by <名字>
  claim    task-1 --by <名字> --rev N
  complete task-1 --by <名字> --rev N [--allow-probes]
  approve task-1 --by <复核人> --rev N
  release  task-1 --by <名字> --rev N
  reassign task-1 --to <名字> --by <lead> --rev N
  list [--json] [--ready] [--owner 名字]
  show task-1
  send <收件人> "内容" --by <名字>
  inbox <名字>
  rebuild                           校验并从日志重建 state.json
  recover                           截断最后一条损坏日志后重建 state.json
  migrate-log                       为旧任务日志补齐连续链式摘要并保留备份`);
  process.exit(cmd ? 1 : 2);
}

const args = [];
const flags = {};
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    flags[k] = v;
  } else args.push(a);
}
try {
  flags.runProbes = flags['allow-probes'] === true;
  const result = CMD[cmd](args, flags);
  if (result?.message) ok(result.message);
} catch (e) {
  if (e instanceof CliError) { console.error(`✗ ${e.message}`); process.exit(e.code); }
  console.error('✗ ' + e.message);
  process.exit(1);
}
}

// 直接运行本文件时执行 CLI；被 import 时只暴露 main
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2));
}
