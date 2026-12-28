// 暂停状态机的最小可运行样例。零依赖，node 直接运行。
// 同时覆盖 pointer-lock-pause.md 的“失锁 -> 暂停 -> 重新拿锁 -> 恢复”。
import assert from 'node:assert/strict';

export const TRANSITIONS = Object.freeze({
  playing: Object.freeze({ REQUEST_PAUSE: 'paused', LOCK_LOST: 'paused' }),
  paused: Object.freeze({ REQUEST_RESUME: 'transition', LOCK_LOST: 'paused' }),
  transition: Object.freeze({
    LOCK_ACQUIRED: 'playing',
    LOCK_LOST: 'paused',
    LOCK_ERROR: 'paused',
    REQUEST_PAUSE: 'paused',
  }),
});

export function nextState(state, event) {
  return TRANSITIONS[state]?.[event] ?? null;
}

export function createPauseMachine(initial = 'playing') {
  assert.ok(Object.prototype.hasOwnProperty.call(TRANSITIONS, initial), `未知状态 ${initial}`);
  let state = initial;
  let simTime = 0;
  let logicFrames = 0;
  let renders = 0;
  let rejected = 0;
  return {
    get state() { return state; },
    send(event) {
      const next = nextState(state, event);
      if (!next) {
        rejected += 1;
        return false;
      }
      state = next;
      return true;
    },
    // 无论什么状态都 render；只有 playing 才推进逻辑时间。
    tick(dt) {
      renders += 1;
      if (state !== 'playing') return false;
      simTime += dt;
      logicFrames += 1;
      return true;
    },
    snapshot() {
      return { state, simTime, logicFrames, renders, rejected };
    },
  };
}

const machine = createPauseMachine();
assert.equal(machine.tick(0.1), true);
assert.equal(machine.tick(0.1), true);
assert.equal(machine.tick(0.1), true);
assert.ok(Math.abs(machine.snapshot().simTime - 0.3) < 1e-9);

// 不在转换表里的事件必须被拒绝，状态保持不变。
assert.equal(machine.send('LOCK_ACQUIRED'), false);
assert.equal(machine.state, 'playing');
assert.equal(machine.snapshot().rejected, 1);

// 暂停：逻辑时钟与逻辑帧冻结，但渲染计数继续增长。
assert.equal(machine.send('REQUEST_PAUSE'), true);
assert.equal(machine.state, 'paused');
const beforePause = machine.snapshot();
assert.equal(machine.tick(1), false);
assert.equal(machine.tick(2), false);
const duringPause = machine.snapshot();
assert.equal(duringPause.simTime, beforePause.simTime);
assert.equal(duringPause.logicFrames, beforePause.logicFrames);
assert.equal(duringPause.renders, beforePause.renders + 2);
console.log('ok pause freezes logic, keeps rendering');

// 恢复要经过 transition，等锁（或倒计时）完成才重新开始逻辑。
assert.equal(machine.send('LOCK_ACQUIRED'), false);
assert.equal(machine.send('REQUEST_RESUME'), true);
assert.equal(machine.state, 'transition');
assert.equal(machine.tick(5), false);
assert.equal(machine.snapshot().simTime, beforePause.simTime);
assert.equal(machine.send('LOCK_ACQUIRED'), true);
assert.equal(machine.state, 'playing');
assert.equal(machine.tick(0.1), true);
const resumed = machine.snapshot();
assert.ok(Math.abs(resumed.simTime - 0.4) < 1e-9, '恢复后只加新的 0.1 秒，不补暂停期间的 8 秒');
assert.equal(resumed.logicFrames, 4);
console.log('ok resume waits for lock and adds no time');

// 失锁与锁失败都必须回到 paused，并且不能再推进逻辑。
const lock = createPauseMachine();
lock.send('LOCK_LOST');
assert.equal(lock.state, 'paused');
lock.send('REQUEST_RESUME');
assert.equal(lock.send('LOCK_LOST'), true);
assert.equal(lock.state, 'paused');
lock.send('REQUEST_RESUME');
assert.equal(lock.send('LOCK_ERROR'), true);
assert.equal(lock.state, 'paused');
assert.equal(lock.tick(1), false);
assert.equal(lock.snapshot().simTime, 0);
console.log('ok lock loss and lock error return to paused');

// snapshot 必须是副本，改它不能污染状态机。
const snap = machine.snapshot();
snap.state = 'playing';
snap.simTime = 99;
assert.notEqual(machine.snapshot().simTime, 99);
assert.equal(machine.state, 'playing');
console.log('ok snapshot is a copy');
