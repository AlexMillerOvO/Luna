// 经济可得性样例：固定收支、先收入后付款，断言语义与 models.mjs 一致。
import assert from 'node:assert/strict';
import { economyEstimate } from '../../../src/simulation/models.mjs';

// 设计章示例：存款 20、售价 100、每局净得 15，需要 6 局。
const used = economyEstimate({ opening: 20, income: 20, expense: 5, price: 100 });
assert.equal(used.net, 15);
assert.equal(used.runs, 6, 'ceil(80/15)=6');
assert.equal(used.reachable, true);
assert.equal(used.balanceAtPurchase, 110, '购买前余额可以超过售价');
assert.equal(used.assumptions.includes('先领固定收入'), true);
console.log('ok reachable economy needs 6 runs with balance 110');

// 正好攒够：gap=100、net=10，需要 10 局，余额压线。
const exact = economyEstimate({
  opening: 0, income: 10, expense: 0, price: 100, targetRuns: 10,
});
assert.equal(exact.runs, 10);
assert.equal(exact.balanceAtPurchase, 100);
assert.equal(exact.withinTarget, true, 'runs 等于 targetRuns 时达标');
assert.equal(exact.minNetForTarget, 10, 'ceil(100/10)');

// 少一局就不达标：同样售价需每局至少净得 12。
const missed = economyEstimate({
  opening: 0, income: 10, expense: 0, price: 100, targetRuns: 9,
});
assert.equal(missed.withinTarget, false);
assert.equal(missed.minNetForTarget, 12, 'ceil(100/9)=12');
assert.match(missed.nextTest, /12/);
console.log('ok targetRuns boundary: 10 fits, 9 needs net 12');

// 开局已买得起：runs=0，targetRuns=0 时直接达标。
const already = economyEstimate({
  opening: 100, income: 10, expense: 0, price: 100, targetRuns: 0,
});
assert.equal(already.runs, 0, 'gap 为 0 时不需要先打一局');
assert.equal(already.reachable, true);
assert.equal(already.balanceAtPurchase, 100);
assert.equal(already.withinTarget, true);
assert.equal(already.minNetForTarget, 0);
const richer = economyEstimate({ opening: 150, income: 0, expense: 100, price: 100 });
assert.equal(richer.runs, 0, '已买得起时负净收入也不影响首次购买');
assert.equal(richer.balanceAtPurchase, 150);
console.log('ok opening balance already covers the price');

// 不可达：净收入为 0 或负数，runs 与余额均为 null。
const zeroNet = economyEstimate({ opening: 0, income: 10, expense: 10, price: 100 });
assert.equal(zeroNet.net, 0);
assert.equal(zeroNet.runs, null);
assert.equal(zeroNet.reachable, false);
assert.equal(zeroNet.balanceAtPurchase, null);
assert.match(zeroNet.nextTest, /无法攒够/);

const negativeNet = economyEstimate({ opening: 10, income: 5, expense: 10, price: 100 });
assert.equal(negativeNet.net, -5);
assert.equal(negativeNet.runs, null);
assert.equal(negativeNet.reachable, false);
assert.match(negativeNet.nextTest, /无法攒够/);

// 指定 targetRuns 时仍会算出所需净收入，即使当前路径不可达。
const unreachableTarget = economyEstimate({
  opening: 0, income: 10, expense: 10, price: 100, targetRuns: 50,
});
assert.equal(unreachableTarget.runs, null);
assert.equal(unreachableTarget.withinTarget, false);
assert.equal(unreachableTarget.minNetForTarget, 2, 'ceil(100/50)');
assert.match(unreachableTarget.nextTest, /至少净得 2/);
console.log('ok unreachable paths use null and still expose minNetForTarget');

// targetRuns=0 但开局付不起：withinTarget=false，minNetForTarget=null，并提示缺口。
const zeroTargetGap = economyEstimate({
  opening: 0, income: 10, expense: 0, price: 100, targetRuns: 0,
});
assert.equal(zeroTargetGap.runs, 10);
assert.equal(zeroTargetGap.withinTarget, false);
assert.equal(zeroTargetGap.minNetForTarget, null);
assert.match(zeroTargetGap.nextTest, /还差 100/);
console.log('ok immediate-purchase target reports the opening gap');

// 向上取整与多攒一点：gap=70、net=7 时 10 局；gap=69 仍是 10 局。
const rounding = economyEstimate({ opening: 30, income: 7, expense: 0, price: 100 });
assert.equal(rounding.runs, 10, 'ceil(70/7)=10');
assert.equal(rounding.balanceAtPurchase, 100);
const roundedUp = economyEstimate({ opening: 31, income: 7, expense: 0, price: 100 });
assert.equal(roundedUp.runs, 10, 'ceil(69/7)=10');
assert.equal(roundedUp.balanceAtPurchase, 101);
const tinyGap = economyEstimate({ opening: 98, income: 3, expense: 0, price: 100 });
assert.equal(tinyGap.runs, 1);
assert.equal(tinyGap.balanceAtPurchase, 101);
console.log('ok ceil rounding and balance overshoot');

// 没有 targetRuns 时默认提示区分买得起与愿意买，且不产出验收字段。
const defaults = economyEstimate({ opening: 0, income: 10, expense: 0, price: 100 });
assert.equal('withinTarget' in defaults, false);
assert.equal('minNetForTarget' in defaults, false);
assert.match(defaults.nextTest, /买得起与愿意购买/);
assert.equal(defaults.source, 'design/16_economy#afford');
console.log('ok default recommendation separates affordability from willingness');
