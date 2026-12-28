# Luna 优化修改文档

- 状态：已实施（2026-12-28）
- 基线：v0.3.1（`feba1e3`）
- 日期：2026-12-28
- 参照：DSH 中的 `using-unity` 技能库（35 个技能、283 个 Markdown、约 5 万行）与本仓库的 [using-luna.md](using-luna.md)

## 0. 目标与边界

本次只做三件事：

1. 把 Luna 的工具能力真正做成 Skill（可被 DSH 发现、选中、执行）。
2. 把知识库从「速查切片」扩展成有深度的分层参考库。
3. 把入口索引从任务表改成 Unity 式的精确路由索引。

不在本次范围：

- 文档与技能的版本号、复核日期、负责人等**元数据由维护者自行维护**，不建规范、不加校验。
- 不改 Luna 的运行时契约、闸门语义、CLI 参数与产物格式（另有需求时单独立项）。
- 不复制 using-unity 的 Unity 内容，也不照搬它的行数。

完成后的验收信号：一个不熟悉 Luna 的 agent，仅凭工具列表和 Skill，就能选中正确的入口；按入口读完后能完成一次从设计到 `luna check` 的完整流程。

---

## 1. 把工具能力做成真正的 Skill

### 现状

- [using-luna.md](using-luna.md) 是一份普通 Markdown：没有 frontmatter，不在 `~/.dsh/skills/` 里，DSH 的 Skill 目录看不到它。只有已经知道路径的人才会打开。
- 能力说明分散在 [README.md](README.md)、[MCP.md](MCP.md)、[CLI.md](CLI.md) 与 `orchestration/`；没有按任务拆成的子技能，也就没有可被模型按描述选中的入口。
- MCP 服务靠项目级 `.dsh/mcp.yml` 的绝对路径启动；没有接 MCP 时只能用 CLI。Skill 需要说明这两条路，并给出可执行命令。
- `using-unity` 的每个技能有 `name`、`description`（含 Use when / Not for 的触发句）、`allowed-tools`，索引只负责选，技能正文负责做。

### 改造方案

1. **建立一个入口 Skill**：`skills/using-luna/SKILL.md`
   - 带 frontmatter：`name`、`description`；`description` 写清触发场景与不适用场景。
   - 正文沿用 using-unity 的两步：先选子技能，再读其正文并照做。
   - 入口 Skill 只保留选路与通用约定，不重复长篇文档。
2. **建立子 Skill，按任务拆分**（初版建议）：
   - `luna-bootstrap`：从空目录到一个能过闸门的 HTML 原型工程
   - `luna-contract`：新增或修改模块、事件、`ctx` 与接口 schema
   - `luna-gate`：读 `luna_check` 的结果、判 `releaseReady` 与阻断原因
   - `luna-design`：`luna_design_brief` 选题与设计知识检索
   - `luna-simulate`：`luna_design_impact`、`luna_experiment` 与验收基线
   - `luna-release`：`acceptance.json`、`release-check`、版本与发布
   - `luna-recover`：失败定位、过期输入、锁与日志恢复
   每个子 Skill 写三件事：何时用、执行哪条命令/工具（MCP 或 CLI 两条路）、看到什么算完成。
3. **让 Skill 能跑起来**：
   - Skill 正文里直接给出可复制的 CLI 命令和 MCP 工具名，而不是只给文档链接。
   - 没有配置 Luna MCP 时给出 CLI 回退；有 MCP 时说明优先用工具。
   - 用安装脚本把 `skills/` 复制到 `~/.dsh/skills/`（如 `node tools/install-skills.mjs`），不在文档里写死某台机器的绝对路径。
4. **保持单一事实来源**：`skills/` 只放路由与操作步骤；长说明仍指向本仓库文档，或由安装脚本生成 `references/` 副本，避免两处手写。

### 验收

- DSH 的 Skill 列表能发现 `using-luna`，且无需用户先报文件路径。
- 用 20 条不含「Luna」的触发题（如「把这个玩法做成 HTML 原型并验证」）测试，至少 16 条能自动命中入口 Skill 或对应子 Skill。
- 只加载 Skill 就能走通一次：设计简报 → 计划 → 交付 → `luna_check`；至少能看到 `luna_check` 的退出码与结果字段。
- 没有配置 MCP 的会话里，Skill 的 CLI 路径同样可执行。
- 新增 `node tools/validate-skills.mjs`（或加入现有测试）：检查 frontmatter 字段、链接可达、子 Skill 是否都出现在入口索引里。

---

## 2. 知识库扩展（像 using-unity 的 references）

### 现状

- `design/` 有 28 章、192 个切片、约 3,100 行：108 条工程实现、36 条通用策划、42 条品类、6 条跨品类机制。
- 策划条目主要是六段式速查（问题／建议／备选／验证／改判／参考）；适合选题，不能替代实现参考。没有真正的「参考资料层」。
- 没有小规模可运行样例与逐主题的排查页；已有的 `examples/` 只是几个演示。
- 与 using-unity 的 283 个 Markdown、约 5 万行、59 个 C# 与 26 个 shell 脚本相比，深度和覆盖差一个量级。

### 目标结构

- **速查层**：保留现有 192 个切片与 id 不变，继续承担「先选一个方向」。
- **参考层**：按主题新增深挖页。每页固定结构：何时读我 → 输入与前置条件 → 步骤 → 最小可运行例子 → 常见失败 → 验收 → 来源。
- **样例层**：与参考页配套的最小 HTML / JS 片段或测试脚本，尽量直接在浏览器或 Node 下跑。
- 参考层建议放在 `design/reference/<topic>/<page>.md`，并让 `parseDesign()` 读取同一套 `<!-- slice -->` 锚点；`design/index.md` 增补主题索引，`wiki lint` 与新测试负责校验。

### 首批优先主题（按使用价值）

1. **HTML 原型运行时**：单文件构建、Canvas 主循环、输入（键鼠/指针锁）、暂停与状态机、存档、WebAudio、响应式与可读性、确定性种子。
2. **验证**：无头浏览器探针、`__ready` 等全局信号、截图对比、计时与性能预算、正反例设计。
3. **策划试算**：TTK、经济、抽卡概率、覆盖、成长、路径的深挖与反例。
4. **品类**：为 7 个品类各补至少一篇完整参考；之后再扩新品类。
5. **排障**：失败样例、常见误判、环境差异（macOS/Windows 换行、锁文件）。

### 验收

- 先落地 30–40 篇参考页与 10–15 个可运行样例；每篇都被 `luna_knowledge_search` / `luna_knowledge_get` 查到。
- 原有 192 个切片 id 保持不变；新增内容的 `wiki lint` 通过，版本记录按现有 `knowledge-version.mjs` 流程更新。
- 抽 20 个真实设计问题，`luna_knowledge_search` 的前三条必须有一半以上命中对应的参考页。
- 每篇参考页都必须有可执行的验收句，不能只有「要注意」。

---

## 3. 索引精确化（像 using-unity 的 SKILL.md）

### 现状

- [using-luna.md](using-luna.md) 只有 73 行，是按主题分组的「你要做什么 → 读哪篇」表格。
- 没有稳定条目 id；同一篇文档出现多次，链接只到文件开头，不到具体小节。
- 没有逐条「Use when / Not for」；入口描述偏宽，无法区分相近任务。
- 没有「先读哪篇更宽、再读哪篇更窄」「都不匹配怎么办」的路由规则。

### 目标

- 每条入口写成 Unity 式的一行：**id** — 一句话结论。**Use when**：触发条件。**Not for**：排除条件。File：`路径#锚点`。
- 全量链接到小节锚点；用测试验证锚点存在，拒绝失效链接。
- 入口可单独取出作为 Skill 的 description；与第 1 项的 frontmatter 描述保持同一套触发词。
- 保留「按现象找入口」表，并补上「多个都像时选哪个」「都不像时读 README」。
- 加上一条读前纪律：先读当前文件，不靠记忆；引用以文件里的候选与验证为准。

条目格式示例：

```
- **gate** — 判断「算不算做完」：check 退出码、探针、releaseReady。Use when：有人说已完成、要集成或要发布。Not for：还没定义验收命令。File：`orchestration/04_gates.md#…`
```

### 验收

- 每条入口都有 id、Use when、Not for、精确的 file#anchor；无重复 id、无失效锚点。
- 建一套 20 条路由题（中英文混合），至少 16 条能选中期望条目；相近条目不再命中同一入口。
- 索引长度可以增长，但单次任务只要求读一篇；不把 `design/` 的全部章节抄进索引（那层仍由 `design/index.md` 管）。
- 新入口沿用现有 `using-luna.md` 的知识选择规则：先按任务选，再按文件内指针展开。

---

## 4. 实施顺序

1. **先改索引**（低风险，立即提升可发现性）：重写 `using-luna.md` 的条目格式与锚点，补路由规则与测试。
2. **再建 Skill 包**：把入口索引转成 `skills/using-luna/SKILL.md`，加子 Skill 与安装脚本；用触发题和一次端到端流程验收。
3. **最后扩知识库**：先做 HTML 原型与验证主题的参考层（第 2 节首批），再按实际使用情况补品类与排障。
4. 三项都完成后，再更新 README 的入口链接与 `package.json` 的 `files`，跑 `npm test`、`selfcheck` 与 CI。

## 5. 明确不做

- 不做逐文档、逐切片的版本、复核日期、负责人等元数据维护与校验（维护者自管）。
- 不改 Luna 的命令语义、判据、产物格式或验收基线。
- 不把 using-unity 的 Unity 技能搬进来，只借鉴它的组织方式。

## 6. 实施结果

- 索引：`using-luna.md` 改为 31 条精确入口（id、Use when、Not for、File#锚点），新增 `tools/route-index.mjs` 与路由测试；29/29 条题命中。
- Skill：新增 `skills/using-luna/` 入口 Skill 与 7 个子技能（bootstrap、contract、gate、design、simulate、release、recover）、`tools/install-skills.mjs`、`tools/validate-skills.mjs`；安装后自带 Luna 包，可在没有 MCP 时直接运行 CLI。
- 知识库：新增 `design/reference/` 下 34 篇参考页（238 个切片）与 `examples/reference/` 下 15 个可运行样例；原有 192 个速查切片 id 与内容未变；`parseDesign()` 读取参考层；`wiki lint` 通过。
- 验证：`npm test` 107 个检查通过，`node tools/selfcheck.mjs` PASS，`node bin/luna.mjs check .` PASS；参考层检索题前三条命中 34/34。
- 未做项按 §0 约定保持：不新增逐文档元数据字段、不改运行时契约/闸门语义/CLI 参数与产物格式。
