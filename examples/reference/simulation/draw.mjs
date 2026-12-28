// 起手命中率样例：均匀洗牌、无放回、单张即可启动、不换牌。
import assert from 'node:assert/strict';
import { drawEstimate } from '../../../src/simulation/models.mjs';

// 用 BigInt 独立计算组合数，作为超几何公式的对照。
function choose(n, k) {
  if (k < 0 || k > n) return 0n;
  const kk = Math.min(k, n - k);
  let result = 1n;
  for (let i = 1n; i <= BigInt(kk); i++) result = (result * BigInt(n - kk + Number(i))) / i;
  return result;
}

// 30 张牌、6 张可用、起手 5 张：1 - C(24,5)/C(30,5) 约为 70.17%。
const base = drawEstimate({ deck: 30, usable: 6, hand: 5 });
const exact = 1 - Number(choose(24, 5)) / Number(choose(30, 5));
assert.ok(Math.abs(base.probability - exact) < 1e-12, '与组合数公式一致');
assert.ok(base.probability > 0.7017 && base.probability < 0.7018, '约为 70.17%');
assert.ok(Math.abs(base.withOneMore - (1 - Number(choose(23, 5)) / Number(choose(30, 5)))) < 1e-12);
assert.ok(base.withOneMore > base.probability, '多一张可用牌提高命中率');
assert.equal(base.assumptions.includes('无换牌'), true);
assert.equal(base.source, 'design/24_cards#tuning');
assert.match(base.nextTest, /替换/);
console.log('ok 30 cards, 6 usable, hand 5 is ' + (base.probability * 100).toFixed(2) + '%');

// 全可用必中，再多一张可用牌已无意义。
const all = drawEstimate({ deck: 30, usable: 30, hand: 5 });
assert.equal(all.probability, 1);
assert.equal(all.withOneMore, null);
assert.match(all.nextTest, /全部可用/);

// 没有可用牌必不中，补一张后概率大于 0。
const none = drawEstimate({ deck: 30, usable: 0, hand: 5 });
assert.equal(none.probability, 0);
assert.equal(none.withOneMore, drawEstimate({ deck: 30, usable: 1, hand: 5 }).probability);
assert.ok(none.withOneMore > 0);
console.log('ok full-usable is 1 and no-usable is 0');

// 单张起手：命中率就是可用牌占比。
const single = drawEstimate({ deck: 30, usable: 6, hand: 1 });
assert.ok(Math.abs(single.probability - 6 / 30) < 1e-15);
assert.ok(Math.abs(single.withOneMore - 7 / 30) < 1e-15);
assert.ok(Math.abs(drawEstimate({ deck: 10000, usable: 1, hand: 500 }).probability - 0.05) < 1e-12);
assert.ok(Math.abs(drawEstimate({ deck: 10000, usable: 1, hand: 1 }).probability - 0.0001) < 1e-12);
console.log('ok small and large-deck probabilities stay accurate');

// 非可用牌少于起手张数时，必然至少抽到一张可用牌。
const forced = drawEstimate({ deck: 10, usable: 8, hand: 3 });
assert.equal(forced.probability, 1, '只剩 2 张非可用牌却抽 3 张');
const almost = drawEstimate({ deck: 10, usable: 7, hand: 3 });
assert.ok(Math.abs(almost.probability - (1 - 1 / 120)) < 1e-15);
console.log('ok forced-hit branch: non-usable fewer than hand');

// 固定牌库和起手张数，命中率随可用牌数单调不减。
let previous = -1;
for (let usable = 0; usable <= 30; usable++) {
  const current = drawEstimate({ deck: 30, usable, hand: 5 });
  assert.ok(current.probability >= previous, 'usable 增加时概率不能下降');
  previous = current.probability;
  if (usable < 30) {
    const next = drawEstimate({ deck: 30, usable: usable + 1, hand: 5 });
    assert.equal(current.withOneMore, next.probability, 'withOneMore 等于下一档概率');
  }
}
// 固定可用牌数，起手张数增加时概率单调不减。
previous = -1;
for (let hand = 0; hand <= 30; hand++) {
  const current = drawEstimate({ deck: 30, usable: 6, hand });
  assert.ok(current.probability >= previous, 'hand 增加时概率不能下降');
  previous = current.probability;
}
assert.equal(drawEstimate({ deck: 30, usable: 6, hand: 0 }).probability, 0);
console.log('ok probability is monotone in usable cards and hand size');

// 输入越界必须报错，不能悄悄钳制。
assert.throws(() => drawEstimate({ deck: 5, usable: 6, hand: 1 }), /不能超过牌库大小/);
assert.throws(() => drawEstimate({ deck: 5, usable: 1, hand: 6 }), /不能超过牌库大小/);
console.log('ok out-of-range deck inputs throw');
