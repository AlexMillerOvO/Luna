# 机器可读信号

**主题**　verification
**领域**　gameplay level
**关键词**　__ready __errors __stats __fatal 机器可读信号 machine readable signals ready errors fatal stats __G 全局变量 引导脚本 错误捕获 伪就绪 假通过 verify 退出码

> 用 `window.__ready`、`__errors`、`__fatal`、`__stats` 与 `__G` 把启动结果交给 verify 脚本判断，让“首帧已画出”和“没有错误”各自成为独立证据。

<!-- slice: when -->
## 何时读我

**速查**　写 `dist/index.html` 的引导脚本或 `tools/verify.mjs`，或排查 verify 超时、伪就绪、假通过时读。

- 新项目搭脚手架，需要先有机器可读信号再做闸门，见 `orchestration/07_scaffold.md` 的步 2 与步 3。
- 页面已经能打开，但 `npm run verify` 在“没崩”和“能玩”之间没有区分能力，或者错误发生了却看不到。
- 队友报告 `__ready` 是 true、截图也有，但修改代码后没有任何检查失败；需要把信号读取与失败判定写严。

**不适用**：纯 Node 库或命令行工具没有 `window`，直接用 `spawnSync` 的退出码与 JSON 输出即可，不要伪造一套浏览器信号；行为真伪需要正反例探针，见 `design/reference/verification/probe-contract.md`。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　先决定四个全局量的类型与初始化时机，再写首帧和错误钩子；每个项目还要自定 `__stats` 的必填键。

- 构建产物：`dist/index.html`（单文件构建）或同等的可打开入口；验证前必须重新构建，防止读到旧产物。
- `window.__ready`：布尔，初始 false；只有第一帧真正渲染完成且没有必需模块失败时才置 true；置位后不回退。
- `window.__errors`：数组，初始空；捕获未处理异常、未处理 Promise 拒绝、模块自检/更新异常；建议每项为可序列化字符串，带阶段前缀。
- `window.__fatal`：`null` 或说明必需模块失败的字符串/对象；一旦置位，启动停止，`__ready` 保持 false。
- `window.__stats`：对象，初始空；各模块自检结果按模块名写入，例如 `stats.input = { ok: true, paused: true }`。脚手架只约定容器，键名与值的形状由项目在契约或 verify 中固定并断言。
- `window.__G`：依赖注入容器（ctx，见 `orchestration/07_scaffold.md`），通常包含 `time`、`events`、`rng` 等；verify 可只读地取用于定位，但不要用它绕过行为探针或改动游戏状态。
- verify 脚本：在页面加载后等待 `__ready === true || __fatal !== null`，读取快照，按“ready 为 true、fatal 为 null、errors 为空、必填 stats 满足”判定；约定退出码 0 通过、1 失败、2 未构建（脚手架约定，不是 Luna 探针契约本身）。

<!-- slice: steps -->
## 步骤

**速查**　初始化信号，挂错误钩子；启动失败写 fatal，首帧后置 ready；verify 等终态后一次性快照并判定。

1. 在引导脚本最前面初始化全局量：`window.__ready = false; window.__errors = []; window.__fatal = null; window.__stats = {};`，确保任何模块代码执行前它们已经存在。
2. 在装好渲染与模块后注册捕获：`window.addEventListener('error', (e) => window.__errors.push('window: ' + e.message))`、`window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason)))`；每个模块的 `update` 用 try/catch 包住，把错误写进 `__errors` 而不是只 `console.error`。`console.error` 不会自动变成未捕获异常，是否把它算失败要在 verify 中明确决策。
3. 启动阶段按顺序装配必需模块，失败时 `__fatal = '模块名: 原因'` 并停止，绝不能继续置 ready。非必需模块失败只记录到 `__errors`，记录后继续启动。
4. 模块自检通过后把结果写进 `__stats[模块名]`；值为可 JSON 序列化的布尔、数字、字符串或普通对象。ready 之后不要清空或重写 stats。
5. 在第一帧渲染函数返回后（例如首次 `requestAnimationFrame` 回调内）执行 `if (window.__fatal === null) window.__ready = true;`。不要用 `DOMContentLoaded` 或脚本末尾的同步代码代替首帧。
6. 把 ctx 赋给 `window.__G`，且只赋一次；探针只读使用，例如检查 `__G.time.frame >= 1`。
7. 写 verify：先处理构建缺失（退出 2），再打开页面并收集 console/pageerror；用带超时的等待函数等 ready 或 fatal；到终态后一次 `evaluate` 取 `{ready, fatal, errors, stats}` 快照，逐项判定。超时、fatal、errors 非空、必填 stats 缺失都退出 1，并在 stderr 打印原因与快照；stdout 留给一个 JSON 结果。最后把快照摘要作为正例 JSON 输出，交给角色探针的 `assert` 检查稳定的布尔或状态字段。

如果 `__errors` 在 ready 之后增长，ready 仍保持 true（已经画出的帧不能收回），所以 verify 的判定必须包含 `errors.length === 0`；只等 ready 的脚本会把后续更新异常当成通过。

<!-- slice: example -->
## 最小可运行例子

**速查**　仓库样例用纯状态机复现正常、异常、非致命失败与 ready 后异常四种路径，真实断言判定结果。

最小引导骨架：

```js
window.__ready = false; window.__errors = []; window.__fatal = null; window.__stats = {};
window.addEventListener('error', (e) => window.__errors.push('window: ' + e.message));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason)));
// 装配必需模块；失败时 window.__fatal = 'render: ...'; 并 return。
requestAnimationFrame(() => {
  render();
  window.__stats.render = { frames: 1 };
  if (window.__fatal === null) window.__ready = true;
});
```

`examples/reference/verification/ready-markers.mjs` 模拟同一状态机并打印四行 `ok`：正常启动 ready 置位且 stats 保留；必需模块失败时 fatal 置位、ready 保持 false；非必需失败时 ready 为 true 但有 `__errors`，判定仍失败；ready 后异常累积、stats 不被清掉、判定失败。

```sh
node examples/reference/verification/ready-markers.mjs
```

预期退出码 0。

<!-- slice: failures -->
## 常见失败

**速查**　伪就绪多因 ready 置位太早或异常被吞；假通过多因 verify 只看 ready，不看 fatal、errors 与 stats。

- **在 `main.js` 顶部就置 ready**：模块还没装配、首帧还没画，verify 立即通过。修法：移到首帧渲染完成之后；故意让必需模块抛错，确认 ready 仍为 false。
- **`catch` 里把错误吞掉或只 `console.warn`**：`__errors` 保持空数组，verify 认为干净。修法：记录为字符串并保留阶段名；不要存原始 `Error` 对象（序列化和比较都不可靠）。
- **fatal 后在 `finally` 或后续代码里仍置 ready**：页面白屏却通过。修法：fatal 分支直接返回，ready 的条件包含 `__fatal === null`。
- **只等 `__ready`**：fatal 时永远等不到 ready，只能等满超时；或者 ready 后异常增长仍通过。修法：等待条件为 `__ready === true || __fatal !== null`，判定同时要求 fatal 为 null、errors 为空。
- **verify 只判 ready**：与 `orchestration/04_gates.md` 记录的典型事故同型——敌人打不中、暂停键无效都能过。修法：加入行为探针和必填 stats 断言，参考 `design/12_subsystems#input-pause`。
- **stats 在 ready 时被重置或从未写入**：verify 拿到 `{}` 仍通过。修法：按模块名写入后保留，verify 对必填键逐个断言；stats 只是自检结果，不替代外部行为断言。
- **把 `console.error` 当成自动捕获的异常**：没有 `pageerror` 时仍可能漏掉。修法：在 verify 中收集 `console` 的 error 类型并按策略判失败，或让代码通过统一的 `recordError` 写入 `__errors`。
- **读取旧构建**：`dist/index.html` 没重建，信号来自上一版。修法：先 `npm run build`；verify 输出或记录本次 HTML 摘要用于绑定，见 `design/reference/verification/screenshot-evidence.md`。
- **`__G` 被 verify 改写**：检查过程本身改变游戏状态，结果不可重复。修法：`__G` 对探针只读；需要驱动场景时走契约中的显式入口并留下可复现命令。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；项目 verify 在正常构建退出 0、破坏必需模块退出 1，且结果 JSON 的四个字段满足明确条件。

- 运行样例，退出码为 0：

```sh
node examples/reference/verification/ready-markers.mjs
```

- 项目构建后运行 `node tools/verify.mjs`，断言退出码 0，且 stdout 可解析为 JSON 并满足 `ready === true`、`fatal === null`、`errors.length === 0`、`stats.input.ok === true`（键名按项目契约替换）。断言 `__G.time.frame >= 1`。
- 负向回归：故意让一个必需模块初始化抛错后重新构建，断言 `node tools/verify.mjs` 退出码为 1，输出中 `ready === false` 且 `fatal` 非空；恢复代码后再次退出 0。再在 ready 之后注入一次未捕获异常，断言 verify 仍失败，证明检查了 `__errors` 而不是只判 ready。
- 在浏览器控制台检查四个全局量都存在且类型正确（`__ready` 布尔、`__errors` 数组、`__fatal` 为 null 或错误说明、`__stats` 对象）；这是脚手架步 2 的判据。

<!-- slice: sources -->
## 来源

**速查**　错误事件与首帧时机看 MDN；信号类型与 verify 约定看本仓库的脚手架文档。

- [MDN · Window: error event](https://developer.mozilla.org/en-US/docs/Web/API/Window/error_event)
- [MDN · Window: unhandledrejection event](https://developer.mozilla.org/en-US/docs/Web/API/Window/unhandledrejection_event)
- [MDN · Window: requestAnimationFrame()](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
- 本仓库可运行样例：`examples/reference/verification/ready-markers.mjs`
- 相关内部切片：`design/12_subsystems#acceptance`、`design/12_subsystems#template`
