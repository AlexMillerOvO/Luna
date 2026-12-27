#!/usr/bin/env node
// test.mjs —— team.mjs 的用例（零依赖，node test.mjs 直接跑）
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEAM = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "team.mjs");
let dir = '';
let pass = 0;
let fail = 0;

function run(args, expect = 0) {
  const r = spawnSync(process.execPath, [TEAM, ...args], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, TEAM_DIR: path.join(dir, '.team') },
  });
  if (r.status !== expect) {
    throw new Error(`期望 exit ${expect}，实际 ${r.status}\n命令: ${args.join(' ')}\n${r.stdout}${r.stderr}`);
  }
  return (r.stdout || '') + (r.stderr || '');
}

function test(name, fn) {
  try { fn(); console.log(`✓ ${name}`); pass++; }
  catch (e) { console.log(`✗ ${name}\n  ${e.message.split('\n').join('\n  ')}`); fail++; }
}

function fresh() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-'));
  run(['init', '--by', 'lead']);
}

// ── 用例 ─────────────────────────────────────────────
test('init 后目录与 lead 就位', () => {
  fresh();
  if (!fs.existsSync(path.join(dir, '.team', 'lead'))) throw new Error('缺 lead');
  if (fs.readFileSync(path.join(dir, '.team', 'lead'), 'utf8').trim() !== 'lead') throw new Error('lead 内容不对');
});

test('create 递增 id，并记录依赖', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  run(['create', 'B', '--by', 'lead', '--blocked-by', 'task-1']);
  const out = run(['list', '--json']);
  const rows = JSON.parse(out);
  if (rows.length !== 2) throw new Error('任务数不对');
  if (rows[1].blockedBy[0] !== 'task-1') throw new Error('依赖没记上');
});

test('依赖未完成时不可认领', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  run(['create', 'B', '--by', 'lead', '--blocked-by', 'task-1']);
  const out = run(['claim', 'task-2', '--by', 'd1', '--rev', '1'], 1);
  if (!out.includes('未就绪')) throw new Error('错误信息不对：' + out);
});

test('依赖完成后变 ready', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  run(['create', 'B', '--by', 'lead', '--blocked-by', 'task-1']);
  run(['claim', 'task-1', '--by', 'd1', '--rev', '1']);
  run(['complete', 'task-1', '--by', 'd1', '--rev', '2']);
  const rows = JSON.parse(run(['list', '--json']));
  if (!rows.find((r) => r.id === 'task-2').ready) throw new Error('task-2 应该 ready');
});

test('并发认领同一个任务，只有一个成功', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  // 用 node -e 脚本并发起两个子进程；不用 sh，Windows 也能跑。
  const race = [
    "import { spawn } from 'node:child_process';",
    `const children = ['d1', 'd2'].map(by => spawn(process.execPath, [${JSON.stringify(TEAM)}, 'claim', 'task-1', '--by', by, '--rev', '1'], { stdio: 'ignore' }));`,
    'let n = 0;',
    "for (const c of children) c.on('close', code => { console.log(code); if (++n === children.length) process.exit(0); });",
  ].join('\n');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', race], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, TEAM_DIR: path.join(dir, '.team') },
  });
  const codes = r.stdout.split(/\r?\n/).filter(Boolean).map(Number);
  if (codes.length !== 2) throw new Error('没拿到两个退出码：' + r.stdout + r.stderr);
  const wins = codes.filter((c) => c === 0).length;
  if (wins !== 1) throw new Error(`应有 1 个成功，实际 ${wins}（${codes.join(',')}）`);
  const t = JSON.parse(run(['show', 'task-1']));
  if (t.status !== 'in_progress') throw new Error('状态不对');
  if (!['d1', 'd2'].includes(t.owner)) throw new Error('owner 不对');
});

test('revision 过期被拒绝', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  run(['claim', 'task-1', '--by', 'd1', '--rev', '1']);
  const out = run(['claim', 'task-1', '--by', 'd2', '--rev', '1'], 1);
  if (!out.includes('版本已变')) throw new Error('错误信息不对：' + out);
});

test('只有 owner 能完成', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  run(['claim', 'task-1', '--by', 'd1', '--rev', '1']);
  const out = run(['complete', 'task-1', '--by', 'd2', '--rev', '2'], 1);
  if (!out.includes('所有者')) throw new Error('错误信息不对：' + out);
});

test('只有 lead 能改派', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  run(['claim', 'task-1', '--by', 'd1', '--rev', '1']);
  const bad = run(['reassign', 'task-1', '--to', 'd2', '--by', 'd1', '--rev', '2'], 1);
  if (!bad.includes('只有 lead')) throw new Error('错误信息不对：' + bad);
  run(['reassign', 'task-1', '--to', 'd2', '--by', 'lead', '--rev', '2']);
  if (JSON.parse(run(['show', 'task-1'])).owner !== 'd2') throw new Error('改派没生效');
});

test('写范围重叠给出告警但不阻止', () => {
  fresh();
  run(['create', 'A', '--by', 'lead', '--scopes', 'src/render']);
  run(['create', 'B', '--by', 'lead', '--scopes', 'src/render/post.js']);
  run(['claim', 'task-1', '--by', 'd1', '--rev', '1']);
  run(['claim', 'task-2', '--by', 'd2', '--rev', '1']);   // 必须成功
  const rows = JSON.parse(run(['list', '--json']));
  if (!rows.find((r) => r.id === 'task-2').warnings.length) throw new Error('应该有重叠告警');
});

test('命令失败后锁被释放', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  run(['reassign', 'task-1', '--to', 'x', '--by', 'nobody', '--rev', '1'], 1);
  if (fs.existsSync(path.join(dir, '.team', 'lock'))) throw new Error('锁没释放');
  run(['list']); // 还能继续用
});

test('state.json 可从日志重建', () => {
  fresh();
  run(['create', 'A', '--by', 'lead']);
  const before = fs.readFileSync(path.join(dir, '.team', 'state.json'), 'utf8');
  fs.unlinkSync(path.join(dir, '.team', 'state.json'));
  run(['rebuild']);
  const after = fs.readFileSync(path.join(dir, '.team', 'state.json'), 'utf8');
  if (before !== after) throw new Error('重建结果与原来不一致');
});

test('收件箱按人隔离', () => {
  fresh();
  run(['send', 'd1', '开工', '--by', 'lead']);
  run(['send', 'd2', '等一下', '--by', 'lead']);
  const a = run(['inbox', 'd1']);
  if (!a.includes('开工') || a.includes('等一下')) throw new Error('d1 收件箱不对');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
