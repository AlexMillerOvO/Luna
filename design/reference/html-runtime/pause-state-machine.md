# 暂停与状态机

**主题**　html-runtime
**领域**　gameplay
**关键词**　暂停 pause 状态机 state machine playing paused transition 转换表 冻结 恢复 快照 resume

> 用一张显式转换表管理 playing、paused、transition：暂停冻结逻辑但继续渲染，恢复必须重新确认且不补时间。

<!-- slice: when -->
## 何时读我

**速查**　暂停来源不止一个、恢复要等确认、或者暂停后时间会跳，就用显式状态机代替散落的布尔开关。

- 原型有暂停菜单，且 Esc、切窗口、失锁、菜单按钮都可能触发暂停。
- 恢复需要等待指针锁、倒计时或资源就绪，不能立刻继续。
- 恢复后逻辑时间一次跳很多、暂停时计时器仍在走，或测试需要断言状态与快照。

**不适用**：纯展示页、没有逻辑时钟的页面，或只有一个暂停入口且不需要恢复确认的极简原型；这些场景用布尔值加循环门控更省事。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　先列出状态 `playing`、`paused`、`transition` 和事件名，再准备一份显式转换表；循环要能分开模拟与渲染。

- 状态集合：`playing`（逻辑推进）、`paused`（等待用户恢复）、`transition`（等待锁、倒计时或资源等确认）。后两者都不推进逻辑。
- 事件集合：`REQUEST_PAUSE`、`REQUEST_RESUME`、`LOCK_LOST`、`LOCK_ACQUIRED`、`LOCK_ERROR`；按需要增减，但必须写进表。
- 转换表：每个状态只列出允许的事件；未列出的组合一律拒绝并计数，不能悄悄改状态。
- 循环接口：模拟步进与渲染分开；暂停时把累加器清零、继续调用渲染，切回 `playing` 时没有历史时间可补。
- 副作用位置：显示菜单、退出指针锁、暂停音频、清输入等动作集中放在进入/离开状态的钩子里，避免散落在各输入回调。
- 测试接口：`send(event)`、`tick(dt)`、`snapshot()` 三个纯接口；测试注入事件和时长序列，不依赖真实定时器。

<!-- slice: steps -->
## 步骤

**速查**　写出转换表；所有状态变更走 `send(event)`；模拟与渲染分离，暂停时清累加器；用注入事件测试每条路径。

1. 先写表，再写代码。以指针锁关卡的原型为例：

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

2. 所有状态变更集中到一个入口；非法事件拒绝并累加 `rejected`，方便暴露 UI 或输入接错事件：

```js
function send(event) {
  const next = TRANSITIONS[state]?.[event];
  if (!next) return false;
  state = next;
  return true;
}
```

3. 修改主循环，让渲染始终发生，只有 `playing` 才消耗时间：

```js
function frame(now) {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.25);
  last = now;
  if (machine.state === 'playing') {
    acc += dt;
    let steps = 0;
    while (acc >= FIXED && steps < 8) { step(FIXED); acc -= FIXED; steps += 1; }
  } else {
    acc = 0; // 暂停与等待期间不累积，恢复后不补时间
  }
  render(acc / FIXED); // 暂停时也渲染，菜单才能显示
  requestAnimationFrame(frame);
}
```

4. 把副作用挂在状态转换上：进入 `paused` 时显示菜单、退出指针锁、挂起音频；进入 `transition` 时显示等待提示；进入 `playing` 时隐藏菜单并重置输入边沿。不要反向让菜单直接改 `state` 字段。
5. 多来源汇入同一个入口：键盘 P 或菜单按钮发 `REQUEST_PAUSE`；`pointerlockchange` 失锁发 `LOCK_LOST`；`visibilitychange` 隐藏时发 `REQUEST_PAUSE`。重复事件由转换表决定是否变成自环。
6. 快照只包含可序列化的瞬时值，返回深拷贝：

```js
snapshot() {
  return { state, simTime, logicFrames, renders, rejected };
}
```

7. 在测试里驱动样例：推进几帧、发暂停、推进大时长、发恢复、确认拿到锁、再推进，断言逻辑时钟只增加新的步长，渲染计数在暂停期间仍增长。

<!-- slice: example -->
## 最小可运行例子

**速查**　转换表、`tick` 与断言都在 `examples/reference/runtime/pause-state.mjs`。

样例的 `tick(dt)` 同时表达两件事：每次调用都增加渲染计数，只有 `playing` 才累加 `simTime` 并返回 true。这样可以直接判断“暂停时冻结逻辑、保留渲染”。核心用法：

```js
const machine = createPauseMachine(); // 初始为 playing
machine.tick(0.1);                    // true，simTime += 0.1
machine.send('REQUEST_PAUSE');        // playing -> paused
machine.tick(1);                      // false，只渲染
machine.send('REQUEST_RESUME');       // paused -> transition
machine.tick(1);                      // false，仍在等锁
machine.send('LOCK_ACQUIRED');        // transition -> playing
machine.tick(0.1);                    // true，只加这 0.1 秒
```

运行核对：

```sh
node examples/reference/runtime/pause-state.mjs
```

退出码应为 0，输出包含 `ok pause freezes logic, keeps rendering`、`ok resume waits for lock and adds no time`、`ok lock loss and lock error return to paused`、`ok snapshot is a copy`。

<!-- slice: failures -->
## 常见失败

**速查**　逻辑还在动查循环门控，恢复时间跳查累加器与上一帧时间，菜单卡住查是否在等确认，多入口冲突查是否只有一个状态所有者。

- **暂停了但冷却和生命值还在变**：只冻结了计时器，没有冻结整个 `update`。修法：在帧入口按状态直接跳过全部逻辑，渲染单独调用。
- **恢复后瞬移或跳秒**：暂停期间仍在累加 `acc`，或恢复时用了暂停前的 `last` 时间。修法：暂停分支清零累加器，每帧都更新 `last`，并限制单帧 `dt`。
- **暂停后画面卡死或菜单不刷新**：循环在暂停时提前 return，渲染也被跳过。修法：`render()` 放在状态判断外，菜单动画仍可运行。
- **点恢复后直接进入可操作状态**：没有 `transition`，锁、倒计时或资源还没准备好。修法：等待确认事件后再切 `playing`。
- **暂停键、Esc、失焦互相打架**：用多个布尔标记，后到的回调覆盖先到的。修法：全部转成事件交给唯一状态机，未允许的组合明确拒绝。
- **测试偶发失败**：依赖真实定时器或 `requestAnimationFrame`。修法：把状态机和 `tick(dt)` 抽成纯模块，用事件序列与时长序列注入。
- **快照修改污染运行状态**：`snapshot()` 返回了内部对象或嵌套引用。修法：返回新对象并拷贝数组；只保存持久状态，不保存暂停界面对象。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；暂停期间 `simTime` 与逻辑帧不变而渲染计数增长；恢复只增加新步长；非法转换被拒绝。

```sh
node examples/reference/runtime/pause-state.mjs
node examples/reference/runtime/fixed-step-loop.mjs
```

- 两条命令退出码均为 0，且各自输出 `ok` 开头的核对行；`pause-state.mjs` 输出 `ok resume waits for lock and adds no time`。
- 样例断言：`REQUEST_PAUSE` 后 `tick(1)` 与 `tick(2)` 均返回 false，`simTime` 不变，`renders` 比暂停前多 2，`logicFrames` 不变。
- 样例断言：从暂停恢复要经过 `transition`；在 `LOCK_ACQUIRED` 前 `tick()` 仍返回 false；重新进入 `playing` 后 `tick(0.1)` 只让 `simTime` 从约 0.3 变成约 0.4，而不是补上等待期间的 8 秒。
- 样例断言：`playing` 状态收到 `LOCK_ACQUIRED` 被拒绝；`paused` 状态收到 `LOCK_ACQUIRED` 也被拒绝；失锁与 `LOCK_ERROR` 都回到 `paused`。
- 浏览器验收：暂停 2 秒后恢复，逻辑时钟增量等于恢复后实际步进量，不等于真实经过的 2 秒；暂停期间 `HP`、冷却、弹道与计时器不变；画面与菜单仍在刷新；`window.__errors.length === 0`。
- 失锁场景按 `design/12_subsystems#input-pause`：注入一次失锁后断言 `paused` 且生命值不再下降；禁用暂停处理后该断言必须失败。

<!-- slice: sources -->
## 来源

**速查**　Game Programming Patterns 的 State 章节与 Gaffer 的固定时间步文章分别覆盖状态机与时间步；MDN 说明可见性事件。

- [Game Programming Patterns · State](https://gameprogrammingpatterns.com/state.html)
- [Gaffer on Games · Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/)
- [MDN · Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)
- 本仓库可运行样例：`examples/reference/runtime/pause-state.mjs`、`examples/reference/runtime/fixed-step-loop.mjs`
- 相关速查：`design/12_subsystems#input-pause`、`design/12_subsystems#acceptance`
