// 引导脚本机器可读信号的最小状态机：__ready / __errors / __fatal / __stats / __G。
// 纯 JS 模拟，不启动浏览器；零依赖，node 直接运行。
import assert from 'node:assert/strict';

function createApp(modules) {
  const win = {
    __ready: false,
    __errors: [],
    __fatal: null,
    __stats: {},
    __G: null,
  };
  const ctx = { time: { frame: 0 }, events: { on() {}, emit() {} }, rng: { seed: 1234 } };
  win.__G = ctx;

  const record = (phase) => (err) => {
    win.__errors.push(`${phase}: ${err instanceof Error ? err.message : String(err)}`);
  };

  function boot() {
    for (const mod of modules) {
      try {
        win.__stats[mod.name] = mod.selfCheck(ctx);
      } catch (err) {
        record(`init:${mod.name}`)(err);
        if (mod.required) {
          win.__fatal = `required module ${mod.name} failed: ${err.message}`;
          return; // 必需模块失败：不渲染首帧，__ready 保持 false
        }
      }
    }
    ctx.time.frame = 1; // 第一帧渲染完成
    if (win.__fatal === null) win.__ready = true;
  }

  function frame(update) {
    try {
      update(ctx);
    } catch (err) {
      record('update')(err); // 运行中异常只进 __errors，__ready 不回退
    }
  }

  // 模拟 window.addEventListener('error') 与 'unhandledrejection' 的落点。
  win.__onUncaught = (err) => record('window')(err);
  return { win, ctx, boot, frame };
}

// 与 verify 脚本同构的判定：只认信号，不认安慰。
function verdict(win, requiredStats = []) {
  const reasons = [];
  if (win.__ready !== true) reasons.push('not-ready');
  if (win.__fatal !== null) reasons.push(`fatal:${win.__fatal}`);
  if (!Array.isArray(win.__errors)) reasons.push('errors-not-array');
  else if (win.__errors.length) reasons.push(`errors:${win.__errors.length}`);
  for (const key of requiredStats) {
    if (!(key in (win.__stats || {}))) reasons.push(`missing-stats:${key}`);
  }
  return { pass: reasons.length === 0, reasons };
}

const statsOf = (name, value) => ({ name, selfCheck: () => value });

// 1. 正常启动：首帧后置位，错误为空，stats 保留，ctx 挂在 __G。
{
  const app = createApp([
    statsOf('input', { ok: true, paused: true }),
    statsOf('render', { ok: true, frames: 1 }),
  ]);
  app.boot();
  assert.equal(app.ctx.time.frame, 1);
  assert.equal(app.win.__ready, true);
  assert.equal(app.win.__fatal, null);
  assert.deepEqual(app.win.__errors, []);
  assert.deepEqual(app.win.__stats.input, { ok: true, paused: true });
  assert.deepEqual(app.win.__stats.render, { ok: true, frames: 1 });
  assert.equal(app.win.__G, app.ctx);
  assert.deepEqual(verdict(app.win, ['input', 'render']), { pass: true, reasons: [] });
  console.log('ok 正常启动：__ready 首帧后置位，__stats 保留，__G 指向 ctx');
}

// 2. 必需模块初始化抛错：__fatal 记录原因，__ready 不置位，判定失败。
{
  const app = createApp([
    statsOf('input', { ok: true }),
    { name: 'render', required: true, selfCheck: () => { throw new Error('shader compile failed'); } },
  ]);
  app.boot();
  assert.equal(app.win.__ready, false);
  assert.match(app.win.__fatal, /render/);
  assert.equal(app.win.__errors.length, 1);
  assert.match(app.win.__errors[0], /init:render/);
  assert.equal('render' in app.win.__stats, false);
  const check = verdict(app.win, ['input', 'render']);
  assert.equal(check.pass, false);
  assert.ok(check.reasons.includes('not-ready'));
  assert.ok(check.reasons.some((r) => r.startsWith('fatal:')));
  assert.ok(check.reasons.includes('missing-stats:render'));
  console.log('ok 异常启动：__fatal 置位、__ready 保持 false、判定失败');
}

// 3. 非必需模块失败：仍会渲染首帧并 ready，但 __errors 非空，verify 必须判失败。
{
  const app = createApp([
    statsOf('input', { ok: true }),
    { name: 'audio', selfCheck: () => { throw new Error('no audio device'); } },
  ]);
  app.boot();
  assert.equal(app.win.__ready, true);
  assert.equal(app.win.__fatal, null);
  assert.equal(app.win.__errors.length, 1);
  const check = verdict(app.win, ['input']);
  assert.equal(check.pass, false);
  assert.ok(check.reasons.includes('errors:1'));
  console.log('ok 伪就绪防护：ready 为 true 但有 __errors 时判定仍失败');
}

// 4. ready 之后出错：ready 不回退，错误累积；stats 快照保持不变；判定失败。
{
  const app = createApp([statsOf('input', { ok: true, paused: true })]);
  app.boot();
  const before = JSON.parse(JSON.stringify(app.win.__stats));
  app.frame(() => { throw new Error('update exploded'); });
  app.win.__onUncaught(new Error('unhandled rejection'));
  assert.equal(app.win.__ready, true, '__ready 置位后不回退');
  assert.equal(app.win.__errors.length, 2);
  assert.match(app.win.__errors[0], /update: update exploded/);
  assert.match(app.win.__errors[1], /window: unhandled rejection/);
  assert.deepEqual(app.win.__stats, before, '错误不能清掉或改写 __stats');
  const check = verdict(app.win, ['input']);
  assert.equal(check.pass, false);
  assert.ok(check.reasons.includes('errors:2'));
  console.log('ok ready 后异常：错误累积、stats 不被清掉、判定失败');
}
