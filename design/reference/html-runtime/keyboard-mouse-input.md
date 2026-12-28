# 键盘与鼠标输入

**主题**　html-runtime
**领域**　gameplay
**关键词**　键盘 鼠标 keyboard mouse input keydown keyup 边沿检测 失焦 坐标换算 canvas pointer 输入采样

> 把浏览器事件收成一份按帧冻结的输入快照：按住、单帧边沿与鼠标位置互不混淆，固定步逻辑只读快照。

<!-- slice: when -->
## 何时读我

**速查**　角色要按住移动、单次触发开火或交互、鼠标指向画布目标时，先建一份带单帧边沿的输入状态。

- 原型用 WASD 或方向键移动、空格或鼠标开火、E 交互，需要区分“按住”和“刚按下”。
- 点击位置要换算到缩放、居中或高 DPR 的画布坐标。
- 切窗口后发现角色一直移动、按一下触发多次、鼠标点偏，需要统一修输入层。

**不适用**：文本框、输入法组合输入或依赖原生键盘导航的控件，应使用浏览器控件和表单事件；纯触屏项目可以直接用 Pointer Events，不必先包一层键盘状态。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备按键到动作的映射、画布的 `getBoundingClientRect()`、固定步循环，以及失焦与可见性事件的清理入口。

- 动作映射：用物理键 `KeyboardEvent.code`（如 `KeyW`、`ArrowUp`）映射动作，不要用随键盘布局变化的 `event.key`。
- 状态容器：按住的集合 `down`、本帧刚按下的 `pressed`、本帧刚松开的 `released`；鼠标位置、按键与移动量。
- 坐标约定：输入层输出绘制缓冲坐标（或归一化坐标），由渲染层换算到世界坐标；明确原点在左上角还是中心。
- 调用节律：每个 `requestAnimationFrame` 采样一次不可变快照，固定步循环内复用同一份；所有固定步结束后清边沿。
- 清理入口：`blur`、`visibilitychange` 变为隐藏、进入暂停时调用 `clear()`，避免漏掉 keyup 造成卡键。
- 默认行为白名单：只拦截已绑定的游戏键，且焦点不在输入框、文本域、下拉框或 `contenteditable`。

<!-- slice: steps -->
## 步骤

**速查**　事件只更新状态集合，每帧取一次不可变快照，固定步消费快照，帧末清边沿，失焦清全部。

1. 建三组键集合与鼠标状态，核心 API 与断言见 `examples/reference/runtime/input-state.mjs` 的 `createInputState()`。
2. 在 `window` 上绑键盘事件：命中绑定表且焦点不在可编辑元素时才 `preventDefault()`；重复的 `keydown` 不能产生新的 `pressed`。

```js
const bound = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE']);
window.addEventListener('keydown', (event) => {
  if (!bound.has(event.code) || isTyping(event.target)) return;
  event.preventDefault();
  input.keyDown(event.code); // 内部按 down 集合去重，忽略自动重复
});
window.addEventListener('keyup', (event) => {
  if (!bound.has(event.code)) return;
  event.preventDefault();
  input.keyUp(event.code);
});
window.addEventListener('blur', () => input.clear());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) input.clear();
});
```

3. 鼠标事件换算坐标：用元素当前的 `getBoundingClientRect()` 与绘制缓冲尺寸求比例，不直接用 `clientX/clientY`。

```js
const rect = canvas.getBoundingClientRect();
const pos = clientToCanvas(event.clientX, event.clientY, rect, canvas.width, canvas.height);
input.pointerDown(pos.x, pos.y);
```

4. 在每帧开头取快照，固定步循环复用同一份；帧末清边沿：

```js
function animate(now) {
  const frame = input.snapshot();
  while (acc >= FIXED) {
    step(FIXED, frame); // 所有固定步读同一份输入
    acc -= FIXED;
  }
  render(acc / FIXED);
  input.endFrame(); // 清 pressed/released，保留 down
  requestAnimationFrame(animate);
}
```

5. 把“按住”和“按下一次”分开用：移动与持续开火读 `frame.down`；跳跃、切枪、交互读 `frame.pressed`。冷却、射速由固定步逻辑用模拟时间控制，不要在 `keydown` 回调里直接改游戏状态。
6. 鼠标指针锁模式改用相对位移 `movementX/movementY`，只在自己的暂停状态为 `playing` 时累加，暂停时清零；详见 `design/reference/html-runtime/pointer-lock-pause.md`。

<!-- slice: example -->
## 最小可运行例子

**速查**　完整实现与断言在 `examples/reference/runtime/input-state.mjs`；键盘边沿、快照冻结、失焦清理和坐标换算都能直接运行。

样例导出 `createInputState()` 与 `clientToCanvas(clientX, clientY, rect, bufferWidth, bufferHeight)`。核心用法：

```js
const input = createInputState();

input.keyDown('KeyW');   // 首次按下：pressed 增加 KeyW
input.keyDown('KeyW');   // 自动重复：返回 false，不重复产生边沿
input.wasPressed('KeyW'); // 本帧为 true

const frame = input.snapshot(); // 冻结的一份输入
input.endFrame();               // cleared pressed/released，down 仍在
input.clear();                  // 失焦时清空全部状态
```

运行核对：

```sh
node examples/reference/runtime/input-state.mjs
```

退出码应为 0，并依次输出 `ok key edges`、`ok frame snapshot frozen`、`ok blur clears state`、`ok pointer mapping`。

<!-- slice: failures -->
## 常见失败

**速查**　卡键查失焦清理，连发查自动重复与边沿清理，点偏查坐标比例，一次按键触发多次查是否在事件回调里直接改状态。

- **切窗口后角色一直走**：漏掉 keyup，按键留在 `down`。修法：`blur`、`visibilitychange`、暂停时调用 `clear()`，并在恢复时要求重新按。
- **按一下扣多发子弹**：在固定步里直接读 `keydown` 或没清 `pressed`。修法：边沿只在本帧有效，`endFrame()` 清掉；射速交给逻辑冷却。
- **按住空格导致页面滚动或有声按钮被触发**：没有 `preventDefault()`，或拦截范围过宽。修法：只拦截绑定且非文本输入的按键，并在 keydown 拦截（含重复事件）。
- **鼠标点击位置偏移**：直接把 CSS 像素当画布像素，忽略 CSS 缩放、DPR 或边框。修法：用 `getBoundingClientRect()` 的比例换算到 `canvas.width/height`；避免给画布加边框，或在换算时扣除。
- **不同键盘上 WASD 失效**：用了 `event.key`，在非 QWERTY 布局上不是同一个字符。修法：用 `event.code` 绑定物理键，把显示文本单独维护。
- **输入抖动或丢点击**：在 `update` 里反复读 DOM 或事件状态，或一帧内多次清边沿。修法：一帧采样一次，所有固定步共用快照，帧末清边沿。
- **画布滚动或缩放后坐标又偏了**：缓存的 `rect` 过期。修法：每次指针事件重新测量，或在 `resize`、滚动、布局变化后重算。

<!-- slice: acceptance -->
## 验收

**速查**　运行 input-state 样例退出 0；浏览器里验证失焦不卡键、一次按下只触发一次、缩放与高 DPR 下点击落点准确。

```sh
node examples/reference/runtime/input-state.mjs
```

- 命令退出码 0，输出包含 `ok key edges`、`ok frame snapshot frozen`、`ok blur clears state`、`ok pointer mapping`。
- 样例断言：重复 `keyDown('KeyW')` 返回 false；`wasPressed` 在 `endFrame()` 后为 false 而 `isDown` 仍为 true；`clear()` 后 `down`、`pressed` 与指针按下状态全空。
- 样例断言：`getBoundingClientRect()` 为 `{left:100, top:50, width:800, height:600}`、缓冲为 1600x1200 时，客户端坐标 (500, 350) 必须映射到 (800, 600)。
- 浏览器手动与自动检查：按住 W 后切换窗口，角色停止且回窗后不自动继续；按住空格只触发一次跳跃；空格不滚动页面；画布 CSS 缩放到一半、DPR 为 2 时，画布中心点击命中中心；`window.__errors.length === 0`。

<!-- slice: sources -->
## 来源

**速查**　MDN 的 KeyboardEvent、MouseEvent 与 getBoundingClientRect 文档给出事件与坐标语义；仓库样例给出可运行实现。

- [MDN · KeyboardEvent](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent)
- [MDN · KeyboardEvent.code](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code)
- [MDN · MouseEvent](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent)
- [MDN · Element.getBoundingClientRect()](https://developer.mozilla.org/en-US/docs/Web/API/Element/getBoundingClientRect)
- 本仓库可运行样例：`examples/reference/runtime/input-state.mjs`
- 相关参考与速查：`design/reference/html-runtime/fixed-step-loop.md`、`design/12_subsystems#input-pause`
