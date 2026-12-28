// 帧时间预算样例：最近秩 p50/p95/p99/worst，对照 16.7ms 与 200ms 红线。
// 零依赖，node 直接运行；导出函数可在项目 verify 脚本中复用。
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

export const P99_BUDGET_MS = 16.7;
export const WORST_BUDGET_MS = 200;

// 输入必须是升序数组；最近秩：rank = ceil(p / 100 * n)，取第 rank 个。
export function percentile(sorted, p) {
  if (!Array.isArray(sorted) || sorted.length === 0) throw new RangeError('需要非空的已排序样本');
  if (!(p > 0 && p <= 100)) throw new RangeError('p 应在 (0, 100] 内');
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.max(1, Math.min(rank, sorted.length)) - 1];
}

export function summarize(frames, { warmup = 0 } = {}) {
  if (!Array.isArray(frames) || frames.length === 0) throw new TypeError('frames 需要非空数组');
  if (frames.some((x) => typeof x !== 'number' || !Number.isFinite(x) || x < 0)) {
    throw new TypeError('帧耗时应为非负有限数字');
  }
  if (!Number.isInteger(warmup) || warmup < 0 || warmup >= frames.length) {
    throw new RangeError('warmup 应为小于样本数的非负整数');
  }
  const sorted = frames.slice(warmup).sort((a, b) => a - b);
  return {
    samples: sorted.length,
    warmupDropped: warmup,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    worst: sorted[sorted.length - 1],
  };
}

// 04_gates 的红线是严格的 < 16.7ms 与 < 200ms；等于阈值也算超标。
export function budget(summary) {
  const p99 = { value: summary.p99, limit: P99_BUDGET_MS, pass: summary.p99 < P99_BUDGET_MS };
  const worst = { value: summary.worst, limit: WORST_BUDGET_MS, pass: summary.worst < WORST_BUDGET_MS };
  return { pass: p99.pass && worst.pass, p99, worst };
}

function main() {
  // 已知序列核对最近秩：10 个样本，p50 取第 5 个，p95/p99 取第 10 个。
  const known = [4, 6, 8, 10, 12, 14, 16, 18, 20, 22];
  assert.equal(percentile(known, 50), 12);
  assert.equal(percentile(known, 95), 22);
  assert.equal(percentile(known, 99), 22);
  assert.equal(percentile(known, 100), 22);
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(hundred, 50), 50);
  assert.equal(percentile(hundred, 95), 95);
  assert.equal(percentile(hundred, 99), 99);
  console.log('ok 最近秩：样例 p50=12/p95=22/p99=22，百样本 p50=50/p95=95/p99=99');

  const normal = summarize(known);
  assert.deepEqual(normal, {
    samples: 10, warmupDropped: 0, p50: 12, p95: 22, p99: 22, worst: 22,
  });
  assert.equal(budget(normal).p99.pass, false, 'p99=22 超过 16.7');
  const low = summarize([5, 7, 9, 11, 13]);
  assert.deepEqual(low, {
    samples: 5, warmupDropped: 0, p50: 9, p95: 13, p99: 13, worst: 13,
  });
  assert.equal(budget(low).pass, true);
  console.log('ok 样例汇总：p50=12/p95=22/p99=22 超线失败，5ms 级样本 p99=13/worst=13 通过');

  // 边界：p99 恰好 16.7 失败，略低通过。
  const atP99 = summarize(Array(100).fill(16.7));
  assert.equal(atP99.p99, 16.7);
  assert.equal(budget(atP99).p99.pass, false);
  assert.equal(budget(atP99).pass, false);
  const belowP99 = summarize(Array(100).fill(16.69));
  assert.equal(belowP99.p99, 16.69);
  assert.equal(budget(belowP99).pass, true);
  console.log('ok p99 边界：16.7 失败，16.69 通过');

  // 边界：worst 恰好 200 失败，199.99 通过；99 个 5ms 让 p99 仍为 5ms。
  const atWorst = summarize([...Array(99).fill(5), 200]);
  assert.equal(atWorst.p99, 5);
  assert.equal(atWorst.worst, 200);
  assert.equal(budget(atWorst).p99.pass, true);
  assert.equal(budget(atWorst).worst.pass, false);
  assert.equal(budget(atWorst).pass, false);
  const belowWorst = summarize([...Array(99).fill(5), 199.99]);
  assert.equal(budget(belowWorst).worst.pass, true);
  assert.equal(budget(belowWorst).pass, true);
  console.log('ok worst 边界：200 失败，199.99 通过');

  // warmup：前两帧 900/300ms 是着色器编译与缓存填充，丢弃后预算通过；不丢则双指标失败。
  const frames = [900, 300, ...Array(99).fill(8), 12];
  const cold = summarize(frames);
  assert.equal(cold.worst, 900);
  assert.equal(budget(cold).pass, false);
  const warm = summarize(frames, { warmup: 2 });
  assert.equal(warm.warmupDropped, 2);
  assert.equal(warm.samples, 100);
  assert.equal(warm.p50, 8);
  assert.equal(warm.p99, 8);
  assert.equal(warm.worst, 12);
  assert.equal(budget(warm).pass, true);
  console.log('ok warmup：丢弃前 2 帧后 p50=8 p99=8 worst=12，判定通过');

  // 非法输入直接抛错，不静默算出一个看似合理的数字。
  assert.throws(() => summarize([]), /非空数组/);
  assert.throws(() => summarize([1, 2, NaN]), /有限数字/);
  assert.throws(() => summarize([1, 2], { warmup: 2 }), /小于样本数/);
  assert.throws(() => percentile([], 50), /非空/);
  assert.throws(() => percentile([1, 2], 0), /p 应在/);
  console.log('ok 非法样本与越界分位参数被拒绝');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
