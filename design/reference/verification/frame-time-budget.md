# 帧时间与性能预算

**主题**　verification
**领域**　gameplay level
**关键词**　frame time budget 帧时间 性能预算 p50 p95 p99 worstFrame 16.7ms 200ms warmup 预热 shadow noise 阴影噪声 __perf 探针 metrics 门槛

> 在主循环里采集整帧耗时，丢弃预热，用最近秩算 p50/p95/p99 与 worst，再对照 16.7ms、200ms 红线判定并把实测数字记录下来。

<!-- slice: when -->
## 何时读我

**速查**　判断会不会卡、性能回归、读 `__perf` 或把实测值接入数值门槛时读；冷启动另看 `__bootPerf`。

- 集成或发布前要回答“会不会卡”，需要把 `orchestration/04_gates.md` 的三条性能红线变成可复查的数字。
- 修改渲染、特效、AI 寻路或物理后要对照 `docs/STATE.md` 中首次集成的实测基线，判断是否退化。
- 要让探针输出 `metrics` 并用 `docs/quality.json` 的 `lte`/`gte` 限制项阻断发布。

**不适用**：首次打开耗时与着色器编译属于启动闸门，读冷启动的 `window.__bootPerf`（ready 与首帧红线），不要用热启动的帧时间代替；单个函数微基准不能代表整帧体验。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备固定场景与种子、丢弃预热后的连续整帧样本、同一渲染环境，以及明确的分位算法和阈值。

- 样本：主循环每帧从更新开始到渲染结束的完整耗时（毫秒），不是只量 `update` 或只量某个模块。04_gates 的约定是主循环打点、环形缓冲 120 帧，并提供 `window.__perf.modules`、`worstFrame` 与超过 50ms 的 `window.__slowLog`。
- 采样窗口：推荐先丢弃预热帧（例如启动并稳定后的前 120 帧或约 2 秒），再连续收集至少 120 帧，最好 600 帧（60Hz 下约 10 秒）以覆盖 p99；窗口内场景、输入与随机种子固定。样本数必须在报告里写明。
- 环境：固定浏览器类型与版本、headless 或带 GPU 模式、画质、视口和机器；这些一起写进基线，换环境后不能直接对比。
- 分位数：使用排序后的最近秩，`rank = ceil(p / 100 * n)`，取第 rank 个（从 1 开始）；`worst` 是最大值。需要与别的实现对比时确认对方是否用插值法，两者不是同一个数。
- 红线（04_gates，首次集成时标定基线）：整帧 p99 小于 16.7 毫秒；单帧 worst 小于 200 毫秒；单个模块单帧小于 50 毫秒，超过记一条 `__slowLog`。文档用的是严格小于，等于阈值算超标。
- 冷启动（单独记录）：`window.__bootPerf` 的 `compileMs`、`warmRenderMs`、`firstFrameMs`、`programs`、`readyMs`；红线 ready 小于 8 秒、首帧 render 小于 50 毫秒，必须新浏览器 profile 冷启动测量，headless SwiftShader 基线约 14 秒。
- 探针与策略：浏览器探针输出 `metrics`（值均为有限数字）与必要 `parameters`；`docs/quality.json` 的 `limits` 形如 `{"metric":"ttkMs","operator":"lte","target":1300,"probe":"D3/pistol"}`，只支持 `lte`（小于等于）与 `gte`（大于等于），并只读取已通过指定探针的 `run.metrics`。

<!-- slice: steps -->
## 步骤

**速查**　固定场景后先跑预热并丢弃，再采整帧样本、排序算分位、对照红线、记录基线；阴影单独对比并记录。

1. 固定测试输入：种子、场景参数、视口与画质、连续输入脚本；在 `docs/STATE.md` 或验收报告里记录机器、浏览器模式、构建摘要与采样窗口。
2. 打点整帧：在每帧更新与渲染前后各取一次 `performance.now()`，差值写入环形缓冲；跳过 `document.hidden` 的帧或在报告中单独标注。同步记录各模块耗时，保留 `worstFrame.breakdown` 与超过 50ms 的模块级 `__slowLog`。
3. 运行预热：启动、编译着色器、上传贴图与 JIT 稳定后再开始计数。预热帧不计入分位统计；若要看冷启动，另起新浏览器进程测 `__bootPerf`，两者分别报告。
4. 采样并把毫秒数组升序排序，用最近秩计算 p50、p95、p99 与 worst；同时保留样本数、预热丢弃数、均值不是必需项。不要只报平均值，长尾才会造成可感知卡顿。
5. 判定：`p99 < 16.7 && worst < 200` 为通过；任一模块单帧超过 50ms 时查看 `worstFrame.breakdown` 定位并记入 `__slowLog` 复核。未通过时先找那几帧的场景原因，不把阈值改宽。
6. 记录并接入探针：在 verify 的 JSON 里输出 `{ perf: { pass }, metrics: { frameP50Ms, frameP95Ms, frameP99Ms, frameWorstMs } }`；浏览器探针设 `browser: true`，角色文件断言 `perf.pass` 为 true。若要数值门槛，在 `docs/quality.json` 写限制项指向“角色/探针 id”。因为限制项是 `lte`，严格小于 16.7 与 200 可用 `target` 16.69 与 199.99 表达，并在报告里写明取整精度；也可以保留探针内严格布尔断言并让质量限制更紧。
7. 阴影噪声（shadow noise）单独测：同一构建、同一相机与场景、同一预热策略，分别以阴影关闭和阴影开启各跑一个完整窗口，记录两组的 p50、p95、p99、worst 与差值，写入基线。差值用于判断阴影开销是否吃掉预算、以及回归时问题是否来自阴影；不要把两组混在一个窗口里平均，也不要只看平均值。若阴影关闭仍超线，先查非阴影渲染与主循环开销。
8. 每次改动重跑同一场景与窗口，和基线比较；p99 或 worst 明显上涨就回溯到对应模块。最终把命令、退出码、样本数、四个分位数与 worstFrame 拆分一起记录，做到“测并记录而不是凭感觉”。

<!-- slice: example -->
## 最小可运行例子

**速查**　仓库样例对给定样本计算最近秩分位与红线判定，覆盖 16.7 和 200 的边界以及 warmup 丢弃。

`examples/reference/verification/frame-budget.mjs` 导出 `percentile`、`summarize`、`budget`，并验证：p50=12/p95=22/p99=22 的样本因超线失败；p99 恰好 16.7 失败、16.69 通过；worst 恰好 200 失败、199.99 通过；丢弃前两帧 900/300 毫秒后通过，不丢弃则失败。

```sh
node examples/reference/verification/frame-budget.mjs
```

预期退出码 0，输出包含“ok p99 边界：16.7 失败，16.69 通过”和“ok worst 边界：200 失败，199.99 通过”。

集成到 verify 的最小输出：

```js
const summary = summarize(frameTimes, { warmup: 120 });
const verdict = budget(summary);
process.stdout.write(JSON.stringify({
  perf: { pass: verdict.pass },
  metrics: {
    frameP50Ms: summary.p50, frameP95Ms: summary.p95,
    frameP99Ms: summary.p99, frameWorstMs: summary.worst,
  },
}));
```

<!-- slice: failures -->
## 常见失败

**速查**　先确认量的是整帧还是某段、样本里有没有预热与后台帧、分位算法是否一致，再谈阈值。

- **把着色器编译帧算进日常帧时间**：worst 异常高、每次运行都不稳。修法：预热后丢弃指定数量帧并在报告中写明；冷启动单独用新 profile 测 `__bootPerf`，不要把冷启动预热帧与稳定期混在一个分位数组里。
- **只量 update 不量渲染**：GPU 与绘制开销被漏掉，玩家仍然感到卡。修法：从更新前到渲染结束取整帧耗时，并用 `worstFrame` 的模块拆分定位热点。
- **用平均值代替 p99**：偶尔的长帧被平均掉。修法：至少报 p50、p95、p99、worst；p99 与 worst 任一对红线超标即失败。
- **分位算法与文档不一致**：最近秩与线性插值在边界样本上算出不同值，复测“漂移”。修法：固定为排序后最近秩 `ceil(p/100*n)` 并在报告里写明，边界用样例里的 16.7、200 验证。
- **阈值写成小于等于**：p99 等于 16.7 或 worst 等于 200 被放行。修法：判定用严格小于；走 `docs/quality.json` 时用 `lte` 配合略低于红线的 target（如 16.69、199.99）或保留探针布尔断言。
- **切后台或标签页隐藏的帧混入**：后台节流产生秒级帧，统计被污染。修法：用 `visibilitychange` 跳过隐藏期，或把后台帧单独标注并排除，不要把它们当正常窗口样本。
- **跨机器或 headless 与真机混比**：SwiftShader 下数字明显更高，换机器就“回归”。修法：基线与环境一起记录、同环境对比；不要把 headless 数字直接当玩家真机结论。
- **阴影开关在同一窗口内切换**：p99 与 worst 混合了两种负载，无法归因。修法：阴影关、开各跑一轮同样结构的窗口，记录两组分位与差值作为 shadow noise 基线。
- **metrics 传了字符串或 NaN**：Luna 报“探针实测字段无效 metrics”。修法：只输出有限数字，保留小数位统一；`parameters` 要完整且与模型一致，否则数值门槛会因缺实测值失败。
- **只把数字打印到日志，不写回基线**：下次改动没有对照。修法：把样本数、分位、worstFrame、命令、构建摘要与环境写入 `docs/STATE.md` 或验收报告。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；项目性能探针输出可断言的分位数并满足 p99 小于 16.7、worst 小于 200；基线与数字一起记录。

- 运行样例并断言退出码 0：

```sh
node examples/reference/verification/frame-budget.mjs
```

- 在项目 verify 输出中断言 `metrics.frameP99Ms < 16.7`、`metrics.frameWorstMs < 200`、四个指标均为有限数字且 `perf.pass === true`；浏览器探针的 `run.metrics` 应保留这些数字。运行 `luna check`（配置了数值门槛时）并断言 `orchestration.quality.numbers.status === 'passed'`，缺少实测值应是 `failed` 或 `unconfigured` 而不是通过。
- 边界回归：把边界测试值换成 16.7 与 200，断言判定失败；换成 16.69 与 199.99，断言通过。基线检查：同一场景、同一环境重跑两次，报告样本数、p50/p95/p99 与 worst，并把实测值写进 `docs/STATE.md`；与上次基线相比若 p99 或 worst 超标，断言检查不通过。
- 冷启动单独验收：每次用新的浏览器 profile，断言 `__bootPerf.readyMs < 8000` 且首帧小于 50 毫秒（headless SwiftShader 首次可能超过 8 秒，此时记录环境差异并按真机基线评估，不能改写条目冒充通过）。

<!-- slice: sources -->
## 来源

**速查**　帧预算与长任务背景看 web.dev；打点时机看 MDN；16.7ms、200ms、50ms 与启动红线看本仓库闸门文档。

- [web.dev · Web Vitals](https://web.dev/articles/vitals)
- [web.dev · Optimize long tasks](https://web.dev/articles/optimize-long-tasks)
- [MDN · Window: requestAnimationFrame()](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
- 本仓库可运行样例：`examples/reference/verification/frame-budget.mjs`
- 相关内部切片：`design/07_fx#budget`、`design/11_ai#pathing-budget`、`design/12_subsystems#acceptance`
