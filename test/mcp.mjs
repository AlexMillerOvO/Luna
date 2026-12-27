import { runJsonRole } from '../src/adapters/deepseek.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = rel => fileURLToPath(new URL('../' + rel, import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'luna mcp-'));
const cwd = path.join(root, '项目');
const run = (args, code = 0, input) => {
  const r = spawnSync(process.execPath, args, { cwd, input, encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, code, [r.error, r.stdout, r.stderr].join('\n'));
  return r.stdout;
};
const cli = (args, code) => run([file('bin/luna.mjs'), ...args], code);
const packet = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
const tool = (name, args = {}) => ['tools/call', { name, arguments: args }];
function session(requests, allow = false) {
  const init = packet(0, 'initialize', {
    protocolVersion: '2025-11-25', clientInfo: { name: 'test', version: '1' }, capabilities: {},
  });
  const messages = [init, packet(undefined, 'notifications/initialized'),
    ...requests.map(([method, params], i) => packet(i + 1, method, params))];
  const input = messages.map(m => JSON.stringify(m)).join('\n') + '\n';
  const args = allow ? [file('bin/luna.mjs'), 'mcp', '--allow-probes'] : [file('bin/luna-mcp.mjs')];
  const lines = run([...args, '--root', cwd], 0, input).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(lines.length, requests.length + 1);
  assert.equal(lines[0].result.protocolVersion, '2025-11-25');
  assert.ok(lines[0].result.capabilities.tools);
  // 只读请求可以并发完成，JSON-RPC 响应按 id 对应，不保证与请求同序。
  const byId = new Map(lines.slice(1).map(r => [r.id, r]));
  for (let i = 1; i <= requests.length; i++) {
    const r = byId.get(i);
    assert.ok(r, '缺少 id ' + i + ' 的响应');
    assert.equal(r.jsonrpc, '2.0');
    if (r.result?.structuredContent) {
      assert.deepEqual(JSON.parse(r.result.content[0].text), r.result.structuredContent);
    }
  }
  return Array.from({ length: requests.length }, (_, i) => byId.get(i + 1).error ?? byId.get(i + 1).result);
}

try {
  fs.cpSync(file('examples/orchestration'), cwd, {
    recursive: true, filter: src => !['.team', '.luna', '.claude', '.DS_Store'].includes(path.basename(src)),
  });
  assert.equal(spawnSync('git', ['init', '-q'], { cwd }).status, 0);
  const role = 'D4', consumer = { role: 'D5' };
  const artifact = { role, interface: 'player-state', rev: 0, version: 1, data: { hp: 100, state: 'paused' } };
  const [pong, list, badMethod, badTool, schedule, early, pack, badRoot, badRev, badVersion, badData, denied] = session([
    ['ping'], ['tools/list'], ['missing'], tool('x'), tool('luna_run_plan'), tool('luna_plan', consumer),
    tool('luna_plan', { role }), tool('luna_plan', { role, root: '..' }),
    tool('luna_submit', { ...artifact, rev: -1 }), tool('luna_submit', { ...artifact, version: 2 }),
    tool('luna_submit', { ...artifact, data: {} }), tool('luna_check'),
  ]);
  assert.deepEqual(pong, {});
  assert.equal(list.tools.length, 21);
  assert.equal(badMethod.code, -32601);
  assert.equal(badTool.code, -32602);
  assert.deepEqual(schedule.structuredContent.batches, [['C0', 'D4'], ['D5']]);
  assert.ok(pack.structuredContent.tokens <= 6000);
  assert.equal(denied.structuredContent.checkId, undefined);
  assert.ok(denied.structuredContent.orchestration.probes.every(p => p.status === 'skipped'));
  for (const r of [early, badRoot, badRev, badVersion, badData, denied]) assert.equal(r.isError, true);
  assert.equal(fs.existsSync(path.join(cwd, '.luna/bus')), false);
  console.log('✓ stdio 握手、21 个工具、非法参数、越界、禁用探针及缺输入拒绝');
  const submit = ['submit', role, artifact.interface, 'docs/input.json', '--rev', '0'];
  const json = path.join(cwd, 'docs/input.json');
  fs.writeFileSync(json, '{}');
  cli(submit, 1);
  fs.writeFileSync(json, JSON.stringify(artifact.data));
  assert.equal(JSON.parse(cli(submit)).rev, 1);
  const [stale, success, input, next, report] = session([
    tool('luna_submit', artifact), tool('luna_submit', { ...artifact, rev: 1 }),
    tool('luna_inbox', consumer), tool('luna_plan', consumer), tool('luna_check'),
  ], true);
  assert.ok(stale.isError);
  assert.equal(success.structuredContent.rev, 2);
  assert.equal(input.structuredContent.items[0].rev, 2);
  assert.match(next.structuredContent.content, /"state":"paused"/);
  assert.deepEqual(next.structuredContent, JSON.parse(cli(['plan', 'D5', '--json'])));
  assert.equal(report.structuredContent.orchestration.playable, true, report.content[0].text);
  assert.equal(JSON.parse(cli(['check', '--json'])).pass, true);
  assert.equal(JSON.parse(cli(['run', '--plan'])).roles.slice(-1)[0].ready, true);
  console.log('✓ CLI / MCP 跨进程交接、旧 rev 拒绝、正反例及上下文重放');

  const create = tool('luna_task_create', { by: 'lead', subject: '模拟任务', role });
  const update = (n, action, rev) => tool('luna_task_update', { id: 'task-' + n, action, rev, by: role });
  const [first, second, claim, conflict, view] = session([
    create, create, update(1, 'claim', 1), update(2, 'claim', 1), tool('luna_tasks'),
  ]);
  assert.equal(first.structuredContent.task.id, 'task-1');
  assert.equal(second.structuredContent.task.id, 'task-2');
  assert.equal(claim.structuredContent.task.owner, role);
  assert.ok(conflict.isError);
  assert.equal(view.structuredContent.tasks[1].ready, false);
  const runId = claim.structuredContent.task.runId;
  // 认领后必须按本次 runId 重新交付一份相对认领时的新版本，才能完成。
  const [resubmitted] = session([tool('luna_submit', { ...artifact, rev: 2, taskId: 'task-1', runId })], true);
  assert.equal(resubmitted.structuredContent.rev, 3);
  const [done, claimed] = session([update(1, 'complete', 2), update(2, 'claim', 1)], true);
  assert.equal(done.structuredContent.task.status, 'completed');
  assert.equal(claimed.structuredContent.task.status, 'in_progress');
  const [released] = session([update(2, 'release', 2)]);
  assert.equal(released.structuredContent.task.status, 'pending');
  cli(['adapters']);
  assert.match(fs.readFileSync(path.join(cwd, '.claude/agents/luna-d4.md'), 'utf8'), /luna_plan/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(cwd, '.luna/adapters/deepseek/D4.json'))).plan.arguments.role, role);
  console.log('✓ MCP 任务板写入范围互斥、任务释放范围、双宿主入口生成');
  const contractFile = path.join(cwd, 'docs/contracts.json');
  const schema = JSON.parse(fs.readFileSync(contractFile)).blocks.find(b => b.type === 'interface').schema;
  schema.properties.hp.maximum = 100;
  fs.writeFileSync(json, JSON.stringify(schema));
  cli(['migrate', contractFile, '--interface', 'player-state', '--schema', json]);
  cli(['gen', contractFile, 'docs/CONTRACTS.md']);
  cli(['run', '--plan'], 1);
  for (const [id, key] of [['D4', 'produces'], ['D5', 'consumes']]) {
    const f = path.join(cwd, 'roles', id + '.json');
    const m = JSON.parse(fs.readFileSync(f));
    m[key][0].version = 2;
    fs.writeFileSync(f, JSON.stringify(m));
  }
  cli(['plan', 'D5'], 1);
  let calls = 0;
  const rec = await runJsonRole(cwd, role, 'player-state', async messages => {
    calls++;
    assert.match(messages[0].content, /player-state v2/);
    if (calls === 1) return '{"hp":120,"state":"paused"}';
    assert.match(messages[messages.length - 1].content, /hp/);
    return JSON.stringify(artifact.data);
  });
  assert.equal(calls, 2);
  assert.equal(rec.version, 2);
  assert.equal(rec.rev, 4);
  assert.equal(JSON.parse(cli(['check', '--json'])).pass, true);
  console.log('✓ 接口迁移保留历史，宿主模拟模型重试 1 次后提交新版本');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
