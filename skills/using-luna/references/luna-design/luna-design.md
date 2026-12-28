# luna-design

**Use when**：动手做原型前要选题、查设计依据、查速查或参考页，或决定「下一步验证什么」。
**Not for**：登记实验、判断统计门槛或发布审批。

## 什么时候用

- 有个模糊玩法想法（核心循环、数值、品类），需要先确定要验证的玩家选择与判据。
- 要按角色、品类、领域或标签检索内置 192 个速查切片，或深入 `design/reference/` 参考层。
- 需要知道某条建议的验证方法与改判条件，而不是只看一句结论。

## 两条路

1. **设计简报**（不知道选哪个领域时先用）：

   ```sh
   luna wiki brief "新手在岔路迷路，怎样改善引导？"
   luna wiki brief "起手卡手怎么缓解？" --genre cards,roguelike --metrics examples/design/draw.json
   luna wiki brief "首件升级能否五局内买到" --focus combat,economy
   ```

   看 `decisions` 里的推荐、证据 `citation.id`/`rev` 与 `experiment`；需要更多字段时用 `luna wiki get <id> --detail full`。

2. **按 id 查知识**：

   ```sh
   luna wiki search "失锁 paused" --limit 5
   luna wiki search --genre 卡牌 --domain balance
   luna wiki get 'design/24_cards#tuning' --detail experiment
   luna wiki get 'design/reference/html-runtime/fixed-step-loop#steps'
   ```

   结果先看速查句，足够就停止；需要验证方法时只取 `experiment`，需要改判时取 `reconsiderIf`。引用时保留 id 与 rev。

3. **查参考层**：HTML 运行时、验证、数值试算、品类、视觉工艺、排障的深挖页在 `luna/design/reference/<主题>/<页面>.md`，同样按 `design/reference/... #锚点` 检索与引用；总索引见 `luna/design/index.md`。需要可读性、UI、反馈、声音或完成度时先看 `visual-craft` 的 `art-bible-palette`、`ui-visual-system`、`game-feel-feedback`、`visual-scorecard`，再交给 `luna-craft` 执行。项目自己的 `design/` 优先级高于内置。

## MCP 路径

- `luna_design_brief`：参数与 `luna wiki brief` 相同（`goal` 必填，可传 `genres`、`focus`、`combat`、`economy`、`draw`、`coverage`、`growth`、`route` 等）。
- `luna_knowledge_search`：默认最多三条速查，可按 `role`、`genre`、`domain`、`tag`、`query` 过滤，`detail:"card"`，用 `nextOffset` 翻页。
- `luna_knowledge_get`：按 id 取单条；`detail` 可取 `experiment`、`reconsiderIf`、`full`。
- `luna_knowledge_ingest` 只写候选等待人工审核，不会自动成为项目规则。

## 完成条件

- 写下本轮要回答的一个设计问题与可观察判据，并指向至少一条引用的 `id`、`rev` 与它的验证/改判字段。
- 能说明建议的适用边界；需要项目实测的部分交给 `luna-simulate` 或探针，不把速查句当成本项目结论。
- 若没有命中的条目，明确说未命中并换关键词或读 `luna/design/index.md`，不要编造条目。
