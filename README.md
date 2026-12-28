# Luna

Luna 是一个用于游戏早期验证的 HTML 原型工具。它把一个待验证的玩法假设快速落成可在浏览器中直接打开的单文件 HTML 原型，并用可执行的检查确认原型符合事先写下的判据。

原型的页面、渲染方式和构建链由项目自己决定。Luna 不提供游戏引擎或页面模板；它提供设计依据、接口契约、角色分工、任务状态和验收流程。

> 不知道先读哪篇？[using-luna.md](using-luna.md) 按任务给出入口索引；DSH 用户可安装 [using-luna Skill](skills/using-luna/SKILL.md)，让 agent 自动发现这些能力。

<a id="what-is-luna"></a>
## 适用范围

适合：

- 需要尽快验证核心循环、操作反馈、数值关系或界面信息；
- 一次只回答少数几个问题，原型允许丢弃；
- 希望每轮改动都有固定的入口、断言和退出码，能够复跑和对比。

不适合：

- 直接作为上线产品；
- 依赖长期内容、在线服务或大量美术资产的工程；
- 没有可执行验收手段、只能靠主观描述的验证。

## 技术架构

Luna 是 Node.js 项目，运行时只用内置模块，全部状态写在项目目录内。CLI 与 MCP 是同一组操作的两种入口。

```
设计假设 → wiki / simulation（依据与试算）
              ↓
roles/*.json + docs/contracts.json（边界与接口）
              ↓
luna plan → agent 实现 → 构建 HTML → dist/index.html
              ↓
     probe（正例 / 反例）→ luna check → quality / releaseReady
              ↓
.luna/bus + .team/tasks.jsonl（产物版本、任务与验收记录）
```

- **入口**：`bin/luna.mjs` 是 CLI，`bin/luna-mcp.mjs` 是 stdio MCP 服务。两者共用 `src/core/operations.mjs`；普通会话提供 21 个工具，`--role` 只暴露该角色的工具子集，`--single-agent` 增加串行排期工具。
- **契约**：`docs/contracts.json` 是接口的唯一来源，`docs/CONTRACTS.md` 由它生成。接口包含名字、版本、生产方、消费方和 JSON Schema 子集；事件表、模块表和越界依赖由 `luna check` 审计。
- **角色与调度**：`roles/<role>.json` 声明写入范围、只读范围、设计切片、产出接口和行为探针。Luna 据此计算依赖批次，`luna_plan` 生成预算内的角色包，`luna_task_*` 维护认领、复核和完成状态。
- **产物与状态**：`.luna/bus/<接口>/<rev>.json` 保存只追加的产物版本；`.team/tasks.jsonl` 是任务状态的追加式日志，带链式摘要。提交、认领和复核使用版本检查与文件锁。
- **验收**：`src/gates.mjs` 运行角色声明的探针。每条探针有 `run` 与 `counterexample` 两条命令，校验退出码、JSON 断言和结果差异；`browser:true` 的探针还要提交源码与构建 HTML 的 SHA-256 摘要。`luna check` 汇总为文档/契约、行为、设计、数值、体验、回归六个质量维度。
- **设计与数值**：`design/` 有 28 章、192 个可引用切片，另有 44 篇参考页（308 个切片）和 21 个可运行样例，经 `luna_design_brief` / `luna_knowledge_*` 检索；参考层从速查下钻到具体做法、视觉工艺与验收，见 `design/index.md`。`simulation/` 提供战斗、经济、抽牌、覆盖、成长和路径的试算模型；项目可用 `docs/design-model.json` 定义模型，并运行 `luna_experiment` 记录实验。
- **知识库**：已审核的设计页、来源和版本存放在独立知识库中，路径可用 `--wiki-root` 指定；候选经人工审核后发布，其他项目按 id + rev 引用。

HTML 原型的构建与验收由项目侧完成。脚手架文档给出的约定是：用 Vite 把 JS、CSS 和依赖内联为 `dist/index.html`，再交付 `build/<game>.html`；`tools/verify.mjs` 用无头浏览器打开该文件，等待 `window.__ready`，读取约定的全局状态并以退出码给出结论。见 [`orchestration/07_scaffold.md`](orchestration/07_scaffold.md)。Luna 不内嵌浏览器或打包器；它校验探针的结果与凭据。

<a id="quickstart"></a>
## 使用方式

前置：Node ≥16。git 可选，影响提交前闸门与写入范围审计。下文的 `luna` 指 `node <Luna 安装目录>/bin/luna.mjs`，`luna-mcp` 指同目录下的 `bin/luna-mcp.mjs`。

### 启动 MCP

```sh
luna-mcp --root /项目绝对路径
```

客户端以 stdio 启动该命令。默认不执行项目探针；确认项目脚本可信后，追加 `--allow-probes` 并重启服务。只有单个模型时可追加 `--single-agent --actor solo`。配置与工具列表见 [MCP.md](MCP.md)。

### 一次最小迭代

1. 初始化项目：

   ```sh
   luna doctor
   luna init my-game --git
   cd my-game
   luna check
   ```

2. 写出待验证的问题和判据。设计问题可先用 `luna wiki brief "..."` 或 `luna_design_brief` 查依据和测算；结论要能被一条命令检查，写进 `docs/` 与 `roles/*.json` 的探针。
3. 在 `roles/`、`docs/contracts.json` 和探针声明中确定模块边界、接口与验收条件。最小可运行样例见 [examples/orchestration](examples/orchestration)。
4. 用 `luna run --plan` 查看批次，用 `luna plan <角色>` 取得角色输入与提交格式。代理按角色包实现，通过 `luna_submit` 提交产物；需要任务板时用 `luna_task_create`、`luna_task_update`。
5. 构建 HTML 原型，运行项目的验证脚本，再运行：

   ```sh
   luna check
   ```

   结果中的 `playable`、`projectPlayable` 与 `releaseReady` 分别表示全局可玩、按角色范围检查和可交付；阻断原因在 `releaseBlockers`。
6. 需要发布前检查时，使用 `luna release-check --baseline <rev>:<摘要>` 对比已审批的 `docs/acceptance.json` 基线。

### 常用命令

```sh
luna doctor                 # 环境自检
luna init <目录> [--git]    # 规则与 docs 骨架
luna check [--json]         # 文档、契约、产物、探针与范围检查
luna run --plan             # 角色、依赖批次与就绪状态
luna plan <角色>            # 生成角色上下文包
luna submit <角色> <接口> <文件> --rev N
luna team <命令>            # 共享任务板
luna wiki brief "<问题>"    # 设计依据与试算
luna commit --all -m "..."  # 先过闸门再提交
```

完整参数与退出码见 [CLI.md](CLI.md)；设计知识的使用见 [WIKI.md](WIKI.md)。

## 文档

- [using-luna.md](using-luna.md)：按任务与现象选入口的索引（先看这个）。
- [skills/using-luna/SKILL.md](skills/using-luna/SKILL.md)：DSH Skill 入口与 8 个子技能；`node tools/install-skills.mjs` 安装。
- [TUTORIAL.md](TUTORIAL.md)：从空目录到第一个模块通过闸门的十分钟流程。
- [MCP.md](MCP.md)：MCP 工具、角色范围、单模型模式与实验。
- [CLI.md](CLI.md)：命令、参数与边界。
- [WIKI.md](WIKI.md)：设计知识库、来源审核与复盘。
- [orchestration/handbook.md](orchestration/handbook.md)：协作规则的单文件版本。
- [design/index.md](design/index.md)：设计章节与品类索引。
- [orchestration/07_scaffold.md](orchestration/07_scaffold.md)：HTML 原型脚手架与单文件构建。

## 版本与许可

当前版本 `v0.4.1`。`npm test` 覆盖 107 个检查。版本号由发布者指定；契约 schema 有独立版本号，升级用 `luna migrate`。

MIT。
