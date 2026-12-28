# Using Luna

Luna 的说明分布在根目录的几份文档、`orchestration/` 的协作方法、`design/` 的设计切片和 `src/` 的实现里。这份索引是入口：按手上的任务挑一篇，打开它，照它做。不要按文件名顺序通读。

## 怎么用

1. 在下面的表里选与当前任务最接近的一行。
2. 打开那篇，先读开头的「适用范围」或「何时读我」。
3. 只按它指向的下一层继续读。文中的相对路径以该文件所在目录为根；切片 id 形如 `design/12_subsystems#input-pause`。

## 按任务找入口

### 了解定位与先跑通

| 你要做什么 | 读哪篇 |
| --- | --- |
| 知道 Luna 是什么、边界、技术架构和最短用法 | [README.md](README.md) |
| 十分钟从空目录做到第一次 `luna check` 通过 | [TUTORIAL.md](TUTORIAL.md) |
| 只读一份完整的协作方法 | [orchestration/handbook.md](orchestration/handbook.md) |
| 弄清五阶段、四闸门、六个角色 | [orchestration/00_overview.md](orchestration/00_overview.md) |

### 做原型、写实现

| 你要做什么 | 读哪篇 |
| --- | --- |
| 起一个新游戏项目，拿到能启动、能验收的空工程（HTML 单文件构建） | [orchestration/07_scaffold.md](orchestration/07_scaffold.md) |
| 决定要不要开子 agent，以及怎样分职责 | [orchestration/01_agents.md](orchestration/01_agents.md) |
| 给子 agent 发任务，或收到它的回报 | [orchestration/02_dispatch.md](orchestration/02_dispatch.md) |
| 新增或修改模块、事件、`ctx` 字段；集成时接口对不上 | [orchestration/03_contracts.md](orchestration/03_contracts.md) |
| 判断模块或项目是否做完；集成前查闸门 | [orchestration/04_gates.md](orchestration/04_gates.md) |
| 提交、打 tag、回滚，或不确定文件该不该入库 | [orchestration/05_versioning.md](orchestration/05_versioning.md) |
| 新建或修改项目文档（SCOPE、STATE、TUNING 等） | [orchestration/06_docs.md](orchestration/06_docs.md) |
| 开工前防坑，或遇到似曾相识的失效模式 | [orchestration/08_pitfalls.md](orchestration/08_pitfalls.md) |
| 收到「修好了」的回报要判真，或同一处改到第三轮 | [orchestration/09_judgment.md](orchestration/09_judgment.md) |

### 用工具与查资料

| 你要做什么 | 读哪篇 |
| --- | --- |
| 把 Luna 接进 MCP 客户端；查 21 个工具、按角色启动、单模型模式 | [MCP.md](MCP.md) |
| 查命令的参数、退出码和边界 | [CLI.md](CLI.md) |
| 找游戏设计依据：按领域、品类或机制选题 | [design/index.md](design/index.md) |
| 摄入资料、审核知识页、把复盘做成可引用的经验 | [WIKI.md](WIKI.md) |
| 做设计数值试算与实验 | [MCP.md](MCP.md) 的「项目测算与实验」 |
| 查验收基线、质量策略与发布前检查 | [CLI.md](CLI.md) 的「发布检查」；[MCP.md](MCP.md) 的「第三轮升级与验收」 |

## 按现象找入口

| 看到的现象 | 去这里 |
| --- | --- |
| `luna check` 失败，不知道是哪一层阻断 | `orchestration/04_gates.md`；`MCP.md` 的「工具一览」里有 `luna_check` 返回的字段 |
| `luna run --plan` 里角色 `ready:false`，`missing` 非空 | `MCP.md` 的「将已有项目接入」第 4 步 |
| 不知道提交该带哪些版本与输入参数 | `MCP.md` 的「从旧项目迁移到带依赖版本的交付」 |
| 旧项目升级、接口版本迁移、历史重放 | `MCP.md` 的「第二轮升级与迁移」；`CLI.md` 的 `migrate` |
| 同一处已改到第三轮，或回报说不清证据 | `orchestration/09_judgment.md` |
| 文档写的和代码不一样 | `orchestration/06_docs.md`；以代码和 `luna check` 的结果为准 |
| 不知道一个设计问题该看哪章 | `design/index.md` 的两张表；先 `luna wiki brief "问题"` |

## 先对齐的名词

| 名词 | 含义 |
| --- | --- |
| 契约 | `docs/contracts.json` 是接口的唯一来源；`docs/CONTRACTS.md` 由 `luna gen` 生成 |
| 闸门 | 用命令和退出码判断是否完成：`luna check`、`luna commit`、CI |
| 探针 | 角色声明的 `run` 与 `counterexample` 两条命令；验证行为，并证明断言会区分正反例 |
| 角色包 | `luna_plan` 为该角色生成的上下文包：边界、切片、输入、schema 与提交参数 |
| 任务板 | `.team/tasks.jsonl` 的追加式记录；`claim` → `complete` → `approve` |
| 切片 | `design/<章>#<锚点>`；用 `luna_knowledge_get` 按 id 取速查、验证或改判字段 |
| 验收基线 | `docs/acceptance.json` 的必测项与摘要链；`luna release-check` 用它判断发布 |

## 维护

新增文档时，在「按任务找入口」或「按现象找入口」加一行，并保持路径可点。不要把 `design/` 的全部章节抄进来；那一层由 [design/index.md](design/index.md) 负责。
