# Luna MCP 使用指南

Luna 通过本地 stdio 提供工具。普通会话提供 21 个工具，单模型模式会额外提供一个串行排期工具。宿主负责启动模型和安排并发，Luna 负责计算依赖、生成角色包、保存交付记录和执行验收。CLI 与 MCP 读写同一项目。运行时只用 Node 内置模块。

<a id="mcp-start"></a>
## 接入客户端

在支持 `mcpServers` 的客户端中加入下面的配置。两处路径都用绝对路径，第一处是服务脚本，第二处是要编排的项目。没有项目时，可先指向本仓库的 `examples/orchestration`。

```json
{
  "mcpServers": {
    "luna": {
      "command": "node",
      "args": ["/path/to/agents-luna/bin/luna-mcp.mjs", "--root", "/path/to/project"]
    }
  }
}
```

也可使用 `node /path/to/agents-luna/bin/luna.mjs mcp --root /path/to/project`。安装 npm 包后可直接运行 `luna-mcp --root /path/to/project`。客户端通过标准输入输出发消息，终端直接运行会等待输入。启动时省略 `--root` 则固定使用进程工作目录。

**执行权限**　默认不运行项目探针。确认项目和脚本可信后，在 `args` 末尾加 `"--allow-probes"` 并重启服务。声明了探针但未授权时，`luna_check` 返回未通过且探针标为 `skipped`。CLI 的 `luna check`、提交检查和钩子会运行项目探针。探针使用宿主进程权限，项目目录限制和 Git 审计不提供操作系统沙箱。只向可信客户端开放服务，角色名和任务署名由调用者声明。

<a id="single-agent"></a>
## 单模型单人模式

只有一个模型或一个操作者时，可以用单模型模式继续使用角色编排。它把原本可并行的角色按依赖批次串行处理，同一个模型可以先后承担 D4、D5、C0 等角色，但每次仍须遵守对应角色的写入范围、输入版本和交付 schema。

启动 MCP 服务时增加 `--single-agent`，可用 `--actor` 指定统一署名。`--solo` 是同义参数。

```sh
node /path/to/agents-luna/bin/luna-mcp.mjs \
  --root /path/to/project \
  --single-agent --actor solo
```

服务初始化后先调用 `luna_solo_plan` 获取串行批次和角色元数据。随后按批次逐个调用 `luna_plan`、`luna_submit` 和 `luna_task_update`。单人模式会自动把省略的 `by` 填为 `actor`，因此任务创建和更新可以省略署名。

CLI 可以直接查看同一份总览。

```sh
node /path/to/agents-luna/bin/luna.mjs solo /path/to/project --actor solo
```

单人模式只减少操作人数，不会伪造独立复核。任务指定了 `reviewer` 时仍要求不同署名，`release-profile` 配置的外部复核仍是发布条件。适合一个模型完成开发和本地验证，不代表无人监督的发布授权。

## 按角色启动

在 args 末尾加 `"--role","P2"` 可为数值助手提供 6 个工具。检索默认使用角色范围，按 ID 读取仍可查看已批准的其他条目。P0 至 P6 提供知识检索、简报、影响试算和实验。Q1 至 Q4 提供验收工具，Q3 也可试算。项目有同名角色清单时优先使用该清单，工作工具包括计划、收件箱、交付、产物读取和本人任务操作，复核交给独立会话。客户端只能调用本会话列出的工具。角色参数控制工具范围，身份验证仍由宿主负责。省略该选项可使用完整工具集。

<a id="planning-review"></a>
## 开工前先做策划评审

在任意现有目录启动服务即可。调用 `luna_design_brief`，例如传入 `{"goal":"新手在关卡岔路迷路，是否需要增加箭头？","focus":["level","psychology"]}`。先比较建议与备选方案，记录观察到什么就应当改变方案。确定采用的条目可以通过角色 `knowledge` 字段引用。

[策划知识库](WIKI.md) 有六个领域的选题示例、可选的击杀时间和购买局数测算，以及测试条件。该工具只读，按关键词匹配，宿主模型结合项目目标综合取舍。

指定品类时可传 `{"goal":"新手频繁卡手","genres":["cards","roguelike"],"draw":{"drawMode":"random","requirement":"any_of","redrawAllowed":false,"deck":30,"usable":6,"hand":5}}`。主品类建议位于 `decisions`，每项的 `secondary` 提供副品类对照。可省略 genres 让 Luna 识别题目中的名称，或传空数组禁用。见 [品类示例](examples/design/GENRES.md)。

## 跑通失锁暂停示例

从全新的 [示例目录](examples/orchestration) 开始。给已连接的客户端发送下面这段任务即可验证交接。要完成行为验收，启动服务时需允许示例探针。

> 调用 luna_run_plan 查看批次。先为 D5 调用 luna_plan 确认它缺少输入，再为 D4 调用 luna_plan。按包中的 rev 向 player-state 提交 {"hp":100,"state":"paused"}，版本为 1。查询 D5 的 luna_inbox，重新生成 D5 的包，最后调用 luna_check 汇报两条探针的正反例。

也可以在本仓库根目录用 CLI 验证。以下命令在临时目录操作，不污染示例。

```sh
luna() { node "$LUNA_BIN" "$@"; }
LUNA_BIN="$PWD/bin/luna.mjs"
work=$(mktemp -d)
cp -R examples/orchestration/. "$work/"
cd "$work"
git init -q
luna run --plan
luna plan D4
node src/input/verify.mjs > docs/player-state.json
luna submit D4 player-state docs/player-state.json --rev 0 --version 1
luna inbox D5
luna plan D5
luna check --json
```

第一批为 C0 和 D4，第二批为 D5。D4 检验失锁进入暂停、持锁继续游戏。D5 从产物读取玩家状态，检验暂停提示在恢复游戏后消失。示例注入锁状态，不依赖浏览器。若把交付的 `state` 改为 `playing` 再用 `--rev 1` 提交，数据结构仍合法，D5 行为检查会失败。用最新 rev 重新提交 `paused` 即可恢复。

<a id="mcp-tools"></a>
## 工具一览

新增知识库的使用、审核与复盘流程见 [WIKI.md](WIKI.md)。默认使用项目独立目录。多个 MCP 进程可通过 `--wiki-root` 指向同一个共享目录。

| 工具 | 参数 | 结果 |
| --- | --- | --- |
| `luna_design_brief` | 必填 goal，选填 scenario、genres、focus、combat、economy、draw、coverage、growth、route、detail、offset | 默认每页两个领域，保留测算和引用。full 返回完整简报 |
| `luna_run_plan` | `{}` | DAG 批次、依赖、缺少的输入、包路径。只排期 |
| `luna_plan` | `{"role":"D4"}` | 生成并返回 Markdown、相对路径、估算用量和预算 |
| `luna_inbox` | `{"role":"D5"}` | 输入的接口、版本、生产者、最新 rev 和就绪标记 |
| `luna_submit` | `{"role":"D4","interface":"player-state","version":1,"rev":0,"data":{"hp":100,"state":"paused"}}` | 成功返回新 rev。版本可省略，建议带上包中版本 |
| `luna_check` | `{}` 或 `{"role":"D4"}` | 文档、历史产物、Git 路径、探针和推导出的 playable |
| `luna_tasks` | `{}` | 任务视图，含当前 rev、owner、ready |
| `luna_task_create` | `{"role":"D4","subject":"验证暂停","by":"C0","blockedBy":[]}` | 按角色写入范围创建项目任务，返回 task，初始 revision 为 1 |
| `luna_task_update` | `{"action":"claim","id":"task-1","by":"D4","rev":1}` | 可选 claim、release、complete、approve。每次成功后 revision 加一 |
| `luna_knowledge_status` | `{}` | 内置、正式、待审数量 |
| `luna_knowledge_search` | 可选 role、genre、domain、mechanic、query、kind、tag、limit、offset、detail | 默认至多三条速查，用 nextOffset 翻页。full 恢复旧版摘要 |
| `luna_knowledge_get` | id，可选 rev、detail | 默认短条目。experiment 单取验证，reconsiderIf 单取改判，full 展开单条原文 |
| `luna_knowledge_ingest` | id、title、body、source、raw、rev，可选 tags、links | 保存参考资料，等待人工审核 |
| `luna_knowledge_lint` | `{}` | 检查历史、链接、来源和重复内容 |
| `luna_artifact_get` | role、interface、rev，可选 path、fields、offset | 读取指定版本，超长值按 JSON 文本切片 |
| `luna_artifact_query` | 同上，另可选 where、limit | 对数组筛选、投影和分页 |
| `luna_artifact_diff` | role、interface、fromRev、rev，可选 path、offset、limit | 对比两个版本的直接子项 |
| `luna_job_status` | {} | 当前会话的验收请求、用时和取消能力 |
| `luna_design_impact` | 可选 combat、economy、downtimeMs | 对比项目基线和候选值 |
| `luna_experiment` | id、action 和阶段参数 | 预登记、追加观测、查询或提交待审资料 |
| `luna_experience_propose` | id、title、body、rev、checkId，可选 tags、links | 带全项目验收凭据的复盘候选 |

失败时检查 `isError` 和 `content[0].text`。成功结果为 JSON 文本，新版客户端也可读取 `structuredContent`。未知工具返回 JSON-RPC 参数错误。每次写入都要读取当前版本，遇到冲突先核对新数据，避免盲目覆盖。

## 将已有项目接入

1. 项目需有 `docs/contracts.json` 和由它生成的 `docs/CONTRACTS.md`。新项目可先运行 `luna init <目录>`。将 `.luna/`、`.team/` 加入目标项目的 Git 忽略列表。
2. 按 [D4](examples/orchestration/roles/D4.json) 和 [D5](examples/orchestration/roles/D5.json) 新建 `roles/<role>.json`。文件名和角色名一致。路径相对项目根，`scope` 以外只读，`readonly` 可用于排除子目录。不同角色写范围相交、依赖成环、未知字段、未知切片均阻止排期。
3. 在 [契约示例](examples/orchestration/docs/contracts.json) 所示的 v2 `blocks` 中添加 `type: "interface"` 块。生产者、消费者及角色的 `produces`、`consumes` 两端必须匹配。运行 `luna gen docs/contracts.json docs/CONTRACTS.md`。
4. 用 `luna run --plan` 看批次。输入缺失时，`plan` 和下游提交会被拒绝。仅靠 `depends_on` 建立的先后关系列在 `confirm`，宿主需确认前置工作完成。`ready` 表示输入齐备。任务板还可用 `blockedBy` 指定必须先完成的任务 ID，写范围重叠的任务不能同时认领。
5. 按角色调用 `luna plan <role>`，以本次成功结果为准。声明的 `slices` 读取 `design/文件#锚点`，从独占一行的 `<!-- slice: 锚点 -->` 开始到下一个锚点或文件末尾。优先读本项目，同名文件缺失时可使用[内置章节](design/index.md)。内置策划知识默认只带速查句，角色清单可用 `"knowledge_detail":"full"` 展开。`budget.context_tokens` 默认 6000，按完整 Markdown 的 UTF-8 字节数保守估算，未接具体模型分词器。超限会列出最大的三段。
6. 按包内 schema 交付数据。`luna check --role D4` 仅对选中角色执行探针和路径检查，仍审计全项目契约与产物。全局检查按各角色写范围并集判断。Git 只提供工作区变更，不能识别作者。多人共用工作树时需注意单角色检查会看到其他人的未提交改动。

### 数据和迁移

`.luna/packs/<role>.md` 为可再生文件。`.luna/bus/<接口>/<rev>.json` 保存不可覆盖的产物及当时的接口定义。`.team/tasks.jsonl` 保存任务日志，新事件带链式摘要。多个客户端可在同机共享同一个项目目录，写操作使用文件锁和版本检查。任务日志出现损坏尾记录时先停止写入，执行 `luna team recover` 或 `luna team rebuild`，确认移除的行后再继续。产物发布依赖文件系统支持硬链接。备份和重放时请保留 bus 与任务日志。MCP 固定使用项目的 `.team/`，不读取 CLI 的 `TEAM_DIR` 覆盖值。

支持单一 `type`、`enum`、`const`、`properties`、`required`、`additionalProperties`、`items`、数值上下界、字符串和数组长度、`title` 和 `description`。其他 JSON Schema 关键字会被拒绝。

接口发生不兼容变更时，运行 `luna migrate docs/contracts.json --interface player-state --schema new-schema.json`。该命令先备份契约，再将接口版本加一。逐个适配并更新生产者、消费者的版本声明，重新 `luna gen`，生产者使用原 rev 提交新版数据。旧消费者和旧产物无法通过新版本验收，历史记录按各自版本检查。

### 行为和适配器

探针的 `run` 和 `counterexample` 为两个不同的 argv 数组，命令各输出一个 JSON。两者退出码须等于 `pass.exit`（默认 0）。按 `assert.path` 取值，正例须严格等于 `equals`，反例须类型相同且不相等。缺字段、崩溃或超时均为失败。每条命令默认 10 秒，可用 `timeout_ms` 设置 1–30000。验收结果在 `orchestration.playable` 中，缺 Git 或缺探针时为 false。启用角色编排后禁止手填 STATE 的 playable 状态。

`luna adapters` 为每个角色生成 `.claude/agents/` 入口和 `.luna/adapters/deepseek/` 描述文件。已有文件默认跳过。`src/adapters/deepseek.mjs` 的 `runJsonRole(root, role, interfaceName, complete)` 接受宿主提供的异步函数 `complete(messages)`，返回模型输出的 JSON 文本。仅解析或 schema 校验失败会附错误重试一次。该适配器不保存密钥、不代管会话。DSH 环境可用 `LUNA_ADAPTER=dsh` 启用额外的 doctor 探测。

## 从旧项目迁移到带依赖版本的交付

1. 更新客户端并重新获取 `luna_plan`。角色消费上游产物时，调用 `luna_submit` 必须原样携带该包的 `inputs`，每项包含 interface、version 和 rev。提交时同时核对当前输出 rev 和完整输入列表。禁止在提交前临时读取最新输入伪装旧计算。可另传 `knowledge` 指定实际采用的 id 和 rev，系统回查后保存内容摘要。
2. `luna_run_plan.stale` 给出失效产物，`rerun` 按依赖顺序列出需重新交付的生产者。旧产物没有输入记录时，仅允许无依赖的生产者继续使用。旧产物和新产物均保留。缺少历史版本的知识须先恢复对应版本再引用。
3. `ready` 表示输入存在且有效。仅声明 `depends_on` 的前置工作仍在 `confirm`，需要宿主确认。需要机器验证的交接须声明接口。纯检索角色 P0–P6 与 Q1–Q4 不自动获得派工权限。
4. 认领角色任务后，所有声明输出相对认领时均须产生有效新版本。完成时运行该角色声明的正反例探针，未明确允许探针时拒绝。有实际交付要求的任务请声明输出或探针，二者皆空的任务只记录人工状态。实际消费的输入失效后列表标为 `stale`，用当前 rev 重新认领。执行中输入改变则先 release。
5. 创建任务可传 `reviewer` 指定另一署名。此时 `complete` 进入 `awaiting_review`，复核人持最新 rev 调 `approve` 后完成。控制人仍由宿主认证，Luna 本地只比对署名。探针期间不占用任务板写锁，写回前核对任务和交付。
6. `luna_check` 按角色执行时看 `rolePassed`，`projectPlayable` 为 null，旧的 `playable` 保守返回 false。只有全局执行才推导项目可玩性。检查 `coverage.executed/total` 和 `inputs`，后者列出被验证的总线版本。探针执行期间版本变化须重测。所有结果描述本次检查时的状态。

例如 D5 依据 player-state v1 第 2 版首次交付一个自己声明的布尔接口，可使用如下参数。

```json
{"role":"D5","interface":"overlay","version":1,"rev":0,"inputs":[{"interface":"player-state","version":1,"rev":2}],"data":true}
```

浏览器探针可显式设置 `browser: true` 和至多 90000 毫秒超时。正反例输出均须包含 `proof.source` 和 `proof.html`，分别为源码和构建 HTML 的 SHA-256 十六进制摘要。探针自身要验证凭据，Luna 检查格式与同一轮构建的一致性。

## 第二轮升级与迁移

**任务交接**　先认领再取角色包。有活动任务时必须将包里的 `taskId` 和 `runId` 随交付原样回传。CLI 对应 `--taskId task-1 --runId <编号>`。未绑定任务的独立提交仍可使用。升级前已认领或在复核的旧任务若缺少执行编号，先由原执行者释放，再认领并重新交付。旧的已完成记录保留，缺少新凭据时为该角色创建新的验收任务。不要混用两版写入端。

**验收结果**　`blockedBy` 只验证任务先后，数据依赖由 `consumes` 指定。执行中和待审的最新产物不向下游开放，失败后由原角色重交。送审时记录角色范围、依赖与交付摘要。相关内容变更需重新送审。技术通过看 `orchestration.technicalPassed`，全局可玩看 `projectPlayable`，可交付看 `releaseReady` 和 `releaseBlockers`。任务板中未结束的任务会阻止发布。全局成功经验只在可交付时取得凭据，提出候选前会重查快照。全局运行失败可以保存对应的失败证据。项目依赖安装目录和本地运行缓存不计入源码摘要。调用者身份仍由可信宿主负责。

**读取产物**　输入超过单项限额时，角色包中只写读取参数。用 `{"role":"D5","interface":"player-state","rev":2,"fields":["state"]}` 读状态。数组可用 `"path":["units"],"where":{"field":"chapter","equals":1},"fields":["id","hp"]` 精确筛选。diff 指定 fromRev，按直接字段或数组下标比较。大字段按 path 定位。get 返回 chunk 时按 nextOffset 依次读取，拼接后再解析 JSON。查询返回 items，默认 10 条，最多 50 条，响应过大时会提前分页。仅对契约各方开放。历史版本用于回溯，提交仍按角色包的当前输入检查。

**耗时验收**　stdio 将检查和任务完成放在子进程中。同一会话的修改排队执行，读取可并发返回，客户端应按 JSON-RPC id 匹配响应。用 `luna_job_status` 读取执行中的请求。取消运行中的检查可发送 `{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":42}}`，42 替换成原请求 id。检查上限 20 分钟。任务完成涉及写入，不支持强制取消，仍受各探针超时限制。Windows 仅向直接子进程发送终止信号。

<a id="simulation"></a>
## 项目测算与实验

项目维护 `docs/design-model.json`，字段为 rev、scenario、assumptions、combat、economy、downtimeMs。每轮按一次全命中战斗、固定额外时间和一次结算试算。参考 [模型示例](examples/design/design-model.json)。调用 `luna_design_impact` 传 `{"combat":{"damage":19}}` 可看到击杀、每分钟净收入与首次购买时间的差异。收益不可达时购买时间为 null。修改只用于本次测算。

在示例项目中可按顺序向 `luna_experiment` 传以下参数。第二个请求仅示意样本格式，实际使用时应填入真实测量与来源。

```json
{"id":"pistol-19-lab","action":"start","decisionId":"pistol-19","decisionRev":1,"hypothesis":"平均击杀时间不超过 1200 毫秒","metric":"ttkMs","operator":"lte","target":1200,"minSamples":30,"changes":{"combat":{"damage":19}}}
```

```json
{"id":"pistol-19-lab","action":"observe","sampleId":"session-01","value":1170,"source":"示例记录，使用时替换"}
```

用 `action=get` 查看样本量、均值与判定。可另加 `offset=0` 开始按每页三条回看原始记录。`minSamples` 至少 30；达到门槛后用 95% 置信区间的全区间判定：lte 要求区间上界 ≤ target，gte 要求区间下界 ≥ target。均值已越线为 not_supported，均值达标但区间跨阈值是 inconclusive，样本不足为 insufficient。结果只说明均值与区间是否达标，不能证明因果关系。观察保存在项目的 `.luna/experiments/`。`action=propose` 将原始观察冻结在项目的 `.luna/evidence/`，只把摘要与证据引用送至 Wiki 待审区。中断后对同一项目和 Wiki 重试 propose。原始证据需由项目另行备份。候选按 reference 管理，保留人工审批。项目模型和决策版本须保持一致，改判时手工修订项目决策、增加 rev 并新建实验。

<a id="release"></a>
## 第三轮升级与验收

对带探针的项目，在框架目录执行以下命令查看差异。核对角色清单、脚本、断言与质量门槛后，用输出中的 expected 值和实际审核人署名执行第二条。首次建档也用这个流程。

```sh
node tools/acceptance.mjs diff /项目目录
node tools/acceptance.mjs approve /项目目录 <expected> <执行人> "说明本次调整理由" <独立复核人> <变更类型> <来源>
```

`docs/acceptance.json` 记录必测项、命令行直接引用的本地脚本摘要和变更历史。把它纳入代码评审。基线审批要求独立复核人、变更类型和来源。若存在 `docs/release-profile.json`，复核人必须与其中的 `reviewer` 完全一致，发布档案摘要也会绑定到基线。摘要不能验证身份，也不会自动追踪脚本间接导入的依赖。没有基线或清单发生漂移时不能取得发布成功凭据。示例中的 luna-bootstrap 表示按原有要求迁移。

`orchestration.quality` 分别返回 contracts、behavior、design、numbers、experience、regression。任一项 failed 都会阻止发布。`docs/release-profile.json` 的 `required` 列表声明发布必须通过的质量维度，必需维度为 unconfigured 时也会阻止 `releaseReady`。没有发布档案时只能得到技术结果，不能得到发布就绪状态。未绑定任务时没有设计任务凭据。可选的 `docs/quality.json` 可要求特定数值或实验达标。

发布档案示例

```json
{"version":1,"required":["contracts","behavior","design","numbers","experience","regression"],"owner":"release-owner","reviewer":"release-reviewer"}
```

```json
{"limits":[{"metric":"ttkMs","operator":"lte","target":1300,"probe":"D3/pistol"}],"experiments":["pistol-release"]}
```

数值取自已通过的指定探针。模型只提供 prediction。实验先用 start 登记，再审批质量策略，预登记的模型、决策摘要和样本门槛会一起固定。体验判定要求原始证据一致，实验已送审且均值达标。样本来源由宿主提供，候选发布仍需单独审核。observe 可传 group，最多 16 组。返回样本方差及按 1.5 倍四分位距标出的异常值数量，异常值仍参与计算。独立样本达到 30 条后显示均值的近似 95% 置信区间。

认领时固定角色、契约、适用决策、模型、验收基线、质量策略和必引知识。旧任务缺少依据时，执行中或待审任务先释放再认领，已完成的最新任务若显示 stale 可重新认领。修改角色自身范围、只读依赖、直接测试脚本或适用的浏览器构建会使验收过期。历史版本仍可用于回溯。

同一 stdio 进程最多缓存 8 份产物，原始 JSON 合计不超过 16 MiB。至少 512 行的数组查询可按字段建立内存 SQLite 索引。缺少 node:sqlite 或设置 LUNA_NO_SQLITE=1 时自动使用内存筛选。跨进程不共享缓存。

<a id="upgrade"></a>
## 第四轮升级与验收

升级前停掉旧写入端，备份项目的 .team、.luna、docs 和共享 Wiki。旧任务没有切片摘要时需要重新认领。新写入的审核记录带标题，实验使用快照和追加日志，回退时连同数据一起恢复。重启客户端并刷新工具列表，默认仍禁用探针。

### 派工与复盘

- 认领前按真实 runId 试装角色包。失败不占用任务。必引长页见 [摘要格式](WIKI.md#审核长页摘要)。
- slices 按项目优先解析，返回来源、路径、锚点及正文摘要。引用段或来源改变须重验。必引知识同时固定 id、rev、来源及内容摘要。
- 上游换版时看 luna_run_plan.affected 和 rerun。release_then_claim 表示原执行人按最新任务 rev 释放，再按新的 rev 认领。claim 表示重新认领已过期的最新任务。两者均需重新取包。旧包和历史交付仅供追溯。
- 成功经验附带必引知识和切片清单。提案前在 Wiki 写锁下复查引用、最新任务和项目快照。必引版本变化后需重新验收。
- 设计简报把场景名做 Unicode NFKC 规范化、去首尾空白、合并连续空白并忽略大小写。有项目模型时，未登记的场景先澄清。无法确认回复机制时传 conditions.combat 数组，值为 unknown。

### 实测门槛

上文 D3/pistol 是示意名称。质量策略用“角色/探针 id”指向本次执行的正例，正反例均须通过。正例 JSON 保留原断言字段，还可输出 metrics 对象和 parameters 对象，各最多 4096 字节。metrics 的键为指标名，值为有限数字。缺少探针或实测值会阻断数值门槛。预测值单列在 prediction。

实验默认按试算处理。要验证已采纳决策，在实装构建完成后用下例登记，替换为实际项目字段。不要传候选 changes。

```json
{"action":"start","id":"pistol-release","mode":"release","probe":"D3/pistol","decisionId":"pistol","decisionRev":2,"hypothesis":"各组平均击杀时间不超过 1300 毫秒","metric":"ttkMs","operator":"lte","target":1300,"minSamples":40,"requiredGroups":["新手","熟练"]}
```

1. 把实验 id 写进质量策略并按原流程审核验收基线。指定探针的 parameters 要从实装读取，包含与模型一致的 combat、economy、downtimeMs 三项完整参数。宿主须审核探针实现及数据来源。
2. 每次 observe 提供 sampleId、group、value、source 和登记结果 release.buildId 对应的 buildId。构建标识覆盖项目文件，排除运行状态、依赖、Git、验收历史及质量策略。改变源码、实装参数或构建须重新登记。
3. 样本总数达到 minSamples（至少 30）且 95% 置信区间判定为 supported 后可 propose 冻结并送审。总体与每个必测组分别按同一区间规则判定。缺组或未达标的组列在 failedGroups（含 insufficient / inconclusive / not_supported）。Wiki 审核决定是否收录，体验验收独立核对证据。工具不会鉴别真人身份或证明样本来自真实玩家。
4. 备份 .luna/experiments 下同名 JSON 快照和 JSONL 日志及 .luna/evidence。以完整换行提交样本，64 条起每次翻倍合并到快照。中断后先用 get 核对，重复 sampleId 会拒绝。避免手改快照和日志。

发布前另跑 [外部基线检查](CLI.md#发布检查)。MCP 的 releaseReady 只针对本地基线和已配置条件。
