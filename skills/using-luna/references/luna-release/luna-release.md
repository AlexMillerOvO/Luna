# luna-release

**Use when**：用户问能不能发布、`releaseReady` 为什么是 false，或要建立/审批 `docs/acceptance.json` 验收基线。
**Not for**：日常 `luna check`、写普通探针（用 `luna-gate`），或擅自打 tag / 发布版本。

## 什么时候用

- 项目已有角色探针，要固定必测项与脚本摘要，作为发布前基线。
- 需要解释 `releaseBlockers`，确认六个质量维度是否满足，或 `docs/release-profile.json` 要求的维度。
- 要运行 `release-check --baseline` 并给发布结论。

## 执行

1. **先确认基础检查是绿的**：

   ```sh
   luna check --json
   ```

   回顾 `orchestration.quality` 的六个维度：`contracts`、`behavior`、`design`、`numbers`、`experience`、`regression`；任一 required 维度 failed 或必需但 `unconfigured` 都会阻止发布。没有 `docs/release-profile.json` 时只能得到技术结果，不能得到发布就绪状态。

2. **查看/建立验收基线**（在 Luna 包根执行 `<SKILL_DIR>/luna/tools/acceptance.mjs`）：

   ```sh
   node <SKILL_DIR>/luna/tools/acceptance.mjs diff /项目目录
   node <SKILL_DIR>/luna/tools/acceptance.mjs approve /项目目录 <expected> <执行人> "变更理由" <独立复核人> <变更类型> <来源>
   ```

   `docs/acceptance.json` 记录必测项、脚本摘要与历史；批准需要独立复核人、变更类型与来源；有发布档案时复核人必须与档案 `reviewer` 一致。摘要不能验证身份，也不能追踪脚本间接导入的依赖。

3. **发布前检查**：

   ```sh
   luna release-check /项目目录 --baseline "<版本>:<摘要>" --json
   ```

   退出码 0 才算通过。缺少基线、基线漂移、探针失败或质量门槛不满足时退出非 0，按返回的阻断原因逐条处理。

4. **实验/数值门槛**：`docs/quality.json` 可要求特定数值或实验；数值取自已通过探针的 `metrics`，预测值与实测值分开。实验门槛与统计判定见 `luna-simulate` 与 `<SKILL_DIR>/luna/MCP.md#release`。

5. **结论**：只报告实际命令、退出码、required 维度与阻断项。打 tag、改版本号或发布由发布者明确授权，不擅自执行。

## MCP 路径

`luna_check` 返回检查结果；`luna_experiment` 用于登记/读取实验；`luna_job_status` 查看验收请求与用时。发布基线的 diff/approve 与 `release-check` 使用上面工具脚本或 CLI。

## 完成条件

- `luna check --json` 与 `luna release-check --json` 的真实结果（退出码、`releaseReady`、`releaseBlockers`、质量维度）。
- 有基线变更时记录 `expected`、执行人、复核人、变更类型与来源；没有必要证据时明确说「不能发布」及原因。
