// 线性成长样例：从 0 级起、固定增量、无乘区与封顶。
import assert from 'node:assert/strict';
import { growthEstimate } from '../../../src/simulation/models.mjs';

// 基础 10、每级加 5、升级 4 次：终值 30，首次达到 30 的等级是 4。
const reached = growthEstimate({ base: 10, step: 5, levels: 4, target: 30 });
assert.equal(reached.final, 30);
assert.equal(reached.firstLevel, 4);
assert.equal(reached.source, 'design/15_balance#curve');

// 差一级则失败边界：终值 25，达不到 30。
const short = growthEstimate({ base: 10, step: 5, levels: 3, target: 30 });
assert.equal(short.final, 25);
assert.equal(short.firstLevel, null);
console.log('ok growth reaches target at level 4, misses it in 3 levels');

// 初值已经达标：等级 0，即使升级次数为 0 或增量为 0 也一样。
const baseEnough = growthEstimate({ base: 30, step: 5, levels: 0, target: 30 });
assert.equal(baseEnough.final, 30);
assert.equal(baseEnough.firstLevel, 0);
const baseOver = growthEstimate({ base: 40, step: 0, levels: 100, target: 30 });
assert.equal(baseOver.final, 40);
assert.equal(baseOver.firstLevel, 0);
console.log('ok base already meeting target returns level 0');

// 增量为 0 且初值不足：永远达不到，firstLevel 为 null，不改写 final。
const flatShort = growthEstimate({ base: 10, step: 0, levels: 100, target: 11 });
assert.equal(flatShort.final, 10);
assert.equal(flatShort.firstLevel, null);
assert.ok(flatShort.firstLevel !== Infinity, '对外只会返回 null，不泄露 Infinity');
const flatZero = growthEstimate({ base: 0, step: 0, levels: 5, target: 0 });
assert.equal(flatZero.final, 0);
assert.equal(flatZero.firstLevel, 0);
console.log('ok zero step never reaches a higher target');

// 向上取整：基础 0、每级 3、升级 7 次可恰好达到 20 的一级并溢出 1 点。
const rounded = growthEstimate({ base: 0, step: 3, levels: 7, target: 20 });
assert.equal(rounded.final, 21);
assert.equal(rounded.firstLevel, 7, 'ceil(20/3)=7');
const roundedMiss = growthEstimate({ base: 0, step: 3, levels: 6, target: 20 });
assert.equal(roundedMiss.final, 18);
assert.equal(roundedMiss.firstLevel, null);

// 恰好末级达标：0、每级 1、10 级、目标 10。
const lastLevel = growthEstimate({ base: 0, step: 1, levels: 10, target: 10 });
assert.equal(lastLevel.final, 10);
assert.equal(lastLevel.firstLevel, 10);
// 目标 0 在 0 级即达成。
const zeroTarget = growthEstimate({ base: 0, step: 1, levels: 10, target: 0 });
assert.equal(zeroTarget.firstLevel, 0);
assert.equal(zeroTarget.final, 10);
console.log('ok ceiling and endpoint boundaries at firstLevel');

// 对多组参数核对端点定义：首次达标前一级低于目标，达标级达到或超过目标。
for (const base of [0, 7, 25]) {
  for (const step of [1, 3, 8]) {
    for (const levels of [0, 1, 5, 12]) {
      const target = 30;
      const result = growthEstimate({ base, step, levels, target });
      assert.equal(result.final, base + levels * step);
      if (base >= target) {
        assert.equal(result.firstLevel, 0);
      } else {
        const expected = Math.ceil((target - base) / step);
        assert.equal(result.firstLevel, expected <= levels ? expected : null);
        if (result.firstLevel !== null) {
          assert.ok(base + result.firstLevel * step >= target);
          if (result.firstLevel > 0) assert.ok(base + (result.firstLevel - 1) * step < target);
        } else {
          assert.ok(result.final < target, '未达到目标时终值必须低于目标');
        }
      }
    }
  }
}
console.log('ok endpoint invariants hold across base, step and level combinations');
