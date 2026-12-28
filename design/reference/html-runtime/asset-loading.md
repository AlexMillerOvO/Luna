# 资源加载与就绪

**主题**　html-runtime
**领域**　level
**关键词**　资源加载 asset loading Promise.all Promise.allSettled 预加载 解码 超时 progress __ready __errors __fatal 离线 就绪

> 用可观测的加载阶段装载资源；任何失败都要写入 __errors 或 __fatal，全部必需资源就绪后才把 __ready 置真。

<!-- slice: when -->
## 何时读我

**速查**　首帧前要异步加载图片、音频、JSON 或字体，或验收要靠 `__ready` 判断就绪时，读这篇。

- 原型启动时先加载贴图、精灵、音频、关卡数据或字体，加载完成才能开始更新与渲染。
- 需要显示加载进度，某个资源失败时给出可读的错误，而不是白屏。
- 无头浏览器验收等待 `__ready`，并检查 `__errors`、`__fatal` 来判断是否启动成功。

**不适用**：所有资产都由代码现场生成的页面（仍要在首帧后置 `__ready`，但不需要加载器）；需要边下边播的长视频或流式场景；依赖 CDN 且网络不可控的交付物。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　先声明加载清单（名字、是否必需、加载函数）与超时，再准备各类型解码器、进度回调，以及首帧前初始化的错误通道。

- 清单：每项包含 `name`、`required`、`load()`；`load()` 返回已解码的资源（Image、ImageBitmap、AudioBuffer、JSON 对象、字体已就绪的标记），而不是只返回 URL。
- 解码器：图片用 `new Image()` 加 `img.decode()` 或 `createImageBitmap`；音频用 `fetch` 加 `decodeAudioData`；JSON 用模块导入或 `fetch`；字体用 `document.fonts.ready` 或 `document.fonts.load`。
- 超时：每项超时（例如 8 秒）与整体等待超时；`fetch` 可配合 `AbortController`，所有计时器都要在成功或失败后清理。
- 全局信号：在任何 `await` 之前设置 `window.__ready = false`、`window.__errors = []`、`window.__fatal = null`、`window.__stats = {}`；并尽早挂 `error` 与 `unhandledrejection` 监听。
- 分类策略：必需资源失败进入 `__fatal`，`__ready` 保持 false；可选资源失败写入 `__errors` 后可继续；每项失败都要有名字与原因。
- 离线约束：单文件下改用内联 data URL、模块化 JSON 或程序化生成，不依赖运行时 `fetch` 本地文件（参见 `design/reference/html-runtime/single-file-build.md`）。

<!-- slice: steps -->
## 步骤

**速查**　逐项 `load` 并计时与捕获异常；汇总成功与失败结果并写入错误通道；必需资源齐全且首帧渲染后再置 `__ready`。

1. 预先初始化全局信号与错误监听，确保后面任何异步异常都有地方记录：

```js
window.__ready = false;
window.__errors = [];
window.__fatal = null;
window.__stats = {};

window.addEventListener('error', (event) => {
  window.__errors.push({ area: 'window', message: String(event.message || event.error) });
});
window.addEventListener('unhandledrejection', (event) => {
  window.__errors.push({ area: 'promise', message: String(event.reason) });
});
```

2. 为每项资源写加载函数，失败时抛出带资源名的错误；把超时与加载包成独立的 `settle(asset)`，保证任何一项都不会让整个数组一直挂起：

```js
async function settle(asset, timeoutMs = 8000) {
  let timer;
  try {
    const value = await Promise.race([
      Promise.resolve().then(asset.load),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
    return { ...asset, ok: true, value };
  } catch (error) {
    return { ...asset, ok: false, error: String(error?.message || error) };
  } finally {
    clearTimeout(timer);
  }
}
```

3. 并发启动所有加载并汇总。`Promise.all` 遇到第一个 reject 就整体失败，拿不到其余项的错误；需要完整报告时用 `Promise.allSettled`，或者像上面这样把每一项都变成不会 reject 的 `settle` 结果，再用 `Promise.all`：

```js
const settled = await Promise.all(manifest.map((asset) => settle(asset)));
for (const item of settled) {
  if (!item.ok) {
    window.__errors.push({ asset: item.name, required: !!item.required, error: item.error });
  }
}
const missing = settled.filter((item) => item.required && !item.ok);
if (missing.length) {
  window.__fatal = { area: 'assets', missing: missing.map((item) => item.name) };
  showLoadError(missing);
  return; // 不启动主循环，__ready 保持 false
}
```

4. 进度用“已结束项数 / 总项数”计算，失败项也要计入已结束，否则进度会卡住；每项完成或失败后更新进度条与当前资源名，失败时把缺失项列在错误面板里。
5. 必需资源全部就绪后初始化场景，渲染首帧，再在首帧回调里置 `__ready = true`（如果字体参与 HUD 排版，先等 `document.fonts.ready`）：

```js
startGame(settled.filter((item) => item.ok));
requestAnimationFrame(() => {
  window.__ready = true;
});
```

6. 可选资源失败只记录到 `__errors`，不设置 `__fatal`，页面仍要标出“音频不可用”等提示；不要把“可选资源加载失败”当成成功而无记录。
7. 失败验收：准备缺资源、坏图片、永不 resolve 的加载器三种注入方式，断言错误面板与 `__fatal` 在超时内出现；正常路径断言 `__errors.length === 0` 且 `__ready` 只在首帧后变 true。
8. 离线：单文件里图片与音频用内联数据或代码合成，JSON 用模块导入；在 `file://` 下验收，确保网络面板没有任何资源请求。

<!-- slice: example -->
## 最小可运行例子

**速查**　下面给出图片与音频加载、逐项超时、错误汇总和 `__ready` 置位的完整骨架；顶部信号必须在第一次 await 之前设置。

```js
window.__ready = false;
window.__errors = [];
window.__fatal = null;

async function loadImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode(); // 坏图会 reject
  return img;
}

async function loadSound(ctx, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  return ctx.decodeAudioData(bytes);
}

const manifest = [
  { name: 'atlas', required: true, load: () => loadImage(atlasUrl) },
  { name: 'hit', required: true, load: () => loadSound(audioCtx, hitUrl) },
  { name: 'ambient', required: false, load: () => loadSound(audioCtx, ambientUrl) },
];

async function settle(asset, timeoutMs = 8000) {
  let timer;
  try {
    const value = await Promise.race([
      Promise.resolve().then(asset.load),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
    return { ...asset, ok: true, value };
  } catch (error) {
    return { ...asset, ok: false, error: String(error?.message || error) };
  } finally {
    clearTimeout(timer);
  }
}

async function boot() {
  const settled = await Promise.all(manifest.map((asset) => settle(asset)));
  for (const item of settled) {
    if (!item.ok) window.__errors.push({ asset: item.name, required: !!item.required, error: item.error });
  }
  const missing = settled.filter((item) => item.required && !item.ok);
  if (missing.length) {
    window.__fatal = { area: 'assets', missing: missing.map((item) => item.name) };
    showLoadError(missing);
    return;
  }
  startGame(settled.filter((item) => item.ok));
  requestAnimationFrame(() => { window.__ready = true; });
}

boot().catch((error) => {
  window.__fatal = { area: 'boot', message: String(error) };
  window.__errors.push({ area: 'boot', message: String(error) });
});
```

<!-- slice: failures -->
## 常见失败

**速查**　白屏查未捕获的 Promise；`__ready` 早置查是否没等首帧；加载卡住查超时与进度计数；离线失败查是否仍 `fetch` 本地文件。

- **白屏且控制台有 rejected Promise**：`Promise.all` 或 `await load()` 没有捕获失败。修法：逐项 `settle` 或使用 `allSettled`，顶层 `boot().catch` 也要兜底；每个失败写入 `__errors`。
- **一个资源坏了后其余加载结果丢失**：用 `Promise.all` 直接 reject。修法：需要完整报告时用 `allSettled` 或逐项 catch 的结果数组。
- **`__ready` 太早变 true**：在资源加载完或首帧渲染前就置位。修法：必需资源全部成功后启动，渲染首帧的 `requestAnimationFrame` 里再置 true；字体参与排版时等字体就绪。
- **加载永远不结束、进度停在 90%**：某资源既没成功也没失败，或失败项没计入进度。修法：每项都有超时，成功与失败都推进“已结束”计数。
- **失败后页面仍卡在加载界面**：只写了 `__errors`，没有错误界面或 `__fatal`。修法：必需资源缺失时设置 `__fatal`、保持 `__ready=false`、显示缺失项与重试/刷新入口。
- **坏图/坏音频直接抛到全页**：`img.decode()` 与 `decodeAudioData` 都会 reject。修法：把解码放在资源加载函数内部并捕获，定位到具体资源名。
- **可选资源把整局拦住**：把背景音乐等非必需资源标成必需。修法：清单里明确 `required` 标志，可选失败只记录。
- **单文件 `file://` 打开时资源全部失败**：运行时 `fetch('./audio/step.wav')` 或引用 `public/` 下的文件。修法：改成内联 data URL、模块导入或程序化生成，按 `file://` 验收。
- **无头环境截图一直等不到 `__ready`**：资源 URL 404、字体未完成或验收超时太短。修法：看 `__errors`/`__fatal` 定位，给验收等待设明确上限并把失败项打印出来。

<!-- slice: acceptance -->
## 验收

**速查**　超时与 `allSettled` 断言退出 0；正常路径 `__ready` 为 true 且无错误；必需失败看 `__fatal`，可选失败仍就绪。

```sh
node --input-type=module -e '
import assert from "node:assert/strict";
const withTimeout = (promise, ms) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), ms); }),
  ]).finally(() => clearTimeout(timer));
};
await assert.rejects(withTimeout(new Promise(() => {}), 20), /timeout/);
const results = await Promise.allSettled([
  Promise.resolve("img"),
  Promise.reject(new Error("audio")),
  Promise.resolve("json"),
]);
assert.equal(results.filter((item) => item.status === "rejected").length, 1);
assert.equal(results[0].value, "img");
console.log("ok timeout and allSettled");
'
node examples/reference/runtime/fixed-step-loop.mjs
```

- 两条命令退出码均为 0，输出分别包含 `ok timeout and allSettled` 与固定步样例的核对行。
- 浏览器正常路径：首帧前 `window.__ready === false`，首帧渲染后变为 `true`；`window.__errors.length === 0`、`window.__fatal === null`；资源就绪前 `update` 不被调用。
- 浏览器必需资源失败路径：阻止或移除一个必需资源后刷新，`window.__ready === false`、`window.__fatal.missing` 包含该资源名、`window.__errors.length >= 1`、错误面板可见且无未捕获异常。
- 浏览器可选资源失败路径：只让一个 `required: false` 的资源失败，`window.__ready === true`、`window.__fatal === null`、`window.__errors.length >= 1`。
- 超时路径：把某个加载器换成永不 resolve 的函数，`settle` 必须在 `timeoutMs + 500` 毫秒内返回 `ok:false`，并把该项写入 `__fatal`（必需）或 `__errors`（可选）。
- 离线路径：以 `file://` 打开单文件产物，资源全部来自内联或程序化生成，DevTools 网络面板没有外部请求；首帧后 `__ready === true`。

<!-- slice: sources -->
## 来源

**速查**　MDN 的 Promise、图片 decode 与 decodeAudioData 文档覆盖加载与解码；本仓库速查给出就绪信号与离线约束。

- [MDN · Promise.all()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/all)
- [MDN · Promise.allSettled()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/allSettled)
- [MDN · HTMLImageElement.decode()](https://developer.mozilla.org/en-US/docs/Web/API/HTMLImageElement/decode)
- [MDN · BaseAudioContext.decodeAudioData()](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData)
- [MDN · Document: fonts property](https://developer.mozilla.org/en-US/docs/Web/API/Document/fonts)
- 相关参考与速查：`design/reference/html-runtime/single-file-build.md`、`design/12_subsystems#acceptance`、`design/00_pipeline#constraints`
