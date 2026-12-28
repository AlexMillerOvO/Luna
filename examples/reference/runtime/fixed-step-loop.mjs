// 固定步长主循环的最小可运行样例。零依赖，node 直接运行。
import assert from 'node:assert/strict';

const FIXED = 1 / 60;
const MAX_FRAME = 0.25;
const MAX_STEPS = 8;

function createLoop(step) {
  let acc = 0, frame = 0, dropped = 0;
  return {
    tick(deltaSeconds) {
      acc += Math.min(Math.max(deltaSeconds, 0), MAX_FRAME);
      let steps = 0;
      while (acc >= FIXED && steps < MAX_STEPS) {
        step(FIXED);
        acc -= FIXED;
          frame += 1;
        steps += 1;
      }
      if (acc >= FIXED) {
        dropped += 1;
        acc = 0;
      }
      return { alpha: acc / FIXED, steps, dropped };
    },
    snapshot() { return { time: frame * FIXED, frame, dropped }; },
  };
}

// 1 秒拆成 24 帧，逻辑时钟必须严格按固定步推进。
const loop = createLoop(() => {});
for (let i = 0; i < 24; i++) loop.tick(1 / 24);
let snap = loop.snapshot();
assert.equal(snap.time, snap.frame * FIXED);
assert.equal(snap.dropped, 0, '每帧都不该触发丢弃');
assert.ok(snap.frame >= 55 && snap.frame <= 61, '1 秒附近应执行约 60 个固定步');
console.log(`fixed steps ${snap.frame}, time ${snap.time.toFixed(3)}s, dropped ${snap.dropped}`);

// 超长帧会被截断，且补算步数受 maxSteps 限制。
const slow = createLoop(() => {});
const result = slow.tick(100);
assert.equal(result.steps, MAX_STEPS, '长帧补算不应超过上限');
assert.equal(result.dropped, 1, '达到上限后应记录一次丢弃');
assert.equal(slow.snapshot().dropped, 1);
console.log(`long frame: steps ${result.steps}, dropped ${slow.snapshot().dropped}`);

// 相同帧序列产生相同快照。
const run = () => {
  const l = createLoop(() => {});
  l.tick(0.016); l.tick(0.017); l.tick(0.033); l.tick(0.008);
  return l.snapshot();
};
assert.deepEqual(run(), run());
console.log('deterministic replay ok');
