# 探针反模式

**主题**　verification
**领域**　gameplay combat
**关键词**　假阳性 probe anti-patterns 探针反模式 只判 ready 写死坐标 期望值 没有反例 timeout 伪装通过 热启动 冷启动 本机时序 断言值 双计 假通过 改写

> 识别那些能让闸门变绿却证明不了行为的探针，并用有区分力的正例、反例和确定性输入把它们改写。

<!-- slice: when -->
## 何时读我

**速查**　评审 `roles/*.json` 的探针、闸门长期全绿却 bug 反复出现，或探针偶发通过、超时才过时读。

- 你要评审队友的探针与 verify 脚本，判断它能否真的在行为被破坏时变红。
- 刚刚发现“ready 是 true、截图也有，但玩家根本玩不了”，需要回查探针为什么没抓到。
- 现有探针偶发失败或偶发通过，想区分是环境抖动还是断言本身没有区分力。

**不适用**：项目还没有任何探针或探针字段非法，先按 `design/reference/verification/probe-contract.md` 把契约写对；没有可执行判据的验收问题先量化再谈探针。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备现有探针、verify 脚本、一次通过和一次失败的检查报告，以及每个行为主张的反例开关。

- 现有 `roles/<role>.json` 探针定义与 `src/gates.mjs` 返回的 `errors`、`probes[].status`；一次失败的 `luna check` 或 `luna_check` 报告最有价值。
- 行为主张清单：每条探针到底证明什么、什么改动会让它失败。写不出“怎样才失败”的主张不应成为唯一闸门。
- 可复现的环境：固定种子、视口、构建摘要；冷启动每次新浏览器进程/用户目录，热启动结果只作对照。
- 反例能力：同一套被测逻辑提供一个开关（如 `--keep-lock`、`--broken`、`--stale-shot`），使其正常退出并输出与期望不同但同类型的值。
- 独立期望来源：设计文档、契约、`docs/TUNING.md` 或明确的测试夹具；不要从被测模块的导出常量复制期望值到探针里。

<!-- slice: steps -->
## 步骤

**速查**　先给每条主张写出反例，再把期望挪到独立来源、把等待改成状态条件、把冷热分开，最后重跑检查。

1. 对每条探针写一句可证伪的主张，例如“指针锁从有到无后下一帧 `state` 为 `paused` 且 `hp` 不变”。删掉只判 `ready`、只判“页面能开”的主张，它们证明不了玩法。
2. 先做反例：用开关关掉被测行为，确认命令以 `pass.exit`（默认 0）退出并输出合法 JSON，同一字段与正例类型相同、值不同。反例不成立时，先修探针，不要继续看正例。
3. 把期望值从实现中拆出来：期望来自契约/设计/调参文档或单独夹具；探针只输出观测到的原始值，由 `src/gates.mjs` 的 `assert.path`/`equals` 比较。不要把脚本自身的 `ok` 与 gates 的比较叠加当成两份独立证据。
4. 删除固定坐标与固定等待：位置从场景数据或契约入口读取，等待改为 `waitForFunction` 或明确的业务状态；时间敏感逻辑注入固定步长序列或假时钟，随机用固定种子。
5. 让超时显式失败：等待函数超时后打印快照并以非 0 退出，绝不 catch 后打印期望值继续；外层 `timeout_ms` 设在真实最慢路径之上，Luna 对超时的进程直接 SIGKILL 并判失败。
6. 冷启动与热启动分开：冷启动测 `__bootPerf` 时每次新浏览器进程与新用户目录；稳定期帧时间先预热再采样。不要把热启动缓存下的好数字写进冷启动基线。
7. 把一次失败时的断言值、实际输出、stderr 与命令原样保存到回报；修复后用同一命令在干净环境重跑，确认正例通过、反例输出相反值，且 `luna_check` 的 `errors` 为空。

<!-- slice: example -->
## 最小可运行例子

**速查**　下面给出七组改写前后对照；运行 `probe-contract.mjs` 可验证正反例与退出码模型。

**反例一：只判 ready。** 页面崩溃后没置 ready 会超时，但如果 ready 置早了或中途报错，闸门仍然绿。

```js
// 改前
const ok = await page.evaluate(() => window.__ready === true);
process.exit(ok ? 0 : 1);
```

```js
// 改后：状态、fatal、errors 与行为字段一起判定
const s = await page.evaluate(() => ({
  ready: window.__ready === true, fatal: window.__fatal ?? null,
  errors: [...(window.__errors || [])], paused: window.__stats?.input?.paused === true,
}));
const ok = s.ready && s.fatal === null && s.errors.length === 0 && s.paused;
process.stdout.write(JSON.stringify({ ready: s.ready, paused: s.paused }));
process.exit(ok ? 0 : 1);
```

**反例二：写死坐标。** 关卡重排后钥匙不在 `(320, 240)`，探针失败但游戏本身没问题；反过来也可能点到别的东西造成假通过。

```js
// 改前
await page.mouse.click(320, 240);
```

```js
// 改后：从场景契约读目标位置；世界坐标先经项目相机换算成屏幕坐标
const target = await page.evaluate(() => {
  const o = window.__G.level.objectives.find((x) => x.id === 'key');
  return window.__G.camera.worldToScreen(o.position);
});
await page.mouse.click(target.x, target.y);
// 再按可观察结果断言，例如 __stats.input.keyPicked === true
```

**反例三：没有反例或反例无效。** `counterexample` 与 `run` 相同会被字段校验拒绝；`--broken` 仍输出 `paused` 会报“反例无效”；反例退出 1 会报“counterexample 退出”。

```json
{
  "id": "lock-loss-pauses",
  "run": ["node", "src/input/verify.mjs"],
  "pass": { "exit": 0 },
  "assert": { "path": "state", "equals": "paused" },
  "counterexample": ["node", "src/input/verify.mjs", "--keep-lock"]
}
```

启用 `--keep-lock` 后脚本必须退出 0 并输出 `{"state":"playing"}`，这样才证明“暂停”断言抓得住“失锁未暂停”的缺陷。

**反例四：timeout 伪装通过。** 等待超时被 catch 后仍打印期望值并退出 0，卡死的页面也能通过。

```js
// 改前
const ready = await waitReady(3000).catch(() => false);
process.stdout.write(JSON.stringify({ state: 'paused' }));
process.exit(0);
```

```js
// 改后：超时是失败，输出真实快照
let timedOut = false;
try {
  await page.waitForFunction(
    () => window.__ready === true || window.__fatal !== null,
    null, { timeout: 30000 },
  );
} catch { timedOut = true; }
if (timedOut) { console.error('ready timeout'); process.exit(1); }
```

外层角色探针设 `timeout_ms` 至少覆盖浏览器启动、等待与截图（上限 90000）；脚本内等待 30 秒，给失败留出打印快照和关闭浏览器的时间。卡死时 Luna 超时错误应为 `run 执行失败 ETIMEDOUT`。

**反例五：热启动当冷启动。** 复用上一轮的页面或浏览器 profile，着色器缓存让首帧看起来极快，误导出错误的默认画质。

```js
// 改前：复用同一浏览器进程里的旧页面
const cold = await warmPage.evaluate(() => window.__bootPerf.readyMs);
```

```js
// 改后：每次冷启动新进程、新 context
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true || window.__fatal !== null);
  const boot = await page.evaluate(() => window.__bootPerf);
  // 断言 boot.readyMs < 8000 等阈值，并与单独记录的热启动基线分开
} finally {
  await browser.close();
}
```

**反例六：测试依赖本机时序。** `waitForTimeout` 加真实 `requestAnimationFrame` 时长在小机器上偶发失败，在快机器上又可能提前通过。

```js
// 改前
await page.waitForTimeout(500);
assert.equal(await page.evaluate(() => window.__stats.input.paused), true);
```

```js
// 改后：等状态谓词；逻辑正确性用固定步长序列驱动
await page.waitForFunction(() => window.__stats?.input?.paused === true, null, { timeout: 5000 });
// 步进器测试见 examples/reference/runtime/fixed-step-loop.mjs
```

**反例七：断言值与探针双计。** 探针脚本用被测模块的常量算期望、或输出自己算好的 `ok: true`，角色文件再断言 `ok` 为 true；看起来有两层断言，实际只有实现自己证明自己。

```js
// 改前：期望从被测模块导出，ok 与实现同源
import { PAUSED } from './src/input/state.mjs';
const state = readState();
process.stdout.write(JSON.stringify({ ok: state === PAUSED, state }));
```

```js
// 改后：只输出原始观测，期望由契约驱动的探针声明给出
const state = readState();
process.stdout.write(JSON.stringify({ state }));
// 角色探针：assert: { path: "state", equals: "paused" }
```

期望值 `"paused"` 来自契约/设计（见 `design/12_subsystems#input-pause`），不是从实现里导入的常量；脚本只额外校验自己才能知道的完整性条件（摘要、退出码、文件存在），且只计一次。

运行零依赖样例验证探针本身：

```sh
node examples/reference/verification/probe-contract.mjs
```

预期退出码 0，输出包含“反例与断言相等被拒绝（反例无效）”和“类型不符、缺字段、非 JSON、超时均被拒绝”。

<!-- slice: failures -->
## 常见失败

**速查**　症状是“全绿但坏了”或“忽绿忽红”；对应原因分别是断言没覆盖行为、反例无效、时序/环境不确定。

- **闸门全绿但缺陷仍在**：探针只判 ready、只判截图存在或断言点不是行为结果。修法：按反例一、二、七改成行为字段与独立期望；为缺陷补一条反例证明会变红。
- **反例无效**：反例与正例命令相同、开关没生效、反例退出非 0。修法：按反例三确认退出码等于 `pass.exit`、JSON 合法、字段类型相同且值不同。
- **超时的页面反而通过**：脚本吞掉超时并输出期望值。修法：按反例四让超时退出非 0；检查所有 catch 是否在失败路径里继续写成功 JSON。
- **同一份代码换台机器就失败**：固定坐标、固定睡眠、真实时间或并行资源竞争。修法：读场景数据、等状态谓词、注入固定步长、固定种子与视口。
- **冷启动数字好得离谱**：复用浏览器进程/缓存，把热启动写成冷启动。修法：按反例五每次新浏览器进程与新用户目录，冷热结果分栏记录；预热帧从稳定期帧时间中丢弃。
- **探针依赖实现自身的常量**：模块改常量后期望跟着改，检查永远通过。修法：按反例七把期望移到契约或文档，探针只输出原始值。
- **引入多层“自检”互相盖章**：verify 报 `ok`、角色探针断言 `ok`、报告再据此判通过，实际上同一份实现输出被数了三遍。修法：一处比较（Luna 的 `assert`），脚本只输出观测与它独有职责的完整性检查结果。

<!-- slice: acceptance -->
## 验收

**速查**　改写后正例过、反例反向、超时失败；两份零依赖样例退出 0，`luna check` 对同一行为给出稳定结论。

- 运行两个仓库样例，退出码都应为 0：

```sh
node examples/reference/verification/probe-contract.mjs
node examples/reference/verification/ready-markers.mjs
```

- 对改写后的项目运行 `luna check --role D4`，断言退出码 0、`orchestration.rolePassed === true`、`orchestration.probes.every(p => p.status === 'passed')`、`errors.length === 0`；再运行全局 `luna check`，断言 `orchestration.projectPlayable === true`（若其他角色或 Git 范围未通过，先解决对应阻断项，不得跳过）。
- 区分力断言：在临时副本中把被测行为改坏（例如让失锁不暂停），重跑同一命令并断言正例失败；跑反例命令断言它退出 0 且输出 `state: "playing"`；把等待改成卡死场景，断言 `timeout_ms` 后报 `ETIMEDOUT` 而非通过。恢复后三处都回到预期状态。
- 稳定性：同一构建、同一环境连续运行两次探针，断言两次退出码与 JSON 中的行为字段一致；冷启动与稳定期帧时间分开记录，不把热启动数字当冷启动结果。

<!-- slice: sources -->
## 来源

**速查**　超时与等待语义看 Playwright；帧时间与后台页行为看 web.dev 与 MDN；正反例约定看本仓库 `src/gates.mjs` 与设计切片。

- [Playwright · Timeouts](https://playwright.dev/docs/test-timeouts)
- [web.dev · Optimize long tasks](https://web.dev/articles/optimize-long-tasks)
- [MDN · Document: visibilitychange event](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event)
- 本仓库可运行样例：`examples/reference/verification/probe-contract.mjs`、`examples/reference/verification/ready-markers.mjs`
- 相关内部切片：`design/12_subsystems#input-pause`、`design/12_subsystems#pitfalls`、`design/00_pipeline#acceptance`
