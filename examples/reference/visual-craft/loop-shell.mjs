// 外壳状态机与干净重开示例。零依赖，node 直接运行。
// 在仓库根运行：node examples/reference/visual-craft/loop-shell.mjs
import assert from 'node:assert/strict';

export const STATES = Object.freeze(['Title', 'Running', 'Paused', 'Settings', 'Ended']);

// 唯一的转换表。Settings 用 RETURN 表示回到打开它的那个状态，由状态机实例解析。
export const TRANSITIONS = Object.freeze({
  Title: Object.freeze({ start: 'Running', openSettings: 'Settings' }),
  Running: Object.freeze({ pause: 'Paused', end: 'Ended' }),
  Paused: Object.freeze({ resume: 'Running', restart: 'Title', toTitle: 'Title', openSettings: 'Settings' }),
  Settings: Object.freeze({ closeSettings: 'RETURN' }),
  Ended: Object.freeze({ restart: 'Title', toTitle: 'Title' }),
});

export function nextState(state, event) {
  return TRANSITIONS[state]?.[event] ?? null;
}

function createRun(id, seed) {
  return {
    id,
    seed,
    active: true,
    disposed: false,
    result: null,
    score: 0,
    level: 1,
    xp: 0,
    elapsedMs: 0,
    inventory: [],
    pendingFeedback: [],
    timers: [],
  };
}

export class ShellMachine {
  constructor() {
    this.state = 'Title';
    this.run = null;
    this.runSerial = 0;
    this.restartCount = 0;
    this.transitionCount = 0;
    this.rejected = 0;
    this.uiTicks = 0; // 渲染与过渡可以一直推进，不依赖状态
    this.uiMs = 0;
    this.settingsReturn = null;
    this.lastTransition = null;
    this.history = [];
  }

  get overlay() {
    if (this.state === 'Paused') return 'pause';
    if (this.state === 'Settings') return this.settingsReturn === 'Paused' ? 'pause+settings' : 'settings';
    if (this.state === 'Ended') return 'ended';
    return null;
  }

  canMutateRun() {
    return this.state === 'Running' && Boolean(this.run?.active) && !this.run.disposed;
  }

  beginRun() {
    this.runSerial += 1;
    this.run = createRun(this.runSerial, this.runSerial * 7919);
  }

  // 把旧局置为失效并清空所有容器与标量，避免迟到的计时器或回调再写进来。
  disposeRun() {
    const run = this.run;
    if (!run) return null;
    run.active = false;
    run.disposed = true;
    run.result = null;
    run.score = 0;
    run.level = 1;
    run.xp = 0;
    run.elapsedMs = 0;
    run.inventory.length = 0;
    run.pendingFeedback.length = 0;
    run.timers.length = 0;
    this.run = null;
    return run;
  }

  send(event, payload = {}) {
    const from = this.state;
    let to = nextState(from, event);
    if (to === 'RETURN') {
      to = this.settingsReturn;
      this.settingsReturn = null;
    }
    if (!to) {
      this.rejected += 1;
      return false;
    }

    if (event === 'openSettings') this.settingsReturn = from;
    if (event === 'start') {
      assert.equal(this.run, null, 'Title 下不应残留旧局');
      this.beginRun();
    }
    if (event === 'end' && this.run) this.run.result = payload.result ?? 'ended';
    if (event === 'restart') {
      this.restartCount += 1;
      this.disposeRun();
    }
    if (event === 'toTitle') this.disposeRun();

    this.state = to;
    this.transitionCount += 1;
    this.lastTransition = { from, event, to };
    this.history.push(this.lastTransition);
    return true;
  }

  // 只有 Running 推进对局时钟；遮挡层和设置界面会冻结逻辑，但 UI 始终可动。
  tick(deltaMs) {
    assert.ok(deltaMs >= 0, 'tick 只能向前推进');
    this.uiTicks += 1;
    this.uiMs += deltaMs;
    if (this.state !== 'Running' || !this.canMutateRun()) return false;
    this.run.elapsedMs += deltaMs;
    return true;
  }

  addScore(points) {
    if (!this.canMutateRun()) return false;
    this.run.score += points;
    return true;
  }

  addXp(amount) {
    if (!this.canMutateRun()) return false;
    this.run.xp += amount;
    return true;
  }

  setLevel(level) {
    if (!this.canMutateRun()) return false;
    this.run.level = level;
    return true;
  }

  collect(item) {
    if (!this.canMutateRun()) return false;
    this.run.inventory.push(item);
    return true;
  }

  queueFeedback(name) {
    if (!this.canMutateRun()) return false;
    this.run.pendingFeedback.push(name);
    return true;
  }

  addTimer(id) {
    if (!this.canMutateRun()) return false;
    this.run.timers.push(id);
    return true;
  }

  endedSummary() {
    if (this.state !== 'Ended' || !this.run) return null;
    const run = this.run;
    return {
      runId: run.id,
      result: run.result,
      score: run.score,
      level: run.level,
      xp: run.xp,
      elapsedMs: run.elapsedMs,
    };
  }
}

// ---- 驱动：title -> start -> pause -> settings -> close -> resume -> end -> restart -> start ----
const shell = new ShellMachine();
assert.equal(shell.state, 'Title');
assert.equal(shell.overlay, null);
assert.equal(shell.tick(16), false, 'Title 不推进对局时间');
assert.equal(shell.uiTicks, 1, 'Title 仍渲染');
assert.equal(shell.run, null);
assert.equal(shell.send('resume'), false, 'Title 不能直接 resume');
assert.equal(shell.rejected, 1);

assert.equal(shell.send('restart'), false, 'Title 没有可重开的局');
assert.equal(shell.restartCount, 0);
assert.equal(shell.send('start'), true);
assert.equal(shell.state, 'Running');
assert.equal(shell.run.id, 1);
const firstRun = shell.run;
assert.equal(firstRun.seed, 7919);
assert.equal(shell.tick(100), true);
assert.equal(firstRun.elapsedMs, 100);

assert.equal(shell.addScore(120), true);
assert.equal(shell.addXp(30), true);
assert.equal(shell.setLevel(2), true);
assert.equal(shell.collect('signal-key'), true);
assert.equal(shell.queueFeedback('milestone-banner'), true);
assert.equal(shell.addTimer('combo-reset'), true);
assert.deepEqual(
  { score: firstRun.score, xp: firstRun.xp, level: firstRun.level, items: firstRun.inventory.length },
  { score: 120, xp: 30, level: 2, items: 1 },
);

assert.equal(shell.send('pause'), true);
assert.equal(shell.state, 'Paused');
assert.equal(shell.overlay, 'pause');
const pausedAt = firstRun.elapsedMs;
const uiTicksAtPause = shell.uiTicks;
assert.equal(shell.tick(500), false, '暂停冻结对局时间');
assert.equal(firstRun.elapsedMs, pausedAt, '暂停期间对局时间不变');
assert.ok(shell.uiTicks > uiTicksAtPause, '暂停期间 UI 仍渲染');
assert.equal(shell.addScore(999), false, '暂停期间不接受对局写入');

assert.equal(shell.send('openSettings'), true);
assert.equal(shell.state, 'Settings');
assert.equal(shell.settingsReturn, 'Paused');
assert.equal(shell.overlay, 'pause+settings');
assert.equal(shell.tick(250), false, '设置遮罩冻结对局时间');
assert.equal(firstRun.elapsedMs, pausedAt);
assert.equal(shell.send('closeSettings'), true);
assert.equal(shell.state, 'Paused', '关闭设置应回到打开它的 Paused');
assert.equal(shell.overlay, 'pause');

assert.equal(shell.send('resume'), true);
assert.equal(shell.state, 'Running');
assert.equal(shell.tick(50), true);
assert.equal(firstRun.elapsedMs, pausedAt + 50);
assert.equal(shell.send('end', { result: 'won' }), true);
assert.equal(shell.state, 'Ended');
assert.equal(shell.overlay, 'ended');
assert.equal(shell.tick(1000), false, 'Ended 不再推进对局');
assert.deepEqual(shell.endedSummary(), {
  runId: 1,
  result: 'won',
  score: 120,
  level: 2,
  xp: 30,
  elapsedMs: 150,
});
console.log('ok title -> start -> pause -> resume -> end lands in Title/Running/Paused/Ended with the same run');

assert.equal(shell.send('restart'), true);
assert.equal(shell.state, 'Title', 'restart 先清空并回到 Title');
assert.equal(shell.restartCount, 1);
assert.equal(shell.run, null);
assert.equal(shell.overlay, null);
assert.equal(firstRun.active, false);
assert.equal(firstRun.disposed, true);
assert.equal(firstRun.score, 0);
assert.equal(firstRun.xp, 0);
assert.equal(firstRun.level, 1);
assert.equal(firstRun.elapsedMs, 0);
assert.equal(firstRun.result, null);
assert.deepEqual(firstRun.inventory, []);
assert.deepEqual(firstRun.pendingFeedback, []);
assert.deepEqual(firstRun.timers, []);
assert.equal(shell.addScore(999), false, '被重开的旧局不能继续写入');
assert.equal(firstRun.score, 0);
assert.equal(shell.tick(40), false, '重启后的 Title 不推进对局时间');
console.log('ok restart increments restartCount, disposes the old run and clears score, xp, level, time, items, feedback and timers');

assert.equal(shell.send('start'), true);
assert.equal(shell.state, 'Running');
assert.equal(shell.run.id, 2);
assert.notEqual(shell.run, firstRun);
assert.equal(shell.run.score, 0);
assert.equal(shell.run.xp, 0);
assert.equal(shell.run.level, 1);
assert.equal(shell.run.elapsedMs, 0);
assert.deepEqual(shell.run.inventory, []);
assert.deepEqual(shell.run.pendingFeedback, []);
assert.deepEqual(shell.run.timers, []);
assert.equal(shell.run.disposed, false);
assert.equal(shell.restartCount, 1, '重新开始新局不等于再次重开');
assert.equal(shell.tick(16), true);
assert.equal(shell.run.elapsedMs, 16);
assert.equal(shell.send('pause'), true);
assert.equal(shell.send('restart'), true);
assert.equal(shell.restartCount, 2, '暂停中重开也计入 restartCount');
assert.equal(shell.state, 'Title');
console.log('ok a second start creates a fresh run and rejects stale writes; pause restart also counts');

// Settings 从 Title 打开时回到 Title；无效事件保持原状态。
const settingsShell = new ShellMachine();
assert.equal(settingsShell.send('openSettings'), true);
assert.equal(settingsShell.state, 'Settings');
assert.equal(settingsShell.overlay, 'settings');
assert.equal(settingsShell.send('start'), false, 'Settings 下不能开始对局');
assert.equal(settingsShell.send('closeSettings'), true);
assert.equal(settingsShell.state, 'Title');
assert.equal(settingsShell.settingsReturn, null);
assert.equal(settingsShell.transitionCount, 2);
assert.equal(settingsShell.rejected, 1);
console.log('ok settings returns to its opener (Title or Paused) and invalid events are rejected');

assert.deepEqual([...STATES].sort(), ['Ended', 'Paused', 'Running', 'Settings', 'Title']);
console.log('ok one transition table owns Title/Running/Paused/Settings/Ended');
