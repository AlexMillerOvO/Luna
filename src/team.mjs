#!/usr/bin/env node
// team.mjs —— 跨 agent 的共享任务板（零依赖，单文件）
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

// 基准目录与文件清单在运行时确定，便于被 luna 以任意项目根调用
let BASE = process.cwd();
let DIR = '.team';
let F = {};
function setBase(dir) {
  BASE = dir || process.cwd();
  DIR = path.resolve(BASE, process.env.TEAM_DIR || '.team');
  F = {
    log: path.join(DIR, 'tasks.jsonl'),
    state: path.join(DIR, 'state.json'),
    lock: path.join(DIR, 'lock'),
    lead: path.join(DIR, 'lead'),
    inbox: path.join(DIR, 'inbox'),
  };
}
setBase(process.cwd());
const LOCK_TIMEOUT = 3000;
const LOCK_STALE = 10000;

class CliError extends Error {
  constructor(message, code = 1) { super(message); this.code = code; }
}
// 抛错而不是 process.exit：process.exit 会跳过 finally，导致文件锁泄漏
const die = (msg, code = 1) => { throw new CliError(msg, code); };
const ok = (msg) => console.log(`✓ ${msg}`);
const now = () => new Date().toISOString();

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// ── 锁 ───────────────────────────────────────────────
function withLock(fn) {
  fs.mkdirSync(DIR, { recursive: true });
  const start = Date.now();
  let fd;
  while (true) {
    try {
      fd = fs.openSync(F.lock, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      // 陈旧锁：持有者已死或超时
      try {
        const age = Date.now() - fs.statSync(F.lock).mtimeMs;
        if (age > LOCK_STALE) { fs.unlinkSync(F.lock); continue; }
      } catch { /* 锁刚被释放 */ }
      if (Date.now() - start > LOCK_TIMEOUT) die('获取锁超时（另一个进程正在写）');
      sleep(20);
    }
  }
  try { return fn(); }
  finally {
    try { fs.closeSync(fd); } catch { /* ignore */ }
    try { fs.unlinkSync(F.lock); } catch { /* ignore */ }
  }
}

// ── 回放 ─────────────────────────────────────────────
function replay() {
  const state = { next: 1, tasks: {} };
  if (!fs.existsSync(F.log)) return state;
  for (const line of fs.readFileSync(F.log, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    if (r.op === 'create') {
      state.tasks[r.id] = {
        id: r.id, revision: 1, subject: r.subject, description: r.description || '',
        status: 'pending', blockedBy: r.blockedBy || [], writeScopes: r.writeScopes || [],
        owner: null, createdBy: r.by, createdAt: r.ts, deleted: false,
      };
      const n = Number(r.id.split('-')[1]);
      if (Number.isFinite(n) && n >= state.next) state.next = n + 1;
      continue;
    }
    const t = state.tasks[r.id];
    if (!t) continue;
    if (r.op === 'claim') { t.status = 'in_progress'; t.owner = r.by; }
    else if (r.op === 'complete') { t.status = 'completed'; }
    else if (r.op === 'release') { t.status = 'pending'; t.owner = null; }
    else if (r.op === 'reassign') { t.owner = r.to; }
    else if (r.op === 'delete') { t.deleted = true; }
    else continue;
    t.revision = r.revision;
  }
  return state;
}

function saveState(state) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(F.state, JSON.stringify(state, null, 1) + '\n');
}

function append(rec) {
  fs.appendFileSync(F.log, JSON.stringify(rec) + '\n');
}

// ── 视图 ─────────────────────────────────────────────
const overlap = (a, b) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/');

function view(state) {
  const all = Object.values(state.tasks);
  const ready = (t) => t.status === 'pending' && t.blockedBy.every(
    (id) => state.tasks[id] && state.tasks[id].status === 'completed');

  return all.filter((t) => !t.deleted).map((t) => {
    const warn = [];
    if (t.status === 'in_progress') {
      for (const o of all) {
        if (o.id === t.id || o.deleted || o.status !== 'in_progress') continue;
        if (t.writeScopes.some((x) => o.writeScopes.some((y) => overlap(x, y)))) {
          warn.push(`与 ${o.id} 的写范围重叠`);
        }
      }
    }
    return {
      id: t.id, rev: t.revision, status: t.status, owner: t.owner,
      subject: t.subject, blockedBy: t.blockedBy, writeScopes: t.writeScopes,
      ready: ready(t), warnings: warn,
    };
  });
}

// ── 命令 ─────────────────────────────────────────────
function need(state, id) {
  const t = state.tasks[id];
  if (!t || t.deleted) die(`没有任务 ${id}`);
  return t;
}

function checkRev(t, expected) {
  if (expected === undefined) die('缺少 --rev（用 list 查当前 revision）', 2);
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
    withLock(() => {
      const state = replay();
      const blockedBy = (flags['blocked-by'] || '').split(',').filter(Boolean);
      for (const id of blockedBy) need(state, id);
      const id = `task-${state.next}`;
      const rec = {
        op: 'create', id, subject, description: flags.desc || '',
        blockedBy, writeScopes: (flags.scopes || '').split(',').filter(Boolean),
        by, ts: now(),
      };
      append(rec);
      saveState(replay());
      ok(`${id} 已创建${blockedBy.length ? `，依赖 ${blockedBy.join(' ')}` : ''}`);
    });
  },

  claim(args, flags) {
    const id = args[0] || die('用法：claim task-1 --by <名字> --rev N', 2);
    const by = who(flags.by);
    withLock(() => {
      const state = replay();
      const t = need(state, id);
      checkRev(t, flags.rev);
      if (t.status !== 'pending') die(`${id} 当前 ${t.status}，不能认领`);
      const missing = t.blockedBy.filter((x) => state.tasks[x]?.status !== 'completed');
      if (missing.length) die(`${id} 未就绪：依赖 ${missing.join(' ')} 未完成`);
      append({ op: 'claim', id, revision: t.revision + 1, by, ts: now() });
      saveState(replay());
      ok(`${id} 已认领（rev ${t.revision + 1}）`);
    });
  },

  complete(args, flags) {
    const id = args[0] || die('用法：complete task-1 --by <名字> --rev N', 2);
    const by = who(flags.by);
    withLock(() => {
      const state = replay();
      const t = need(state, id);
      checkRev(t, flags.rev);
      if (t.status !== 'in_progress') die(`${id} 当前 ${t.status}，不能完成`);
      if (t.owner !== by) die(`${id} 的所有者是 ${t.owner}，不是 ${by}`);
      append({ op: 'complete', id, revision: t.revision + 1, by, ts: now() });
      saveState(replay());
      ok(`${id} 已完成（rev ${t.revision + 1}）`);
    });
  },

  release(args, flags) {
    const id = args[0] || die('用法：release task-1 --by <名字> --rev N', 2);
    const by = who(flags.by);
    withLock(() => {
      const state = replay();
      const t = need(state, id);
      checkRev(t, flags.rev);
      if (t.status !== 'in_progress') die(`${id} 当前 ${t.status}，不能释放`);
      if (t.owner !== by) die(`${id} 的所有者是 ${t.owner}，不是 ${by}`);
      append({ op: 'release', id, revision: t.revision + 1, by, ts: now() });
      saveState(replay());
      ok(`${id} 已释放回 pending（rev ${t.revision + 1}）`);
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
    withLock(() => { const s = replay(); saveState(s); ok(`已从日志重建 state.json（${Object.keys(s.tasks).length} 个任务）`); });
  },
};

// ── 解析 ─────────────────────────────────────────────
export function main(argv, opts = {}) {
setBase(opts.baseDir || process.cwd());
const cmd = argv[0];
if (!cmd || !CMD[cmd]) {
  console.error(`用法：team <命令> [参数] [--by 名字] [--rev N]

  init --by <lead>                 初始化，登记 lead
  create "标题" [--desc 文本] [--blocked-by task-1,task-2] [--scopes src/a,src/b] --by <名字>
  claim    task-1 --by <名字> --rev N
  complete task-1 --by <名字> --rev N
  release  task-1 --by <名字> --rev N
  reassign task-1 --to <名字> --by <lead> --rev N
  list [--json] [--ready] [--owner 名字]
  show task-1
  send <收件人> "内容" --by <名字>
  inbox <名字>
  rebuild                           从日志重建 state.json`);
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
  CMD[cmd](args, flags);
} catch (e) {
  if (e instanceof CliError) { console.error(`✗ ${e.message}`); process.exit(e.code); }
  throw e;
}
}

// 直接运行本文件时执行 CLI；被 import 时只暴露 main
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main(process.argv.slice(2));
}
