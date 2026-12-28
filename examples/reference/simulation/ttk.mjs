// 击杀时间（TTK）试算样例：断言以 src/simulation/models.mjs 的实际行为为准。
import assert from 'node:assert/strict';
import { combatEstimate } from '../../../src/simulation/models.mjs';

// 示例项目：150 生命、18 伤害、13 发弹匣、160ms 间隔、每次换弹额外 1500ms。
const base = combatEstimate({
  hp: 150, damage: 18, magazine: 13, intervalMs: 160, extraReloadMs: 1500, targetMs: 1200,
});
assert.equal(base.hits, 9, '150/18 向上取整为 9 发');
assert.equal(base.reloads, 0, '9 发没有跨过 13 发弹匣');
assert.equal(base.ttkMs, 1280, '8 个间隔，无换弹');
assert.equal(base.overkill, 12, '9*18-150');
assert.equal(base.withinTarget, false, '1280ms 超过 1200ms');
assert.equal(base.minDamageForTarget, 19, '1200ms 内最多 8 发，ceil(150/8)=19');
assert.match(base.nextTest, /19/);
assert.match(base.assumptions, /首发/);
console.log('ok base estimate: 9 hits, 0 reloads, 1280ms, min damage 19');

// 整弹匣刚好打空不换弹；多一发就要换弹。
const exactMagazine = combatEstimate({
  hp: 100, damage: 10, magazine: 10, intervalMs: 100, extraReloadMs: 500,
});
assert.equal(exactMagazine.hits, 10);
assert.equal(exactMagazine.reloads, 0, '最后一发后不计换弹');
assert.equal(exactMagazine.ttkMs, 900, '9 个间隔');

const oneMore = combatEstimate({
  hp: 110, damage: 10, magazine: 10, intervalMs: 100, extraReloadMs: 500,
});
assert.equal(oneMore.hits, 11);
assert.equal(oneMore.reloads, 1);
assert.equal(oneMore.ttkMs, 1500, '10 个间隔加 1 次换弹');
assert.equal(oneMore.overkill, 0);
console.log('ok magazine boundary: 10 hits need 0 reloads, 11 hits need 1');

// 多次换弹：11 发、5 发弹匣，floor(10/5)=2 次。
const multiReload = combatEstimate({
  hp: 110, damage: 10, magazine: 5, intervalMs: 100, extraReloadMs: 400,
});
assert.equal(multiReload.hits, 11);
assert.equal(multiReload.reloads, 2);
assert.equal(multiReload.ttkMs, 10 * 100 + 2 * 400);

// 一发击杀：首发在 0ms，不产生间隔和换弹。
const oneHit = combatEstimate({
  hp: 5, damage: 10, magazine: 1, intervalMs: 200, extraReloadMs: 999, targetMs: 0,
});
assert.equal(oneHit.hits, 1);
assert.equal(oneHit.reloads, 0);
assert.equal(oneHit.ttkMs, 0);
assert.equal(oneHit.overkill, 5);
assert.equal(oneHit.withinTarget, true, '0ms 压线算达标');
assert.equal(oneHit.minDamageForTarget, 5);
console.log('ok one-hit kill lands at 0ms');

// targetMs 含边界：900ms 恰好 10 发；899ms 只能容纳 9 发。
const exactTarget = combatEstimate({
  hp: 100, damage: 10, magazine: 10, intervalMs: 100, extraReloadMs: 500, targetMs: 900,
});
assert.equal(exactTarget.ttkMs, 900);
assert.equal(exactTarget.withinTarget, true, 'ttkMs 等于 targetMs 时达标');
assert.equal(exactTarget.minDamageForTarget, 10);

const shortTarget = combatEstimate({
  hp: 100, damage: 10, magazine: 10, intervalMs: 100, extraReloadMs: 500, targetMs: 899,
});
assert.equal(shortTarget.withinTarget, false);
assert.equal(shortTarget.minDamageForTarget, 12, 'ceil(100/9)=12');
const fixedDamage = combatEstimate({
  hp: 100, damage: 12, magazine: 10, intervalMs: 100, extraReloadMs: 500, targetMs: 899,
});
assert.equal(fixedDamage.hits, 9);
assert.equal(fixedDamage.ttkMs, 800);
assert.equal(fixedDamage.withinTarget, true, '最小推荐伤害必须能压线');
console.log('ok targetMs boundary and minDamageForTarget rounding');

// 最小伤害搜索会跨过换弹：300ms 后换弹 1000ms，1300ms 内最多 4 发。
const reloadBound = combatEstimate({
  hp: 100, damage: 20, magazine: 3, intervalMs: 100, extraReloadMs: 1000, targetMs: 1300,
});
assert.equal(reloadBound.hits, 5);
assert.equal(reloadBound.reloads, 1);
assert.equal(reloadBound.ttkMs, 1400);
assert.equal(reloadBound.withinTarget, false);
assert.equal(reloadBound.minDamageForTarget, 25, '4 发需 ceil(100/4)=25 伤害');
const fixedReload = combatEstimate({
  hp: 100, damage: 25, magazine: 3, intervalMs: 100, extraReloadMs: 1000, targetMs: 1300,
});
assert.equal(fixedReload.hits, 4);
assert.equal(fixedReload.ttkMs, 1300);
assert.equal(fixedReload.withinTarget, true, '换弹后的压线发必须计入');
console.log('ok reload-aware minDamageForTarget is 25');

// 不传 targetMs 时不产出目标判定和提示字段。
const noTarget = combatEstimate({
  hp: 150, damage: 18, magazine: 13, intervalMs: 160, extraReloadMs: 1500,
});
assert.equal('withinTarget' in noTarget, false);
assert.equal('minDamageForTarget' in noTarget, false);
assert.equal('nextTest' in noTarget, false);
assert.equal(noTarget.source, 'design/17_combat#ttk');
console.log('ok optional target fields stay absent without targetMs');
