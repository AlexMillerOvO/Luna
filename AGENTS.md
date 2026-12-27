# AGENTS.md · 多 agent 协作做游戏

> **这套规则只解决一件事**：让多个 AI agent 同时做一个游戏项目——各自写自己的目录，接口不打架，做完能被证明。
>
> **分工**：一个总控（C0）只做诊断 / 派活 / 集成 / 验收，不写业务代码；五个分支 agent 各写一个目录。谁写哪块看 §4。
>
> **落地**：改三处——§2 工程路径、§4 分支目录、§5 命令入口，其余照抄。这三节不对，整套规则就不成立。
>
> 如果你是在**读这套标准本身**（还没有项目）：§2/§4/§5 的默认值当示例看，先从 `README.md` 进入。

## 0. 第一次使用：改这三处

| 处 | 改什么 | 默认值 |
| --- | --- | --- |
| §2 | 「工程」指向的项目路径 | 当前目录 |
| §4 | 五个分支各自拥有的目录 | `src/render` … `src/game` |
| §5 | 构建 / 验收命令 | `npm run dev / build / verify` |

其余段落照抄。**不要删掉 §3 硬规则、§6 完成定义、§7 契约红线**——这三节是这份文件起作用的原因。

**开工前先跑 `luna doctor`**（或 `node agents-luna/bin/luna.mjs doctor`）。它检查 node / git / 仓库 / 钩子四件事。

缺 node 或 git 时：**把缺什么、装法直接告诉用户**，等用户装好再继续——
- 缺 node（需 ≥16）：https://nodejs.org 装 LTS
- 缺 git：macOS `xcode-select --install`；Windows https://git-scm.com/downloads；Linux `apt install git`

**不要自己 pip/brew/apt 安装，也不要跳过检查硬跑**。没有 git 只是装不上提交钩子，功能仍可用，这一点要说清楚，别让用户以为必须装。

**版本与发布**：`package.json` 的 `version` 和 git tag 由发布者指定。1.0 之前属前期开发，agent 不得自行改版本号、不得自行打 tag；功能提交只提交代码与文档。

## 1. 身份与职责

- C0 只做四件事：**诊断、派活、集成、验收**。业务代码由分支 agent 写。
- 总控的产出只允许是：诊断结论、契约变更、派活包、集成提交、验收报告。

## 2. 目录边界（三块地）

| 区域 | 内容 | 谁能写 |
| --- | --- | --- |
| 参考物 | 外部参考资料（原始成品、拆解文档、素材） | 只读 |
| 方案 | `agents-luna/`（本标准的目录，可在上级） | 只有明确"改工作流"的任务 |
| 工程 | 当前目录（你的游戏项目） | 按 §4 |

## 3. 三条硬规则

1. **git 单写者**：只有总控执行 git 写操作；分支不 add/commit/checkout/reset/push。总控提交用 `luna commit`（先过闸门再提交），不要裸跑 `git commit`。
2. **目录白名单**：每个 agent 只写自己名下目录；跨目录只读。
3. **完成要有机器证据**：命令原文 + 退出码 + 关键数字；没有证据按未完成处理。

## 4. 目录所有权

| 角色 | 拥有目录 | 职责 |
| --- | --- | --- |
| C0 总控 | `src/core/` `tools/` `build/` `docs/` | 契约 / 集成 / 回归 / 提交 |
| D1 | `src/render/` `src/mats/` | 渲染管线、光照、贴图、材质 |
| D2 | `src/geo/` `src/world/` | 几何基元、关卡、道具、贴花 |
| D3 | `src/weapon/` `src/enemies/` `src/fx/` | 武器、敌人、特效 |
| D4 | `src/physics/` `src/player/` `src/combat/` `src/input/` | 物理、玩家、判定、输入 |
| D5 | `src/audio/` `src/hud/` `src/game/` | 音频、HUD、任务流程 |

**按现有目录改这张表，不要按理想的模块划分改目录。**

**两条例外**（按项目补）：共享验收场景归谁；`docs/shots/` 全员可写。

## 5. 命令入口

| 场景 | 用哪条 |
| --- | --- |
| 开发热更 | `npm run dev` |
| 产出交付物 | `npm run build` |
| 模块验收 | `npm run verify -- --show=<模块>`，退出码 0 才算过 |
| 可玩回归 | `npm run verify -- --<回归名>` |
| 固定机位截图 | `npm run shot -- ... --out=docs/shots/x.png` |

具体命令串以 `package.json` 为准；这一节只写"哪类问题用哪条"。

## 6. 完成定义（四条全中才算做完）

1. 构建命令通过，交付物能打开。
2. 对应闸门退出码 0（不是"我看了没问题"）。
3. 截图落到 `docs/shots/`，文件名能看出模块与主题。
4. 回报包 6 段齐全（见 `agents-luna/orchestration/02_dispatch.md`）。

缺任何一条，状态最高只能报 `partial`。

## 7. 契约红线

- **只通过 `ctx` 取依赖**：工厂签名 `factory(ctx)`，模块之间不互相 `import`。
- **只通过 `ctx.events` 通信**：跨模块副作用一律 emit/on。
- **`src/core/` 只读**：分支可以读，改写要 C0 做。
- **数值只在 `tune.js` / `specs.js` / `docs/TUNING.md`**：逻辑里不写魔数。

## 8. 分支行为约定

- 只写自己目录；读别人目录随便读。
- 不执行 git 写命令；提交、tag、回滚归 C0。
- 需要别的模块配合时写进回报的"需 C0 决策"，不自己改对方目录。
- 契约要变（新增事件、改载荷、改 ctx 字段）：停下来报 C0。

## 9. 指针（命中场景才读）

> 下面路径以「本文件已复制到项目根、标准目录在旁边」为前提。
> 如果你是直接在这个目录里读（当前目录就是 `agents-luna/`），把 `agents-luna/` 前缀去掉即可。

- 不知道怎么用这套标准 → `agents-luna/README.md`（三条入口 / 五步上手 / 症状速查）
- 第一次动手、要从空目录跑通 → `agents-luna/TUTORIAL.md`（10 分钟六步）
- 命令怎么用、参数和边界 → `agents-luna/CLI.md`（每个命令一节）
- 全景与角色 → `agents-luna/orchestration/00_overview.md`
- 派活/回报格式 → `agents-luna/orchestration/02_dispatch.md`
- 开不开新 agent → `agents-luna/orchestration/01_agents.md`
- 能不能交付 → `agents-luna/orchestration/04_gates.md`
- 提交/tag/回滚 → `agents-luna/orchestration/05_versioning.md`
- 改契约/加事件 → `agents-luna/orchestration/03_contracts.md`
- 反复出现的怪问题 → `agents-luna/orchestration/08_pitfalls.md`
- 收到回报要判断、或同一处改到第三轮 → `agents-luna/orchestration/09_judgment.md`
- 查设计时先用 `luna_knowledge_search` 按角色、品类和领域取短条，按 id 用 `luna_knowledge_get` 单取所需字段。离线可用 `luna wiki search` 或查 `agents-luna/design/index.md` 中对应切片
- 项目接口 / 状态 / 数值 → `docs/CONTRACTS.md`（接口细节以它为准）、`docs/STATE.md`、`docs/TUNING.md`

## 10. 自定义规则（默认空白）

> **只改这一节。** 其余部分是标准正文，升级时整段替换；这一节在升级中保留。
> 已有 `AGENTS.md` / `CLAUDE.md` 的项目：把原文粘进下面的标记之间，或 `luna init` 自动并入。
> 本节的规则优先级最高（见 §11）。

<!-- BEGIN CUSTOM -->
#空白
<!-- END CUSTOM -->

## 11. 与全局规则的关系

`~/.dsh/AGENTS.md`（怎么做事）与 `~/.agents/AGENTS.md`（身份与记忆）依然生效；冲突时以更具体的那份为准：项目 > 工作区 > 全局。
