# 探针失败定位

**主题**　troubleshooting
**领域**　gameplay combat
**关键词**　探针 probe luna check 失败 红灯 断言 assert equals counterexample 反例 exit 退出码 timeout 超时 stdout JSON run 断言失败 反例无效 ETIMEDOUT 执行失败 ENOENT 环境失败 假失败 luna check 探针失败怎么定位是环境还是断言

> 把 `luna check` 的红灯拆成探针、环境、范围与基线四类，用失败行、退出码和 JSON 输出定位到具体脚本，修到退出码 0 且反例仍然不等于断言值。

<!-- slice: when -->
## 何时读我

**速查**　`luna check` 失败先读失败行：是 `run 断言失败`、退出码、JSON、超时，还是范围/契约/基线；改脚本前先确认探针本身有效。

- 适用：`luna check` 退出 1，或 MCP `luna_check` 返回 `isError`，且 `orchestration.probes` 中出现 `failed`。
- 适用：正例通过但反例被报 `反例无效`，或探针命令在别的机器报 `ENOENT`/`ETIMEDOUT`。
- 不适用：只有文档审计、契约生成物或 `scope 写入越界` 报错，探针状态全是 `passed`；先看对应章节。
- 不适用：`luna check` 退出 0 但 `orchestration.playable` 为 false；这通常是未建 Git、没有探针或只做了角色检查，先看 `playableBlockers`。
- 不适用：MCP 的 `luna_check` 把所有探针标成 `skipped` 且失败行是 `未授权执行行为探针`；这是启动参数问题，重启时加 `--allow-probes`。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　需要可用的 Node 与 Git、声明了 `probes` 的角色清单，以及能输出单个 JSON 的正反例脚本；MCP 还需启动时加 `--allow-probes`。

- 角色清单 `roles/<role>.json` 的 `probes` 项字段：`id`、`run`、`counterexample`、`assert.path`、`assert.equals`，可选 `pass.exit`、`timeout_ms`、`browser`；未知字段直接拒绝。
- `run` 与 `counterexample` 都是非空字符串 argv 数组，且不能完全相同；命令以项目根为 `cwd`，`shell: false`，stdin 关闭，stdout 只允许一个 JSON，stderr 可放日志。
- `run` 里的 `node` 会替换成当前 Node 的 `process.execPath`；其它可执行文件按宿主 PATH 查找。默认超时 10000 毫秒，非浏览器探针上限 30000，`browser: true` 上限 90000，超时用 `SIGKILL`。
- `assert.path` 是点分隔字段路径，数组下标可写成 `values.0`；`assert.equals` 只能是数字、布尔或字符串，正例严格等于它，反例必须同类型且不相等。
- `pass.exit` 默认 0；正反例的退出码都要等于它（反例靠断言值不同失败，而不是靠退出码失败）。
- 浏览器探针要输出 `proof.source` 与 `proof.html` 两个 64 位十六进制 SHA-256；同一轮检查的所有探针必须指向同一构建。MCP 默认不执行探针，须在启动参数加 `--allow-probes`。

<!-- slice: steps -->
## 步骤

**速查**　先跑 `luna check --role <角色> --json` 读出 `probes[]` 的 `status`/`error`，按错误文本定位到脚本；修完正例再确认反例仍然不等于 `equals`。

1. 在项目根运行 `luna check --role <角色> --json` 或全局 `luna check --json`，记录退出码。退出 1 表示 `failures` 非空；退出 2 是既没有 `docs/CONTRACTS.md` 也没有 `tools/selfcheck.mjs`；退出 0 只说明技术检查没有失败项。
2. 打开 JSON 的 `orchestration.probes`，按 `role` 与 `id` 找到失败项。`status` 为 `failed` 时读 `error`；`passed` 时 `run`/`counterexample` 各有 `exit` 与 `value`，浏览器探针还有 `proof`。`coverage.executed/total` 表示实际执行数。
3. 按 `error` 分类处理：
   - `run 断言失败，<path> 应为 <X>，实际为 <Y>`：被测实现输出与期望不符。先在项目根手动运行 `run` 的 argv 复现，再改实现或修正探针目标。
   - `run 退出 <N>，期望 <M>`、`run 执行失败 ENOENT`：查退出码或可执行文件；`ETIMEDOUT` 是超时（脚本挂起或机器太慢）；`stdout 应只包含一个 JSON` 是日志混进了 stdout。
   - `run 输出缺少字段 <path>`、`字段 <path> 类型不符`：JSON 形状或类型与断言不符。
   - `counterexample 也满足断言，反例无效` 或 `counterexample 退出 1，期望 0`：反例必须是“退出码仍符合 `pass.exit`，但断言值不同”；让它真正走到缺陷分支。
   - `探针实测字段无效 metrics` 或 `parameters`：`metrics` 的值必须全是有限数字，两个对象各自序列化后不超过 4096 字节。
   - `浏览器探针缺少源码或构建凭据`、`探针未验证同一构建`：补 `proof.source`/`proof.html` 摘要并确保正反例读取同一构建。
   - 校验类错误（`probe 未知字段`、`probe.id 重复`、`counterexample 必须与 run 不同`、`timeout_ms 应为 1–30000 间的整数`）：修清单，不要绕过。
4. 区分环境失败与真实失败：`run 执行失败 ENOENT` 可能是命令名/路径缺失，也可能只是 argv 写错，先把该 argv 手动跑一遍；`scope.status` 为 `unavailable` 或缺 Git 是环境告警，不进入探针错误列表。`luna check` 退出 0 但 `orchestration.playable` 为 false 时看 `playableBlockers`（如 `scope:unavailable`、`no-probes`）。
5. MCP 里 `luna_check` 的 `orchestration.probes` 全部 `skipped` 且失败行是 `未授权执行行为探针` 时，是服务未带 `--allow-probes`，不是脚本失败；重启服务授权后再验。
6. 修改探针脚本后若出现 `验收基线不一致，请复核增删项与断言`，这是 `docs/acceptance.json` 记录的探针/脚本摘要变了，不是断言失败；按 `tools/acceptance.mjs diff` 与 `approve` 流程重审基线，别用改 `assert.equals` 的方式让红灯变绿。
7. 复跑时同时核对：目标探针 `status` 为 `passed`，`run.value` 等于 `equals`，`counterexample.value` 仍不等于 `equals`；如果改完反例也相等，说明反例失效，必须重写反例。

<!-- slice: example -->
## 最小可运行例子

**速查**　仓库的 `test/gates.mjs` 可直接重放失败场景，`test/mcp.mjs` 重放真实示例的正反例与绿灯；示例探针见 `examples/orchestration/roles/D4.json`。

最直接的仓库样例是 `test/gates.mjs`，它构造临时项目并断言这些失败都会被识别：

```sh
node test/gates.mjs
```

期望最后一行是 `PASS gates · 失锁红绿、反例、拒绝未授权执行、超时、嵌套 Git、scope、STATE`，退出码 0。示例角色 `examples/orchestration/roles/D4.json` 的探针形状如下，`assert.path` 指到 JSON 顶层字段：

```json
{
  "id": "lock-loss-pauses",
  "run": ["node", "src/input/verify.mjs"],
  "counterexample": ["node", "src/input/verify.mjs", "--keep-lock"],
  "pass": { "exit": 0 },
  "assert": { "path": "state", "equals": "paused" }
}
```

在临时副本里把 `src/input/verify.mjs` 的 `player.state === 'playing'` 改成 `'never'` 后，`node bin/luna.mjs check --json` 退出 1，探针项为 `status: "failed"`、`error: "run 断言失败，state 应为 \"paused\"，实际为 \"playing\""`，失败行带 `D4/lock-loss-pauses` 前缀；原样恢复文件后退出 0，`counterexample.value` 仍是 `playing`。完整示例流程见 `MCP.md` 的「跑通失锁暂停示例」。

<!-- slice: failures -->
## 常见失败

**速查**　先读 `error` 再改代码：断言错先复现实现输出，退出码错改 `pass.exit` 或脚本退出，非 JSON 清 stdout 日志，超时查挂起或调 `timeout_ms`，反例无效就重写反例。

- **`counterexample 也满足断言，反例无效`**：反例输出与正例一样满足 `equals`。修法：让反例真正触发缺陷分支（如示例的 `--keep-lock`），并保持退出码等于 `pass.exit`；不要改 `equals` 迁就现有输出。
- **`counterexample 退出 1，期望 0`**：把反例写成“报错退出”而不是“断言值不同”。修法：反例也正常退出，但让目标字段变成另一个同类型值。
- **`run 退出 2，期望 0` 或 `run 退出 1，期望 0`**：脚本自身失败、参数错或 `pass.exit` 写错。修法：先手动运行 argv 看退出码；只有确实需要非零成功码时才改 `pass.exit`（须为 0–255 的整数）。
- **`run stdout 应只包含一个 JSON`**：脚本打印了调试日志、Banner 或多个 JSON。修法：日志全部写 stderr，stdout 只 `console.log(JSON.stringify(...))` 一次；`maxBuffer` 为 1 MiB，输出也别过大。
- **`run 执行失败 ENOENT`**：`run[0]` 在当前 PATH 找不到，或脚本路径相对 `cwd` 写错。修法：优先用 `["node", "相对项目根的脚本"]`，或核对可执行文件安装；`spawnSync` 不使用 shell，Windows 上 `.cmd` 不能直接当命令执行。
- **`run 执行失败 ETIMEDOUT`**：默认 10000 毫秒内没结束，或进程挂起。修法：先在本地计时运行；确需更长时设 `timeout_ms`（非浏览器 1–30000，浏览器 1–90000），修掉死循环而不是只加超时。
- **`run 输出缺少字段 <path>`、`字段 <path> 类型不符`**：JSON 形状变了或字段类型与 `equals` 不一致。修法：按 `assert.path` 核对真实输出；`equals` 只支持数字、布尔、字符串，不支持对象或数组。
- **`probe 未知字段 X`、`probe.id 重复`、`counterexample 必须与 run 不同`、`timeout_ms 应为 1–30000 间的整数`**：清单校验失败，整个探针记为 `failed`。修法：按报错改 `roles/<role>.json`，不要加未声明的自定义字段。
- **`探针实测字段无效 metrics` 或 `parameters`**：`metrics` 里混了字符串、无穷值，或对象序列化超过 4096 字节。修法：只保留有限数字的实测指标，参数精简到上限内。
- **`未授权执行行为探针`**：MCP 服务没有 `--allow-probes`，探针状态为 `skipped`。修法：授权可信项目后带参数重启服务；CLI 的 `luna check` 默认执行探针。
- **`验收基线不一致，请复核增删项与断言`**：探针清单或脚本摘要与 `docs/acceptance.json` 的最新基线不符，不是断言值失败。修法：确认改动合理后用 `tools/acceptance.mjs diff`/`approve` 重审基线；只是临时损坏脚本时应原样恢复。
- **`docs/STATE.md:<行> 禁止手写 playable，状态由探针推导`**：状态文档里手写了 playable。修法：删掉手写状态，playable 只看探针与闸门结果；这不是探针脚本问题。

<!-- slice: acceptance -->
## 验收

**速查**　`node test/gates.mjs` 与 `node test/mcp.mjs` 必须退出 0；临时示例里先让断言失败，恢复脚本后退出 0，且反例值仍不等于 `equals`。

```sh
node test/gates.mjs
node test/mcp.mjs
```

- 两条命令退出码都为 0；前者输出含 `PASS gates`，后者输出含 `✓ CLI / MCP 跨进程交接、旧 rev 拒绝、正反例及上下文重放`。
- 在临时副本（把 `examples/orchestration` 复制到临时目录并 `git init`）中，依次 `plan D4`、提交 `{"hp":100,"state":"paused"}` 的第 1 版、`plan D5`；此时 `node bin/luna.mjs check --json` 退出码 0，`orchestration.probes` 全为 `passed`，`orchestration.playable` 为 true。
- 备份 `src/input/verify.mjs` 后把 `player.state === 'playing'` 改成 `'never'`，重跑 `check --json`：退出码 1，`orchestration.probes` 中 `lock-loss-pauses` 为 `failed`，`error` 含 `run 断言失败`；原样恢复文件后退出码 0，`run.value` 为 `paused`，`counterexample.value` 仍为 `playing`（不等于 `paused`），探针状态 `passed`。
- 若改动探针脚本本身导致 `验收基线不一致`，按 `tools/acceptance.mjs diff` 与 `approve` 重新审批基线后再要求全绿；不要把基线失败当作断言失败。

<!-- slice: sources -->
## 来源

**速查**　行为契约看 `MCP.md` 的「行为和适配器」与 `orchestration/04_gates.md`，探针实现看 `src/gates.mjs`，验收回归看 `test/gates.mjs`。

- [Luna MCP 使用指南](../../../MCP.md) 的「行为和适配器」与「跑通失锁暂停示例」：探针退出码、断言、反例与浏览器凭据。
- [CLI.md](../../../CLI.md) 的「check —— 跑闸门」与「已知边界」：项目/标准模式与退出码。
- [orchestration/04_gates.md](../../../orchestration/04_gates.md) 的「红了先看哪里」：闸门失败的第一怀疑对象。
- 内部切片 `design/12_subsystems#input-pause`：输入失锁的正反例验收思路。
- 源码与测试：`src/gates.mjs`、`src/core/check.mjs`、`test/gates.mjs`、`test/mcp.mjs`。
- Node.js 文档：[child_process.spawnSync](https://nodejs.org/api/child_process.html#child_processspawnsynccommand-args-options)。
