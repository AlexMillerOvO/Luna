import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gates, validateProbe } from '../src/gates.mjs';

const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'luna-gates-')));
const root = path.join(repo, '示例 game');
const write = (file, data = '') => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), data);
};
const git = (...args) => execFileSync('git', ['-c', 'user.name=Luna', '-c', 'user.email=luna@example.test',
  '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=empty-hooks', ...args], { cwd: repo });
const output = (value) => ['node', '-e', `console.log(JSON.stringify(${JSON.stringify(value)}))`];
const probe = {
  id: 'lock-loss-pauses',
  run: ['node', 'verify.mjs'],
  counterexample: ['node', 'verify.mjs', '--broken'],
  pass: { exit: 0 },
  assert: { path: 'player.state', equals: 'paused' },
};
const input = { role: 'D4', scope: ['src/input'], readonly: ['src/input/vendor'], probes: [probe] };
const hud = { role: 'D5', scope: ['src/hud'], readonly: ['src/input'], probes: [] };
const project = { root, roles: new Map([['D4', input], ['D5', hud]]) };
const check = (options = {}) => gates(project, { runProbes: true, ...options });
try {
  write('src/input/lock.mjs', "export const onLockLoss = () => 'playing';\n");
  write('verify.mjs', `import { onLockLoss } from './src/input/lock.mjs';
    const state = process.argv.includes('--broken') ? 'playing' : onLockLoss();
    console.log(JSON.stringify({ player: { state } }));`);
  write('docs/STATE.md', '状态可取 `playable`\n\n| 模块 | 状态 | 说明 |\n| --- | --- | --- |\n| input | partial | playable 依赖验收 |');
  write('protected.js');
  const noRepo = check();
  assert.equal(noRepo.scope.status, 'unavailable');
  assert.equal(noRepo.playable, false);
  assert.match(noRepo.errors.join(), /断言失败/);

  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'fixture');
  fs.writeFileSync(path.join(repo, 'outside.txt'), 'unrelated');
  write('.luna/packs/D4.md');
  write('src/input/lock.mjs', "export const onLockLoss = () => 'paused';\n");
  const green = check({ role: 'D4' });
  assert.deepEqual(green.errors, []);
  assert.equal(green.playable, false);
  assert.equal(green.checkedRole, 'D4');
  assert.equal(green.scope.checked, 1);
  assert.deepEqual(green.probes[0].counterexample, { exit: 0, value: 'playing' });
  assert.equal(check().playable, true);
  assert.equal(check({ role: 'D5' }).scope.status, 'failed');
  git('add', '--', '示例 game/src/input/lock.mjs');
  git('commit', '-qm', 'fix');
  assert.equal(check({ role: 'D5' }).scope.status, 'passed');
  assert.equal(check({ role: 'D5' }).playable, false);
  assert.throws(() => check({ role: 'D0' }), /未知角色/);

  for (const invalid of [
    { counterexample: undefined }, { counterexample: probe.run }, { run: 'node verify.mjs' },
    { assert: { path: 'state', equals: {} } }, { assert: 'looks ok' }, { pass: { exit: 1.5 } },
    { timeout_ms: 0 }, { timeout_ms: 30001 }, { adHoc: true },
  ]) assert.throws(() => validateProbe({ ...probe, ...invalid }));
  function fail(overrides, pattern) {
    input.probes = [{ ...probe, ...overrides }];
    const result = check();
    assert.equal(result.playable, false);
    assert.match(result.errors.join(), pattern);
    assert.equal(result.probes[0].status, 'failed');
  }
  fail({ run: ['node', '-e', 'process.exit(2)'] }, /退出 2/);
  fail({ run: ['node', '-e', 'console.log("text")'] }, /JSON/);
  fail({ run: ['node', '-e', 'setInterval(()=>{},1000)'], timeout_ms: 100 }, /ETIMEDOUT/);
  fail({ counterexample: output({ player: { state: 'paused' } }) }, /反例无效/);
  fail({ counterexample: output({ player: { state: true } }) }, /类型不符/);
  fail({ counterexample: output({}) }, /缺少字段/);
  fail({ counterexample: ['node', '-e', 'process.exit(1)'] }, /counterexample 退出/);
  input.probes = [false, 0].map((equals, i) => ({
    id: 'p' + i, run: output({ values: [equals] }), counterexample: output({ values: [i ? 1 : true] }),
    assert: { path: 'values.0', equals },
  }));
  assert.equal(check().playable, true);
  input.probes = [{ ...probe, run: ['node', '-e', "require('fs').writeFileSync('never','')"] }];
  const denied = gates(project);
  assert.equal(denied.probes[0].status, 'skipped');
  assert.equal(denied.playable, false);
  assert.match(denied.errors.join(), /未授权/);
  assert.equal(fs.existsSync(path.join(root, 'never')), false);

  input.probes = [];
  const scope = (role) => check({ role }).scope;
  assert.equal(check().playable, false);
  write('src/hud/debug.js');
  assert.deepEqual(scope().violations, []);
  assert.deepEqual(scope('D4').violations, ['src/hud/debug.js']);
  write('src/input/vendor/readonly.js');
  write('src/input-extra/stray.js');
  git('add', '.');
  // 已暂存删除 + 同内容的新文件，重命名也要检查源路径。
  fs.renameSync(path.join(root, 'protected.js'), path.join(root, 'src/input/moved.js'));
  git('add', '--', '示例 game/protected.js', '示例 game/src/input/moved.js');
  write('stray.txt');
  const bad = scope('D4');
  assert.equal(bad.status, 'failed');
  assert.deepEqual(bad.violations.sort(), [
    '.luna/packs/D4.md', 'protected.js', 'src/hud/debug.js', 'src/input-extra/stray.js',
    'src/input/vendor/readonly.js', 'stray.txt',
  ].sort());
  write('docs/STATE.md', '| 模块 | 负责 | 状态 |\n| --- | --- | --- |\n| input | D4 | **`playable`** |');
  assert.match(check().errors.join(), /STATE.md:3 禁止手写 playable/);
  write('docs/STATE.md', 'status: playable');
  assert.match(check().errors.join(), /STATE.md:1 禁止手写 playable/);
  console.log('PASS gates · 失锁红绿、反例、拒绝未授权执行、超时、嵌套 Git、scope、STATE');
} finally {
  fs.rmSync(repo, { recursive: true, force: true });
}
