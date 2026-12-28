# 试玩埋点与事件注册表

**主题**　verification
**领域**　gameplay balance
**关键词**　试玩埋点 playtest telemetry instrumentation 事件注册表 event registry manifest 稳定 id stable id 配对 pairing start end 参数白名单 whitelist 测试流量 testTraffic 个人信息 PII 跳过验证

> 先把事件清单与参数类型写成注册表，再按它接线；验证从实际事件流检查 id、配对、测试流量标记与隐私，漏项或跳过的范围都明确列出。

<!-- slice: when -->
## 何时读我

**速查**　要新增或修改试玩事件、怀疑数据漏配或重复，或要证明测试流量与正式统计隔离、事件不含个人信息时读。

- 给原型加第一组事件之前：先声明事件清单，再写发射调用，避免“先打点再补清单”造成未声明 id。
- 试玩数据出现开始与结束数量不等、同一局重复开始或结束、参数类型漂移，或测试数据混入正式统计。
- 评审隐私边界：参数里是否带入邮箱、玩家名、设备号、账号 id 或玩家自由输入。

**不适用**：页面是否 ready、console 是否有错属于 `ready-errors-stats` 的职责；本页不规定第三方埋点 SDK，也不替产品决定要采集哪些指标。只用项目自己的事件数组、console 或收集器即可，验证结论要说明事件流来源与时间。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备事件注册表、统一发射入口、真实遍历脚本、实际事件流、反例夹具与带源码摘要和时间的证据记录。

- **事件注册表**：每个事件有稳定 id（lower_snake_case，一经发布不改名、不复用已移除 id）、触发时刻、参数表（类型、枚举/范围/长度白名单、必填项）、开始/结束配对关系与 schema 版本。
- **统一发射入口**：所有事件经过同一个 helper，它读取注册表并组出信封 `{ id, ts, testTraffic, params }` 或项目等价结构；`testTraffic` 由明确的测试配置/环境注入，不由用户输入控制。
- **真实遍历脚本**：从启动到开始、进度变化、胜利/失败/退出的实际路径；用公开输入或为测试准备的公开入口驱动，固定种子与时间。
- **实际事件流**：从运行中的原型捕获，不以源码 grep 代替；记录文件或内存数组的来源、采集时间、当前构建摘要与源码 mtime/digest。
- **反例夹具**：未声明 id、未声明参数、缺少结束、孤立结束、重复开始/结束、测试流量标记错误、PII 字段名与值、错误类型/枚举各一份。
- **期望与跳过清单**：遍历应覆盖的声明事件和结局来自原型设计；未驱动的界面或结局先登记，验证后移到通过项。

<!-- slice: steps -->
## 步骤

**速查**　先写注册表并让 manifest 过门禁，再经唯一发射入口接线；随后驱动真实路径，从事件流核对配对、类型、标记与隐私，并跑反例。

1. 先盘点界面、尝试与结局，再写注册表：事件 id、触发时刻、参数类型与白名单、开始/结束关系。已有事件族能表达的时刻不复刻新事件；新增只在清单之后进行，移除用退役标记而不是重用 id。
2. 写统一发射入口与校验器，再接线：未知 id、未声明参数、缺失参数、错误类型、超出枚举/范围、疑似 PII 的字段名或值都拒绝；不把 `"50"` 自动转成数字，不静默丢字段。manifest 自身先通过稳定 id 与参数规则检查。
3. 把调用放在状态转移或数据变更的汇合处：取得控制权时发开始，进度或资源真正变化时发对应事件，所有终止路径（胜、负、退出、跳过）都发结束；异常和重开也要关闭已打开的开始，重复触发由转移守卫拦住，不能每帧或每个点击回调各发一次。
4. 用真实路径采集并核对事件流：逐条检查 id 在清单内、参数通过类型与白名单、开始/结束按嵌套顺序配对、没有重复开始或结束、测试流标记一致、没有 PII；同时核对计数与完整路径（例如 `run_start → level_start → progress_changed → level_end → run_end`），而不是只看“有事件”。
5. 把反例流喂给校验器：未声明 id、漏结束、重复开始/结束、标记错误、PII 字段名与值、参数类型错误都要得到失败结果；把警告当通过或只做人工检查不算通过。
6. 写报告：列出事件数、配对数、路径、命令与退出码、事件流来源与时间、构建/源码摘要。证据时间必须严格晚于它声称验证的最新接线源码 mtime；未驱动的事件或界面写进 `未验证/跳过`，不得写成已通过，源码或事件定义变更后重跑。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行 `telemetry-registry.mjs`：5 个声明事件、10 条合法流通过，未声明 id、漏配对、重复开始/结束、标记错误与 PII 都被拒绝。

仓库样例 `examples/reference/verification/telemetry-registry.mjs` 用纯 Node 对象声明注册表，并实现零依赖的校验器与反例流。

```sh
node examples/reference/verification/telemetry-registry.mjs
```

样例注册表声明 `run_start`、`level_start`、`progress_changed`、`level_end`、`run_end` 五个事件，参数带枚举白名单或整数范围。合法模拟流共 10 条：两局都走 `run_start → level_start → progress_changed → level_end → run_end`，第一局胜利、第二局失败；校验结果为 `ok === true`、错误数为 0、`run` 配对 2 次、`level` 配对 2 次、路径与预期数组完全相等、`testTraffic === true`。

反例断言各自得到明确的错误码：

- 未知事件 id 得到 `undeclared_event_id`；未知参数得到 `undeclared_param`；漏掉最后的结束得到 `unclosed_start`；孤立结束与重复结束分别是 `unmatched_end`、`duplicate_end`；重复开始是 `duplicate_start`。
- 测试流中混入未标记事件得到 `test_marker_mismatch`；全标为 `false` 的生产流在 `{ test: false }` 下通过，反过来则失败。
- 参数名 `email` 或 `playerName` 得到 `pii_param`，参数值写成邮箱得到 `pii_value`；参数类型写成字符串、枚举越界分别得到 `invalid_param_type`、`invalid_param_enum`。
- 注册表本身若声明 PII 字段或非稳定 id，manifest 门禁先失败（`manifest_pii_param`、`unstable_event_id`），不会进入事件校验。

样例只用 Node 内置断言，不引入第三方埋点 SDK；浏览器项目可复用同一套清单与校验逻辑，输入换成自己的事件数组或 console 捕获。

<!-- slice: failures -->
## 常见失败

**速查**　漏配对多因异常/重开路径没关、重复多因入口不设守卫、数据脏多因没有清单门禁与 PII 校验；旧证据则登记源码摘要与时间后重跑。

- **未声明 id 也能进入事件流**：发射时随手拼字符串，校验器只做类型检查。修法：发射入口先查 manifest，未知 id 记 `undeclared_event_id` 并拒绝，反例必须变红。
- **开始多、结束少**：正常路径发了结束，退出、异常、重开或跳过路径没发。修法：结束放在统一的终止路径或 `finally`，流末尾检查未闭合开始（`unclosed_start`），未闭合的遍历不能算通过。
- **同一局重复开始或重复结束**：点击回调或渲染循环重复调用，重开又发一次开始。修法：状态转移守卫拦住重复事件，校验器保留 `duplicate_start`、`duplicate_end` 反例。
- **测试流量没标记或标记错**：`testTraffic` 缺省、由用户输入决定，或只在部分事件上设置。修法：在信封层统一盖标记，由测试配置注入；测试流与生产流分别断言预期值，混合流判失败。
- **个人信息泄漏**：参数里带邮箱、玩家名、账号/设备 id、自由文本，或只在字段名上规避。修法：manifest 只声明子集白名单，校验器同时拒绝 PII 字段名与值，只保留计数、档位等聚合信息。
- **参数类型悄悄漂移**：`value: "50"` 仍被接受，或新枚举值没有进清单。修法：先改 manifest 再改发射，校验器严格按类型/枚举/范围拒绝，不自动转换。
- **用读源码代替读事件流**：源码里有调用，但实际遍历根本没触发，或只覆盖了胜利路径。修法：驱动真实路径并对实际捕获的 id、顺序、配对与计数断言，未驱动的部分列 `未验证/跳过`。
- **验证结果早于最后一次改动**：改了接线或参数后沿用旧输出、旧构建。修法：记录源码 mtime/digest 与事件流来源/构建摘要，要求输出时间严格晚于最新源码，否则重跑。
- **为验证引入第三方埋点 SDK**：验证只需要本地事件数组、console 或项目自有收集器；不要为此新增依赖或服务接入。

<!-- slice: acceptance -->
## 验收

**速查**　运行 `telemetry-registry.mjs` 退出 0，合法流通过且每条反例都得到对应错误码；真实项目的证据时间晚于最新源码并单列未验证项。

```sh
node examples/reference/verification/telemetry-registry.mjs
```

- 断言退出码为 0，stdout 包含 `ok manifest gate: 5 events`、`ok valid stream: 10 events, run pairs=2, level pairs=2`、`ok undeclared event id rejected (undeclared_event_id)`、`ok missing start/end pair rejected (unclosed_start, unmatched_end)`、`ok duplicate start and duplicate end rejected (duplicate_start, duplicate_end)`、`ok test traffic marker enforced in test and production modes (test_marker_mismatch)`、`ok PII param name and PII value rejected (pii_param, pii_value)` 与 `ok param type and enum whitelist enforced (invalid_param_type, invalid_param_enum)`。
- 断言合法流的校验报告满足 `ok === true`、`errors.length === 0`、`pairs.run === 2`、`pairs.level === 2`、`path` 与两条预期路径逐项相等、`testTraffic === true`；每条反例报告必须 `ok === false` 且包含上述错误码，不能以警告代替失败。
- 项目接入后从实际运行捕获事件流，断言每个 id 在 manifest 内、参数通过白名单、开始/结束完全配对、测试标记符合本次运行、没有 PII；再核对事件计数与遍历路径覆盖了所有已驱动结局。没有发射或没有驱动的声明事件与界面列入 `未验证/跳过`，不得写成通过。
- 证据纪律：记录本次命令、退出码、事件数/配对数、事件流来源与采集时间，以及被验证接线源码的 mtime/digest 和构建摘要；断言证据时间严格晚于最新源码 mtime 且摘要与当前文件一致。任何事件定义、参数或调用点变化后，旧结果作废并重跑。

<!-- slice: sources -->
## 来源

**速查**　参数 schema 与隐私最小化看 JSON Schema 与 OWASP 日志指南；断言用法看 Node 文档；注册表先行与流验证看本仓库验证页与样例。

- [OWASP Cheat Sheet Series · Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [JSON Schema · Understanding JSON Schema](https://json-schema.org/understanding-json-schema/)
- [Node.js · Assert](https://nodejs.org/api/assert.html)
- 本仓库可运行样例：`examples/reference/verification/telemetry-registry.mjs`
- 方法要点（注册表先行、统一 id、开始/结束配对、测试流量标记、实际流验证、未验证项单列）吸收自事件注册表与试玩验证类工程指南，已改写为 HTML 原型语境；不引入第三方埋点 SDK 或服务端组件。
- 相关内部切片：`design/reference/verification/ready-errors-stats#when`、`design/reference/verification/probe-anti-patterns#acceptance`、`design/reference/verification/screenshot-evidence#acceptance`
