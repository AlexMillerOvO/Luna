# 响应式画布与可读性

**主题**　html-runtime
**领域**　gameplay
**关键词**　响应式 responsive 画布 canvas devicePixelRatio DPR resize 缩放 可读性 HUD 最小点击区 横竖屏 截图 mobile

> 分开 CSS 尺寸与绘制缓冲尺寸，按 devicePixelRatio 设置缓冲区，并让 HUD 字体和点击区保持在可读可点的下限之上。

<!-- slice: when -->
## 何时读我

**速查**　画布要随窗口或容器变化、在高 DPI 屏上保持清晰、HUD 要在小屏可读、点击区不能太小时读这篇。

- 原型要适配不同窗口尺寸、浏览器缩放、移动端横竖屏或高分屏。
- 画布看起来发糊、拉伸变形，或者点击位置总是偏一点。
- HUD 文字在 4K 屏上小得看不清，暂停菜单按钮在小屏上点不中。
- 固定机位截图需要跨次运行保持稳定。

**不适用**：纯 DOM 布局的页面不需要画布适配；固定低分辨率像素画原型通常采用整数倍放大与最近邻采样，而不是按 DPR 连续缩放，需要单独定策略。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备画布与其容器的 CSS 尺寸、当前 DPR、重排监听（ResizeObserver）、逻辑坐标系与比例策略，以及 HUD 的最小字号和点击区标准。

- 画布容器：用 CSS 决定宽高（如占满容器或保持 16:9）；画布的 `width`/`height` 属性只表示绘制缓冲尺寸。
- 测量输入：`canvas.getBoundingClientRect()` 给出 CSS 像素尺寸，`window.devicePixelRatio` 给出设备像素比例；容器变化由 `ResizeObserver` 或 `resize` 事件触发。
- DPR 上限：移动设备常见 3 倍屏，可按性能预算把有效 DPR 限制在 2；画布绘制缓冲约为 CSS 尺寸乘有效 DPR。
- 比例策略：让逻辑坐标系随容器变化，或用固定逻辑分辨率加等比缩放（contain/cover 与留边）；无论哪种，指针坐标都要走同一套反变换。
- 可读性标准：正文与 HUD 文字尽量不小于 14 到 16 CSS 像素；点击区至少 44×44 CSS 像素（最低不低于 WCAG 2.5.8 的 24×24 CSS 像素）；文字与背景对比度达到 4.5:1。HUD 优先用 DOM 覆层承载（参见 `design/10_ui#overview`）。
- 截图条件：固定视口、固定 `deviceScaleFactor`、固定种子与机位，字体加载完成、动画停在确定帧。

<!-- slice: steps -->
## 步骤

**速查**　CSS 定尺寸，按有效 DPR 设缓冲；尺寸变化才改 `canvas.width/height`；监听容器变化；HUD 字号与点击区设下限；截图锁定环境。

1. 用 CSS 定尺寸：画布 `display: block; width: 100%; height: 100%`，容器占满视口或指定比例；给画布设 `touch-action: none`。避免给画布加边框和内边距，否则指针换算要额外扣。
2. 实现尺寸同步函数，只在缓冲尺寸真的变化时写入：

```js
function resizeCanvas(canvas, maxDpr = 2) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), maxDpr);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return { width, height, dpr, cssWidth: rect.width, cssHeight: rect.height };
}
```

3. 监听变化并合并到下一帧：用 `ResizeObserver` 观察画布或它的容器；在 `resize` 与横竖屏切换时也调用同一个入口。改变 `canvas.width/height` 会清空画面并重置上下文状态，所以不要每帧赋值，并在尺寸变化后重新设置绘制变换：

```js
let pending = false;
function requestResize() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    renderer.setViewport(resizeCanvas(canvas));
  });
}
new ResizeObserver(requestResize).observe(canvas);
window.addEventListener('resize', requestResize);
```

4. 明确绘制坐标系。固定逻辑分辨率加等比缩放时，先清空整个缓冲，再设置缩放与留边偏移：

```js
ctx.setTransform(1, 0, 0, 1, 0, 0);
ctx.clearRect(0, 0, canvas.width, canvas.height);
const scale = Math.min(canvas.width / 1600, canvas.height / 900);
const offsetX = (canvas.width - 1600 * scale) / 2;
const offsetY = (canvas.height - 900 * scale) / 2;
ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
```

指针坐标要与这套变换一致；只按 CSS 与缓冲比例换算得到缓冲坐标，再交给相机的视口映射，不要混用逻辑坐标与缓冲坐标。
5. HUD 用 DOM 覆层并写下限：`font-size: clamp(16px, calc(1.4vmin + 10px), 28px)`，菜单按钮设 `min-width: 44px; min-height: 44px`，文字对比度至少 4.5:1。横屏优先的桌面原型可在竖屏显示旋转提示，或让 HUD 换行而不是整体缩小。
6. 移动端浏览器地址栏会改变可视高度：容器用 `100dvh` 并考虑 `env(safe-area-inset-*)`；在 `visualViewport` 变化时重新测量，避免 HUD 被底部栏挡住。
7. 截图稳定性：固定视口与设备像素比，固定机位、种子与确定性时间步，等待字体与 `__ready`；关闭或冻结 CSS 动画、隐藏鼠标指针，再比较两次截图字节或哈希（参见 `design/12_subsystems#showcase`）。
8. 像素画变体：先以低分辨率绘制，再用整数倍 CSS 放大并设置 `image-rendering: pixelated`；不要把 DPR 连续乘进内部绘制分辨率，否则像素会落在半像素上。

<!-- slice: example -->
## 最小可运行例子

**速查**　`resizeCanvas` 与重排监听构成最小实现；指针换算见 `examples/reference/runtime/input-state.mjs`。

```html
<div id="stage" style="width: 100vw; height: 100dvh">
  <canvas id="game" style="display: block; width: 100%; height: 100%; touch-action: none"></canvas>
</div>
<script type="module">
  const canvas = document.querySelector('#game');
  // 复制上面 steps 中的 resizeCanvas 与 requestResize
  new ResizeObserver(requestResize).observe(canvas);
  window.addEventListener('resize', requestResize);
  requestResize();
</script>
```

指针落点的比例换算可直接使用仓库样例 `examples/reference/runtime/input-state.mjs` 的 `clientToCanvas(clientX, clientY, rect, canvas.width, canvas.height)`。运行它核对坐标换算：

```sh
node examples/reference/runtime/input-state.mjs
```

退出码应为 0，输出包含 `ok pointer mapping`：CSS 尺寸 800x600、缓冲 1600x1200 时，画布中心的客户端坐标映射到缓冲中心 (800, 600)。

<!-- slice: failures -->
## 常见失败

**速查**　发糊查缓冲是否乘了 DPR，拉伸查是否同时改了 CSS 与缓冲，点偏查边框与变换，小屏点不中查点击区与字号，截图抖动查环境与随机源。

- **高分屏上发糊**：`canvas.width/height` 还是 CSS 像素，或只设了 `ctx.scale(dpr, dpr)` 却没扩大缓冲。修法：缓冲尺寸 = CSS 尺寸乘有效 DPR，并统一绘制坐标变换。
- **页面缩放后仍然模糊，或清晰度跳变**：只在启动时读了一次 DPR。修法：缩放、换显示器、横竖屏变化时重新测量并触发 resize。
- **画面被拉伸、比例不对**：CSS 宽高和缓冲宽高各用一套比例。修法：选一套比例策略（随容器或固定逻辑分辨率加留边），绘制与指针换算共用。
- **点击位置偏移**：忽略了 CSS 边框、内边距、留边偏移或滚动。修法：用 `getBoundingClientRect()` 的比例，减掉边框与留边；每次事件重新测量或用本帧的缓存。
- **HUD 在 4K 屏上极小、在手机上点不中**：按绘制缓冲像素写死字号，或按钮只有十几像素。修法：用 DOM 覆层与 CSS 的 `clamp()`，字号下限 14 到 16 CSS 像素，点击区至少 44×44 CSS 像素（WCAG 最低 24×24）。
- **每帧改 `canvas.width/height` 导致闪烁或掉帧**：没比较尺寸就赋值。修法：只在尺寸变化时写入，把 resize 合并到下一帧；尺寸变化后重设绘制变换。
- **`ResizeObserver` 报循环超限**：在回调里同步改布局。修法：回调里只记标记，下一帧再测量与更新。
- **截图两次不一致**：DPR、视口、字体、动画时间或随机源有一个没固定。修法：固定视口与设备像素比、锁定种子、等待字体与 `__ready`、冻结动画。
- **竖屏时 HUD 被裁切或压在地址栏下**：固定高度与安全区没处理。修法：用 `100dvh`、安全区内边距，必要时显示旋转提示。

<!-- slice: acceptance -->
## 验收

**速查**　缓冲尺寸断言退出 0；浏览器里 DPR 2 的缓冲等于 CSS 两倍且无错误，DPR 3 被上限截到 2，HUD 字号与点击区达到下限，两次截图一致。

```sh
node --input-type=module -e '
import assert from "node:assert/strict";
const bufferSize = (cssW, cssH, dpr, cap = 2) => {
  const scale = Math.min(Math.max(dpr || 1, 1), cap);
  return { width: Math.max(1, Math.round(cssW * scale)), height: Math.max(1, Math.round(cssH * scale)), dpr: scale };
};
assert.deepEqual(bufferSize(800, 600, 2), { width: 1600, height: 1200, dpr: 2 });
assert.deepEqual(bufferSize(800, 600, 3), { width: 1600, height: 1200, dpr: 2 });
assert.deepEqual(bufferSize(0, 0, 2), { width: 1, height: 1, dpr: 2 });
console.log("ok buffer sizing");
'
node examples/reference/runtime/input-state.mjs
```

- 两条命令退出码均为 0，输出分别包含 `ok buffer sizing` 与 `ok pointer mapping`。
- 浏览器验收（视口 1280x720、DPR 1、画布占满视口）：`canvas.width === 1280`、`canvas.height === 720`；把 DPR 切到 2 后为 2560x1440；DPR 3 且上限 2 时仍为 2560x1440。
- 浏览器验收：把视口改成 800x600，画布缓冲与 CSS 尺寸乘有效 DPR 的误差不超过 1 像素；无 `__errors`，画面没有拉伸。
- 浏览器验收：HUD 正文计算字号不小于 14 CSS 像素，主要按钮的布局宽高各不小于 44 像素（最低不低于 24）；画布中心点击命中中心，缩放或滚动后再次点击仍命中。
- 固定视口、DPR、种子与时间步后，连续两次截图（`npm run verify -- --show=<name> --shot=docs/shots/<name>.png`）的字节或哈希相同；不同才会说明有未固定的环境或随机源。
- 竖屏窄视口下，HUD 不被裁切、不溢出视口；主按钮仍在视口内且不小于 44×44 CSS 像素。

<!-- slice: sources -->
## 来源

**速查**　MDN 的 devicePixelRatio、ResizeObserver 与 Canvas API 文档覆盖尺寸与绘制；HUD 与截图要求见本仓库速查。

- [MDN · Window.devicePixelRatio](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)
- [MDN · ResizeObserver](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver)
- [MDN · Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)
- [MDN · Window: resize event](https://developer.mozilla.org/en-US/docs/Web/API/Window/resize_event)
- 本仓库可运行样例（指针换算）：`examples/reference/runtime/input-state.mjs`
- 相关参考与速查：`design/10_ui#overview`、`design/12_subsystems#showcase`、`design/12_subsystems#acceptance`
