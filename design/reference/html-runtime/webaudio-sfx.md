# WebAudio 音效

**主题**　html-runtime
**领域**　gameplay psychology
**关键词**　WebAudio AudioContext 音效 sfx AudioBuffer GainNode 静音 mute 用户手势 resume 预加载 音频合成

> 在首次用户手势里恢复 AudioContext，预解码短音效，用 GainNode 管理音量与静音；没有音频环境也能运行。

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
- 并发约束：单种音效同时发声上限（如 4 到 8 个），总节点数设预算（参见 `design/08_audio#budget`）。
- 生命周期：暂停、恢复、销毁各自的处理；什么时候 `suspend()`、什么时候只把主增益降到 0，要写清楚。

<!-- slice: steps -->
## 步骤

**速查**　在用户手势里创建并恢复上下文；搭好 master 与分类增益；预解码或合成 buffer；每次播放新建 source，结束后断开；静音改增益，暂停停声。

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

2. 搭音频图：`master = ctx.createGain()` 连到 `destination`，再建 `sfx`、`ambient` 等分类增益接到 `master`。静音用主增益归零并保留用户音量，恢复时写回；不要用 `ctx.close()` 实现静音。

```js
let userVolume = 0.7;
const master = ctx.createGain();
master.gain.value = userVolume;
master.connect(ctx.destination);

const sfx = ctx.createGain();
sfx.gain.value = 1;
sfx.connect(master);

function setMuted(muted) {
  const target = muted ? 0 : userVolume;
  master.gain.setTargetAtTime(target, ctx.currentTime, 0.01);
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

4. 每次播放创建一个新的 `AudioBufferSourceNode`。已经 start 过的 source 不能重用；按音效限制并发，并在 `onended` 里断开节点：

```js
let active = 0;
const MAX_VOICES = 8;

function play(buffer, gainValue = 1) {
  if (!ctx || ctx.state !== 'running' || !buffer || active >= MAX_VOICES) return null;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  gain.gain.value = gainValue;
  source.connect(gain).connect(sfx);
  active += 1;
  source.onended = () => {
    active -= 1;
    gain.disconnect();
  };
  source.start();
  return source;
}
```

5. 暂停游戏时通过同一个暂停状态机调用 `ctx.suspend()`（或把对应增益降到 0），恢复时在用户手势里 `ctx.resume()`。若上下文停在 suspended，界面要提示点击恢复，不能假定程序调用一定能继续发声。
6. 无音频环境降级：`AudioCtor` 不存在时让 `play()` 直接返回 null；解码或播放失败时记入 `window.__errors`（音频是必需资源时才设 `window.__fatal` 并让 `__ready` 保持 false），不要抛出到主循环。
7. 定时调度用 `ctx.currentTime`，不要用游戏的 `dt`；落后时直接跳到当前时间并限制单次补课数量（参见 `design/08_audio#pitfalls`）。

<!-- slice: example -->
## 最小可运行例子

**速查**　最小验证是“手势后 running、静音增益为 0、每次播放新建 source”；增益策略可以用纯函数在 Node 里断言。

先跑浏览器外的纯策略检查：

```js
function effectiveGain(volume, muted) {
  const v = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0;
  return muted ? 0 : v;
}
```

在浏览器里用下面的顺序核对真实音频：

```js
const ctx = await unlockAudio();          // 必须在 click/keydown 等手势里
setMuted(true);                            // master 增益应为 0
setMuted(false);                           // 增益应回到用户音量
const hit = await decodeSound(ctx, hitUrl); // 单文件改用内联数据或合成 buffer
play(hit, 0.8);
```

运行相关的暂停状态样例，确认音频暂停挂点有明确的状态转换：

```sh
node examples/reference/runtime/pause-state.mjs
```

退出码应为 0，输出包含 `ok pause freezes logic, keeps rendering`；音频上下文应在进入 `paused` 时挂起或静音，并在 `playing` 恢复后按手势恢复。

<!-- slice: failures -->
## 常见失败

**速查**　不响先查手势与上下文状态，卡顿查是否每帧建节点或调度补课，暂停有残留声查是否真的停了音频，Node 报错查是否在模块顶层创建 AudioContext。

- **点击后仍没声音**：上下文一直 suspended，或用户手势里没有调用 `resume()`。修法：在手势处理里创建/恢复并检查 Promise；恢复失败给出可见提示。
- **首次播放明显延迟**：到触发时才 `fetch` 并解码。修法：启动阶段预解码短音效，或提前合成 AudioBuffer；解码失败按资源失败处理。
- **快速连点后声音消失或抛 `InvalidStateError`**：重用同一个 `AudioBufferSourceNode`。修法：每次播放新建 source，用并发上限控制数量，`onended` 里断开。
- **静音后无法恢复**：用 `close()` 关掉上下文，或把用户音量覆盖成 0。修法：用 GainNode 归零，单独保存用户设置的音量，恢复时写回。
- **暂停后还有环境音**：只暂停了游戏逻辑。修法：暂停钩子里挂起音频或把主增益降到 0，恢复时走手势恢复流程。
- **切标签页回来卡一下**：用 `currentTime` 的调度循环把落后节拍全部补出来。修法：落后就跳到当前时间，限制单次补课数量。
- **离线单文件没声**：用 `fetch` 加载音频文件触发 `file://` 限制。修法：内联为 base64/data URL，或完全程序化合成。
- **在 Node 里跑测试报 `AudioContext is not defined`**：在模块顶层创建上下文。修法：惰性创建、特性检测、播放与解锁都做空实现降级，纯逻辑用注入后端测试。

<!-- slice: acceptance -->
## 验收

**速查**　纯增益断言退出 0；真实浏览器里手势前 suspended、手势后 running，静音增益为 0，暂停停声，连点不超过并发上限。

```sh
node --input-type=module -e '
import assert from "node:assert/strict";
const effectiveGain = (volume, muted) => (muted ? 0 : Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0)));
assert.equal(effectiveGain(0.8, true), 0);
assert.equal(effectiveGain(0.8, false), 0.8);
assert.equal(effectiveGain(2, false), 1);
assert.equal(effectiveGain(Number.NaN, false), 0);
console.log("ok audio gain policy");
'
node examples/reference/runtime/pause-state.mjs
```

- 两条命令退出码均为 0，输出分别包含 `ok audio gain policy` 与 `ok pause freezes logic, keeps rendering`。
- 浏览器断言：首屏未操作前 `ctx.state === 'suspended'`；首次点击后一个事件循环内 `ctx.state === 'running'`。
- 浏览器断言：静音后 master 增益等于 0，取消静音后回到大于 0 的用户音量；整个过程中 `ctx.state` 仍为 `running`。
- 浏览器断言：每个必需短音效的 `AudioBuffer` 已就绪且 `duration > 0`；连续触发 100 次时并发活跃数不超过 `MAX_VOICES`，控制台与 `window.__errors` 中没有 `InvalidStateError`。
- 浏览器断言：暂停后无持续 1 秒以上的环境声或音乐声（静音/挂起），恢复按钮点击后声音恢复；`ctx.state` 在暂停期间为 `suspended` 或因静音而无声，不能两者混淆。
- 无音频环境断言：删除或屏蔽 `AudioContext` 后页面仍进入首帧，`window.__ready === true`，播放调用返回 null，不产生未捕获异常。

<!-- slice: sources -->
## 来源

**速查**　MDN 的 Web Audio API、AudioContext 与自动播放指南说明手势要求和音频图；Chrome 的自动播放策略文章解释了桌面与移动端限制。

- [MDN · Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
- [MDN · AudioContext](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext)
- [MDN · Web Audio API best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)
- [MDN · Autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Autoplay_guide)
- [Chrome for Developers · Autoplay policy in Chrome](https://developer.chrome.com/blog/autoplay/)
- 相关参考与速查：`design/08_audio#pitfalls`、`design/08_audio#budget`、`design/00_pipeline#constraints`
