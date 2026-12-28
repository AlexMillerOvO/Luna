# 指针锁与失锁暂停

**主题**　html-runtime
**领域**　gameplay
**关键词**　指针锁 pointer lock requestPointerLock pointerlockchange pointerlockerror 失锁 暂停 Esc 鼠标 视角 用户手势

> 用 Pointer Lock 接管鼠标视角，并把任何失锁都转成暂停事件：恢复必须由用户手势重新拿锁，拿锁前不推进逻辑。

<!-- slice: when -->
## 何时读我

**速查**　第一或第三人称原型需要隐藏光标、用相对位移转视角，并且要求失锁时立刻暂停时读这篇。

- 鼠标移动驱动相机朝向，游戏要求光标隐藏、鼠标不能移出画布。
- 玩家按 Esc、切窗口或点击别处失去指针锁，逻辑必须停下，而不是继续掉血或走位。
- 暂停菜单要能点击，恢复要重新拿锁，且不能在失锁回调里自动抢锁。

**不适用**：菜单、卡牌、俯视点击类游戏通常需要可见光标，直接用普通鼠标坐标即可；触屏设备用 Pointer Events 或虚拟摇杆，不涉及 Pointer Lock。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　需要一个可请求锁的元素、一个暂停状态机、一个明确的恢复按钮，以及处理 Promise 与 `pointerlockerror` 的失败路径。

- 目标元素：通常是全屏或主画布 `<canvas>`；放在 iframe 里时，该 frame 需要允许 `pointer-lock`。
- 事件监听在 `document` 上：`pointerlockchange`、`pointerlockerror`；每次读取 `document.pointerLockElement` 判断是否锁在当前元素。
- 暂停状态机：至少区分 `playing`、`paused`、`transition`；浏览器锁状态是外部事实，不能只靠自己的布尔值。
- 用户手势：`requestPointerLock()` 只能在点击、按键等手势处理里调用；部分浏览器返回 Promise，旧式调用可能只触发 `pointerlockerror`，两条失败路径都要接住。
- 进入暂停时主动调用 `document.exitPointerLock()`，否则菜单按钮点不到；恢复时先进入 `transition`，确认拿到锁后才能进入 `playing`。
- 视角输入：读取 `mousemove` 的 `movementX`/`movementY`，只在 `playing` 时消费，并限制单次与单帧的最大位移。

<!-- slice: steps -->
## 步骤

**速查**　恢复点击里请求锁；`pointerlockchange` 把真实锁状态送进状态机；暂停先退锁，拿锁后才回 playing。

1. 准备画布与暂停面板。暂停面板显示时 `pointer-events: auto`，游戏 HUD 设为 `pointer-events: none`（参见 `design/10_ui#menu`）。
2. 把浏览器锁状态接到状态机：

```js
const canvas = document.querySelector('#game');
const machine = createPauseMachine(); // 来自 examples/reference/runtime/pause-state.mjs
const isLocked = () => document.pointerLockElement === canvas;

document.addEventListener('pointerlockchange', () => {
  machine.send(isLocked() ? 'LOCK_ACQUIRED' : 'LOCK_LOST');
});
document.addEventListener('pointerlockerror', () => {
  machine.send('LOCK_ERROR');
});
```

3. 恢复按钮的点击处理里请求锁，不能让定时器或 `pointerlockchange` 自动请求：

```js
resumeButton.addEventListener('click', () => {
  if (!machine.send('REQUEST_RESUME')) return; // 只有 paused 能发起恢复
  const request = canvas.requestPointerLock?.();
  if (request && typeof request.catch === 'function') {
    request.catch(() => machine.send('LOCK_ERROR'));
  }
});
```

4. 主动暂停与 Esc：

```js
function pauseGame() {
  machine.send('REQUEST_PAUSE');
  if (document.pointerLockElement) document.exitPointerLock();
  showPauseMenu();
}
// Esc 退出指针锁由浏览器处理，监听 pointerlockchange 即可；
// 不要试图用 keydown 拦截 Esc，也不要依赖它在锁定时一定送达。
```

5. 游戏循环只在 `playing` 时推进逻辑；`paused` 与 `transition` 仍渲染画面和菜单。恢复不补时间，使用 `examples/reference/runtime/pause-state.mjs` 的 `tick(dt)` 语义即可。
6. 处理失焦与切标签页：`blur`、`visibilitychange` 隐藏时发送 `LOCK_LOST` 并退出锁，同时清空视角累加器，防止恢复时出现一次巨大转动。
7. 兼容性收口：`requestPointerLock` 不存在时禁用鼠标视角模式并给出提示，或降级为按住拖拽；不要假定每个环境都支持锁，尤其是 iframe 与无头浏览器。

<!-- slice: example -->
## 最小可运行例子

**速查**　时间冻结与转换见 `examples/reference/runtime/pause-state.mjs`；页面只负责把锁事件送进状态机。

样例里的转换表直接对应本页流程：

```js
const TRANSITIONS = {
  playing: { REQUEST_PAUSE: 'paused', LOCK_LOST: 'paused' },
  paused: { REQUEST_RESUME: 'transition', LOCK_LOST: 'paused' },
  transition: {
    LOCK_ACQUIRED: 'playing',
    LOCK_LOST: 'paused',
    LOCK_ERROR: 'paused',
    REQUEST_PAUSE: 'paused',
  },
};
```

运行核对：

```sh
node examples/reference/runtime/pause-state.mjs
```

退出码应为 0，并输出 `ok pause freezes logic, keeps rendering`、`ok resume waits for lock and adds no time`、`ok lock loss and lock error return to paused`、`ok snapshot is a copy`。样例证明失锁会暂停、失锁后逻辑时间不再增加、重新拿锁前不恢复；浏览器里的真实锁行为按验收步骤验证。

<!-- slice: failures -->
## 常见失败

**速查**　菜单点不到先查是否退锁，恢复后不能转视角先查是否等到了锁，Esc 后还在动先查是否误以为 keydown 能拦住。

- **暂停菜单点不到**：指针锁还在画布上。修法：进入暂停就 `exitPointerLock()`；`pointerlockchange` 把状态同步为暂停，菜单层设置 `pointer-events: auto`。
- **恢复后鼠标不能转视角**：没有真正拿到锁就进了 `playing`。修法：经过 `transition`，收到 `LOCK_ACQUIRED` 才进入 `playing`。
- **按 Esc 后游戏仍在跑**：依赖 `keydown` 的 Escape，或锁定时收不到该事件。修法：把 `pointerlockchange` 的“未锁”视为暂停；不要把逻辑绑在 Escape 键本身。
- **在失锁回调里自动重新请求锁**：浏览器要求用户手势，还可能限制 Esc 退出后立刻重新锁定。修法：只由恢复按钮的点击请求锁；失败走 `LOCK_ERROR` 回到暂停。
- **锁定请求失败后界面卡在“恢复中”**：只处理 `pointerlockchange`，没处理 Promise rejection 或 `pointerlockerror`。修法：两条失败路径都发送 `LOCK_ERROR`，状态机将其送回 `paused`。
- **恢复瞬间视角猛转**：失锁前的鼠标位移被保留。修法：暂停、失锁与恢复时清空 yaw/pitch 累加器，并给单帧位移设上限。
- **iframe 里无法锁定**：缺少权限，或沙箱限制。修法：给 iframe 加 `allow="pointer-lock"`，并确认没有禁止指针锁的沙箱属性。
- **自动测试永远拿不到锁**：无头环境或缺少真实用户手势。修法：逻辑用样例的注入事件测试；浏览器验收用真实点击，环境不支持时把该项标为未验证，不能假装通过。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；真实浏览器里失锁即暂停、逻辑冻结但画面继续；只有点击恢复并真正拿锁后才推进，恢复不补时间。

```sh
node examples/reference/runtime/pause-state.mjs
```

- 命令退出码 0，输出包含 `ok pause freezes logic, keeps rendering`、`ok resume waits for lock and adds no time`、`ok lock loss and lock error return to paused`。
- 样例断言：失锁后状态为 `paused`，`tick()` 返回 false 且 `simTime` 不变、`renders` 继续增加；恢复经过 `transition`，在 `LOCK_ACQUIRED` 前 `tick()` 仍返回 false。
- 浏览器验收：从暂停菜单点击“恢复”后 `document.pointerLockElement === canvas` 且状态机为 `playing`；按 Esc 后一个事件循环内状态变为 `paused`，暂停期间生命值与逻辑时间不变；菜单按钮可点击。
- 浏览器验收：点击“恢复”但浏览器拒绝锁定（可用不支持或无手势的环境模拟）时，状态回到 `paused`，界面不进入 `playing`。
- 按 `design/12_subsystems#input-pause` 的反例要求：注入一次失锁后断言 `paused` 且生命值不再下降；把暂停处理关掉后同一断言必须失败。
- 恢复后没有因暂停时长产生大位移或大时间步：逻辑时钟只增加恢复后实际模拟的步长，`window.__errors.length === 0`。

<!-- slice: sources -->
## 来源

**速查**　MDN 的 Pointer Lock API 文档说明请求、退出、事件与用户手势要求；本仓库样例验证失锁到恢复的状态转换。

- [MDN · Pointer Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API)
- [MDN · Element.requestPointerLock()](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock)
- [MDN · Document.pointerlockchange event](https://developer.mozilla.org/en-US/docs/Web/API/Document/pointerlockchange_event)
- [MDN · Document.exitPointerLock()](https://developer.mozilla.org/en-US/docs/Web/API/Document/exitPointerLock)
- 本仓库可运行样例：`examples/reference/runtime/pause-state.mjs`
- 相关参考与速查：`design/reference/html-runtime/pause-state-machine.md`、`design/12_subsystems#input-pause`、`design/10_ui#menu`
