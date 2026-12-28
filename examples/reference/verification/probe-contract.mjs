// 探针契约的最小可运行样例：正例、反例、退出码与 JSON 断言。
// 零依赖，node 直接运行；子进程用 process.execPath 与自身 --emit 参数模拟项目 verify 脚本。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const NODE = process.execPath;
const mode = process.argv[2];

// 子进程模式：模拟被测项目的 verify 脚本，stdout 只输出一个 JSON。
function emit(name) {
  if (name === 'paused') {
    console.log(JSON.stringify({ state: 'paused', metrics: { hp: 100 }, parameters: { speed: 3 } }));
    process.exit(0);
  }
  if (name === 'playing') {
    console.log(JSON.stringify({ state: 'playing' }));
    process.exit(0);
  }
  if (name === 'wrong-type') {
    console.log(JSON.stringify({ state: true }));
    process.exit(0);
  }
  if (name === 'empty') {
    console.log('{}');
    process.exit(0);
  }
  if (name === 'text') {
    console.log('all good');
    process.exit(0);
  }
  if (name === 'exit2') process.exit(2);
  if (name === 'hang') {
    setInterval(() => {}, 1000); // 等父进程的 timeout 杀掉，模拟卡死的 verify
    return;
  }
  process.exit(3);
}

function measure(probe, key) {
  const [cmd, ...args] = probe[key];
  const result = spawnSync(cmd === 'node' ? NODE : cmd, args, {
    encoding: 'utf8', shell: false, stdio: ['ignore', 'pipe', 'pipe'],
    timeout: probe.timeout_ms ?? 10000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024,
  });
  if (result.error) throw new Error(`${key} 执行失败 ${result.error.code}`);
  const expectedExit = probe.pass?.exit ?? 0;
  if (result.status !== expectedExit) {
    throw new Error(`${key} 退出 ${result.status ?? result.signal}，期望 ${expectedExit}`);
  }
  let value;
  try {
    value = JSON.parse(result.stdout);
  } catch {
    throw new Error(`${key} stdout 应只包含一个 JSON`);
  }
  let current = value;
  for (const part of probe.assert.path.split('.')) {
    if (current === null || typeof current !== 'object' ||
        !Object.prototype.hasOwnProperty.call(current, part)) {
      throw new Error(`${key} 输出缺少字段 ${probe.assert.path}`);
    }
    current = current[part];
  }
  const expected = probe.assert.equals;
  if (typeof current !== typeof expected ||
      (typeof current === 'number' && !Number.isFinite(current))) {
    throw new Error(`${key} 字段 ${probe.assert.path} 类型不符`);
  }
  if (key === 'run' && current !== expected) throw new Error('run 断言失败');
  if (key === 'counterexample' && current === expected) {
    throw new Error('counterexample 也满足断言，反例无效');
  }
  return { exit: result.status, value: current };
}

function evaluateProbe(probe) {
  const run = measure(probe, 'run');
  const counterexample = measure(probe, 'counterexample');
  return { passed: true, run, counterexample };
}

function main() {
  // 先直接验证两条命令的退出码：正例 0，故障例非 0。
  const good = spawnSync(NODE, [SELF, '--emit=paused'], { encoding: 'utf8' });
  const bad = spawnSync(NODE, [SELF, '--emit=exit2'], { encoding: 'utf8' });
  assert.equal(good.status, 0, '正例子进程应退出 0');
  assert.equal(bad.status, 2, '故障子进程应退出非 0');
  assert.notEqual(bad.status, 0);
  console.log('ok 子进程退出码：正例 0，故障例 2');

  const probe = {
    id: 'lock-loss-pauses',
    run: ['node', SELF, '--emit=paused'],
    pass: { exit: 0 },
    assert: { path: 'state', equals: 'paused' },
    counterexample: ['node', SELF, '--emit=playing'],
  };

  // 正例退出 0 且字段严格等于 paused；反例退出 0 但字段为 playing，正反例都通过契约。
  const result = evaluateProbe(probe);
  assert.equal(result.passed, true);
  assert.equal(result.run.exit, 0);
  assert.equal(result.run.value, 'paused');
  assert.equal(result.counterexample.exit, 0);
  assert.equal(result.counterexample.value, 'playing');
  console.log('ok 正例 paused 与反例 playing 均通过契约');

  // 正例退出码非 0：即使输出看起来正常，也必须失败。
  assert.throws(
    () => evaluateProbe({ ...probe, run: ['node', SELF, '--emit=exit2'] }),
    /退出 2/,
  );
  console.log('ok 正例退出码非 0 被拒绝');

  // 反例与正例取值相同：没有区分度，反例无效。
  assert.throws(
    () => evaluateProbe({ ...probe, counterexample: ['node', SELF, '--emit=paused'] }),
    /反例无效/,
  );
  console.log('ok 反例与断言相等被拒绝（反例无效）');

  // 类型不符、缺字段、stdout 不是 JSON、超时，都不能算通过。
  assert.throws(
    () => evaluateProbe({ ...probe, counterexample: ['node', SELF, '--emit=wrong-type'] }),
    /类型不符/,
  );
  assert.throws(
    () => evaluateProbe({ ...probe, counterexample: ['node', SELF, '--emit=empty'] }),
    /缺少字段/,
  );
  assert.throws(
    () => evaluateProbe({ ...probe, run: ['node', SELF, '--emit=text'] }),
    /JSON/,
  );
  assert.throws(
    () => evaluateProbe({ ...probe, run: ['node', SELF, '--emit=hang'], timeout_ms: 100 }),
    /ETIMEDOUT/,
  );
  console.log('ok 类型不符、缺字段、非 JSON、超时均被拒绝');

  // 嵌套路径和布尔断言也走同一套规则，正反例严格不相等。
  const nested = {
    id: 'nested-bool',
    run: ['node', '-e', 'console.log(JSON.stringify({a:{b:false}}))'],
    pass: { exit: 0 },
    assert: { path: 'a.b', equals: false },
    counterexample: ['node', '-e', 'console.log(JSON.stringify({a:{b:true}}))'],
  };
  const nestedResult = evaluateProbe(nested);
  assert.equal(nestedResult.run.value, false);
  assert.equal(nestedResult.counterexample.value, true);
  console.log('ok 点分隔路径 a.b 与布尔断言通过');
}

if (mode) emit(mode.slice('--emit='.length));
else main();
