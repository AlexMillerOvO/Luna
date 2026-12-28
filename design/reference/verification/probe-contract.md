# 探针契约：正例、反例与断言

**主题**　verification
**领域**　gameplay combat
**关键词**　probe contract 探针契约 探针 probes 正例 反例 counterexample assert path equals pass.exit 退出码 luna_check 行为验收 反例有效性

> 用正例证明行为成立、用反例证明断言能失败：两条命令各自退出成约定退出码、只输出一个 JSON，并按同一路径与同一取值类型比较。

<!-- slice: when -->
## 何时读我

**速查**　要给角色加行为验收，或 `luna_check` 报探针失败、反例无效、超时与未授权时读。

- 你要在 `roles/<role>.json` 的 `probes` 里声明一条可执行的行为验收，例如“失锁后暂停”“拾取后生命值上升”。
- `luna_check` 的 `orchestration.probes` 出现 `failed` 或 `skipped`，或者 `errors` 里有“反例无效”“退出 1，期望 0”“stdout 应只包含一个 JSON”。
- 需要把实测数字接入 `docs/quality.json` 的数值门槛，探针正例要额外输出 `metrics` 与 `parameters`。

**不适用**：文档与契约是否一致，用 `audit-docs.mjs`；主观观感先按 `design/12_subsystems#acceptance` 量化成数字；没有任何可执行判据的“感觉能玩”不应包装成探针。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　一条探针由 id、两条不同的 argv、共同退出码和单字段断言组成；断言值只能是数字、布尔或字符串。

- 角色文件：`probes` 数组，每项只允许 `id`、`run`、`pass`、`assert`、`counterexample`、`timeout_ms`、`browser` 七个字段；未知字段会被 `validateProbe` 拒绝。
- `id`：匹配 `^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$`，同一角色内不得重复；错误信息以“角色/id”前缀汇总。
- `run` 与 `counterexample`：两个不同的非空字符串 argv 数组，首项不能为空；命令在项目根执行，`shell: false`，所以路径空格要作为一个完整参数传入。首项写 `node` 时 Luna 会替换成当前 `process.execPath`。
- `pass.exit`：可选，整数 0–255，默认 0；正例与反例都要退出到这个码。反例不是“崩溃的构建”，而是一次正常跑完、但输出值与断言不同的执行。
- `assert`：必填对象，只含 `path` 与 `equals`。`path` 是点分隔的 JSON 字段路径（每段是字母、数字、下划线或连字符）；`equals` 只能是有限数字、布尔或字符串，不能是数组、对象或 null。
- `timeout_ms`：每条命令默认 10000 毫秒，可设 1–30000；`browser: true` 时上限提高到 90000。超时由父进程发送 SIGKILL，结果是失败而不是通过。
- 浏览器探针：`run` 与 `counterexample` 的 stdout JSON 都要带 `proof.source` 与 `proof.html`，各为 64 位小写十六进制 SHA-256；Luna 校验格式并检查所有探针是否对应同一构建。
- 运行前提：项目已 `git init` 且能读取工作区；`docs/STATE.md` 不得把状态列或独立状态键手写成 playable，状态由探针结果推导。

<!-- slice: steps -->
## 步骤

**速查**　先写能驱动真实模块的 verify 脚本，再用同一脚本的反向开关做反例，最后在角色文件登记并跑检查。

1. 把主张写成可观察字段：例如“失锁后暂停”对应 `state: "paused"`，“反例”对应禁用暂停处理后同字段为 `state: "playing"`。字段名与取值来自契约或 `docs/TUNING.md`，不要从实现里抄一个自己验证自己的常量。
2. 写项目的 `verify.mjs`：从真实模块驱动场景、收集结果，用 `process.stdout.write(JSON.stringify(...))` 只输出一个 JSON；诊断信息一律写 stderr；通过退出 0，不通过退出非 0。不要输出多段 JSON 或 `console.log("debug", ...)`，那会破坏 `JSON.parse(result.stdout)`。
3. 用命令行开关实现反例，例如 `--keep-lock` 或 `--broken`。反例脚本要正常退出（通常 0），输出同类型但不相等的值；例如正例 `state` 为 `"paused"`，反例为 `"playing"`。
4. 在角色文件登记探针，`assert.path` 指向字段，`assert.equals` 填期望值；参考 `examples/orchestration/roles/D4.json` 的 `lock-loss-pauses`。
5. 需要在数值门槛里使用实测值时，给正例 JSON 增加 `metrics`（每个值必须是有限数字）与 `parameters`；两者都必须是普通对象且序列化后各不超过 4096 字节。`assert` 只能判断一个原始值，范围判断交给 `docs/quality.json` 的 `lte`/`gte` 限制项，它读取已通过探针的 `run.metrics`。
6. 浏览器探针额外设 `browser: true`，并让正反例输出同一份源码与 HTML 摘要；把 `timeout_ms` 设在 90000 以内并给冷启动留足时间。
7. 运行检查：CLI 用 `luna check` 或 `luna check --role D4`；MCP 服务默认不执行探针，需在启动参数末尾加 `--allow-probes` 再调 `luna_check`。未授权时探针为 `skipped`，并产生“未授权执行行为探针”错误，不能当作通过。

汇总规则：`src/gates.mjs` 的 `probeReport` 逐条校验并执行；任何一条失败都会进 `errors`；同一角色重复 id 报“probe.id 重复”；没有探针只给警告“未配置行为探针，无法判定 playable”，但全局 `playable` 仍为 false。`gates()` 的全局 `playable` 仅当所有角色一起检查、`errors` 为空、Git 写入范围通过且至少有一条探针时为 true；单角色检查看 `rolePassed`，旧字段 `playable` 保守为 false，`projectPlayable` 为 null。`luna_check` 还把探针期间产物版本或工程内容发生变化判为失败，报告只描述本次检查时的状态。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行仓库样例即可看到正反例各退出 0、故障命令退出 2、以及反例无效与超时都被拒绝。

`examples/reference/verification/probe-contract.mjs` 用 `process.execPath` 把自身当作被测 verify 脚本反复 spawn，按 `src/gates.mjs` 的同一顺序检查退出码、JSON、点路径字段与类型。

```js
const probe = {
  id: 'lock-loss-pauses',
  run: ['node', 'src/input/verify.mjs'],
  pass: { exit: 0 },
  assert: { path: 'state', equals: 'paused' },
  counterexample: ['node', 'src/input/verify.mjs', '--keep-lock'],
};
```

```sh
node examples/reference/verification/probe-contract.mjs
```

预期退出码 0，并输出以 `ok` 开头的行，包括“子进程退出码：正例 0，故障例 2”“反例与断言相等被拒绝（反例无效）”和“类型不符、缺字段、非 JSON、超时均被拒绝”。

<!-- slice: failures -->
## 常见失败

**速查**　先看 Luna 的原始错误消息：它已经区分退出码、stdout 形状、字段缺失、类型不符、反例无效和超时。

- `stdout 应只包含一个 JSON`：脚本里混入了 `console.log` 或输出了两段 JSON。修法：日志写 stderr，最后只写一个 `JSON.stringify`。
- `counterexample 必须与 run 不同` 或 `counterexample 也满足断言，反例无效`：反例命令与正例相同，或开关没有真正禁用被测行为。修法：让反例走独立路径并确认字段值确实不同；用 `--keep-lock` 时输出应为 `"playing"` 而不是 `"paused"`。
- `counterexample 退出 1，期望 0`：把“坏实现”写成会崩溃的命令。修法：反例也应是正常完成并输出 JSON 的脚本，只是输出错误行为值；若要验证崩溃检测，另设一条正例期待非 0，而不是让反例退出 1。
- `run 退出 2，期望 0`：被测脚本失败。修法：先修实现或场景；如果确实要用非 0 作为通过条件，把 `pass.exit` 显式设为那个码，并保证 stdout 仍是合法 JSON。
- `输出缺少字段 state` / `字段 state 类型不符`：JSON 路径写错、值是对象或数字类型与 `equals` 不一致。修法：用 `assert.path` 指向原始值，`equals` 写同类型常量；数组和对象不接受。
- `run 执行失败 ETIMEDOUT`：命令卡住超过 `timeout_ms`。修法：查浏览器未关闭、`setInterval` 未清理、场景无限等待；把 `timeout_ms` 调到真实最慢路径之上（浏览器探针上限 90000），不要用 catch 后自动通过。
- `浏览器探针缺少源码或构建凭据` / `探针未验证同一构建`：正反例没有输出 `proof.source` 与 `proof.html`，或两次执行的构建摘要不同。修法：在同一轮构建后运行两条命令，统一从 `dist/index.html` 与源码计算摘要。
- `未授权执行行为探针`：MCP 服务没有 `--allow-probes`。修法：确认项目脚本可信后重启服务并允许探针；CLI 的 `luna check` 不依赖这个开关。
- `STATE.md…禁止手写 playable`：状态被手动写成 playable。修法：状态列填 partial 或 pending，playable 只由探针结果推导。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；项目里每条探针在 `luna_check` 中为 passed，且故意改错断言时能变红。

- 运行以下命令，退出码为 0：

```sh
node examples/reference/verification/probe-contract.mjs
luna check --role D4
```

- 在 `luna check` 的 JSON 报告里断言：`orchestration.probes.every(p => p.status === 'passed')`、`orchestration.rolePassed === true`、`orchestration.coverage.executed === orchestration.coverage.total`、`errors.length === 0`。全局检查时再断言 `orchestration.projectPlayable === true`，并检查每条探针的 `run.metrics` 与 `run.parameters` 存在且为有限数字/普通对象。
- 把正例输出里的 `state` 临时改成 `"playing"` 后重跑，断言出现“run 断言失败”且检查失败；改回来恢复通过。把反例命令换成与 `run` 相同，断言报“反例无效”。这一步证明断言不是摆设。
- 超时反例：给一条 `node -e "setInterval(() => {}, 1000)"` 的 run、`timeout_ms: 100`，断言结果失败且错误含 `ETIMEDOUT`。

<!-- slice: sources -->
## 来源

**速查**　退出码与子进程行为以 Node 官方文档为准；字段白名单、默认超时与比较规则以本仓库 `src/gates.mjs` 为准。

- [Node.js · Child process](https://nodejs.org/api/child_process.html)
- [Node.js · Process exit codes](https://nodejs.org/api/process.html#processexitcode)
- 本仓库可运行样例：`examples/reference/verification/probe-contract.mjs`
- 相关内部切片：`design/12_subsystems#input-pause`、`design/12_subsystems#acceptance`
