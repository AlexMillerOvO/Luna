// 反馈时机与数值缓动的确定性模型。零依赖，可注入音频/视觉接收器与随机源。
// 在仓库根运行：node examples/reference/visual-craft/feedback-timing.mjs
import assert from 'node:assert/strict';

export const TUNING = Object.freeze({
  responseBudgetMs: 100,
  pickup: Object.freeze({ popMs: 150, popScale: 0.25, floatMs: 600, countMs: 300, particles: 10 }),
  milestone: Object.freeze({
    flashMs: 100,
    bannerDelayMs: 50,
    bannerMs: 1650,
    burstMs: 550,
    payoffDelayMs: 400,
    payoffMs: 300,
    bannerOutDelayMs: 1500,
    totalMs: 1700,
  }),
  hitStop: Object.freeze({ ms: 60, scale: 0.05 }),
  shake: Object.freeze({ ms: 180, maxAmplitude: 8, cycles: 3 }),
});

export const easeOutCubic = (t) => 1 - (1 - t) ** 3;

// 接收器只记录发生在哪个时刻，方便断言与替换为真实 DOM/WebAudio 实现。
export function createLogSink() {
  return {
    log: [],
    play(event) { this.log.push({ ...event }); },
    show(event) { this.log.push({ ...event }); },
  };
}

export class FeedbackModel {
  constructor({
    audio = createLogSink(),
    visual = createLogSink(),
    rng = () => 0.5,
    stepMs = 1,
    tuning = TUNING,
  } = {}) {
    this.tuning = tuning;
    this.audio = audio;
    this.visual = visual;
    this.rng = rng;
    this.stepMs = stepMs;
    this.now = 0; // 未缩放时钟：UI、反馈与动画始终按它推进
    this.gameNow = 0; // 游戏时钟：顿帧期间按 timeScale 放慢
    this.hitStopEnd = 0;
    this.shakeEnabled = true;
    this.shakeStart = -1;
    this.shakeStrength = 0;
    this.shakePhase = (rng() % 1) * Math.PI * 2;
    this.effects = [];
    this.scheduled = [];
    this.counter = { value: 0, target: 0, from: 0, start: 0, duration: 0, active: false };
    this.peaks = { popScale: 1, shake: 0 };
  }

  get timeScale() {
    return this.now < this.hitStopEnd ? this.tuning.hitStop.scale : 1;
  }

  schedule(delayMs, fn) {
    this.scheduled.push({ at: this.now + delayMs, fn });
    this.scheduled.sort((a, b) => a.at - b.at);
  }

  pushEffect(name, durationMs) {
    this.effects.push({ name, start: this.now, end: this.now + durationMs });
    this.visual.show({ kind: 'effect', name, at: this.now });
  }

  addEffect(name, delayMs, durationMs) {
    if (delayMs <= 0) this.pushEffect(name, durationMs);
    else this.schedule(delayMs, () => this.pushEffect(name, durationMs));
  }

  active(name, now = this.now) {
    return this.effects.some((effect) => effect.name === name && effect.start <= now && now < effect.end);
  }

  counterValue(now = this.now) {
    const counter = this.counter;
    if (!counter.active) return counter.value;
    const progress = Math.max(0, Math.min(1, (now - counter.start) / counter.duration));
    return counter.from + (counter.target - counter.from) * easeOutCubic(progress);
  }

  animateCounter(delta, durationMs) {
    const counter = this.counter;
    const current = this.counterValue();
    counter.from = current;
    counter.value = current;
    counter.target += delta;
    counter.start = this.now;
    counter.duration = durationMs;
    counter.active = true;
  }

  triggerPickup(amount = 10) {
    const tuning = this.tuning.pickup;
    const at = this.now;
    this.pushEffect('pickup-pop', tuning.popMs);
    this.pushEffect('pickup-float-text', tuning.floatMs);
    this.animateCounter(amount, tuning.countMs);
    this.audio.play({
      kind: 'sound',
      name: 'pickup',
      at,
      pitch: 1 + (this.rng() - 0.5) * 0.16,
    });
    this.visual.show({ kind: 'particles', name: 'pickup', count: tuning.particles, at });
    return at;
  }

  // 弹跳包络在 0 与结束时都为 1：可见峰值，但一定回基线。
  popScale(now = this.now) {
    const effect = this.effects.find((item) => item.name === 'pickup-pop');
    if (!effect || now < effect.start || now >= effect.end) return 1;
    const progress = (now - effect.start) / (effect.end - effect.start);
    const scale = 1
      + this.tuning.pickup.popScale * Math.sin(Math.PI * progress) * (1 - 0.25 * progress);
    this.peaks.popScale = Math.max(this.peaks.popScale, scale);
    return scale;
  }

  triggerMilestone(level, xpGain = 25) {
    const tuning = this.tuning.milestone;
    const at = this.now;
    this.pushEffect('milestone-flash', tuning.flashMs);
    this.audio.play({ kind: 'sound', name: 'milestone-sting', at, notes: [523, 659, 784] });
    this.schedule(tuning.bannerDelayMs, () => {
      this.pushEffect('milestone-banner', tuning.bannerMs);
      this.visual.show({ kind: 'particles', name: 'milestone-confetti', count: 36, at: this.now });
      this.visual.show({ kind: 'text', name: 'level-up', level, at: this.now });
    });
    this.schedule(tuning.bannerDelayMs, () => this.pushEffect('milestone-burst', tuning.burstMs));
    this.schedule(tuning.payoffDelayMs, () => {
      this.pushEffect('milestone-payoff', tuning.payoffMs);
      this.animateCounter(xpGain, tuning.payoffMs);
    });
    this.schedule(tuning.bannerOutDelayMs, () => {
      this.visual.show({ kind: 'effect', name: 'milestone-banner-out', at: this.now });
    });
    this.schedule(tuning.totalMs, () => {
      this.visual.show({ kind: 'marker', name: 'milestone-done', at: this.now });
    });
    return at;
  }

  triggerHit({ strength = 1 } = {}) {
    const tuning = this.tuning;
    this.hitStopEnd = Math.max(this.hitStopEnd, this.now + tuning.hitStop.ms);
    if (this.shakeEnabled) {
      this.shakeStart = this.now;
      this.shakeStrength = Math.min(strength, tuning.shake.maxAmplitude);
    }
    this.audio.play({ kind: 'sound', name: 'hit', at: this.now });
    return { hitStopEnd: this.hitStopEnd, shakeStrength: this.shakeStrength };
  }

  setShakeEnabled(enabled) {
    this.shakeEnabled = Boolean(enabled);
    if (!this.shakeEnabled) {
      this.shakeStart = -1;
      this.shakeStrength = 0;
    }
  }

  // 返回摄像机相对基线的偏移；震屏关闭、尚未开始或已结束时都是精确的 0。
  cameraOffset(now = this.now) {
    const tuning = this.tuning.shake;
    if (!this.shakeEnabled || this.shakeStart < 0) return { x: 0, y: 0 };
    const elapsed = now - this.shakeStart;
    if (elapsed < 0 || elapsed >= tuning.ms) return { x: 0, y: 0 };
    const amplitude = Math.min(this.shakeStrength, tuning.maxAmplitude) * (1 - elapsed / tuning.ms) ** 2;
    const phase = (elapsed / tuning.ms) * tuning.cycles * Math.PI * 2 + this.shakePhase;
    const x = amplitude * Math.sin(phase);
    const y = amplitude * 0.6 * Math.sin(phase * 1.7 + 0.8);
    this.peaks.shake = Math.max(this.peaks.shake, Math.abs(x), Math.abs(y));
    return { x, y };
  }

  stepOnce(deltaMs) {
    const scale = this.timeScale;
    this.now += deltaMs;
    this.gameNow += deltaMs * scale;
    this.effects = this.effects.filter((effect) => effect.end > this.now);
    if (this.counter.active && this.now >= this.counter.start + this.counter.duration) {
      this.counter.value = this.counter.target;
      this.counter.active = false;
    }
    while (this.scheduled.length && this.scheduled[0].at <= this.now) {
      this.scheduled.shift().fn();
    }
  }

  advance(deltaMs) {
    assert.ok(deltaMs >= 0, 'advance 只能向前推进');
    let remaining = deltaMs;
    while (remaining > 1e-9) {
      const step = Math.min(this.stepMs, remaining);
      this.stepOnce(step);
      remaining -= step;
    }
  }
}

// ---- 断言：一条拾取 ----
const audio = createLogSink();
const visual = createLogSink();
const model = new FeedbackModel({ audio, visual, rng: () => 0.25 });

assert.deepEqual(model.cameraOffset(), { x: 0, y: 0 }, '初始镜头必须在基线');
assert.equal(model.popScale(), 1, '初始缩放必须是基线');
const pickupAt = model.triggerPickup(10);
assert.ok(audio.log.some((event) => event.name === 'pickup' && event.at === pickupAt),
  '拾取音必须在触发当刻进入接收器');
assert.ok(pickupAt <= model.tuning.responseBudgetMs);
assert.equal(model.counterValue(), 0, '触发瞬间数值不能跳变');
assert.equal(model.popScale(), 1, '触发瞬间缩放仍是基线');
model.advance(16);
const before = model.counterValue();
assert.ok(before > 0 && before < 10, `16ms 时数值应在缓动中，实际 ${before}`);
assert.ok(model.active('pickup-pop'), '16ms 时拾取弹跳应可见');
model.advance(84); // 触发后 100ms
assert.equal(model.active('pickup-pop'), true, '100ms 内可见反馈不能提前结束');
assert.ok(audio.log.some((event) => event.name === 'pickup' && event.at - pickupAt <= 100));
assert.ok(model.popScale() > 1, '弹跳应出现可见峰值');
model.advance(50); // 触发后 150ms
assert.equal(model.active('pickup-pop'), false, '弹跳在 150ms 结束');
assert.equal(model.popScale(), 1, '弹跳结束后回到基线 1');
assert.ok(model.counterValue() < 10, '150ms 时数值仍在从 0 缓动到 10');
model.advance(150); // 触发后 300ms
assert.equal(model.counterValue(), 10, '300ms 后数值精确落在目标 10');
assert.equal(model.counter.active, false);
model.advance(300); // 触发后 600ms
assert.equal(model.active('pickup-float-text'), false, '600ms 后浮动文字消失');
console.log('ok pickup gives visible + audible response within 100 ms; pop and float end, counter lands without snapping');

// ---- 断言：里程碑时刻 ----
const milestoneAt = model.triggerMilestone(7, 25);
assert.ok(model.active('milestone-flash'), '里程碑在 0ms 立即闪光');
assert.ok(audio.log.some((event) => event.name === 'milestone-sting' && event.at === milestoneAt),
  '里程碑在 0ms 立即触发三音上行');
model.advance(100);
assert.equal(model.active('milestone-flash'), false, '闪光在 100ms 结束');
assert.equal(model.active('milestone-banner'), true, '横幅在 50ms 进入并保持');
assert.ok(model.active('milestone-burst'), '彩屑爆发在 50ms 出现');
assert.ok(visual.log.some((event) => event.name === 'milestone-banner' && event.at === milestoneAt + 50),
  '横幅应恰好在 +50ms 进入');
model.advance(300); // +400ms
assert.ok(model.active('milestone-payoff'), '数值结算在 +400ms 开始');
model.advance(1);
const milestoneMid = model.counterValue();
assert.ok(milestoneMid > 10 && milestoneMid < 35, '里程碑结算同样缓动，不瞬跳');
model.advance(299); // +700ms
assert.equal(model.counterValue(), 35, '+700ms 时结算到达目标 35');
assert.equal(model.active('milestone-payoff'), false, '结算缓动在 +700ms 结束');
model.advance(800); // +1500ms
assert.equal(model.active('milestone-banner'), true, '横幅在 +1500ms 仍可见并开始退出');
assert.ok(visual.log.some((event) => event.name === 'milestone-banner-out' && event.at === milestoneAt + 1500),
  '横幅退出事件应在 +1500ms 触发');
model.advance(200); // +1700ms
assert.equal(model.active('milestone-banner'), false, '整个里程碑在 +1700ms 回到基线');
assert.ok(visual.log.some((event) => event.name === 'milestone-done' && event.at === milestoneAt + 1700),
  '里程碑完成标记应在 +1700ms 触发');
console.log('ok milestone layers fire at +0/+50/+400/+1500/+1700 ms and all effects end by baseline');

// ---- 断言：顿帧只冻结游戏时间；震屏有上限、可关、结束归零 ----
const realBeforeHit = model.now;
const gameBeforeHit = model.gameNow;
const hitAt = model.now;
model.triggerHit({ strength: 50 });
assert.equal(model.timeScale, 0.05, '命中后进入 0.05 倍顿帧');
model.advance(1);
const oneStepGame = model.gameNow - gameBeforeHit;
assert.ok(Math.abs(oneStepGame - 0.05) < 1e-9, `顿帧第 1ms 游戏时间应只走 0.05ms，实际 ${oneStepGame}`);
assert.equal(model.now - hitAt, 1, '反馈时钟不被顿帧拉慢');
const offsetDuringHit = model.cameraOffset();
assert.ok(Math.max(Math.abs(offsetDuringHit.x), Math.abs(offsetDuringHit.y)) > 0, '震屏应产生可见偏移');
assert.ok(Math.max(Math.abs(offsetDuringHit.x), Math.abs(offsetDuringHit.y)) <= TUNING.shake.maxAmplitude + 1e-9,
  '震屏幅度不能超过上限');
model.advance(30); // 顿帧第 31ms
assert.equal(model.timeScale, 0.05);
assert.ok(model.gameNow - gameBeforeHit < 5, '顿帧期间游戏时间明显慢于真实时间');
model.advance(30); // 顿帧第 61ms，已结束
assert.equal(model.timeScale, 1, '60ms 后回到正常时间倍率');
const gameAfterStop = model.gameNow;
model.advance(1);
assert.ok(Math.abs((model.gameNow - gameAfterStop) - 1) < 1e-9, '顿帧结束后游戏时间恢复 1:1');
assert.equal(model.now - realBeforeHit, 62, '真实时钟始终 1:1 前进');
const peakWhileOn = model.peaks.shake;
assert.ok(peakWhileOn > 0 && peakWhileOn <= TUNING.shake.maxAmplitude + 1e-9,
  `震屏峰值应在上限内，实际 ${peakWhileOn}`);
model.setShakeEnabled(false);
assert.deepEqual(model.cameraOffset(), { x: 0, y: 0 }, '关闭震屏后偏移必须为 0');
model.advance(200);
assert.deepEqual(model.cameraOffset(), { x: 0, y: 0 }, '震屏关闭状态下继续推进仍为 0');
model.setShakeEnabled(true);
model.triggerHit({ strength: 3 });
assert.equal(model.timeScale, 0.05);
model.advance(1);
model.advance(180);
assert.equal(model.timeScale, 1);
assert.deepEqual(model.cameraOffset(), { x: 0, y: 0 }, '震屏结束后必须精确回到基线');
assert.ok(model.peaks.shake <= TUNING.shake.maxAmplitude + 1e-9, '任何一次震屏峰值都不得超过上限');
assert.ok(model.peaks.popScale > 1 && model.peaks.popScale <= 1 + TUNING.pickup.popScale,
  '拾取弹跳有峰值但不超出配方上限');
console.log('ok hit-stop slows only game time; screen shake is capped, switchable and returns to zero');
console.log(`ok injected audio/visual sinks saw pickup ${audio.log.filter((event) => event.name === 'pickup').length}, milestone and hit cues deterministically`);
