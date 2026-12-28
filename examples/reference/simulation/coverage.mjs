// 塔防覆盖窗口样例：进入时刻计入、离开时刻不计，整毫秒结算。
import assert from 'node:assert/strict';
import { coverageEstimate } from '../../../src/simulation/models.mjs';

// 设计章示例：2000ms 覆盖、200ms 首次命中、600ms 间隔、25 伤害。
const base = coverageEstimate({
  windowMs: 2000, firstHitMs: 200, intervalMs: 600, damage: 25,
});
assert.equal(base.hits, 3, '命中在 200、800、1400 毫秒，2000 毫秒已离开');
assert.equal(base.totalDamage, 75);
assert.equal(base.extraMsForNextHit, 1, '覆盖多 1 毫秒即可命中 2000ms');
assert.match(base.nextTest, /2000 与 2001/);
assert.equal(base.source, 'design/25_tower-defense#tuning');
console.log('ok 2000ms window gives 3 hits and 75 damage');

// 覆盖窗口小于或等于首次命中时刻时没有命中。
const beforeFirst = coverageEstimate({
  windowMs: 199, firstHitMs: 200, intervalMs: 600, damage: 25,
});
assert.equal(beforeFirst.hits, 0);
assert.equal(beforeFirst.totalDamage, 0);
assert.equal(beforeFirst.extraMsForNextHit, 2);

const atFirst = coverageEstimate({
  windowMs: 200, firstHitMs: 200, intervalMs: 600, damage: 25,
});
assert.equal(atFirst.hits, 0, '200ms 命中与离开同刻，不计命中');
assert.equal(atFirst.totalDamage, 0);
assert.equal(atFirst.extraMsForNextHit, 1);
console.log('ok window at or before first hit yields zero');

// 多 1 毫秒就进入覆盖，首发命中。
const justAfter = coverageEstimate({
  windowMs: 201, firstHitMs: 200, intervalMs: 600, damage: 25,
});
assert.equal(justAfter.hits, 1);
assert.equal(justAfter.extraMsForNextHit, 600, '下一发在 800ms，需覆盖到 801ms');

// 整间隔边界：1400ms 只含 200、800 两发；1401ms 多含 1400ms 一发。
const exactMultiple = coverageEstimate({
  windowMs: 1400, firstHitMs: 200, intervalMs: 600, damage: 25,
});
assert.equal(exactMultiple.hits, 2);
assert.equal(exactMultiple.extraMsForNextHit, 1);
const pastMultiple = coverageEstimate({
  windowMs: 1401, firstHitMs: 200, intervalMs: 600, damage: 25,
});
assert.equal(pastMultiple.hits, 3);
assert.equal(pastMultiple.totalDamage, 75);
assert.equal(pastMultiple.extraMsForNextHit, 600);
console.log('ok exact-multiple boundary excludes the leaving hit');

// 压线复测：同一组参数只改 1 毫秒，命中数从 3 变成 4。
const leaveAtNext = coverageEstimate({
  windowMs: 2000, firstHitMs: 200, intervalMs: 600, damage: 10,
});
const includeNext = coverageEstimate({
  windowMs: 2001, firstHitMs: 200, intervalMs: 600, damage: 10,
});
assert.equal(leaveAtNext.hits, 3);
assert.equal(includeNext.hits, 4, '2000ms 命中在 2001ms 离开前计入');
assert.equal(includeNext.totalDamage, 40);
assert.equal(includeNext.extraMsForNextHit, 600, '下一发在 2600ms');
console.log('ok 1ms later includes the boundary hit');

// 1ms 间隔：每个整毫秒窗口都不同，进入 0ms 也算首发。
const denseZero = coverageEstimate({
  windowMs: 0, firstHitMs: 0, intervalMs: 1, damage: 7,
});
assert.equal(denseZero.hits, 0, '0ms 到达即离开，不计命中');
const denseOne = coverageEstimate({
  windowMs: 1, firstHitMs: 0, intervalMs: 1, damage: 7,
});
assert.equal(denseOne.hits, 1, '0ms 的首发在 1ms 离开前计入');
const denseFive = coverageEstimate({
  windowMs: 5, firstHitMs: 0, intervalMs: 1, damage: 7,
});
assert.equal(denseFive.hits, 5, '命中在 0、1、2、3、4 毫秒');
assert.equal(denseFive.extraMsForNextHit, 1);
console.log('ok 1ms interval counts entering instant and excludes leaving instant');

// 首击延迟为 0、任意窗口都至少包含首发之后的整点；额外时间提示始终为正。
for (const windowMs of [0, 1, 2, 199, 200, 201, 799, 800, 801, 1400, 2000, 2001, 5000]) {
  const result = coverageEstimate({ windowMs, firstHitMs: 200, intervalMs: 600, damage: 25 });
  assert.ok(Number.isInteger(result.hits) && result.hits >= 0);
  assert.equal(result.totalDamage, result.hits * 25);
  assert.ok(result.extraMsForNextHit >= 1, '把窗口延长该毫秒数即可命中下一发');
  assert.ok(Number.isInteger(result.extraMsForNextHit));
}
console.log('ok extraMsForNextHit is always a positive integer');
