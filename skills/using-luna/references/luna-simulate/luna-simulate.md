# luna-simulate

**Use when**：要比较项目基线模型与候选数值的影响，或登记/追加/查询实验，判断样本量与置信区间是否达标。
**Not for**：纯公式推导（先读规划参考页），或发布基线审批。

## 什么时候用

- 项目有 `docs/design-model.json`，想知道改伤害、间隔、价格等会怎样改变击杀时间或购买时间。
- 要验证一个数值决策：先预登记假设、指标、阈值与最少样本数，再收集观测。
- 已有实验记录，要看 `sufficient` / `inconclusive` / `not_supported` 和 95% 置信区间。

## 执行

1. **确认项目模型**：读项目 `docs/design-model.json`（字段如 `combat`、`economy`、`metrics`、`conditions`）与 `examples/design/design-model.json`。模型只做规定假设下的一次全命中战斗、固定额外时间与一次结算；结果不能证明玩家偏好或因果关系。

2. **对比基线候选**（MCP）：调用 `luna_design_impact`，例如 `{"combat":{"damage":19}}`，看 `hits`、`ttkMs`、`reloads`、每分钟净收入、首次购买时间与 delta。没有 MCP 时用简报命令做同类试算：

   ```sh
   luna wiki brief "对比伤害改动的影响" --focus combat,economy --metrics <测算.json>
   ```

   项目模型里的改动只用于本次测算，不会自动写回项目。

3. **做最小实验**（MCP `luna_experiment`，动作 `start` / `observe` / `get` / `propose`）：

   ```json
   {"id":"pistol-19-lab","action":"start","decisionId":"pistol-19","decisionRev":1,"hypothesis":"平均击杀时间不超过 1200 毫秒","metric":"ttkMs","operator":"lte","target":1200,"minSamples":30,"changes":{"combat":{"damage":19}}}
   ```

   ```json
   {"id":"pistol-19-lab","action":"observe","sampleId":"session-01","value":1170,"source":"真实记录与来源"}
   ```

   ```json
   {"id":"pistol-19-lab","action":"get"}
   ```

   至少 30 个独立样本后才显示近似 95% 置信区间；`lte` 要求区间上界 ≤ target，`gte` 要求下界 ≥ target。均值越线判 `not_supported`，均值达标但区间跨阈值判 `inconclusive`，样本不足判 `insufficient`。观测写在项目 `.luna/experiments/`；`propose` 只把摘要与证据引用送到 Wiki 待审区，原始证据需另行备份。

4. **改判时**：修改项目决策、增加 rev 并新建实验；不要改旧实验的预登记。若项目模型和决策版本不一致，先对齐再重试。

## 完成条件

- 给出基线/候选的对比数字、假设边界与建议的下一步实验（至少写清 metric、分母/样本量、阈值）。
- 有实验时返回其 id、样本量、均值/区间、判定与阻断原因；不把预测值当实测值。
- 数值公式与反例查 `luna/design/reference/simulation/`（TTK、经济、抽牌、覆盖、成长、路径）。
