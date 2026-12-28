# 写入范围越界与归属

**主题**　troubleshooting
**领域**　gameplay level
**关键词**　scope 写入范围 越界 readonly 校验 ownership 归属 .DS_Store 未跟踪文件 untracked git status writeScopes 重叠 重新派工 luna doctor --fix-team 团队任务板 写入范围越界 .DS_Store 怎么修

> 当 `luna check` 报 `scope 写入越界` 或任务无法认领时，用 Git 工作区路径比对角色 `scope`/`readonly` 与任务 `writeScopes`，修正归属与清理杂项，而不是放宽白名单或手改状态。

<!-- slice: when -->
## 何时读我

**速查**　报 `scope 写入越界` 或任务 `ready=false` 提示重叠时读；先看 `scope.violations` 与 `warnings`。

- 适用：`luna check` 或 `luna check --role <角色>` 失败行是 `scope 写入越界 ...`，JSON 的 `orchestration.scope.status` 为 `failed`。
- 适用：`.DS_Store`、编辑器临时文件、未跟踪输出文件导致越界；或你只改了自己目录却被 `readonly` 排除项拦下。
- 适用：`luna team list --json` 中任务 `ready=false`，`warnings` 出现 `与 task-N 的写范围重叠` 或 `角色写范围已变，请重新派工`。
- 适用：需要跨目录修改，想确认应该找哪个角色的负责人、如何走 C0 的任务板与评审。
- 不适用：`scope.status` 为 `unavailable`（缺 Git 或未建仓）是环境告警，先装 Git 或 `git init`；也不适用于文档审计、探针断言或基线失败。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　需要角色清单的 `scope`/`readonly`、任务 `writeScopes`、Git 工作区变更与 `luna check --json`；有 `roles/` 时重叠阻塞，无 `roles/` 只告警。

- 角色清单 `roles/<role>.json`：`scope` 是可写目录或文件，`readonly` 是其中明确排除的只读路径。判定时先要求路径被某个 `scope` 覆盖，再要求不被该角色的 `readonly` 覆盖；写范围边界不能是 `.git`、`.luna`、`.team`，也不接受项目外路径或符号链接。
- 任务板 `writeScopes`：通过 MCP `luna_task_create` 创建时会从角色清单填入；任务带 `role` 时，无论来自 MCP 还是 CLI，`writeScopes` 都要与 `roles/<role>.json` 的 `scope` 完全一致（路径按斜杠归一、去尾斜杠）。不一致时 `checkRole` 直接拒绝并提示重新派工。
- 工作区扫描：`checkScope` 运行 `git status --porcelain=v1 -z --untracked-files=all --no-renames --ignore-submodules=none -- .`，关闭重命名检测以便移出与移入两端都检查。所有变更路径必须落在所选角色的允许范围内；只有未跟踪的 `.luna/` 与 `.team/` 被跳过，且仅当状态行以 `?? ` 开头。
- 检查范围：`luna check --role <角色>` 只按该角色的范围判断路径，但文档、契约与产物历史仍审计全项目；全局 `luna check` 按所有角色 `scope` 的并集判断。多人共用工作树时，单角色检查会看到其他人的未提交改动。
- 重叠：`roles/` 存在时，同一角色或写范围重叠的在执行/待审任务会阻塞 `ready`，认领时报 `写范围与执行中任务重叠`；没有 `roles/` 的旧项目保留 `与 task-N 的写范围重叠` 告警但不阻止。角色清单之间在加载时也会拒绝 `scope 重叠`（含祖先目录重叠）。
- 团队能力：`luna doctor --fix-team [--by=<名字>]` 只在项目内建 `.team/`（不会动全局），已有任务板则复用；有 `AGENTS.md` 时把团队协作约定写入自定义区并保留 `.bak`，没有则只建任务板并提示先 `luna init`。它不修复任何实际越界。

<!-- slice: steps -->
## 步骤

**速查**　先 `luna check --role <角色> --json` 读 `scope.violations`，对照 `git status --porcelain`；别人的回退转 C0，杂项清出或忽略，复跑退出码 0。

1. 在项目根执行 `luna check --role <角色> --json`（集成前用全局 `luna check --json`），记录退出码并读 `orchestration.scope`：`status`、`checked`（检查的路径数）、`violations`（越界路径数组）；失败行是 `scope 写入越界 <以顿号分隔的路径>`。
2. 用 `git status --porcelain=v1 --untracked-files=all` 对照每个越界路径，按原因分类：自己目录内但命中 `readonly` 的改动；别人的目录或共享目录的改动；未跟踪的输出、`.DS_Store` 或编辑器临时文件；被暂存的 `.luna`/`.team` 文件。
3. 对真正越界的源码改动：在保留证据的前提下撤回自己目录外的修改，改为向该目录的拥有者或 C0 提单。按 `AGENTS.md`，分支只写自己目录，跨目录需求写进回报的“需 C0 决策”；契约变更也由 C0 处理。不要自行改 `roles/<role>.json` 的 `scope` 或 `readonly` 来放行。
4. 清理杂项：删除或移出 `.DS_Store`、临时输出、调试文件，或把生成物写进自己的目录 / 已约定的 `docs/shots/`；持续产生的本机杂项加入项目 `.gitignore`（本仓库根 `.gitignore` 已忽略 `.DS_Store`，但示例副本若没有该文件仍会被检查）。不要依赖检查器跳过 `.luna`/`.team`：只有未跟踪状态才跳过，已暂存或已提交的仍会被算越界。
5. 处理任务归属与重叠：`luna team list --json` 读 `rev`、`owner`、`ready`、`warnings`。写范围过期要由 lead 按当前角色清单重新建任务或改派；写范围重叠时用 `blockedBy` 串行、等对方 `release` 或拆分目录，不要两个任务同时改写同一文件。只有 lead 能 `reassign`，只有当前 owner 能 `release`/`complete`。
6. 需要启用文件任务板而项目尚无 `.team/` 时执行 `luna doctor --fix-team --by=<名字>`，确认 `.team/tasks.jsonl` 与 `.team/lead` 已生成、`AGENTS.md` 已写入团队约定（若有 `.bak` 备份）；随后仍要按角色清单创建任务，`--fix-team` 本身不创建任务、不修越界。
7. 复跑 `luna check --role <角色> --json`：目标为 `scope.status === "passed"`、`scope.violations` 为空、`failures` 为空、退出码 0；集成前再跑全局 `luna check --json`，并确认没有把别人的未提交改动误撤。

<!-- slice: example -->
## 最小可运行例子

**速查**　`test/gates.mjs` 直接断言未跟踪文件、只读子目录、重命名源路径与越界目录都会进入 `violations`；`test/team.mjs` 断言无 `roles/` 时重叠只告警不阻止。

```sh
node test/gates.mjs
node test/team.mjs
```

前者的越界断言包括 `.luna/packs/D4.md`（被暂存后不再跳过）、`protected.js`、`src/hud/debug.js`、`src/input-extra/stray.js`、`src/input/vendor/readonly.js`、`stray.txt`，退出码 0 且输出 `PASS gates`；后者输出含 `✓ 写范围重叠给出告警但不阻止`。在临时示例副本里放一个未跟踪文件后，真实输出形如：

```json
{
  "pass": false,
  "failures": ["scope 写入越界 .DS_Store、notes.txt"],
  "orchestration": {
    "scope": { "status": "failed", "checked": 2, "violations": [".DS_Store", "notes.txt"] }
  }
}
```

此时把 `.DS_Store` 与 `notes.txt` 移出工作区（或写入 `.gitignore` 后确认不再出现在 `git status --untracked-files=all`），再跑 `node bin/luna.mjs check --role D4 --json` 即可恢复退出码 0；这不需要也不应该放宽角色 `scope`。

<!-- slice: failures -->
## 常见失败

**速查**　`scope 写入越界` 按路径归属修；`.DS_Store`/未跟踪文件先清出工作区；`角色写范围已变` 让 lead 按清单重建任务；写范围重叠就串行；缺 Git 只是 `unavailable` 告警。

- **`scope 写入越界 .DS_Store、notes.txt`**：检查器不会自动忽略所有点文件或临时文件，只跳过未跟踪的 `.luna`/`.team`。修法：把杂项移出工作区或加入 `.gitignore`；自己目录内的正当产物保留。
- **`缺少 Git 或项目未建仓，无法验证写入范围`**：`scope.status` 为 `unavailable`，这是警告不是越界；但 `playable` 会为 false 并在 `playableBlockers` 中出现 `scope:unavailable`。修法：安装 Git 并对项目 `git init` 后重跑。
- **只有 `luna check --role D4` 失败，失败路径是 `docs/...` 或别组源码**：单角色检查只允许该角色范围，会看到别人未提交的改动。修法：确认不是自己改的后，推动 C0 集成或用全局检查；不要替别人撤销改动。
- **`task-1 的角色写范围已变，请重新派工` / 任务 `warnings` 出现同一句**：任务的 `writeScopes` 与当前 `roles/<role>.json` 的 `scope` 不再逐个相等。修法：由 lead 按当前角色清单重新建任务或改派；不要改 `state.json` 或绕过 claim 检查。
- **`task-1 写范围与执行中任务重叠`**：有 `roles/` 时，同一角色或写范围重叠的活动任务使认领被阻塞。修法：等对方释放或完成、用 `blockedBy` 排先后，或请 C0 拆分目录再分别派工。
- **`与 task-2 的写范围重叠`（仅告警）**：没有 `roles/` 的旧项目不会阻止认领，但仍共享文件。修法：把它当作阻塞处理，串行修改并验证后再合并，别依赖“命令没报错”。
- **`scope 重叠 D4 和 D5 (src/x)`**：两个角色清单声明了相同或祖先/子目录范围，项目加载即失败。修法：由 C0 拆分 `roles/*.json` 的 `scope` 或调整分工；这是契约问题，不是靠关告警解决。
- **`保留目录不可用作角色边界 .luna/x` / `scope / readonly 路径不合法`**：角色边界写了保留目录、项目外路径或非法控制字符。修法：改用项目内普通源码目录；`.luna`、`.team` 与 `.git` 不是可写范围。
- **`task-1 已指定给 <名字>` / `task-1 的所有者是 <名字>，不是 <你>` / `只有 lead（<名字>）能重新分配`**：这是归属校验。修法：按实际 owner/lead 操作，或让 lead `reassign`；不要用别人的 `--by` 绕过署名。
- **`luna doctor` 显示 `! 团队能力：未启用`**：尚无文件任务板。修法：运行 `luna doctor --fix-team --by=<名字>` 只初始化项目级 `.team/` 与团队约定；它会复用已存在的任务板，但不会修复越界路径或替角色拆分范围。

<!-- slice: acceptance -->
## 验收

**速查**　`node test/gates.mjs`、`node test/team.mjs` 退出 0；放入 `.DS_Store` 后 `check --role D4 --json` 退出 1，移出后退出 0。

```sh
node test/gates.mjs
node test/team.mjs
```

- 两条命令退出码都为 0；前者输出含 `PASS gates`，后者输出含 `✓ 写范围重叠给出告警但不阻止`。
- 在临时副本中（把 `examples/orchestration` 复制到临时目录、删掉自带 `.DS_Store`、`git init` 并提交，完成 D4 交付与 D5 的 `plan`）放入一个未跟踪的 `.DS_Store` 后运行 `node bin/luna.mjs check --role D4 --json`：退出码 1，`orchestration.scope.violations` 包含 `.DS_Store`，`failures` 含 `scope 写入越界`。
- 把 `.DS_Store` 移出项目目录后重跑同一命令：退出码 0，`pass` 为 true，`orchestration.scope.status` 为 `passed`、`violations` 为空；`luna check --json` 的全局 `playable` 也应为 true（探针与基线均通过时）。
- 在无 `.team/` 的项目副本运行 `node bin/luna.mjs doctor --fix-team --by=lead`：退出码 0，`.team/tasks.jsonl` 与 `.team/lead` 存在，输出含 `团队能力：项目级任务板`；之后再跑 `luna check --role D4 --json` 仍应通过，证明初始化任务板没有放宽范围。
- 写入范围重叠验收：在临时目录（无 `roles/`）用 `team init`、两条 `--scopes src/render` 的 `create`、分别 `claim`，`team list --json` 中两个任务的 `warnings` 均含 `写范围重叠`，但两个 `claim` 的退出码都为 0。

<!-- slice: sources -->
## 来源

**速查**　范围扫描与错误文本在 `src/gates.mjs`、`src/planning.mjs`、`src/team.mjs`；规则边界见 `AGENTS.md` 的目录所有权与分支约定，命令见 `CLI.md` 的团队任务板与 doctor。

- [AGENTS.md](../../../AGENTS.md) 的「目录边界」「目录所有权」「分支行为约定」：只写自己的目录，跨目录需求与契约变更报 C0。
- [CLI.md](../../../CLI.md) 的「team —— 共享任务板」与「doctor —— 环境检查」：`--rev` 校验、重叠阻塞与 `--fix-team` 的项目级行为。
- [Luna MCP 使用指南](../../../MCP.md) 的「将已有项目接入」与「数据和迁移」：`scope`/`readonly`、写范围重叠拒绝与 Git 只提供工作区变更的边界。
- [orchestration/08_pitfalls.md](../../../orchestration/08_pitfalls.md) 的「接口悄悄变形」「隐式顺序依赖」：契约与所有权约定为何不能绕开。
- 内部切片 `design/12_subsystems#parallelism`：两个任务要写的文件集合有没有交集是并行与串行的判断标准。
- 源码与测试：`src/gates.mjs`、`src/planning.mjs`、`src/team.mjs`、`test/gates.mjs`、`test/team.mjs`。
