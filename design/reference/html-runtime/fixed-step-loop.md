# 固定步长主循环

**主题**　html-runtime
**领域**　level
**关键词**　canvas 主循环 固定步长 accumulator requestAnimationFrame 帧率 卡顿 插值

> 用累加器把可变刷新率变成稳定的逻辑步长，再用渲染插值消除抖动。适合需要可复现试玩、计时准确或物理稳定的 HTML 原型。

<!-- slice: when -->
## 何时读我

**速查**　浏览器帧间隔不固定但逻辑要求可复现时，先固定 `update` 的步长，再把剩余时间用于渲染插值。

- 原型有移动、冷却、计时器或物理模拟，`dt` 会随帧率变化。
- 同一输入序列在不同机器上得到不同结果，或者切后台回来后出现大跳。
- 性能测试显示长帧后逻辑一次补算过多，角色穿墙或计时器跳变。

**不适用**：纯静态页面、只渲染不推进状态的展示页；这类页面直接用每帧时间即可。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　确定固定步长、单帧最大补算次数和逻辑时钟，再开始写循环。

- 逻辑单位：`fixedDt`（秒），例如 1/60；所有冷却、计时、速度都按它累加。
- 帧预算：`maxFrame`（秒），把标签页切回来时的巨大间隔截断，避免一次补算几千步。
- 单帧上限：`maxSteps`，与 `maxFrame` 一起把最坏耗时限制住。
- 状态：`acc` 累加器、`time` 逻辑时间（秒）、`frame` 逻辑帧号；它们只由 `step(fixedDt)` 推进。
- 输入采样：每帧最多读取一次输入，固定步内可重复使用同一份快照。

<!-- slice: steps -->
## 步骤

**速查**　每帧累积真实耗时，按固定步长消费，剩余部分只用于渲染。

1. 在 `requestAnimationFrame` 回调里用 `performance.now()` 或回调时间戳求 `delta`，换算为秒。
2. 把 `delta` 截到 `maxFrame`，加入 `acc`。
3. `while (acc >= fixedDt && steps < maxSteps) { step(fixedDt); acc -= fixedDt; steps++ }`。
4. 如果达到 `maxSteps` 仍有剩余，丢弃多余时间并在调试面板记录一次 `dropped`，避免螺旋死亡。
5. 渲染时用 `alpha = acc / fixedDt` 在上一状态与当前状态之间插值；逻辑判定只能用 `time`，不要用 `alpha`。
6. 暂停时不要累积时间：暂停分支直接清零 `acc` 或跳过累加，恢复后第一帧不会补跑暂停期间的时间。

<!-- slice: example -->
## 最小可运行例子

**速查**　核心只有两段：累加器循环和只推进逻辑状态的 `step`；直接运行仓库样例核对结果。

仓库样例 `examples/reference/runtime/fixed-step-loop.mjs` 用一个确定性步进器把 1 秒拆成 24 次不等长的帧，验证逻辑步数固定、`time` 与帧号一致，并验证超过 `maxSteps` 时会记录丢弃而不是无限补算。

```js
let acc = 0, time = 0, frame = 0, dropped = 0;
function tick(deltaSeconds) {
  acc += Math.min(deltaSeconds, 0.25);
  let steps = 0;
  while (acc >= 1 / 60 && steps < 8) { step(1 / 60); acc -= 1 / 60; steps++; time += 1 / 60; frame++; }
  if (acc >= 1 / 60) { dropped += 1; acc = 0; }
  render(acc / (1 / 60));
}
```

运行核对：

```sh
node examples/reference/runtime/fixed-step-loop.mjs
```

退出码应为 0，并输出 `fixed steps` 与 `dropped` 两行。

<!-- slice: failures -->
## 常见失败

**速查**　先查是不是把渲染帧当逻辑帧、把后台时间补算回来，或者用 `alpha` 做判定。

- **切后台后瞬移**：没有限制 `delta`。修法：截断 `maxFrame`，并在页签恢复时重置 `acc`。
- **加速后穿墙**：单步位移超过碰撞体厚度。修法：缩小 `fixedDt` 或把移动拆成子步，不要只提高 `maxSteps`。
- **计时器与动画不同步**：计时用毫秒真实时间，逻辑用 `dt`。修法：统一从固定步逻辑时钟派生。
- **暂停后补跑**：暂停时仍在累积 `acc`。修法：暂停状态不累加，恢复后清空累加器。
- **测试不稳定**：直接拿 `requestAnimationFrame` 的真实时间做断言。修法：把步进器抽成纯函数，注入帧时长序列测试。

<!-- slice: acceptance -->
## 验收

**速查**　给定同一组帧时长，逻辑步数与逻辑时间必须完全一致；长帧必须被限制。

- 运行 `node examples/reference/runtime/fixed-step-loop.mjs`，退出码 0。
- 把输入改成 100 秒的长帧，断言单次最多执行 `maxSteps` 次 `step`，且 `dropped` 增加 1。
- 连续调用同一帧时长序列两次，断言 `time`、`frame` 与状态快照逐项相等。
- 在 30Hz 与 120Hz 两种刷新率下运行同一段逻辑 10 秒，断言逻辑步数相同。

<!-- slice: sources -->
## 来源

**速查**　Gaffer on Games 的固定时间步与累加器文章是通用做法；示例与验收为本仓库编写并实测。

- [Gaffer on Games · Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/)
- 本仓库可运行样例：`examples/reference/runtime/fixed-step-loop.mjs`
- 相关速查：`design/12_subsystems#loop-budget`
