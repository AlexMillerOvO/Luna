# WebAudio 音效

**主题**　html-runtime
**领域**　gameplay psychology
**关键词**　WebAudio AudioContext 音效 sfx AudioBuffer GainNode 静音 mute 用户手势 resume 预加载 音频合成

> 在首次用户手势里恢复 AudioContext，预解码或程序合成短音效，用 master/music/sfx 通道管理音量、静音与 ducking；没有音频环境也能运行。

<!-- slice: when -->
## 何时读我

**速查**　原型要给命中、点击、拾取加短反馈音，需要低延迟触发、音量与静音控制，并在无音频环境不崩时读这篇。

- 用代码合成或内联短音效，要求触发延迟低、可并发多次，还要能整体静音。
- 浏览器自动播放策略导致“点了才响”或“根本不响”，需要正确的解锁与恢复时机。
- 音频要在暂停时停掉、切标签页回来不卡顿，并且 Node 或无声卡的浏览环境不报错。

**不适用**：长音乐流式播放、音频编辑或专业混音；这些更适合 `<audio>`、流媒体或专用工具。WebAudio 也不负责音乐版权与素材授权。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　确认音频后端可用、已有用户手势入口、已解码的 AudioBuffer 或合成参数，以及明确的音量/静音/并发上限。

- 后端：`window.AudioContext || window.webkitAudioContext`；不存在时（Node、某些无头环境）必须能退回静音实现。
- 用户手势入口：首次 `pointerdown` 或 `keydown`；创建与 `resume()` 都放在手势处理链里，并检查返回的 Promise。
- 音频图：每类声音（音效、环境、音乐）各一个 GainNode，汇入 master GainNode，再连到 `ctx.destination`；音量与静音只改 GainNode，不关闭上下文。
- 声音数据：短音效预解码成 `AudioBuffer`；仓库的零素材路线也可用振荡器、噪声与滤波器现场合成（参见 `design/00_pipeline#constraints`）。
- 默认声音清单（没有素材时按这套程序合成占位音，数值是起点、可调）：拾取 blip（三角波或正弦 660→990Hz，80–120ms，峰值 0.15–0.25）、里程碑音（三音上行如 523/659/784Hz，350–600ms）、环境底噪（循环噪声经 200–400Hz 低通，峰值 0.03–0.08，走 music 通道）、UI click（1200–1800Hz 短方波或噪声脉冲，20–40ms，峰值 0.08–0.15）。
- 通道与 ducking：`master`、`music`、`sfx` 三个 GainNode；环境底噪并入 music。里程碑或关键提示音触发时把 music 临时压低（如 0.5→0.15），结束后 0.1–0.3s 内复归；`master` 只负责总音量与静音。
- 淡入淡出：所有合成音的起止各至少 5ms 渐变（线性或指数），不能从 0 直接跳到峰值或硬切停止；环境底噪可用 0.3–0.5s 淡入淡出。
- 播放可观测性：暴露 `window.__audioStats = { started, ended, active }`，并在 master 上挂 AnalyserNode，供验收断言“触发后确实有声音”，而不是只看 play 调用的返回值。
- 并发约束：单种音效同时发声上限（如 4 到 8 个），总节点数设预算（参见 `design/08_audio#budget`）。
- 生命周期：暂停、恢复、销毁各自的处理；什么时候 `suspend()`、什么时候只把主增益降到 0，要写清楚。

<!-- slice: steps -->
## 步骤

**速查**　手势里创建并恢复上下文；搭好 master/music/sfx 通道；预解码或合成带 5ms 包络的占位音；每次播放新建 source；静音改增益，暂停停声。

1. 延迟创建上下文，并在手势里解锁：

```js
const AudioCtor = window.AudioContext || window.webkitAudioContext;
let ctx = null;

async function unlockAudio() {
  if (!AudioCtor) return null;
  if (!ctx) ctx = new AudioCtor();
  if (ctx.state === 'suspended') await ctx.resume();
  return ctx;
}

window.addEventListener('pointerdown', () => {
  unlockAudio().catch((error) => {
    window.__errors.push({ area: 'audio', message: String(error) });
  });
});
```

2. 搭音频图：`master = ctx.createGain()` 连到 `destination`，再建 `music` 与 `sfx` 两个通道增益接到 `master`（环境底噪走 music）。静音用主增益归零并保留用户音量，恢复时写回；不要用 `ctx.close()` 实现静音。

```js
let userVolume = 0.7;
const MUSIC_LEVEL = 0.5;
const MUSIC_DUCKED = 0.15;
const master = ctx.createGain();
master.gain.value = userVolume;
master.connect(ctx.destination);

const music = ctx.createGain();
music.gain.value = MUSIC_LEVEL;
music.connect(master);

const sfx = ctx.createGain();
sfx.gain.value = 1;
sfx.connect(master);

function setMuted(muted) {
  const target = muted ? 0 : userVolume;
  master.gain.setTargetAtTime(target, ctx.currentTime, 0.01);
}

function duckMusic(active) {
  music.gain.setTargetAtTime(active ? MUSIC_DUCKED : MUSIC_LEVEL, ctx.currentTime, 0.08);
}
```

3. 预加载或合成短音效。现代浏览器的 `decodeAudioData` 返回 Promise；`fetch` 在单文件 `file://` 下会失败，离线交付时改用内联的 data URL / base64 或程序化合成：

```js
async function decodeSound(ctx, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`音频加载失败 ${response.status}`);
  const bytes = await response.arrayBuffer();
  return ctx.decodeAudioData(bytes);
}
```

4. 每次播放创建一个新的 `AudioBufferSourceNode`。已经 start 过的 source 不能重用；按音效限制并发，累计播放/结束计数，并在 `onended` 里断开节点：

```js
const audioStats = { started: 0, ended: 0, active: 0 };
window.__audioStats = audioStats;
const MAX_VOICES = 8;

function play(buffer, gainValue = 1) {
  if (!ctx || ctx.state !== 'running' || !buffer || audioStats.active >= MAX_VOICES) return null;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  gain.gain.value = gainValue;
  source.connect(gain).connect(sfx);
  audioStats.started += 1;
  audioStats.active += 1;
  source.onended = () => {
    audioStats.active -= 1;
    audioStats.ended += 1;
    gain.disconnect();
  };
  source.start();
  return source;
}
```

5. 无素材时程序合成占位音，所有音都经过同一个带 5ms 淡入淡出的包络；拾取、里程碑、click 走 `sfx`，环境底噪走 `music`：

```js
const FADE = 0.005;

function synthTone({ freq = 660, seconds = 0.09, peak = 0.2, type = 'triangle', dest = sfx, offset = 0 } = {}) {
  const t0 = ctx.currentTime + offset;
  const dur = Math.max(seconds, FADE * 2);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(peak, t0 + FADE);            // 5ms 淡入
  env.gain.setValueAtTime(peak, t0 + dur - FADE);
  env.gain.linearRampToValueAtTime(0, t0 + dur);                // 5ms 淡出
  osc.connect(env).connect(dest);
  audioStats.started += 1;
  osc.onended = () => { audioStats.ended += 1; env.disconnect(); };
  osc.start(t0);
  osc.stop(t0 + dur);
}

function playPickup() { synthTone({ freq: 880, seconds: 0.09, peak: 0.2, dest: sfx }); }
function playMilestone() {
  duckMusic(true);
  [523, 659, 784].forEach((freq, i) => synthTone({ freq, seconds: 0.14, peak: 0.22, dest: sfx, offset: i * 0.12 }));
  setTimeout(() => duckMusic(false), 500);
}
```

`offset` 用于把多音阶错开排程；环境底噪用循环噪声源加低通、同样带淡入淡出后接到 `music`，不要每个音新建高频节点造成爆音。
6. 暂停游戏时通过同一个暂停状态机调用 `ctx.suspend()`（或把对应增益降到 0），恢复时在用户手势里 `ctx.resume()`。若上下文停在 suspended，界面要提示点击恢复，不能假定程序调用一定能继续发声。
7. 无音频环境降级：`AudioCtor` 不存在时让 `play()` 直接返回 null；解码或播放失败时记入 `window.__errors`（音频是必需资源时才设 `window.__fatal` 并让 `__ready` 保持 false），不要抛出到主循环。
8. 定时调度用 `ctx.currentTime`，不要用游戏的 `dt`；落后时直接跳到当前时间并限制单次补课数量（参见 `design/08_audio#pitfalls`）。

<!-- slice: example -->
## 最小可运行例子

**速查**　最小验证是“手势后 running、静音增益为 0、每次播放新建 source、触发后计数与 RMS 上升”；增益与 5ms 包络可用纯函数在 Node 里断言。

先跑浏览器外的纯策略检查：

```js
function effectiveGain(volume, muted) {
  const v = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0;
  return muted ? 0 : v;
}

function fadePoints(duration, fade = 0.005) {
  const f = Math.min(fade, duration / 2);
  return { inEnd: f, outStart: duration - f, duration };
}
```

在浏览器里用下面的顺序核对真实音频：

```js
const ctx = await unlockAudio();          // 必须在 click/keydown 等手势里
setMuted(true);                            // master 增益应为 0
setMuted(false);                           // 增益应回到用户音量
const hit = await decodeSound(ctx, hitUrl); // 单文件改用内联数据或合成 buffer
play(hit, 0.8);
playPickup();                             // 无素材时的程序合成占位音
```

真实播放的断言用可观测计数与 master 上的 AnalyserNode：触发前记录 `__audioStats.started` 与 master 的 RMS；触发拾取后 100ms 内断言 `started` 至少加 1、声音播放期间 RMS 高于噪声底、结束后 `ended` 增加且 RMS 回落；静音时计数仍增加但 RMS 应接近 0。

运行相关的暂停状态样例，确认音频暂停挂点有明确的状态转换：

```sh
node examples/reference/runtime/pause-state.mjs
```

退出码应为 0，输出包含 `ok pause freezes logic, keeps rendering`；音频上下文应在进入 `paused` 时挂起或静音，并在 `playing` 恢复后按手势恢复。

<!-- slice: failures -->
## 常见失败

**速查**　不响先查手势与上下文状态再查音频图连接，卡顿查是否每帧建节点或调度补课，爆音查起止包络，暂停有残留声查是否真的停了音频，Node 报错查是否在模块顶层创建 AudioContext。

- **调用了播放却没有任何声音**：`ctx.state` 停在 suspended、音频图没有连到 `destination`、通道或主增益为 0、buffer 时长为 0。修法：用 `__audioStats.started/ended/active` 与 AnalyserNode 的 RMS 断言真实发声；失败时先打印 `ctx.state`、节点连接与增益，而不是只看 `play()` 返回值。
- **点击后仍没声音**：上下文一直 suspended，或用户手势里没有调用 `resume()`。修法：在手势处理里创建/恢复并检查 Promise；恢复失败给出可见提示。
- **起止有爆音（pop/click）**：增益从 0 直接跳到峰值，或 `stop()` 硬切。修法：所有合成音起止各至少 5ms 渐变（`FADE = 0.005`），环境底噪用更长的淡入淡出；用 `fadePoints` 纯函数断言最短渐变。
- **首次播放明显延迟**：到触发时才 `fetch` 并解码。修法：启动阶段预解码短音效，或提前合成 AudioBuffer；解码失败按资源失败处理。
- **音效压过音乐，或里程碑听不清**：所有声音挤在同一个增益上，没有通道分层与 ducking。修法：master/music/sfx 分层，里程碑触发时 `duckMusic(true)`，结束后压回并复归。
- **环境底噪像电流声或太吵**：白噪声没有低通、音量过大，或每个音重建噪声源。修法：200–400Hz 低通、峰值 0.03–0.08、走 music 通道，循环源只建一次并带淡入淡出。
- **快速连点后声音消失或抛 `InvalidStateError`**：重用同一个 `AudioBufferSourceNode`。修法：每次播放新建 source，用并发上限控制数量，`onended` 里断开。
- **静音后无法恢复**：用 `close()` 关掉上下文，或把用户音量覆盖成 0。修法：用 GainNode 归零，单独保存用户设置的音量，恢复时写回。
- **暂停后还有环境音**：只暂停了游戏逻辑。修法：暂停钩子里挂起音频或把主增益降到 0，恢复时走手势恢复流程。
- **切标签页回来卡一下**：用 `currentTime` 的调度循环把落后节拍全部补出来。修法：落后就跳到当前时间，限制单次补课数量。
- **离线单文件没声**：用 `fetch` 加载音频文件触发 `file://` 限制。修法：内联为 base64/data URL，或完全程序化合成。
- **在 Node 里跑测试报 `AudioContext is not defined`**：在模块顶层创建上下文。修法：惰性创建、特性检测、播放与解锁都做空实现降级，纯逻辑用注入后端测试。

<!-- slice: acceptance -->
## 验收

**速查**　纯增益与 5ms 包络断言退出 0；真实浏览器里手势后 running，触发后计数与 RMS 证明真的发声，静音为 0，暂停停声，连点不超并发上限。

```sh
node --input-type=module -e '
import assert from "node:assert/strict";
const effectiveGain = (volume, muted) => (muted ? 0 : Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0)));
const fadePoints = (duration, fade = 0.005) => {
  const f = Math.min(fade, duration / 2);
  return { inEnd: f, outStart: duration - f };
};
assert.equal(effectiveGain(0.8, true), 0);
assert.equal(effectiveGain(0.8, false), 0.8);
assert.equal(effectiveGain(2, false), 1);
assert.equal(effectiveGain(Number.NaN, false), 0);
const fade = fadePoints(0.09);
assert.equal(fade.inEnd, 0.005);
assert.ok(fade.outStart - fade.inEnd > 0);
console.log("ok audio gain policy");
'
node examples/reference/runtime/pause-state.mjs
```

- 两条命令退出码均为 0，输出分别包含 `ok audio gain policy` 与 `ok pause freezes logic, keeps rendering`。
- 浏览器断言：首屏未操作前 `ctx.state === 'suspended'`；首次点击后一个事件循环内 `ctx.state === 'running'`。
- 浏览器断言：静音后 master 增益等于 0，取消静音后回到大于 0 的用户音量；整个过程中 `ctx.state` 仍为 `running`。
- 浏览器断言：每个必需短音效的 `AudioBuffer` 已就绪且 `duration > 0`；连续触发 100 次时并发活跃数不超过 `MAX_VOICES`，控制台与 `window.__errors` 中没有 `InvalidStateError`。
- 浏览器断言（确实发声）：手势解锁后触发拾取音，100ms 内 `window.__audioStats.started` 至少加 1；挂在 `master` 上的 AnalyserNode 在声音期间 RMS 高于静音基线的阈值，声音结束后 `ended` 增加且 RMS 回落到阈值下；静音时计数仍增加而 RMS 接近 0，不能把“调用过 play”当成播放证据。
- 浏览器断言（淡入淡出与 ducking）：所有合成音由同一包络生成且 `fadePoints` 满足 5ms；触发里程碑后 `music.gain.value` 低于 `MUSIC_LEVEL`，约 0.1–0.3s 内复归到 `MUSIC_LEVEL`（用 `setTargetAtTime` 的时间常数核对）；采样输出没有明显削波或起止爆音。
- 浏览器断言：暂停后无持续 1 秒以上的环境声或音乐声（静音/挂起），恢复按钮点击后声音恢复；`ctx.state` 在暂停期间为 `suspended` 或因静音而无声，不能两者混淆。
- 无音频环境断言：删除或屏蔽 `AudioContext` 后页面仍进入首帧，`window.__ready === true`，播放调用返回 null，不产生未捕获异常。

<!-- slice: sources -->
## 来源

**速查**　MDN 的 Web Audio API、AudioContext 与自动播放指南说明手势要求和音频图；Chrome 的自动播放策略文章解释了桌面与移动端限制。

- [MDN · Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
- [MDN · AudioContext](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext)
- [MDN · Web Audio API best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)
- [MDN · Autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Autoplay_guide)
- [MDN · OscillatorNode](https://developer.mozilla.org/en-US/docs/Web/API/OscillatorNode)
- [MDN · GainNode](https://developer.mozilla.org/en-US/docs/Web/API/GainNode)
- [MDN · AudioParam](https://developer.mozilla.org/en-US/docs/Web/API/AudioParam)
- [Chrome for Developers · Autoplay policy in Chrome](https://developer.chrome.com/blog/autoplay/)
- 相关参考与速查：`design/08_audio#pitfalls`、`design/08_audio#budget`、`design/00_pipeline#constraints`
- 相关视觉与完成度参考：[占位素材与占位音](../visual-craft/placeholder-art-audio.md)、[反馈手感](../visual-craft/game-feel-feedback.md)
