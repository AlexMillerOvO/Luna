# 响应式画布与可读性

**主题**　html-runtime
**领域**　gameplay
**关键词**　响应式 responsive 画布 canvas devicePixelRatio DPR resize 缩放 可读性 HUD 最小点击区 横竖屏 截图 mobile

> 分开 CSS 尺寸与绘制缓冲尺寸，按 devicePixelRatio 设置缓冲区，并用 4–5 档字号/间距体系、对比度与安全边距让 HUD 在深浅背景上都清晰可点。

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
- 字号与间距体系：全页只用 4–5 档字号（例如 12/14/16/20/28px）和一套间距档（4/8/12/16/24/32px），不要给每个组件临时写 px；正文与 HUD 以 14–16px 为起点。
- 对比度：正文与背景至少 4.5:1；大字（约 24px 常规或 18.66px 粗体）至少 3:1；按钮边框、图标、焦点环等非文本控件至少 3:1（WCAG 1.4.11）。同一组颜色 token 必须在深色与浅色背景上分别计算，半透明文本不能只按设计稿透明度估算。
- 安全边距：HUD 内容距视口边缘至少 12px，并用 `env(safe-area-inset-*)` 叠加刘海、圆角与底部手势区；主按钮不能贴在安全区外或被地址栏遮住。
- 点击区：主要操作目标 44×44 CSS 像素（WCAG 2.5.5 增强级目标），任何可点击目标不低于 24×24 CSS 像素（WCAG 2.5.8 最低要求）；相邻目标之间留出间距，避免误触。
- 截图条件：固定视口、固定 `deviceScaleFactor`、固定种子与机位，字体加载完成、动画停在确定帧。

<!-- slice: steps -->
## 步骤

**速查**　CSS 定尺寸，按有效 DPR 设缓冲；尺寸变化才改 `canvas.width/height`；HUD 用 4–5 档字号/间距 token、对比度与安全区；截图锁定环境。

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
5. HUD 用 DOM 覆层并建立 token：字号只用 4–5 档、间距只用 4/8/12/16/24/32 档，正文 4.5:1、大字 3:1；按钮 `min-width/min-height` 至少 44px，文字对比度不靠 `opacity` 压低。横屏优先的桌面原型可在竖屏显示旋转提示，或让 HUD 换行而不是整体缩小。

```css
:root {
  --fs-sm: 14px; --fs-md: 16px; --fs-lg: 20px; --fs-xl: 28px;
  --sp-1: 4px; --sp-2: 8px; --sp-3: 12px; --sp-4: 16px; --sp-6: 24px; --sp-8: 32px;
  --ink: #f5f7fa; --ink-muted: #c7ccd3; --bg: #14161a;
  --tap: 44px;
}
.hud {
  font: var(--fs-md)/1.4 system-ui, sans-serif;
  color: var(--ink);
  background: var(--bg);
  padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right))
    max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
}
.hud .label { font-size: var(--fs-sm); color: var(--ink-muted); }
.hud button { min-width: var(--tap); min-height: var(--tap); font-size: var(--fs-md); }
```

   深色与浅色主题各写一套 token，并分别核对正文 4.5:1、大字 3:1 与控件 3:1；正文不要写成 `rgba(...,0.5)` 这种依赖背景的灰。
6. 移动端浏览器地址栏会改变可视高度：容器用 `100dvh` 并考虑 `env(safe-area-inset-*)`；在 `visualViewport` 变化时重新测量，避免 HUD 被底部栏挡住。
7. 截图稳定性：固定视口与设备像素比，固定机位、种子与确定性时间步，等待字体与 `__ready`；关闭或冻结 CSS 动画、隐藏鼠标指针，再比较两次截图字节或哈希（参见 `design/12_subsystems#showcase`）。
8. 像素画变体：先以低分辨率绘制，再用整数倍 CSS 放大并设置 `image-rendering: pixelated`；不要把 DPR 连续乘进内部绘制分辨率，否则像素会落在半像素上。
9. 截图前按 UI 审查清单逐项过一遍，再谈像素细节：

   - 层级：最重要信息 1 秒内可找到，同屏主操作唯一。
   - 可读：正文 4.5:1、大字 3:1，深色与浅色背景各自达标，最小字号不被画布缩放穿透。
   - 对齐：只用 4/8/12/16/24/32 间距档，同类元素对齐。
   - 缺陷：没有裁切、溢出、重叠遮挡、模糊或未加载占位。
   - 方向：视觉与交互方向一致（例如主按钮位置、流程顺序）。
   - 行为：hover/focus/pressed/disabled 有可辨反馈，点击区 ≥44px（最低 24px）。
   - 颜色：配色角色明确，不用颜色作为唯一状态提示。

<!-- slice: example -->
## 最小可运行例子

**速查**　`resizeCanvas` 与重排监听构成最小实现，HUD 用 token 覆层；指针换算见 `examples/reference/runtime/input-state.mjs`。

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

最小 HUD token（深色主题；浅色主题换一套 `--ink/--bg` 并重新核对对比度）：

```css
.hud { font-size: var(--fs-md); color: var(--ink); background: var(--bg); }
.hud .label { font-size: var(--fs-sm); color: var(--ink-muted); }
.hud button { min-width: 44px; min-height: 44px; }
```

指针落点的比例换算可直接使用仓库样例 `examples/reference/runtime/input-state.mjs` 的 `clientToCanvas(clientX, clientY, rect, canvas.width, canvas.height)`。运行它核对坐标换算：

```sh
node examples/reference/runtime/input-state.mjs
```

退出码应为 0，输出包含 `ok pointer mapping`：CSS 尺寸 800x600、缓冲 1600x1200 时，画布中心的客户端坐标映射到缓冲中心 (800, 600)。

<!-- slice: failures -->
## 常见失败

**速查**　发糊查缓冲是否乘了 DPR，拉伸查是否同时改 CSS 与缓冲，点偏查边框与变换，小屏点不中查点击区，看不清查对比度与深浅背景，截图抖动查环境与随机源。

- **高分屏上发糊**：`canvas.width/height` 还是 CSS 像素，或只设了 `ctx.scale(dpr, dpr)` 却没扩大缓冲。修法：缓冲尺寸 = CSS 尺寸乘有效 DPR，并统一绘制坐标变换。
- **页面缩放后仍然模糊，或清晰度跳变**：只在启动时读了一次 DPR。修法：缩放、换显示器、横竖屏变化时重新测量并触发 resize。
- **画面被拉伸、比例不对**：CSS 宽高和缓冲宽高各用一套比例。修法：选一套比例策略（随容器或固定逻辑分辨率加留边），绘制与指针换算共用。
- **点击位置偏移**：忽略了 CSS 边框、内边距、留边偏移或滚动。修法：用 `getBoundingClientRect()` 的比例，减掉边框与留边；每次事件重新测量或用本帧的缓存。
- **HUD 在 4K 屏上极小、在手机上点不中**：按绘制缓冲像素写死字号，或按钮只有十几像素。修法：用 DOM 覆层与 CSS 的 `clamp()`，字号下限 14 到 16 CSS 像素，点击区至少 44×44 CSS 像素（WCAG 最低 24×24）。
- **深色主题清楚、浅色主题看不清**：只测了一套背景，或文本用 `opacity`、半透明色压灰。修法：深浅两套 token 分别算对比度，正文 ≥4.5:1、大字与控件 ≥3:1，半透明叠层要按实际合成后的颜色取色。
- **字号十几档、间距随手写**：每个组件一个 px 值，层级混乱。修法：收敛到 4–5 档字号和 4/8/12/16/24/32 间距档，新样式从 token 取，不新增档位。
- **小屏上 24px 按钮勉强合规但总点错**：只守最低线。修法：主要操作 44×44，至少不低于 24×24，相邻按钮留间距，并在窄视口复测。
- **刘海屏或底部手势区挡住 HUD**：只加固定 padding，没加 `env(safe-area-inset-*)`。修法：四边安全区加至少 12px 兜底，横竖屏都测。
- **对比度只在设计稿里达标**：文字叠在画布或半透明面板上，实际合成后变低。修法：从最终渲染结果取前景/背景色按相对亮度公式计算，分别记录深浅背景结果。
- **每帧改 `canvas.width/height` 导致闪烁或掉帧**：没比较尺寸就赋值。修法：只在尺寸变化时写入，把 resize 合并到下一帧；尺寸变化后重设绘制变换。
- **`ResizeObserver` 报循环超限**：在回调里同步改布局。修法：回调里只记标记，下一帧再测量与更新。
- **截图两次不一致**：DPR、视口、字体、动画时间或随机源有一个没固定。修法：固定视口与设备像素比、锁定种子、等待字体与 `__ready`、冻结动画。
- **竖屏时 HUD 被裁切或压在地址栏下**：固定高度与安全区没处理。修法：用 `100dvh`、安全区内边距，必要时显示旋转提示。

<!-- slice: acceptance -->
## 验收

**速查**　缓冲尺寸断言退出 0；浏览器里 DPR 2 的缓冲等于 CSS 两倍且无错误，HUD 用 4–5 档字号/间距，深浅背景对比度、安全边距与点击区达标，两次截图一致。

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
- 浏览器验收（体系与对比度）：统计 HUD 实际使用的字号不超过 5 档、间距值都来自 4/8/12/16/24/32 档；按 WCAG 相对亮度公式计算，深色与浅色背景上正文对比度均 ≥4.5:1、大字均 ≥3:1、控件边框/焦点环 ≥3:1，并把两套结果写入报告。
- 浏览器验收（安全边距与点击区）：四边 HUD 内容距视口至少 12px（含 `env(safe-area-inset-*)`）；主要操作目标 ≥44×44 CSS 像素，任何可点击目标 ≥24×24，元素在视口内不被裁切。
- UI 审查清单：对深、浅两套背景各留一张截图，按层级/可读/对齐/缺陷/方向/行为/颜色逐项判 PASS 或列出未通过项；颜色不能是状态的唯一信号。
- 固定视口、DPR、种子与时间步后，连续两次截图（`npm run verify -- --show=<name> --shot=docs/shots/<name>.png`）的字节或哈希相同；不同才会说明有未固定的环境或随机源。
- 竖屏窄视口下，HUD 不被裁切、不溢出视口；主按钮仍在视口内且不小于 44×44 CSS 像素。

<!-- slice: sources -->
## 来源

**速查**　MDN 的 devicePixelRatio、ResizeObserver 与 Canvas API 文档覆盖尺寸与绘制；HUD 与截图要求见本仓库速查。

- [MDN · Window.devicePixelRatio](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)
- [MDN · ResizeObserver](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver)
- [MDN · Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)
- [MDN · Window: resize event](https://developer.mozilla.org/en-US/docs/Web/API/Window/resize_event)
- [W3C · WCAG 2.2 · Contrast (Minimum) 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- [W3C · WCAG 2.2 · Non-text Contrast 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- [W3C · WCAG 2.2 · Target Size (Minimum) 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [W3C · WCAG 2.2 · Target Size (Enhanced) 2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)
- 本仓库可运行样例（指针换算）：`examples/reference/runtime/input-state.mjs`
- 相关参考与速查：`design/10_ui#overview`、`design/12_subsystems#showcase`、`design/12_subsystems#acceptance`
- 相关视觉与完成度参考：[UI 视觉系统](../visual-craft/ui-visual-system.md)、[美术基调与调色板](../visual-craft/art-bible-palette.md)
