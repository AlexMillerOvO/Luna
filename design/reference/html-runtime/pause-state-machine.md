# 暂停与状态机

**主题**　html-runtime
**领域**　gameplay
**关键词**　暂停 pause 状态机 state machine playing paused transition 转换表 冻结 恢复 快照 resume

> 用一张显式转换表管理 playing、paused、transition，并在外层用 title/playing/paused/settings/ended 外壳状态串起开始、暂停、设置、结束与干净重开。

<!-- slice: when -->
## 何时读我

**速查**　暂停来源不止一个、恢复要等确认、或者暂停后时间会跳，就用显式状态机代替散落的布尔开关。

- 原型有暂停菜单，且 Esc、切窗口、失锁、菜单按钮都可能触发暂停。
- 恢复需要等待指针锁、倒计时或资源就绪，不能立刻继续。
- 恢复后逻辑时间一次跳很多、暂停时计时器仍在走，或测试需要断言状态与快照。
- 原型还要有 Title/Paused/Settings/Ended 外壳、设置返回原上下文，以及「重开后不残留上一局状态」的验证。

**不适用**：纯展示页、没有逻辑时钟的页面，或只有一个暂停入口且不需要恢复确认的极简原型；这些场景用布尔值加循环门控更省事。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　先列出 `playing`/`paused`/`transition` 与外壳 `title`/`paused`/`settings`/`ended` 状态和事件，再各写一张显式转换表；循环分开模拟与渲染。

- 状态集合：`playing`（逻辑推进）、`paused`（等待用户恢复）、`transition`（等待锁、倒计时或资源等确认）。后两者都不推进逻辑。
- 外壳状态集合：`title`（标题）、`playing`（对局中）、`paused`（暂停菜单）、`settings`（设置面板）、`ended`（结算）。外壳只决定显示哪个界面与可用事件；对局逻辑仍由 `playing/paused/transition` 冻结。
- 分工：本页保留暂停状态机（冻结逻辑、恢复等待、不补时间）与它的验证；完整的 Title→开始→暂停→设置→结束→重开→再开始流程、重开计数断言与外壳样例，按 [外壳与流程](../visual-craft/shell-and-flow.md) 执行，不在这里重复维护第二套外壳实现。
- 事件集合：`REQUEST_PAUSE`、`REQUEST_RESUME`、`LOCK_LOST`、`LOCK_ACQUIRED`、`LOCK_ERROR`；按需要增减，但必须写进表。
- 外壳事件：`START`、`REQUEST_PAUSE`、`REQUEST_RESUME`、`OPEN_SETTINGS`、`CLOSE_SETTINGS`、`END`、`RESTART`；`settings` 用 `returnTo` 记录从 title 还是 paused 进入，关闭时回到原处。
- 转换表：每个状态只列出允许的事件；未列出的组合一律拒绝并计数，不能悄悄改状态。
- 循环接口：模拟步进与渲染分开；暂停时把累加器清零、继续调用渲染，切回 `playing` 时没有历史时间可补。
- 副作用位置：显示菜单、退出指针锁、暂停音频、清输入等动作集中放在进入/离开状态的钩子里，避免散落在各输入回调。
- 测试接口：`send(event)`、`tick(dt)`、`snapshot()` 三个纯接口；测试注入事件和时长序列，不依赖真实定时器。
- 重开接口：`restart()` 只重置 run 数据并进入 `playing`；会话级的 `restartCount` 单独保留，不与 run 状态混在一起。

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

7. 加外壳状态机，与暂停状态机组合而不是合并成布尔开关：

```js
const SHELL = {
  title: { START: 'playing', OPEN_SETTINGS: 'settings' },
  playing: { REQUEST_PAUSE: 'paused', END: 'ended' },
  paused: { REQUEST_RESUME: 'playing', OPEN_SETTINGS: 'settings', RESTART: 'playing' },
  ended: { RESTART: 'playing', OPEN_SETTINGS: 'settings' },
};
let shell = 'title';
let returnTo = 'title';

function sendShell(event) {
  if (shell === 'settings' && event === 'CLOSE_SETTINGS') {
    shell = returnTo;
    return true;
  }
  if (shell === 'title' && event === 'OPEN_SETTINGS') returnTo = 'title';
  if (shell === 'paused' && event === 'OPEN_SETTINGS') returnTo = 'paused';
  if (shell === 'ended' && event === 'OPEN_SETTINGS') returnTo = 'ended';
  const next = SHELL[shell]?.[event];
  if (!next) return false;
  shell = next;
  return true;
}
```

   进入 `title`/`ended` 时暂停逻辑并停声；进入 `settings` 时暂停逻辑但保持可读的当前画面；只有 `playing` 才推进模拟。
8. 重开必须干净：`restart()` 集中重置 `simTime`、`acc`、`logicFrames`、分数/生命、随机源、计时器与冷却、弹道与粒子数组、输入边沿、待播音频与遮罩；`restartCount += 1` 后进入 `playing`。事件监听、音频节点与 DOM 结构只初始化一次，重开不重复绑定。
9. 在测试里驱动样例：推进几帧、发暂停、推进大时长、发恢复、确认拿到锁、再推进，断言逻辑时钟只增加新的步长，渲染计数在暂停期间仍增长；再跑 `title → playing → paused → settings → paused → resume → ended → restart → playing`，断言 `returnTo` 正确、重开后 run 快照等于全新一局、`restartCount` 只增加 1。

<!-- slice: example -->
## 最小可运行例子

**速查**　暂停断言在 `examples/reference/runtime/pause-state.mjs`；外壳与重开流程按 [shell-and-flow](../visual-craft/shell-and-flow.md) 驱动。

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

外壳与重开的最小核对序列（在浏览器或纯状态模型里均可）：

```js
assert.equal(sendShell('START'), true);           // title -> playing
assert.equal(sendShell('REQUEST_PAUSE'), true);   // playing -> paused
assert.equal(sendShell('OPEN_SETTINGS'), true);   // paused -> settings
assert.equal(sendShell('CLOSE_SETTINGS'), true);  // settings -> paused
assert.equal(sendShell('RESTART'), true);         // paused -> playing
assert.equal(sendShell('END'), true);             // playing -> ended
assert.equal(sendShell('RESTART'), true);         // ended -> playing
// restart 后：simTime === 0、score === 0、弹道/计时器清空、restartCount 只加 1
```

运行核对：

```sh
node examples/reference/runtime/pause-state.mjs
```

退出码应为 0，输出包含 `ok pause freezes logic, keeps rendering`、`ok resume waits for lock and adds no time`、`ok lock loss and lock error return to paused`、`ok snapshot is a copy`。

<!-- slice: failures -->
## 常见失败

**速查**　逻辑还在动查循环门控，恢复时间跳查累加器，菜单卡住查是否在等确认，设置返回错屏查 returnTo，重开有残留查重置清单与监听重复绑定。

- **暂停了但冷却和生命值还在变**：只冻结了计时器，没有冻结整个 `update`。修法：在帧入口按状态直接跳过全部逻辑，渲染单独调用。
- **恢复后瞬移或跳秒**：暂停期间仍在累加 `acc`，或恢复时用了暂停前的 `last` 时间。修法：暂停分支清零累加器，每帧都更新 `last`，并限制单帧 `dt`。
- **暂停后画面卡死或菜单不刷新**：循环在暂停时提前 return，渲染也被跳过。修法：`render()` 放在状态判断外，菜单动画仍可运行。
- **点恢复后直接进入可操作状态**：没有 `transition`，锁、倒计时或资源还没准备好。修法：等待确认事件后再切 `playing`。
- **暂停键、Esc、失焦互相打架**：用多个布尔标记，后到的回调覆盖先到的。修法：全部转成事件交给唯一状态机，未允许的组合明确拒绝。
- **测试偶发失败**：依赖真实定时器或 `requestAnimationFrame`。修法：把状态机和 `tick(dt)` 抽成纯模块，用事件序列与时长序列注入。
- **快照修改污染运行状态**：`snapshot()` 返回了内部对象或嵌套引用。修法：返回新对象并拷贝数组；只保存持久状态，不保存暂停界面对象。
- **从设置返回错屏**：`settings` 关闭时硬编码回 `paused`，从 title 或 ended 进入后回不去。修法：进入前记录 `returnTo`，关闭只用它；所有状态变更仍走唯一入口。
- **重开后带着上一局分数、计时器或弹道**：只重置了生命和分数，没清新一局的临时数组与随机源；或重开时再次调用初始化，重复绑定监听与音频节点。修法：按清单集中 `resetRun()`，用全新 run 对象，初始化只执行一次，`restartCount` 只留在会话层。
- **重开计数不增或重开两次才生效**：重开走了 `REQUEST_RESUME` 或重复派发 `RESTART`。修法：只允许表中列出的 `RESTART` 转换，重开后断言 `restartCount` 恰好加 1，非法重复事件拒绝并计数。
- **标题页或结算页仍在推进模拟**：循环门控只判断 `playing` 之外是否暂停，遗漏外壳状态。修法：只有 `shell === 'playing'` 且逻辑状态为 `playing` 时才 `tick` 模拟；其他外壳状态继续渲染但不推进。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；暂停期间 `simTime` 与逻辑帧不变而渲染计数增长；恢复只增加新步长；外壳设置返回原处，重开 run 状态干净且 `restartCount` 只加 1。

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
- 外壳状态验收：从 `title` 开始依次驱动 `START → REQUEST_PAUSE → OPEN_SETTINGS → CLOSE_SETTINGS → REQUEST_RESUME → END → RESTART`，每个事件后的状态、`returnTo` 与 `restartCount` 都断言相等；从 `title` 打开设置再关闭必须回 `title`，从 `paused` 打开必须回 `paused`。
- 重开干净：记录一局中修改后的分数、计时器、冷却、弹道/粒子数量与随机源位置，触发 `END → RESTART` 后断言 `simTime === 0`、`acc === 0`、`logicFrames === 0`、分数与临时数组回到初始值、输入边沿清空，run 快照与全新初始化深度相等；`restartCount` 恰好加 1，`window.__errors` 为空且监听器/音频节点数量不增长。
- 外壳期间逻辑冻结：在 `title`、`paused`、`settings`、`ended` 各推进 1 秒，断言 `simTime` 与逻辑帧不变、渲染计数仍增长；全流程样例可按 [shell-and-flow](../visual-craft/shell-and-flow.md) 驱动并保留状态轨迹。

<!-- slice: sources -->
## 来源

**速查**　Game Programming Patterns 的 State 章节与 Gaffer 的固定时间步文章分别覆盖状态机与时间步；MDN 说明可见性事件。

- [Game Programming Patterns · State](https://gameprogrammingpatterns.com/state.html)
- [Gaffer on Games · Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/)
- [MDN · Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)
- 本仓库可运行样例：`examples/reference/runtime/pause-state.mjs`、`examples/reference/runtime/fixed-step-loop.mjs`
- 相关速查：`design/12_subsystems#input-pause`、`design/12_subsystems#acceptance`
- 相关视觉与完成度参考：[外壳与流程](../visual-craft/shell-and-flow.md)、[UI 状态测试](../visual-craft/ui-state-testing.md)
