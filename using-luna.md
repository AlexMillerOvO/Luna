# Using Luna

Luna 是用于游戏早期验证的 HTML 原型工具。它的说明分布在根目录文档、`orchestration/` 协作方法、`design/` 设计知识、`design/reference/` 参考层和 `skills/using-luna/` Skill 包里。这份索引只负责选路：按当前任务挑一条，打开它，照它做。不要按文件名顺序通读。

## 怎么用

1. 读下面的任务描述，选与当前任务最接近的一条。一次只选一条。
2. 打开它指向的文件和小节，先读「何时读我」或开头的适用范围。
3. 只按那一篇里的指针继续深入；需要设计知识时再按 id 查 `design/`。

**读前纪律**：先读当前文件，不靠记忆。文档比训练数据新，具体命令、字段、判据和候选以文件里的内容为准；引用时保留 id 与版本。

## 路由规则

- **多个都像**：选更具体、更贴近当前动作的一条。改契约并提交 → 先 `contracts`，提交前再看 `gates`；不知道验收怎么设计 → `gates`，知道要发布 → `release`。
- **先粗后细**：不知道整体定位 → `positioning`；已经决定开工 → `tutorial` 或 `scaffold`；知道大概领域想要做法 → `reference-*`。
- **视觉与完成度在原型能跑后做**：可读性、UI、反馈、声音、外壳与视觉评分 → `luna-craft` 或 `reference-craft`，不等同于发布前审批。
- **都不像**：回到 [README.md](README.md) 找定位，或看 [skills/using-luna/SKILL.md](skills/using-luna/SKILL.md) 的 Skill 入口。
- **按现象找入口**：直接用下面的表。

## 按任务找入口

### 了解与上手

- **positioning** — Luna 是什么、适用边界、技术架构。Use when：第一次接触 Luna，想知道它解决什么问题、适合和不适合什么项目、整体架构。Not for：已经决定开工、要具体步骤。File：`README.md#what-is-luna`
- **quickstart** — 安装前置、启动 MCP、一次最小迭代、常用命令。Use when：已经知道 Luna 的定位，想知道怎么装、怎么启动 MCP、最小迭代怎么跑。Not for：第一次系统学习或深入排障。File：`README.md#quickstart`
- **tutorial** — 十分钟从空目录到第一个模块通过闸门。Use when：新手想动手跑通一遍，需要逐步命令和预期输出。Not for：已有项目排障或发布。File：`TUTORIAL.md#tutorial`
- **orchestration-overview** — 五阶段、四闸门、六个角色的协作全貌。Use when：想理解协作流程全貌、角色怎么分工、阶段如何推进。Not for：要查具体命令参数。File：`orchestration/00_overview.md#overview`

### 协作与实现

- **agents** — 子 agent 管理：开不开、命名、复用、并行度、生命周期、失败处理。Use when：要决定开不开子 agent、怎么分职责、怎么并行或复用。Not for：已经开了子 agent，要写派活包或回报。File：`orchestration/01_agents.md#agents`
- **dispatch** — 派活与回报：8 段派活包、6 段回报包、对账。Use when：给子 agent 发任务、写派活包、收回报、对账或处理跨模块需求。Not for：还没有任务拆分或模块边界。File：`orchestration/02_dispatch.md#dispatch`
- **contracts** — 契约体系：模块、事件、`ctx`、载荷与接口。Use when：新增或修改模块、事件、`ctx` 字段、事件载荷，或集成时接口对不上。Not for：只改实现不改接口。File：`orchestration/03_contracts.md#contracts`
- **gates** — 验收闸门：check 退出码、探针正反例、完成判据。Use when：集成前、有人说已完成、要判断模块是否真做完（judge whether a module is really done）、check 怎么读、正反例怎么设计。Not for：还没写任何验收命令。File：`orchestration/04_gates.md#gates`
- **versioning** — 版本与波次：提交、tag、回滚、单写者。Use when：要提交、打 tag、回滚、安排波次，或不确定文件该不该入库。Not for：发布基线或发布说明。File：`orchestration/05_versioning.md#versioning`
- **project-docs** — 项目文档体系：SCOPE、STATE、TUNING 等。Use when：新建或修改项目文档，或发现文档和代码不一致。Not for：README 或工具用法。File：`orchestration/06_docs.md#project-docs`
- **scaffold** — 新项目脚手架：9 步、目录树、单文件 HTML 构建。Use when：起新游戏项目、从空目录到能启动能验收能派活、需要单文件 HTML 构建链路和目录树。Not for：已有项目加模块。File：`orchestration/07_scaffold.md#scaffold`
- **pitfalls** — Agent 留意清单：开工前防坑与失效模式。Use when：开工前防坑、遇到似曾相识的失效模式、假完成、只判没崩或契约漂移。Not for：一次具体探针报错的逐步排障。File：`orchestration/08_pitfalls.md#pitfalls`
- **judgment** — 判停与判断：真修还是遮住、第三轮怎么办。Use when：收到「修好了」的回报要判真、同一处改到第三轮、或要写判断依据。Not for：验收命令本身怎么写。File：`orchestration/09_judgment.md#judgment`
- **handbook** — 协作手册单文件精华版。Use when：只想读一份完整协作方法、离线分享、需要总纲。Not for：需要精确参数或具体命令。File：`orchestration/handbook.md#handbook`

### 工具与知识

- **mcp-start** — 接入客户端、启动 stdio MCP 与按角色启动。Use when：把 Luna MCP 接到客户端（wire the MCP server into a client）、配置 `--root`、`--wiki-root`、`--allow-probes`，或按角色启动。Not for：想知道有哪些工具。File：`MCP.md#mcp-start`
- **single-agent** — 单模型单人模式与串行排期。Use when：只用一个模型、需要 `--single-agent --actor` 或 `solo` 串行总览。Not for：多 agent 分工。File：`MCP.md#single-agent`
- **design-brief** — 开工前策划评审与设计简报。Use when：动手写代码前用 `luna_design_brief` 或 `wiki brief` 查设计依据、选题、`focus` 领域和测算。Not for：具体数值公式深挖。File：`MCP.md#planning-review`
- **mcp-tools** — MCP 21 个工具的参数与返回。Use when：查 `luna_knowledge_search`、`luna_plan`、`luna_submit`、`luna_check` 等工具的参数和结果。Not for：CLI 用法或安装。File：`MCP.md#mcp-tools`
- **simulation** — 项目测算与实验：基线对比、预登记、样本量与置信区间。Use when：用 `design-model.json`、`luna_design_impact` 对比基线候选、查看伤害或经济等数值改动的影响，或用 `luna_experiment` 预登记、追加观测、判断门槛（design impact / experiment）。Not for：纯公式推导与样例，直接读参考页。File：`MCP.md#simulation`
- **release** — 发布前验收与 `releaseReady`。Use when：建立 `docs/acceptance.json` 基线、`acceptance.mjs diff/approve`、`release-check`、`releaseReady` 阻断原因、质量维度。Not for：日常 check 或版本 tag。File：`MCP.md#release`
- **upgrade** — 迁移与升级验收：旧项目迁移、第四轮升级、复盘。Use when：旧项目迁移到带依赖版本的交付、接口迁移、第四轮升级、数据备份、旧任务重认领。Not for：新项目初始化。File：`MCP.md#upgrade`
- **team-board** — 共享任务板：init、create、claim、complete、approve。Use when：用 `luna team` 维护共享任务板、认领、改派，或查看任务 JSONL 日志。Not for：用 `luna_submit` 提交接口产物或文件锁排障。File：`CLI.md#team`
- **cli** — CLI 命令与退出码。Use when：查 `luna check --json`、`doctor`、`status`、`plan`、`submit`、`init`、`migrate`、`find`、`get`、`rules` 等命令参数，或确认退出码 0/1/2 与 `[END]` 约定。Not for：MCP 工具参数。File：`CLI.md#cli`
- **wiki-search** — 设计知识库检索、审核与复盘。Use when：搜索设计知识、按 id 取一条切片（search design knowledge），用 `luna_knowledge_search` 或 `wiki search/get` 按角色、品类、领域、标签查知识，或 ingest、审核、lint、共享知识库、复盘。Not for：选题方法或设计简报。File：`WIKI.md#wiki-search`

### 索引、参考层与 Skill

- **design-index** — 28 章设计切片与品类索引。Use when：要按章节找设计切片、7 个品类、跨品类机制、速查与验收判据。Not for：需要参考层的完整实现步骤。File：`design/index.md#design-index`
- **reference-runtime** — HTML 原型运行时参考：构建、主循环、输入、暂停、存档、音频、响应式、随机、资源加载。Use when：写 HTML 原型时要深入单文件构建、Canvas 主循环、固定步长、键盘鼠标、指针锁、暂停状态机、存档、WebAudio、响应式画布、确定性随机或资源加载。Not for：通用策划选题。File：`design/index.md#reference-runtime`
- **reference-verification** — 验证参考：探针、就绪信号、无头浏览器、截图、帧预算、反模式。Use when：写探针的 `run`/`counterexample`（positive and negative probe）、设计 `__ready`/`__errors`/`__stats`、用无头浏览器验收、截图摘要、帧时间预算或排查假阳性探针。Not for：发布验收基线流程。File：`design/index.md#reference-verification`
- **reference-craft** — 视觉与完成度参考：调色板、占位素材与音、反馈、UI 视觉系统与字号间距、状态测试、外壳、镜头、六轴视觉评分等标准与做法。Use when：要查具体标准或参考页：对比度多少、100ms 反馈配方、字号间距、占位音、深浅背景状态测试、六轴评分定义、镜头参数或完成度证据。Not for：动手补齐原型 UI 与反馈（用 luna-craft）、只验证数值或逻辑、正式发布审批。File：`design/index.md#reference-craft`
- **reference-simulation** — 数值试算参考：TTK、经济、抽牌、覆盖、成长、路径。Use when：要查 TTK、经济可得性、抽卡起手概率（opening hand draw probability）、塔防覆盖窗口、成长曲线或路径预算的公式、假设、样例和反例。Not for：项目实验登记与统计。File：`design/index.md#reference-simulation`
- **reference-genres** — 品类参考：RPG、Roguelike、SLG、模拟经营、卡牌、塔防、三消。Use when：要做或评审 RPG、Roguelike、SLG、模拟经营、卡牌、塔防、三消的早期 HTML 原型，需要最小切片与验证。Not for：通用 HTML 技术实现。File：`design/index.md#reference-genres`
- **reference-troubleshooting** — 排障参考：探针、版本、锁、范围、跨平台路径。Use when：探针失败、版本过期、锁残留或日志恢复、写入范围越界、跨平台路径与换行问题。Not for：只做开工前的预防性清单。File：`design/index.md#reference-troubleshooting`
- **skill** — 把 Luna 安装为 DSH Skill。Use when：想用 Skill 让 agent 自动发现 Luna 能力、安装 `using-luna`、查看子技能或没有 MCP 时的 CLI 回退。Not for：直接查某个命令用法。File：`skills/using-luna/SKILL.md#using-luna-skill`
- **luna-craft** — `using-luna` 子技能：动手补齐原型视觉与完成度，按美术基调、UI、反馈、声音/外壳与评分流程执行。Use when：要实际改造一个能跑的原型：安排视觉补齐顺序、做改前改后六轴评分与低分修复、加 UI 状态、反馈音效或外壳重开（visual craft pass）。Not for：只查标准与参考页（用 reference-craft）、只验证公式与数值、正式发布基线审批。File：`skills/using-luna/references/luna-craft/luna-craft.md#luna-craft`

## 按现象找入口

| 你看到的现象 | 先读哪个入口 |
| --- | --- |
| `luna check` 失败，不知道是探针、契约还是范围问题 | `gates`，需要逐步定位时看 `reference-troubleshooting` |
| 指标全部通过，但我觉得不算做完 | `gates` 的三层完成门槛和 `judgment` |
| 子 agent 回报「已完成」，没有命令和数字 | `dispatch` 和 `judgment` |
| 版本号对不上、提交被拒、过期输入 | `upgrade` 或 `reference-troubleshooting` |
| 文档和代码不一致、事件幽灵或空监听 | `contracts` 和 `project-docs` |
| 不知道先看哪篇、或者任务表述很宽 | 回到本页的「路由规则」，都不像时读 [README.md](README.md) |
| 写 HTML 原型卡在某个浏览器能力 | `reference-runtime` |
| 数值算出来和直觉不一致 | `reference-simulation` |
| 原型能跑但画面平、字难读、没反馈、不像一个游戏 | `luna-craft`，做法见 `reference-craft` |
| 截图有了但证明不了它在动、证据比源码旧 | `reference-verification`，先看 `playable-loop-proof` 与 `screenshot-evidence` |
| 只想让模型自动发现 Luna 能力 | `skill` |

## 先对齐的名词

| 名词 | 含义 |
| --- | --- |
| 契约 | `docs/contracts.json` 里的事件、模块与接口定义；`docs/CONTRACTS.md` 由它生成 |
| 闸门 | 可执行的检查：退出码、探针、摘要或数值门槛 |
| 探针 | 角色声明的 `run` 与 `counterexample` 两条命令，验证行为并证明断言能区分正反例 |
| 角色包 | `luna_plan` 为该角色生成的上下文包：边界、切片、输入、schema 与提交参数 |
| 任务板 | `.team/tasks.jsonl` 的追加式记录；`claim` → `complete` → `approve` |
| 切片 | `design/<章>#<锚点>`；用 `luna_knowledge_get` 按 id 取速查、验证或改判字段 |
| 参考页 | `design/reference/<主题>/<页面>.md` 的深挖页，同样用切片锚点检索 |
| 验收基线 | `docs/acceptance.json` 的必测项与摘要链；`luna release-check` 用它判断发布 |

## 维护

新增文档时，在「按任务找入口」加一条 `id — 一句话. Use when：… Not for：… File：路径#锚点`，并在目标文件加稳定锚点；新增参考页时只改 [design/index.md](design/index.md)，不要把设计章节抄进本页。任务路由测试见 `tools/route-index.mjs` 与 `test/index-routes.mjs`。
