# luna-bootstrap

**Use when**：要新建 Luna 工程、把玩法想法落成单文件 HTML 原型，或第一次让项目通过 `luna check`。
**Not for**：已有工程上的单个事件、接口或探针修改。

## 什么时候用

- 空目录或只有想法，需要可启动、可检查、可派活的工程骨架。
- 已有 HTML 原型但缺少契约、角色声明或可执行的验收命令。
- 不清楚单文件构建、就绪信号和最小闸门先做哪一步。

## 执行

1. **看环境**。在目标目录或父目录运行：

   ```sh
   luna doctor
   ```

   Node 需 ≥16；git 可选（影响提交钩子与范围审计）。有 `✗` 时先修环境，不要硬跑。

2. **建工程**（已有工程可跳过）：

   ```sh
   luna init my-game --git
   cd my-game
   luna check
   ```

   `init` 会生成 `AGENTS.md`、`docs/` 契约与状态骨架、适配入口。先让 `luna check` 退出码为 0。

3. **按脚手架做最小 HTML 原型**。读 `<SKILL_DIR>/luna/orchestration/07_scaffold.md` 的步 1–3：

   - 用 Vite + `vite-plugin-singlefile`（或等价方案）把 JS/CSS/依赖内联为 `dist/index.html`，确保 `file://` 直接打开可运行。
   - 在入口脚本挂机器可读信号：`window.__ready`、`window.__errors`、`window.__fatal`、`window.__stats`。
   - 写项目自己的 `tools/verify.mjs`：用无头浏览器打开构建产物，等 `__ready`，读取错误并断言，用退出码 0/1 给结论。先让它对坏代码退出非 0，再让它对好代码退出 0。

4. **声明契约与角色**（需要多模块或并行时）。在 `docs/contracts.json` 写接口/事件，运行 `luna gen docs/contracts.json docs/CONTRACTS.md`；在 `roles/<角色>.json` 写 `scope`、`produces`、`probes`。最少先有一个角色和一条正例/反例探针，参考 `<SKILL_DIR>/luna/examples/orchestration/roles/D4.json`。

5. **过闸门**：

   ```sh
   luna check --json
   ```

   退出码 0 且 `failures` 为空；有角色时看 `orchestration.probes` 与 `playable`。

6. **交接**。只汇报实际跑过的命令、退出码、关键输出；没有运行过的构建或探针不要标为完成。

## MCP 路径（有 `luna_*` 工具时）

- `luna_check`：在已授权的会话里运行全项目检查；需要角色范围时传 `{"role":"D4"}`。
- `luna_run_plan` / `luna_plan`：查看批次、生成角色包。
- 没有 MCP 时用上面的 CLI，功能等价。

## 完成条件

- `luna doctor` 无阻塞项；`luna init` 后 `luna check` 退出码 0。
- 工程有能构建的单文件 HTML 产物、机器可读就绪信号，以及一个会随坏代码变红的验证脚本。
- 能复述当前版本与最少下一步（先验证哪个假设）；契约或角色有改动时 `luna check` 仍为 0。
