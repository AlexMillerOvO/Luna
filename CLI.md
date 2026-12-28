# CLI · 命令参考

> 面向“要查、要判、要装”的日常使用。规则本身在 `AGENTS.md`，这篇只讲命令边界。
> 所有命令：退出码 `0` 正常、`1` 未找到或闸门未过、`2` 用法错误。输出以 `[END]` 结尾，看到即止。

<a id="cli"></a>
## 通用约定

- **根目录**：命令接受一个可选的路径参数；不传就用当前目录。`check` / `status` / `plan` / `rules` 会自动向上找 `AGENTS.md`。
- **安装形态**：`npx luna` / 全局 `luna` / 直接 `node bin/luna.mjs`，三种等价。
- **只读**：`status` / `find` / `get` / `rules` / `doctor` 等查询命令不写文件；写命令包括 `init` / `adapters` / `hook` / `log add` / `gen` / `import`，以及角色编排的 `plan`（写 pack）、`submit`（写 bus）、`team` 的写子命令、`wiki ingest|capture|approve|reject|recover`、`commit`；`check` 会执行项目探针，而探针可能写文件。

## commit —— 先过闸门再提交

```bash
luna commit [--all] [git commit 的参数...]
```

先跑 `check`，通过才执行 `git commit`；不通过直接中止，退出 1。`--all` 是本命令自己的开关，会先 `git add -A`（其余参数原样转给 git commit）。

**为什么不用钩子**：钩子依赖 shell、可执行位和用户是否装过，Windows 上还容易被 CRLF 或权限问题静默跳过。把闸门放进"提交"这个动作里，平台无关、不会静默失效。钩子仍可用（团队场景），但不是必需。

## add —— 追加契约条目

```bash
luna add event <name> --payload "{...}" --from <模块> --to <模块[,模块]> [--status ok|one-way|pending]
luna add module <name> [--group D1] [--signature "createX(ctx) → {...}"]
```

直接改 `docs/contracts.json` 并重新生成 `CONTRACTS.md`，不用手写 `cells` 和 `raw`。

`--payload` 不写反引号也行，工具会自动包一层，保持和其它事件一致的代码样式。

- 重名直接拒绝（事件名、模块名都查）。
- 加事件后记得在代码里 `emit` / `on`，否则 `check` 会把它算作幽灵事件。
- 加模块后记得建 `src/<name>/index.js` 并导出工厂，否则模块表检查会红。

## resolve —— 契约冲突合并

```bash
luna resolve <contracts.json>
```

`git merge` 后 `contracts.json` 里出现冲突标记时用它。

- 还原「我方 / 对方」两份 JSON，按稳定键合并：事件与桩行用第一列（事件名/模块名），模块块用标题，`raw` 块按整段文本。
- 能自动合的合；同一键内容不同 → 列人工冲突，**保留我方**。
- 原文件备份 `.conflict.bak`；有冲突时退出 1，改完再 `luna gen`。
- 只做 JSON 层合并，不猜语义。

## set —— 修改现有条目

```bash
luna set event <name> --status ok|one-way|pending
luna set event <name> --payload "{ ... }"
luna set event <name> --from <模块> --to <模块[,模块]>
```

只改 `docs/contracts.json` 里对应那一行并重新生成 md，**保持文件原有缩进**（不会整份重排）。
不写 `.bak`——改动只有一两行，git 历史就是备份，避免残留文件。

适合“状态过时”“载荷加字段”这类修改——以前只能手改 JSON，容易把缩进改坏、产生几百行假 diff。

## 角色编排与 MCP

```sh
luna mcp --root <目录> [--wiki-root <绝对路径>] [--allow-probes]
luna mcp --root <目录> --single-agent [--actor <名字>] [--allow-probes]
luna wiki help
luna wiki search --genre 卡牌 --domain balance
luna wiki search --role D3-combat-fx --genre 塔防 --root /path/to/project
luna wiki get 'design/24_cards#tuning' --detail experiment
luna wiki get 'design/24_cards#tuning' --detail full
luna wiki brief "核心循环为什么重复？" --focus gameplay,psychology
luna wiki brief "调整波次" --genre 塔防 --focus combat
luna wiki brief "起手卡手" --genre cards,roguelike --metrics examples/design/draw.json
luna wiki brief "战斗和经济节奏" --metrics examples/design/metrics.json
luna run --plan [根目录]
luna solo [根目录] [--actor <名字>]
luna plan <角色> [根目录] [--json]
luna inbox <角色> [根目录]
luna submit <角色> <接口> <file.json> --rev N [--version V] [--inputs JSON] [--knowledge JSON] [--taskId ID --runId ID] [根目录]
luna check [--role <角色>] [--json] [根目录]
luna migrate docs/contracts.json --interface <接口> --schema <新 schema 文件>
```

`roles/` 启用角色编排。CLI 的 `check` 会执行项目探针，须先确认项目可信。MCP 需启动时显式授权。完整流程见 [MCP.md](MCP.md)。知识检索、项目复盘与发布审核见 [WIKI.md](WIKI.md)。

<a id="team"></a>
## team —— 共享任务板

```bash
luna team init --by <lead>
luna team create "标题" [--desc ...] [--blocked-by task-1] [--scopes src/a] --by <名字>
luna team claim    task-1 --by <名字> --rev N
luna team complete task-1 --by <名字> --rev N [--allow-probes]
luna team approve task-1 --by <复核人> --rev N
luna team release  task-1 --by <名字> --rev N
luna team reassign task-1 --to <名字> --by <lead> --rev N
luna team list [--ready] [--json] [--owner 名字]
luna team send <收件人> "内容" --by <名字>
luna team inbox <名字>
luna team rebuild
```

零依赖的文件协议，给**没有原生团队能力的 agent** 用（WorkBuddy 这类）。三条不变量：

1. **CAS**：每次修改带 `--rev`，对不上就拒绝；
2. **就绪**：`blockedBy` 全部完成后才可 `claim`；
3. **单写者**：文件锁串行化写入，陈旧锁 10 秒回收。

有 `roles/` 时，写范围和执行中任务重叠会阻止认领。旧项目保留告警行为。

## migrate —— 契约版本升级

```bash
luna migrate <contracts.json>
```

按迁移链把旧版 schema 升到当前版本，升级前备份为 `.bak`。

| 情况 | 行为 |
| --- | --- |
| 已是最新 | 提示「已是最新」，退出 0 |
| 文件更旧且有迁移链 | 逐版本升级并打印步骤 |
| 文件更旧但没有迁移链 | 报错，退出 1，不写文件 |
| 文件比工具新 | 报错，提示升级 luna |

## doctor —— 环境检查

```bash
luna doctor [root]
```

检查事项：node 版本（需 ≥16）、git 是否可用、当前目录是项目/标准、是否有 `.git` 与 pre-commit、**团队能力**。

**团队能力**有三种状态，`doctor` 会分别给下一步：

| 状态 | 判定 | 下一步 |
| --- | --- | --- |
| 原生 | 已设置 `LUNA_ADAPTER=dsh`，运行在 DSH 里且安装包内确实带 `dsh-agent-team` | 本会话在「模型与推理等级」菜单打开「使用智能体团队」——会话设置 CLI 改不了 |
| 项目级 | 项目里有 `.team/tasks.jsonl` | 直接 `luna team` 用 |
| 未启用 | 以上都没有 | `luna doctor --fix-team` 建任务板并把约定写进 AGENTS.md |

`--fix-team [--by=<名字>]` 做两件事：在项目内建 `.team/`（**只动项目，不碰全局**）、把「团队协作」约定写进项目 `AGENTS.md` 的自定义区（原文件备份 `.bak`；没有自定义区标记的老项目追加到末尾）。缺失项用 `✗` 标出，非阻塞项用 `!` 标出；有 `✗` 时退出 1。

**给 agent 的约定**：开工前先跑这一条；缺 node/git 时把装法转告用户，不要自己安装，也不要跳过检查。

## check —— 跑闸门

```bash
luna check [root]
luna check --json [root]
```

自动判别两种模式：

| 项目里有什么 | 走哪条 | 说明 |
| --- | --- | --- |
| `docs/CONTRACTS.md` | `tools/audit-docs.mjs` | 查事件、模块表、跨组依赖 |
| 只有标准目录（`tools/selfcheck.mjs`） | `selfcheck.mjs` | 查编号、结构、引用、裸编号、索引 |
| 两者都没有 | 直接 `exit 2` | 防止在无关目录误跑 |

有 `docs/contracts.json` 时，额外比对 `CONTRACTS.md` 是否等于 `gen(json)` 的输出；不一致报红并指出首个差异行。

事件审计还会查**状态与接线是否一致**：标 `ok` 但只接一端、标 `pending` 但代码已接线，都会报红。

标准目录模式调用 `selfcheck.mjs`（Node 实现），Windows / macOS / Linux 一致，不依赖 bash。

`--json` 输出：

```json
{ "pass": true, "code": 0, "mode": "project", "root": ".", "contracts": "ok|skipped|错误信息", "failures": [] }
```

`failures` 最多 10 条，只收 `✗` 开头的行。

## status —— 模块状态

```bash
luna status [root]
```

读 `docs/STATE.md` 的「模块 / 状态 / 负责 / 最近验收」表，输出前 20 行 + 状态统计。表头必须是 `| 模块 | 状态 |`。

`--check` 额外查两件能自动判断的事，只报 `!` 警告、不改文件、退出 0：

- 模块行是否有对应实现（用工厂名反查 `src/*/`，所以 `level → src/world/` 也能找到）；
- 欠账里提到的事件是否已经两端接通（`未接` / `无发送` 这类记录过时了）。

## plan —— 无 roles/ 时的派活包骨架

```bash
luna plan <module> [root]
```

从 `contracts.json`（或 `CONTRACTS.md`）取模块签名与分组，从 `STATE.md` 取当前状态与最近验收，生成 8 段派活包，`<待填>` 处需人补。模块不存在时退出 1 并提示用 `find` 查。

`4. 改动范围` 的目录优先用 `src/<name>/`；名字和目录不一致时（`level → src/world/`），从模块签名里的工厂名反查 `src/*/*.js`，找不到才留占位。

同一段会自动带上「先读」：按模块名与目录名查内置的模块 → `design/` 篇目映射，输出 `agents-luna/design/04_level-props.md（关卡与道具）` 这样的行。没有对应篇目的模块（如 `core`、`player`）不输出这一行，避免让分支去读无关文档。

## log —— 决策编号

```bash
luna log add "<一句话>" [root]
luna log find <关键词> [root]
```

- `add`：编号全局递增（扫 `docs/log/*.md` 与 `docs/LOG.md` 取最大 `#Lxxxx`），写入当月分片，并在 `LOG.md` 追加索引行（仅当索引表头存在）。
- `add` 可带 `--decision` / `--rejected` / `--impact` / `--commit` 直接填正文，不填则留 `<待填>`。
- `find`：先查索引再查分片，最多 10 条。
- 条目模板里 `- 决策/- 否决/- 影响/- commit` 留 `<待填>`。

## hook —— 提交前闸门

```bash
luna hook [root]
```

写入 `.git/hooks/pre-commit`，内容为 `luna check $(git rev-parse --show-toplevel)`。已有钩子先备份成 `pre-commit.pre-luna`，不覆盖备份。不是 git 仓库时 `exit 2`。

`luna commit` 提交时会带 `LUNA_CHECKED=1`，钩子看到它就跳过——**不会跑两遍 check**。裸跑 `git commit` 时钩子才生效。

## init —— 脚手架

```bash
luna init [dir] [--git] [--bare] [--force]
```

生成：`AGENTS.md`（含 §10 自定义区）、`docs/{CONTRACTS.md,contracts.json,STATE.md,TUNING.md}`、五个 agent 入口文件。

| 参数 | 作用 |
| --- | --- |
| `--git` | 顺带 `git init` 并装钩子；检测不到 git 时只提示，不失败 |
| `--bare` | 不写 `CLAUDE.md` / `.cursor` / copilot / windsurf / cline |
| `--force` | 覆盖已有 docs 与入口文件（覆盖前备份 `.bak`） |

**不覆盖已有文件是默认行为**：已有 `AGENTS.md` / `CLAUDE.md` 会并入 §10，已有 `docs/CONTRACTS.md` 原样保留，并从它生成 `contracts.json`。

## adapters —— 跨 agent 入口

```bash
luna adapters [root] [--force]
```

有 `roles/` 时按角色生成 Claude Code 和 DeepSeek 入口，详见 [MCP.md](MCP.md)。其他项目写五个入口：`CLAUDE.md`、`.cursor/rules/luna.mdc`、`.github/copilot-instructions.md`、`.windsurfrules`、`.clinerules`。都只指向 `AGENTS.md`，不复制规则。默认跳过已存在文件。

## import / gen —— 契约互转

```bash
luna import <CONTRACTS.md> [out.json]
luna gen <contracts.json> [out.md]
```

- 模型是“有序块”：`raw`（散文原样）、`table`（事件/桩/ctx/url）、`module`（§4 小节）。
- 往返逐字节一致；`gen` 前会校验结构，不合法直接拒绝、不写文件。
- 校验内容：`version`、`blocks` 数组、每块的 `type/kind/head/rows`、事件四列、桩两列、事件与模块重名。

## find —— 检索

```bash
luna find <关键词> [root] [--all] [--max=N]
```

| 行为 | 默认 |
| --- | --- |
| 范围 | 根目录 `*.md` + `docs/` + `orchestration/` + `design/` |
| `--all` | 扫全仓：Markdown + 源码（js/mjs/ts/json/css/html/sh/py 等），跳过依赖与构建目录，单文件 >512KB 跳过 |
| 命中上限 | 15，`--max=N` 可调 |
| 无命中 | 退出 1；未加 `--all` 时提示加它 |

默认只搜 Markdown；`--all` 才搜源码，所以查符号名（如 `PIXEL_SHADER`）必须加它。

## get —— 单条契约

```bash
luna get event:<name> [root]
luna get module:<name> [root]
```

有 `contracts.json` 走结构化数据（`source` 显示 json），否则回退解析 `CONTRACTS.md`。事件返回 `payload / flow / status`；模块返回标题、签名与补充说明（最多 10 行）。找不到退出 1。

`get module:` 还会多一行 `read`，给出该模块该读的 `design/` 篇目——和 `plan` 用的是同一张映射表。

## rules —— 硬规则

```bash
luna rules [root]
```

从 `AGENTS.md` 的 §3 / §6 / §7 提取条目，最多 20 条，分「硬规则 / 完成定义 / 契约红线」三组。向上最多找 5 层。

## 已知边界

- 只读 Markdown，不解析代码；跨组依赖检查在 `audit-docs.mjs` 里。
- Windows 原生可用：自检是 Node 实现，不依赖 bash。提交钩子由 Git for Windows 的 sh 执行。
- `find` 跳过 `docs/shots/`（截图目录），因为那是证据不是文档。
- Windows 路径上限 260 字符默认仍生效（系统支持但默认关闭）。项目放浅目录，或开注册表 `LongPathsEnabled=1` + `git config core.longpaths true`。`doctor` 会在路径过长时提示。

## 第三轮验收基线

在框架目录用 `node tools/acceptance.mjs diff /项目目录` 核对变更。审核后用 `node tools/acceptance.mjs approve /项目目录 <expected> <执行人> "理由" <独立复核人> <变更类型> <来源>` 追加基线（与 MCP.md 一致）。命令仅在本地提供。验收策略、迁移步骤和分项判据见 [MCP 使用指南](MCP.md#第三轮升级与验收)。可用 `node bin/luna.mjs mcp --root /项目目录 --role P2` 启动数值助手。

## 发布检查

`luna check` 保持技术检查退出码。发布流水线应在可信项目中运行以下命令，它会执行全部项目探针。

```sh
luna release-check /项目目录 --baseline "$LUNA_RELEASE_BASELINE" --json
```

也可以只提供环境变量 LUNA_RELEASE_BASELINE。格式是验收版本号、英文冒号和 64 位小写十六进制摘要。由受保护的目标分支或 CI 使用审核通过的 docs/acceptance.json 末条 rev 和 digest 固定该值。不要从待验工程动态生成。验收工具 diff 的 expected 用于审批变更，不能当作已批准摘要。

退出码 0 表示本次全局检查通过且指定基线完全一致，1 表示发布阻断，2 表示缺少参数或格式错误。JSON 的 release 给出 ready、actual、expected、blockers 与 unconfigured。技术结果保留在 orchestration.technicalPassed。未配置项不计入发布门槛，需要真实体验或数值验收时先配置并审批 [质量策略](MCP.md#第四轮升级与验收)。历史基线可以复验，不能用于要求其他版本的发布。该命令只做检查。
