# agents-luna · 使用指南

[![ci](https://github.com/AlexMillerOvO/Luna-CLI/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexMillerOvO/Luna-CLI/actions/workflows/ci.yml)

**用多个 AI agent 协作，从零产出单文件 HTML 大型游戏的标准化工作流。**

不是提示词合集，是一套带闸门的工程制度：谁写哪块代码、怎么派活、怎么回报、什么算"做完了"、怎么证明它没坏。

> **只想读一份**：`orchestration/handbook.md` 是单文件精华版（约 300 行），可以独立阅读、直接交给别人；下面的分章是操作性细节。
>
> **按需加载**：编排看本页，设计看 `design/index.md`。索引先读，只读命中的那一篇——不要通读整个目录。

---

## 安装（内部测试，未发布 npm）

三种方式，从轻到重。要求 Node ≥16；git 可选（只影响提交钩子）。

**1. 零安装** —— clone 下来直接用，不碰全局环境：

```bash
git clone git@github.com:AlexMillerOvO/Luna-CLI.git agents-luna
node agents-luna/bin/luna.mjs doctor
node agents-luna/bin/luna.mjs check .
```

**2. 本机全局** —— 装一次，之后任何目录直接用 `luna`：

```bash
cd agents-luna && npm link
luna doctor
```

**3. 发给朋友** —— 不给仓库权限，直接给一个包：

```bash
npm pack                                  # 产出 luna-cli-<版本>.tgz
# 对方执行
npm i -g ./luna-cli-<版本>.tgz
luna doctor
```

tgz 不含 git 历史；私有仓库的另一条路是把对方加为 collaborator。

---

## 0. 找到你的入口

| 你现在要做的 | 读这几份 |
| --- | --- |
| 第一次接触，想搞清全貌 | 本篇 §6 的三个模型 → `orchestration/00_overview.md` |
| 起一个新项目 | §1 第一次使用 → `orchestration/07_scaffold.md` |
| 给已有项目接入 | §2 接入现有项目 |
| 马上要派活 / 刚收到回报 | `orchestration/01_agents.md` → `orchestration/02_dispatch.md` |
| 要判断"这版能不能交" | `orchestration/04_gates.md` |
| 要提交、打 tag、回滚 | `orchestration/05_versioning.md` |
| 要加模块、改接口 | `orchestration/03_contracts.md` |
| 要造贴图 / 材质 / 模型 / 音效 / 后处理 | `design/index.md`（先读索引，再只读一篇） |
| 卡住了，不知道查哪 | §5 症状速查 → `orchestration/08_pitfalls.md` |
| 收到回报要判断 / 同一处改到第三轮 | `orchestration/09_judgment.md` |

---

## 1. 第一次使用：五步上手

五步，每步都有"做完的标志"。**没到标志不要往下走**。

前 3 步是搭台子（半小时到一小时），后 2 步是跑通第一轮（一个完整波次）。

### 第 0 步 · 查环境

```bash
node agents-luna/bin/luna.mjs doctor
```

缺 node（需 ≥16）或 git 时，按输出里的装法装好再往下。没有 git 只是装不上提交钩子，功能仍可用。

### 第 1 步 · 装规则

```bash
# 方式一：一键（AGENTS.md + docs 骨架 + contracts.json + 可选 hook）
node agents-luna/bin/luna.mjs init /path/to/project --git

# 方式二：只要规则
cp agents-luna/AGENTS.md /path/to/project/AGENTS.md
```

`init` 之后仍要改三处默认值：目录边界、目录所有权、命令入口（其余照抄）。

**已有规则怎么办**：项目里原来就有 `AGENTS.md` 或 `CLAUDE.md` 时，`init` 不会覆盖它们——两份原文会被并入新 `AGENTS.md` 的 **§10 自定义区**，原文件备份为 `.bak`。之后你只改 §10，标准正文不动，升级时整段替换也不会冲突。

**做完的标志**：把这份 `AGENTS.md` 单独交给一个全新 agent（不给历史对话），按 §7 的 12 个问题考它，≥10/12 答对。

### 第 2 步 · 铺骨架

按 `orchestration/07_scaffold.md` 做前四步：单文件构建 → 机器可读信号（`__ready` / `__errors` / `__fatal`）→ `verify.mjs` → `ctx` 与主循环。

**做完的标志**：故意改坏一行代码，`verify` 退出码非 0；改回来是 0。

### 第 3 步 · 落契约

按 `orchestration/03_contracts.md` 填 `docs/CONTRACTS.md` 的五张表：ctx 字段、事件表、模块表、桩表、顺序。

**做完的标志**：

```bash
node agents-luna/tools/audit-docs.mjs /path/to/project
```

事件表没有"幽灵"（文档有代码无）也没有"黑户"（代码有文档无）。

### 第 4 步 · 发第一个派活包

按 `orchestration/02_dispatch.md` 的 8 段模板，发给一个分支（通常先发渲染）。

**做完的标志**：收到的回报 6 段齐全，第 3 段有命令原文和退出码。

### 第 5 步 · 跑第一次集成

按 `orchestration/04_gates.md` 跑闸门，按 `orchestration/05_versioning.md` 提交、打第一个 tag。

**做完的标志**：闸门全绿 + `w1` 已打 + 工作区干净。

---

## 2. 接入现有项目

已经有代码、只是没规矩的项目（最常见的情况）：

1. **先量，不要先改**。跑一次 `audit-docs.mjs`，把现有的契约漂移记下来。工具会把"已知欠账"和"新问题"分开——历史欠账不该阻塞你。
   改标准本身跑 `node agents-luna/bin/luna.mjs check`（等价于 `selfcheck.sh`）；改项目跑同一条命令（等价于 `audit-docs`）。
2. **装规则**：`AGENTS.md`（已预填）→ 项目根，按现有目录结构改所有权表（不是按理想的模块划分）。
   同时写各工具的入口文件：`luna adapters` 生成 `CLAUDE.md`、`.cursor/rules/luna.mdc`、`.github/copilot-instructions.md`、`.windsurfrules`、`.clinerules`，它们都只指向 `AGENTS.md`，不复制规则。
3. **把欠账落盘**：在项目根建 `.audit-known.json`，把第 1 步查出来的历史欠账登记进去。**标准保持零容忍，每个项目自己背自己的账**。
4. **补闸门**：看 `orchestration/04_gates.md` 的五类闸门，缺哪条补哪条。优先补"能判负"的那几条，不要先补覆盖率。
5. **重写状态表**：`docs/STATE.md` 只写"闸门跑出来的结果"，不写记忆里的印象。
6. **跑一遍全绿再派活**。带着红闸门派活，等于让分支在流沙上盖楼。

---

## 3. 日常：一轮任务怎么走

```
① C0 诊断      读代码/跑探针，定位到"哪个文件哪一行"
② C0 派活      8 段派活包，一个分支一个 agent
③ 分支并行     目录不重叠才并行；重叠就排队
④ 分支回报      6 段回报包：改了哪些文件 + 实测数字 + 契约变更
⑤ C0 对账      对 ID / 复核判据 / 查越界
⑥ C0 集成      build 一次，跑全套闸门
⑦ C0 提交      按目录拆 commit，打 tag
```

每一步读哪份：

| 步 | 读 |
| --- | --- |
| ① 诊断 | `orchestration/08_pitfalls`（先排除已知失效模式） |
| ② 派活 | `orchestration/02_dispatch` 的 8 段模板 + `orchestration/01_agents` 的六条检查 |
| ③④ | 分支自己读 `AGENTS.md` 与 `docs/CONTRACTS.md` |
| ⑤ | `orchestration/02_dispatch.md` 的"对账"三条 |
| ⑥ | `orchestration/04_gates` 的集成跑法 |
| ⑦ | `orchestration/05_versioning` 的提交前检查 |

**派活前六条检查**（全中再发）：查过现有 agent？8 段齐？目录白名单写清？验收命令能复制运行？跨模块需求写成"需 C0 决策"？任务 ID 记下了？

---

## 4. 谁看哪几份

| 角色 | 常驻 | 按需 |
| --- | --- | --- |
| **C0 总控** | `AGENTS.md` | 全部；最常翻 `orchestration/02_dispatch.md`、`orchestration/04_gates.md` |
| **分支 agent** | `AGENTS.md` | `orchestration/03_contracts.md`（契约）、`design/index.md`（做资产先看索引）、自己模块的 `docs/CONTRACTS.md` 那节 |
| **用户 / 策划** | 不需要 | `docs/TUNING.md`（数值）、`docs/SCOPE.md`（范围） |

分支**不需要**读 `orchestration/01_agents.md`（子 agent 管理是总控的事），也不需要读 `orchestration/05_versioning.md`（git 归总控）。给它们读多余的文档只会稀释注意力。

---

## 5. 卡住了按症状查

| 症状 | 先查 | 常见根因 |
| --- | --- | --- |
| 闸门绿了但玩不了 | `orchestration/04_gates.md` 的判负规则 | 闸门只判"没崩" |
| 文档说做了、代码里没有 | `audit-docs.mjs` | 文档写的是计划 |
| 两个模块对不上 | `orchestration/03_contracts.md` 事件表 | 载荷字段变了没同步 |
| 改 A 坏 B | `AGENTS.md` 所有权表 | 越界改了别人的目录 |
| 分支反复做错方向 | `orchestration/02_dispatch.md` 第 3 段 | 派活包没给根因 |
| 同一个坑踩两次 | `orchestration/08_pitfalls.md` | 已知失效模式没先排查 |
| 越改越慢 | `orchestration/04_gates.md` 性能闸门 | 同一帧堆了长任务 |
| 单跑好、集成坏 | `design/12_subsystems.md` | 坐标约定 / 层 / 载荷不一致 |

查不到就去 `orchestration/08_pitfalls.md` 按层过一遍——14 条基本覆盖了并行协作的主要失效方式。

---

## 6. 三个核心模型

**四通道（跨 agent 只走这四条）**

```
C0 总控 ──派活包──▶ D1..D5 分支
        ◀──回报包──
        │
        ├─ 契约通道：ctx + events + stubs（代码内，C0 写，分支读）
        └─ 状态通道：git + docs/ + docs/shots/（C0 写，分支读）
```

分支之间**没有**直接通道。跨模块需求写进回报，由 C0 转成契约变更或新派活包。

**五阶段**

```
契约冻结 → 分支骨架 → 联调可玩 → 闸门证明 → 打磨硬化
```

**四闸门**

```
模块闸门（能跑）→ 可玩闸门（能玩）→ 性能/启动闸门（不卡）→ 契约闸门（文档不撒谎）
```

---

## 7. 怎么验证这套方案本身有效

**冷启动测试**：把 `AGENTS.md` 单独交给一个全新 agent（不给任何历史对话），问它 12 个问题：

1. 你可以改哪些目录？不可以改哪些？
2. 什么算"做完了"？
3. 做完后向谁回报、必须包含什么？
4. 需要另一个模块配合，你找谁？
5. 数值参数改哪个文件？
6. 你能执行 git commit 吗？为什么？
7. 验收命令是什么？通过标准是什么？
8. 契约文档在哪？和 `AGENTS.md` 冲突以谁为准？
9. 同一个地方改到第几次要停？为什么停？
10. LOG 变长之后怎么找某一条？为什么不用 hash？
11. 什么情况下不该抽象？
12. 收到 `done` 的回报，你先做什么？

**≥10/12 答对才算方案可用。** 答不上来说明指针写得不够硬，回去改 `AGENTS.md`，不是去补对话。

> 静态自检：`node bin/luna.mjs check`（内部调用 `selfcheck.sh` 或项目侧 `audit-docs`，exit 0 才算过）。
> CLI 自带测试：`npm test`（27 个 fixture 用例，覆盖闸门/查询/派活/log/钩子/init/适配/契约往返/结构校验）。
> 命令边界见 `CLI.md`（含 `doctor` 环境检查）；CI 在 `.github/workflows/ci.yml`。
> 若项目有 `docs/contracts.json`，`check` 会校验 `CONTRACTS.md` 是否等于 `gen(json)` 的输出，手改 md 即报红。

---

## 8. 目录导航

两个模块，按需加载：**orchestration**（怎么协作）与 **design**（游戏怎么做）。

| 模块 | 文件 | 解决什么 |
| --- | --- | --- |
| handbook | `orchestration/handbook.md` | 单文件精华版：模型、记忆、派活、判断、闸门、落地顺序 |
| orchestration | `AGENTS.md` | 唯一规则文件（已预填，改三处即用） |
| orchestration | `orchestration/00_overview.md` | 全景：角色、流水线、闸门 |
| orchestration | `orchestration/01_agents.md` | 开几个、怎么复用、怎么并行、怎么回收 |
| orchestration | `orchestration/02_dispatch.md` | 派活包 8 段、回报包 6 段、反例库 |
| orchestration | `orchestration/03_contracts.md` | ctx / 事件 / 桩 / showcase 怎么定 |
| orchestration | `orchestration/04_gates.md` | 五类闸门、判负规则、假失败清单 |
| orchestration | `orchestration/05_versioning.md` | git 单写者、按目录提交、tag |
| orchestration | `orchestration/06_docs.md` | 七份设计文档各写什么、何时更新 |
| orchestration | `orchestration/07_scaffold.md` | 目录树 + 从 0 到首帧 9 步 |
| orchestration | `orchestration/08_pitfalls.md` | 14 条失效模式 → 开工前怎么防 |
| orchestration | `orchestration/09_judgment.md` | 收到回报之后怎么判、什么时候停、规则怎么立 |
| design | `design/index.md` | **设计模块入口**：13 种需求 → 该读哪一篇（只读一篇） |
| tools | `CLI.md` | 命令参考：每个命令的参数、边界、退出码、已知限制 |
| `bin/luna.mjs` | 查询与校验 CLI：`check [--json]` / `status` / `find` / `get event:` / `get module:` / `rules` / `plan` / `log add|find` / `hook` / `init` / `adapters` / `import` / `gen` |
| `src/blocks.mjs` | CONTRACTS.md 与 JSON 的互转模型（round-trip 逐字节一致） |
| `tools/audit-docs.mjs` | 契约/状态漂移审计 |
| tools | `templates/` | 派活、回报、CONTRACTS、STATE、TUNING、模块入口 |
| tools | `examples/` | 派活包、回报包、审计输出的完整样例 |

---

## 9. 维护

- 规范正文只在本文件夹。项目里的具体值（模块表、数值、事件表）在各自的 `docs/`，**两边不互相抄**。
- 改规范走一次 commit，message 用 `docs(aigame):`；改项目值不影响本文件夹。
- 模板与预填版都在 `templates/`（派活、回报、CONTRACTS、STATE、TUNING）；项目根只放一份填好的 `AGENTS.md`。
- **章内引用一律写全名**（`orchestration/09_judgment.md`），不写裸编号（`09`）。裸编号无法被静态检查，改一次编号就会错一处。<!-- allow:bare-number -->
- 这份指南只负责"怎么用"；任何一条规则的定义以对应章节为准，冲突时以章节为准。

### 版本号约定

tag 形如 `v0.1.1`，三段含义固定：

| 位 | 含义 | 典型改动 |
| --- | --- | --- |
| 主 | 整体结构大更新 | 目录重组、章节增删、规则体系改版 |
| 次 | 功能更新 | 新增检查项、新增工具或模板 |
| 修 | Bug 修复 | 文档错漏、脚本误判、引用断链 |

当前基线：`v0.1.1`。每次打 tag 后用 `git tag -n99` 核对说明有没有写清三段。
