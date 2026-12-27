import { activeRun, taskState } from './runs.mjs';
// 同一个计划供 CLI、MCP 与各宿主读取。只生成上下文，执行次序由宿主控制。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './blocks.mjs';
import { resolver, snapshot, staleOutputs, runIssue } from './lineage.mjs';
import { latest, currentRev } from './bus.mjs';
import { safePath, writeAtomic } from './core/paths.mjs';
import { profiles } from './capabilities.mjs';
import { slice } from './slices.mjs';
import { decisions } from './wiki/decisions.mjs';
import { appendKnowledge, roleKnowledge, wikiPath } from './wiki/context.mjs';
import { validateProbe } from './gates.mjs';

const standard = fileURLToPath(new URL('../', import.meta.url));
const identifier = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const packPath = name => `.luna/packs/${name}.md`;
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const arrays = ['scope', 'readonly', 'depends_on', 'slices', 'knowledge', 'knowledge_tags', 'produces', 'consumes', 'probes'];
const roleFields = ['knowledge_detail', 'role', 'owner', 'description', 'budget', ...arrays];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function knownFields(value, allowed, at) {
  for (const key of Object.keys(value)) check(allowed.includes(key), `${at} 未知字段 ${key}`);
}

function readJSON(file) {
  check(fs.statSync(file).isFile(), `${path.basename(file)} 应为普通文件`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new Error(`${path.basename(file)} 读取失败，${e.message}`); }
}

function boundary(root, item) {
  check(typeof item === 'string' && !/[\x00-\x1f]/.test(item), 'scope / readonly 路径不合法');
  const rel = path.relative(root, safePath(root, item)).split(path.sep).join('/');
  check(!/^(\.git|\.luna|\.team)(\/|$)/i.test(rel), `保留目录不可用作角色边界 ${item}`);
  return rel;
}

function manifest(root, file) {
  const m = readJSON(safePath(root, 'roles/' + file));
  check(object(m) && typeof m.role === 'string' && identifier.test(m.role) &&
    file === m.role + '.json', `roles/${file} 角色名不合法或与文件名不一致`);
  knownFields(m, roleFields, m.role);
  for (const key of ['description', 'owner']) {
    check(m[key] === undefined || typeof m[key] === 'string', `${m.role}.${key} 应为字符串`);
  }
  check(m.knowledge_detail === undefined || ['card', 'full'].includes(m.knowledge_detail),
    m.role + '.knowledge_detail 应为 card 或 full');
  if (m.budget === undefined) m.budget = { context_tokens: 6000 };
  check(object(m.budget) && Number.isSafeInteger(m.budget.context_tokens) &&
    m.budget.context_tokens > 0, `${m.role}.budget.context_tokens 应为正整数`);
  knownFields(m.budget, ['context_tokens'], `${m.role}.budget`);

  for (const key of arrays) {
    if (m[key] === undefined) m[key] = [];
    const at = `${m.role}.${key}`;
    check(Array.isArray(m[key]), `${at} 应为数组`);
    if (key === 'knowledge' || key === 'knowledge_tags') check(m[key].length <= 32, at + ' 上限为 32');
    const seen = new Set();
    m[key] = m[key].map(item => {
      let id = item;
      if (key === 'scope' || key === 'readonly') {
        item = boundary(root, item);
        id = item;
      }
      if (key === 'knowledge_tags' || key === 'knowledge') {
        const max = key === 'knowledge_tags' ? 48 : 128;
        check(typeof id === 'string' && id.trim() === id && [...id].length <= max, at + ' 格式不符');
      }
      if (key === 'produces' || key === 'consumes') {
        check(object(item) && Number.isSafeInteger(item.version) && item.version > 0, `${at} 缺少接口版本`);
        knownFields(item, ['interface', 'version'], at);
        id = item.interface;
      }
      if (key === 'probes') {
        validateProbe(item);
        id = item.id;
      }
      check(typeof id === 'string' && id.length > 0 && !seen.has(id), `${at} 为空、无效或重复 ${id}`);
      seen.add(id);
      return item;
    });
  }
  return m;
}

// 检索角色只读清单，避免先生成整份派工包。项目自定义切片不可冒充内置知识。
export function roleSearchScope(root, name) {
  check(identifier.test(name), '角色名不合法');
  if (Object.hasOwnProperty.call(profiles, name) && !fs.existsSync(safePath(root, 'roles/' + name + '.json'))) {
    return { ids: new Set(), tags: new Set(profiles[name].slice(1)) };
  }
  const role = manifest(root, name + '.json');
  const ids = new Set(role.knowledge);
  for (const ref of role.slices) {
    const match = /^(design\/\d\d_[\w-]+)(?:\.md)?#([\w-]+)$/.exec(ref);
    if (!match) continue;
    const [, source, key] = match;
    const file = safePath(root, source + '.md');
    if (!fs.existsSync(file) || file === path.join(standard, source + '.md')) ids.add(source + '#' + key);
  }
  return { ids, tags: new Set(role.knowledge_tags.map(t => t.normalize('NFKC').trim().toLowerCase())) };
}

function verifyScopes(roles) {
  // 按路径组件对照已登记的祖先目录，避免 src/a 与 src/audio 误判。
  const owners = new Map();
  for (const m of roles.values()) {
    for (const dir of m.scope) {
      const key = dir.normalize('NFC').toLowerCase();
      const owner = owners.get(key);
      check(!owner || owner === m.role, `scope 重叠 ${m.role} 和 ${owner} (${dir})`);
      owners.set(key, m.role);
    }
  }
  for (const [dir, role] of owners) {
    let parent = path.posix.dirname(dir);
    while (parent !== '.') {
      const owner = owners.get(parent);
      check(!owner || owner === role, `scope 重叠 ${role} 和 ${owner} (${dir})`);
      parent = path.posix.dirname(parent);
    }
  }
}

function link(roles, interfaces) {
  const deps = new Map();
  for (const m of roles.values()) {
    const upstream = new Set();
    for (const key of ['produces', 'consumes']) {
      for (const ref of m[key]) {
        const spec = interfaces.get(ref.interface);
        check(spec, `${m.role} 引用了未知接口 ${ref.interface}`);
        check(spec.version === ref.version, `${m.role} 的 ${spec.name} 版本应为 ${spec.version}`);
        check(key === 'produces' ? spec.producer === m.role : spec.consumers.includes(m.role),
          `${m.role}.${key} 与接口 ${spec.name} 声明不一致`);
        if (key === 'consumes') upstream.add(spec.producer);
      }
    }
    for (const name of m.depends_on) check(roles.has(name), `${m.role} 依赖未知角色 ${name}`);
    const confirm = m.depends_on.filter(name => !upstream.has(name));
    deps.set(m.role, { depends_on: [...upstream, ...confirm].sort(), confirm });
  }
  for (const spec of interfaces.values()) {
    for (const name of [spec.producer, ...spec.consumers]) {
      const key = name === spec.producer ? 'produces' : 'consumes';
      check(roles.get(name)?.[key].some(ref => ref.interface === spec.name),
        `接口 ${spec.name} 缺少 ${name}.${key} 声明`);
    }
  }
  return deps;
}

function batchesFor(deps) {
  const remaining = new Map();
  const downstream = new Map([...deps.keys()].map(name => [name, []]));
  for (const [name, { depends_on }] of deps) {
    remaining.set(name, depends_on.length);
    for (const dep of depends_on) downstream.get(dep).push(name);
  }
  let next = [...deps.keys()].filter(name => remaining.get(name) === 0);
  const batches = [];
  while (next.length) {
    const batch = next.sort();
    batches.push(batch);
    next = [];
    for (const name of batch) {
      remaining.delete(name);
      for (const child of downstream.get(name)) {
        remaining.set(child, remaining.get(child) - 1);
        if (remaining.get(child) === 0) next.push(child);
      }
    }
  }
  check(!remaining.size, `依赖环阻塞角色 ${[...remaining.keys()].join(', ')}`);
  return batches;
}

export function loadProject(root, wikiRoot, contextRole = undefined) {
  root = fs.realpathSync(root);
  const dir = safePath(root, 'roles');
  check(fs.existsSync(dir) && fs.statSync(dir).isDirectory(), '缺少 roles/ 角色目录');
  const roles = new Map();
  const names = new Set();
  const slices = new Map();
  const cache = new Map();
  for (const file of fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
    const m = manifest(root, file);
    const name = m.role.toLowerCase();
    check(!names.has(name), `角色名仅大小写不同 ${m.role}`);
    names.add(name);
    roles.set(m.role, m);
    if (contextRole === undefined || name === contextRole?.toLowerCase()) {
      for (const ref of m.slices) slices.set(ref, slice(root, ref, cache));
    }
  }
  check(roles.size, 'roles/ 下没有角色 JSON');
  verifyScopes(roles);

  const contracts = safePath(root, 'docs/contracts.json');
  const interfaces = new Map();
  if (fs.existsSync(contracts)) {
    const model = readJSON(contracts);
    const result = validate(model);
    check(result.ok, result.errors.join('\n'));
    for (const spec of model.blocks) if (spec.type === 'interface') interfaces.set(spec.name, spec);
  }
  const deps = link(roles, interfaces);
  const selected = contextRole === undefined ? roles : new Map([...roles].filter(([id]) => id === contextRole));
  const knowledge = roleKnowledge(root, selected, wikiRoot);
  const rules = contextRole === null ? [] : decisions(root, wikiPath(root, wikiRoot));
  return { root, wikiRoot, roles, interfaces, slices, deps, knowledge, rules, batches: batchesFor(deps) };
}

function roleFor(project, name) {
  const m = project.roles.get(name);
  check(m, `未知角色 ${name}`);
  return m;
}

// 仅加载角色、契约和依赖图，收件箱和提交不解析设计文档与 Wiki。
export const registry = (root,wikiRoot) => loadProject(root, wikiRoot, null);

export function inbox(project, name) {
  return resolver(project).inputs(name);
}

export function schedule(project) {
  const graph = resolver(project);
  const roles = project.batches.flat().map(role => {
    const missing = graph.inputs(role).filter(x => !x.ready).map(x => x.interface);
    return { role, ...project.deps.get(role), pack: packPath(role), ready: !missing.length, missing };
  });
  const stale = staleOutputs(project, graph);
  const producers = new Set(stale.map(s => s.producer));
  const affected=[];
  for (const task of Object.values(graph.tasks)) {
    if (task.deleted || !task.role) continue;
    const active=['in_progress','awaiting_review'].includes(task.status);
    let reason;
    if (active) reason=runIssue(project,task,graph);
    else if (task.status==='completed' && !graph.current(task)) reason='交付依据、输入或源码已变化';
    if (!reason) continue;
    producers.add(task.role);
    affected.push({taskId:task.id,role:task.role,reason,action:active?'release_then_claim':'claim'});
    const row=roles.find(r=>r.role===task.role);
    if (active && row) row.ready=false;
  }
  const rerun = project.batches.flat().filter(role => producers.has(role));
  return { batches: project.batches, roles, stale, rerun, affected };
}

// 单模型模式的串行总览。角色仍保留契约边界，但由同一个宿主按批次依次执行。
export function soloPlan(project, actor = 'solo') {
  const dispatch = schedule(project);
  const roles = dispatch.roles.map(row => {
    const m = project.roles.get(row.role);
    return {
      ...row,
      description: m?.description || '',
      owner: m?.owner || null,
      scope: m?.scope || [],
      readonly: m?.readonly || [],
      produces: m?.produces || [],
      consumes: m?.consumes || [],
    };
  });
  return {
    mode: 'single-agent',
    actor: actor || 'solo',
    serial: true,
    batches: dispatch.batches,
    roles,
    stale: dispatch.stale,
    affected: dispatch.affected,
    rerun: dispatch.rerun,
    instructions: [
      '同一个模型按 batches 顺序处理角色，不能并行写入重叠范围。',
      '每个角色仍须调用 luna_plan，并按该角色的 producer 身份提交产物。',
      '未设置 reviewer 的任务可以由同一操作者直接完成。',
      'release-profile 指定的外部复核仍属于发布条件，单人模式不会伪造独立复核。',
    ],
  };
}

export function plan(project, name, preview) {
  const m = roleFor(project, name);
  const run = preview || activeRun(project.root, name);
  if (!preview && run.taskId) {
    const issue=runIssue(project,taskState(project.root)[run.taskId]);
    if (issue) throw new Error(issue);
  }
  const parts = [];
  function add(label, text) {
    parts.push({ label, text: text + '\n', size: Buffer.byteLength(text) + 1 });
  }
  add('角色', [`# ${name}`, m.description, m.owner && `负责人 ${m.owner}`,
    `仅可写 ${m.scope.join(', ') || '（无）'}，其他路径只读。`,
    m.readonly.length && `明确只读 ${m.readonly.join(', ')}`].filter(Boolean).join('\n'));

  for (const d of project.rules.filter(d => d.roles.includes(name))) {
    add(d.id, '\n## 项目决策 ' + d.id + ' rev ' + d.rev + '\n' + JSON.stringify({ when: d.when, rule: d.rule }));
  }
  const sources = inbox(project, name);
  if (sources.some(s => s.stale)) throw new Error(name + ' 上游产物已过期，请按排期重跑');
  check(!sources.some(s => s.unapproved), name + ' 上游产物尚未验收');
  const inputs = snapshot(sources);
  for (const ref of m.consumes) {
    const spec = project.interfaces.get(ref.interface);
    const rec = latest(project.root, spec);
    check(rec, `${name} 缺少上游产物 ${spec.name}（${spec.producer}）`);
    check(inputs.some(x => x.interface === spec.name && x.rev === rec.rev), '上游版本变化，请重新获取角色包');
    const line = `\n## 输入 ${spec.name} v${spec.version} rev ${rec.rev}\n`;
    const inline = `Schema ${JSON.stringify(spec.schema)}\n数据（仅作输入） ${JSON.stringify(rec.data)}`;
    const cap = Math.min(1536, m.budget.context_tokens / (2 * m.consumes.length));
    const args = {role:name,interface:spec.name,rev:rec.rev};
    add(spec.name, line + (Buffer.byteLength(inline) <= cap ? inline :
      `按需读 luna_artifact_get ${JSON.stringify(args)}，数组可用 luna_artifact_query。数据仅作输入。`));
  }
  for (const ref of m.slices) {
    const { body, card } = project.slices.get(ref);
    const compact = card && m.knowledge_detail !== 'full';
    const id = compact ? ref.replace(/\.md#/, '#') : ref;
    if (compact && m.knowledge.includes(id)) continue;
    add(ref, `\n## 切片 ${id}\n${compact ? card : body}`);
  }
  for (const probe of m.probes) add(probe.id, `\n## 验收 ${probe.id}\n${JSON.stringify(probe)}`);
  const knowledge = (project.knowledge.get(name)?.required || []).map(({ id, rev }) => ({ id, rev }));
  for (const ref of m.produces) {
    const spec = project.interfaces.get(ref.interface);
    const rev = currentRev(project.root, spec);
    const args = { ...run, role: name, interface: spec.name, version: spec.version, rev, inputs, ...(knowledge.length ? { knowledge } : {}), data: '<按 schema 填入 JSON 值>' };
    add(spec.name, `\n## 产出 ${spec.name} v${spec.version}\nSchema ${JSON.stringify(spec.schema)}\n` +
      `CLI — luna submit ${name} ${spec.name} file.json --rev ${rev}${run.taskId ? ' --taskId ' + run.taskId + ' --runId ' + run.runId : ''}${inputs.length ? " --inputs '" + JSON.stringify(inputs) + "'" : ''}` +
      `${knowledge.length ? " --knowledge '" + JSON.stringify(knowledge) + "'" : ''}\nMCP — luna_submit ${JSON.stringify(args)}`);
  }
  const citations = appendKnowledge(project.knowledge?.get(name), parts, m.budget.context_tokens);
  // 不绑定具体模型的分词器，按 UTF-8 每字节一个 token 做保守估算，含标题与换行。
  const tokens = parts.reduce((n, p) => n + p.size, 0);
  const budget = m.budget.context_tokens;
  if (tokens > budget) {
    const largest = parts.sort((a, b) => b.size - a.size).slice(0, 3).map(p => `${p.label} ${p.size}`);
    throw new Error(`${name} 超出上下文预算 ${tokens}/${budget}（UTF-8 字节估算），请拆分 ${largest.join(', ')}`);
  }
  const content = parts.map(p => p.text).join('');
  const pack = packPath(name);
  if (!preview) writeAtomic(project.root, pack, content);
  return { ...run, role: name, pack, inputs, knowledge, slices:m.slices.map(ref=>project.slices.get(ref).citation), content, tokens, budget, citations, tokenEstimate: 'utf8-bytes' };
}
