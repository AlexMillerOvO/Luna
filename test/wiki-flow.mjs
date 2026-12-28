// 真实 stdio 两个独立服务、同一个临时 Wiki。所有审核在隔离的测试目录模拟。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { designPages } from '../src/wiki/query.mjs';

const home = fileURLToPath(new URL('../', import.meta.url));
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'luna wiki flow-')));
const kb = path.join(temp, '共享资料');
const first = path.join(temp, 'game-a'), next = path.join(temp, 'game-b');
const env = { ...process.env, LUNA_WIKI_ROOT: '' };
const servers = [];
function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
}
function cli(args, code = 0, root = first, shared = true) {
  const command = spawnSync(process.execPath, [path.join(home, 'bin/luna.mjs'), ...args], {
    cwd: root, env: { ...env, LUNA_WIKI_ROOT: shared ? kb : '' }, encoding: 'utf8', timeout: 15000,
  });
  assert.equal(command.status, code, command.stdout + command.stderr);
  return code ? command.stderr : JSON.parse(command.stdout);
}
async function connect(root, allow = false) {
  const args = [path.join(home, 'bin/luna-mcp.mjs'), '--root', root, '--wiki-root', kb];
  if (allow) args.push('--allow-probes');
  const proc = spawn(process.execPath, args, { env, stdio: ['pipe', 'pipe', 'inherit'] });
  const exit = once(proc, 'exit');
  const timer = setTimeout(() => proc.kill(), 30000);
  servers.push(async () => {
    proc.stdin.end();
    const [code] = await exit;
    clearTimeout(timer);
    assert.equal(code, 0);
  });
  const lines = createInterface({ input: proc.stdout })[Symbol.asyncIterator]();
  let seq = 0;
  const send = (method, params, id) => proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params, id }) + '\n');
  async function rpc(method, params) {
    send(method, params, ++seq);
    const line = await lines.next();
    assert.ok(!line.done, '服务提前退出');
    const message = JSON.parse(line.value);
    assert.equal(message.id, seq);
    assert.ok(!message.error, JSON.stringify(message.error));
    return message.result;
  }
  await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'demo', version: '1' } });
  send('notifications/initialized', {});
  const { tools } = await rpc('tools/list', {});
  assert.equal(tools.length, 21);
  assert.ok(!tools.some(t => t.name.includes('approve')));
  return async (name, args = {}, fail = false) => {
    const r = await rpc('tools/call', { name: 'luna_' + name, arguments: args });
    assert.equal(!!r.isError, fail, r.content[0].text);
    return r.structuredContent ?? r.content[0].text;
  };
}

try {
  fs.cpSync(path.join(home, 'examples/orchestration'), first, {
    recursive: true, filter: f => !['.luna', '.team', '.claude', '.DS_Store'].includes(path.basename(f)),
  });
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: first }).status, 0);
  const roleFile = path.join(next, 'roles/HUD.json');
  const role = { role: 'HUD', scope: ['src/hud'], knowledge_tags: ['hud'] };
  write(roleFile, role);
  write(path.join(next, 'roles/AI.json'), { role: 'AI', scope: ['src/ai'] });
  const a = await connect(first, true);
  const b = await connect(next);
  const stats = await a('knowledge_status');
  assert.deepEqual(stats, { builtin: designPages().length, approved: 0, pending: 0 });
  const hit = (await a('knowledge_search', { query: '失锁' })).items[0];
  assert.match((await a('knowledge_get', { id: hit.id })).body, /paused/);
  assert.equal(fs.existsSync(kb), false);
  const note = { id: 'lock-rule', title: '暂停提示', source: '测试用规则第 1 条',
    raw: 'RAW_ONLY: 失锁后应暂停，持锁时应继续。', body: '注入失锁，再用持锁做反例。', rev: 0 };
  await a('knowledge_ingest', { ...note, kind: 'success' }, true);
  await a('knowledge_ingest', { ...note, wikiRoot: temp }, true);
  const ref = await a('knowledge_ingest', note);
  assert.equal((await b('knowledge_search', { kind: 'reference' })).total, 0);
  assert.equal(cli(['wiki', 'inspect', ref.candidateId]).raw, note.raw);
  const approve = id => cli(['wiki', 'approve', id, '--by', 'simulated-reviewer']);
  approve(ref.candidateId);
  assert.equal((await b('knowledge_get', { id: note.id })).rev, 1);
  const revision = await a('knowledge_ingest', { ...note, rev: 1, title: '修订版' });
  approve(revision.candidateId);
  assert.equal((await b('knowledge_get', { id: note.id, rev: 1 })).title, note.title);
  assert.equal((await b('knowledge_get', { id: note.id })).rev, 2);
  assert.equal(cli(['wiki', 'get', note.id, '--rev', '1']).rev, 1);
  assert.equal(cli(['wiki', 'status'], 0, next, false).approved, 0);
  console.log('✓ 两个 MCP 服务共享已审批资料，未配置共享库的项目保持隔离');

  const submit = (state, rev) => a('submit', {
    role: 'D4', interface: 'player-state', version: 1, data: { hp: 100, state }, rev,
  });
  const lesson = { id: 'hud-pause', title: '暂停提示显隐验收', rev: 0, tags: ['hud'], links: [note.id],
    body: 'HUD 读取交付状态。暂停时显示提示，恢复后隐藏。' };
  await submit('playing', 0);
  const red = await a('check', {}, true);
  assert.ok(red.checkId && !red.pass);
  assert.ok(red.orchestration.probes.some(p => p.id === 'pause-visible' && p.status === 'failed'));
  const failure = await a('experience_propose', { ...lesson, id: 'hud-failure', checkId: red.checkId,
    body: '合法枚举 playing 仍会让暂停提示失效。应同时验证界面可见性。' });
  assert.equal(failure.kind, 'failure');
  assert.equal(cli(['wiki', 'inspect', failure.candidateId]).evidence.pass, false);
  assert.equal(cli(['wiki', 'reject', failure.candidateId, '--by', 'simulated-reviewer']).status, 'rejected');
  assert.equal((await b('knowledge_search', { kind: 'failure' })).total, 0);
  await submit('paused', 1);
  const green = await a('check');
  assert.equal(green.orchestration.playable, true);
  assert.ok(green.checkId);
  const proposed = { ...lesson, checkId: green.checkId };
  await b('experience_propose', proposed, true);
  await a('experience_propose', { ...proposed, evidence: { pass: true } }, true);
  await a('experience_propose', { ...proposed, checkId: red.checkId }, true);
  const candidate = await a('experience_propose', proposed);
  assert.equal(candidate.kind, 'success');
  await a('experience_propose', proposed, true);
  assert.equal(cli(['wiki', 'pending']).items.length, 1);
  assert.equal((await b('plan', { role: 'HUD' })).citations.length, 0);
  assert.equal((await b('knowledge_search', { kind: 'success' })).total, 0);
  const inspected = cli(['wiki', 'inspect', candidate.candidateId]);
  assert.equal(inspected.evidence.probes.length, 2);
  assert.equal(inspected.evidence.project, 'game-a');
  assert.equal(approve(candidate.candidateId).rev, 1);
  console.log('✓ game-a 错误输入触发行为失败，修复后 2 个探针通过。拒绝伪造、跨会话和重复使用的验收凭据');

  const pack = await b('plan', { role: 'HUD' });
  assert.deepEqual(pack.citations.map(p => p.id), [lesson.id]);
  assert.ok(pack.content.includes(lesson.body));
  assert.doesNotMatch(pack.content, /RAW_ONLY|hud-failure/);
  assert.equal((await b('plan', { role: 'AI' })).citations.length, 0);
  assert.equal((await b('knowledge_get', { id: note.id })).backlinks[0], lesson.id);
  assert.equal((await b('knowledge_lint')).pass, true);
  assert.deepEqual(cli(['plan', 'HUD', '--json'], 0, next), pack);
  console.log('✓ game-b 按标签采用 ' + pack.citations[0].id + ' rev 1，HUD 包 ' + pack.tokens + '/' + pack.budget + ' 字节，AI 包无关内容 0 条');

  const low = { context_tokens: pack.tokens - 1 };
  write(roleFile, { ...role, budget: low });
  assert.equal((await b('plan', { role: 'HUD' })).citations.length, 0);
  write(roleFile, { ...role, budget: low, knowledge: [lesson.id] });
  assert.match(await b('plan', { role: 'HUD' }, true), /超出上下文预算/);
  write(roleFile, { ...role, knowledge: ['hud-failure'] });
  await b('run_plan', {}, true);
  write(roleFile, { ...role, knowledge: [lesson.id, note.id, hit.id] });
  const finalPack = await b('plan', { role: 'HUD' });
  assert.equal(finalPack.citations.length, 3);
  assert.doesNotMatch(finalPack.content, /RAW_ONLY/);
  console.log('✓ 必引页缺失或超预算阻止派工，可选经验超限时跳过，正文不带原始资料');
} finally {
  try { await Promise.all(servers.map(close => close())); }
  finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
