# luna-contract

**Use when**：新增或修改模块、事件、`ctx` 字段、事件载荷、接口版本或 `docs/contracts.json`。
**Not for**：只改实现细节、不改任何对外接口或契约的普通代码修改。

## 什么时候用

- 要加一个事件，或改已有事件的载荷、发送方、接收方。
- 两个模块集成时接口对不上，或 `luna check` 报幽灵事件、未记录事件、空监听、模块表错误。
- 要改接口 schema 或运行 `luna migrate` 升级契约版本。

## 执行

1. **读当前接口，不凭记忆**。在项目根运行：

   ```sh
   luna get event:<事件名>
   luna get module:<模块名>
   luna check --json
   ```

   契约的唯一来源是 `docs/contracts.json`；`docs/CONTRACTS.md` 由它生成。先看 `<SKILL_DIR>/luna/CLI.md#cli` 的 `add` / `set` / `resolve` / `migrate` 与 `<SKILL_DIR>/luna/orchestration/03_contracts.md#contracts` 的五件套规则。

2. **用命令改，不手改生成的 Markdown**：

   ```sh
   luna add event <name> --payload "{...}" --from <模块> --to <模块[,模块]> [--status ok|one-way|pending]
   luna set event <name> --status ok|one-way|pending [--payload "{...}"] [--from ...] [--to ...]
   luna add module <name> [--group D1] [--signature "..."]
   ```

   重名会被拒绝；改完用 `luna gen docs/contracts.json docs/CONTRACTS.md` 重新生成。契约冲突时用 `luna resolve <contracts.json>`，但同键内容不同仍需人工判断，合并不会猜语义。

3. **让代码两端一致**。新事件要在代码里 `emit` 与 `on`；新模块要有 `src/<name>/index.js` 并导出工厂；只通过 `ctx` 取依赖，跨模块通信只用事件。文档标 `ok` 却只接一端、标 `pending` 却已接线，`check` 都会报红。

4. **涉及接口版本升级**：

   ```sh
   luna migrate docs/contracts.json --interface <接口> --schema <新 schema 文件>
   ```

   schema 有独立版本号；不要擅自改 `package.json` 的发布版本。

5. **复验**：

   ```sh
   luna check --json
   luna gen docs/contracts.json docs/CONTRACTS.md
   ```

   退出码 0，`contracts` 为 `ok`，`failures` 为空。

## MCP 路径

接口修改主要走 CLI（上面的 `add` / `set` / `gen`）。有 MCP 时可用 `luna_check` 复验、`luna_plan` 看角色包里的契约与输入；不要在没读当前版本的情况下直接覆盖产物。

## 完成条件

- `docs/contracts.json` 与生成的 `docs/CONTRACTS.md` 一致，`luna check` 退出码 0。
- 事件发送/接收两端、模块实现与契约表一致；无幽灵事件、无空监听。
- 接口 schema 或版本已按需要升级，并在交付说明里写清新增/变化的字段与兼容性。
