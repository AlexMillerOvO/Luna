# 版本过期与输入重取

**主题**　troubleshooting
**领域**　gameplay economy
**关键词**　版本过期 stale revision rev expectedRevision 冲突 版本已变 输入过期 inputs luna_inbox luna_plan 重新取包 release_then_claim affected rerun 接口版本已变 提交被拒版本已变怎么重新取输入

> 当任务板、产物总线或角色包对不上版本时，先读当前 rev 与 inputs，再按 affected/rerun 释放、重取包并重交，而不是复用旧的 `--rev` 硬提交。

<!-- slice: when -->
## 何时读我

**速查**　看到 `版本已变`、`输入已过期`、`inputs 与当前版本不符`，或 `affected`/`rerun` 非空时读；先读当前版本与归属。

- 适用：任务板 `claim`/`complete`/`approve` 报 `版本已变`，或产物 `submit` 报 `版本已变`。
- 适用：`luna team list` 中出现 `stale` 状态或 `输入已过期` 告警；`luna_run_plan` 返回非空 `stale`、`rerun`、`affected`。
- 适用：`luna_plan` 报 `上游产物已过期，请按排期重跑`，或 MCP `luna_submit` 被拒并提示重新获取 pack。
- 不适用：首次创建任务与首次提交（首次提交 `--rev 0`）；只想回溯历史产物时可读旧版本，但不能用旧包绕过当前版本检查。
- 不适用：`版本冲突，期望 rev X，实际 rev Y` 出现在 Wiki 审核候选时，改用 `luna wiki recover` 与审核流程，先确认不是本页的交付版本问题。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　需要当前任务的 rev、产物总线的当前 rev、角色包里的 `inputs` 快照，以及能说明谁在修改的 Git 工作区；写操作前先确认归属。

- 任务板：`luna team list --json`（或 MCP `luna_tasks`）返回每个任务的 `rev`、`status`、`owner`、`ready`、`warnings`；`luna team show task-1` 返回完整任务。任务创建后 revision 为 1，每次成功操作加一。`src/team.mjs` 注释把比较值称作 expectedRevision，实际参数是 `--rev`，状态字段是 `revision`。
- 产物总线：`.luna/bus/<接口>/<rev>.json` 只追加、不可覆盖；首次提交传 `--rev 0` 并生成 rev 1，之后 `--rev` 必须等于当前 rev。`latest` 只接受当前接口版本，历史版本通过 `luna_artifact_get` 等只读工具按 rev 回查。
- 重放与 `--rev` 边界：重启或重放 `.team/tasks.jsonl` 不会把 revision 回退，`team list` 给出的仍是最后成功事件的 rev；历史总线版本只能用只读工具查看，写操作（claim、complete、approve、submit）只能针对当前 rev，`--rev` 不是选择历史版本的开关。
- 角色包：`luna_plan <角色>` 写 `.luna/packs/<角色>.md`，返回 `inputs`（按接口名排序的 `interface`/`version`/`rev` 快照）、`pack`、`taskId`/`runId`（有活动任务时）与提交参数。MCP `luna_inbox` 只读返回 `items`：每项含 `interface`、`version`、`producer`、`rev`、`ready`，过期时可能带 `stale` 或 `unapproved`。
- 调度：`luna_run_plan`（CLI `luna run --plan`）只排期，不认领也不写产物；返回 `batches`、`roles`（含 `ready`/`missing`）、`stale`（过期接口）、`rerun`（需重跑的角色）、`affected`（受影响任务，含 `taskId`/`role`/`reason`/`action`）。
- 认领任务时还要满足：`blockedBy` 全部完成；同一角色或写范围重叠的活动任务不冲突；`reviewer` 不能由执行人自己担任；MCP 任务操作需带准确署名和 rev。

<!-- slice: steps -->
## 步骤

**速查**　先读 `team list --json` 与 `run --plan` 的 rev/affected，按 `action` 释放或认领，重新 `plan` 后用新 `inputs` 重交。

1. 停止重复提交，先读当前状态：`luna team list --json`、`luna run --plan`、`luna inbox <角色>`。把旧命令里的 `--rev`、`inputs`、`taskId`、`runId` 与当前值逐项对照；任务 `rev` 来自 `luna team list --json` 或 MCP `luna_tasks`，不要凭记忆。
2. 如果任务板拒绝且提示 `版本已变`：说明别人先改了任务（认领、释放、完成、复核或改派）。读 `owner` 与 `status`：自己仍持有就按最新 rev 继续；已被别人认领或已送审时停止重试，只有执行人能释放，只有 lead 能改派。
3. 如果 `affected` 中的任务 `action` 是 `release_then_claim`：先由原执行人用当前 rev 执行 `luna team release task-1 --by <名字> --rev <当前 rev>`，再重新取包与认领。示例顺序：

   ```sh
   node bin/luna.mjs team list --json
   node bin/luna.mjs team release task-1 --by D5 --rev <当前 rev>
   node bin/luna.mjs plan D5
   node bin/luna.mjs team claim task-1 --by D5 --rev <释放后的当前 rev>
   ```

4. 如果 `affected` 中已完成任务的 `action` 是 `claim`（原因通常是 `交付依据、输入或源码已变化`）：先核对新的上游版本与角色范围，再按最新任务 rev 重新认领并重做；旧证据保留为历史，不会自动变成新证据。
5. 重新 `luna_plan <角色>` 后，以新包里的 `inputs`、`version`、`rev`、`taskId`、`runId` 原样提交。不要只提交变更的输出：`receipt` 要求本次认领的每个声明输出都在 baseline 之上、`runId` 与 `inputs` 完全一致。
6. 提交前复核 `luna_inbox <角色>`：所有输入 `ready` 为 true，且 `inputs` 与包内快照一致。若 `luna_plan` 仍报输入过期，说明上游产物本身已 stale，继续按 `luna run --plan` 的 `rerun` 顺序先重跑上游。
7. 完成后再跑 `luna check --json`：确认 `orchestration.busErrors` 为空、角色检查的 `rolePassed` 为 true；全局检查再看 `scope` 与 `playable`。验收期间上游若再变化，任务板会拒绝并要求重新验收。

<!-- slice: example -->
## 最小可运行例子

**速查**　仓库的 `test/mcp.mjs` 覆盖旧 rev 拒绝与重新取包；在示例副本中 D4 升版后，`run --plan` 会给出 D5 的 `release_then_claim`。

```sh
node test/mcp.mjs
node test/team.mjs
```

前者断言 `luna_submit` 的旧 rev 被拒、重新 `luna_plan` 能读到新输入；后者断言 `revision 过期被拒绝` 的文字与退出码。真实示例中，D4 把 `player-state` 从 rev 1 交到 rev 2，而 D5 已用 rev 1 认领 task-1，此时 `node bin/luna.mjs run --plan` 返回：

```json
{
  "stale": [],
  "rerun": ["D5"],
  "affected": [
    {
      "taskId": "task-1",
      "role": "D5",
      "reason": "task-1 输入已过期 player-state rev 2，请释放后重新认领",
      "action": "release_then_claim"
    }
  ]
}
```

注意 `stale` 可以为空而 `affected` 仍有值：前者描述接口产物是否过期，后者描述任务认领依据是否过期。此时 `luna plan D5` 退出 1 并报同一句 `输入已过期`；执行 `luna team list --json` 取当前 rev 后依次 `release`、`plan D5`、`claim`，再按新包提交输出。CLI 对应 `submit` 的 `--inputs`/`--taskId`/`--runId` 参数；MCP 直接传包内 `inputs` 和 `taskId`/`runId`。

<!-- slice: failures -->
## 常见失败

**速查**　`版本已变` 先重读 rev 与 owner；`输入已过期` 先释放再重取包；`接口版本已变` 重新 plan；不要用旧 inputs 或伪造 rev 绕过。

- **`task-1 版本已变：期望 rev 1，实际 rev 2（别人先改了，先 list 再看）`**：任务 rev 已被别人推进。修法：`luna team list --json` 读当前 rev 与 owner；若已被别人认领或送审，不要硬重试，找 lead 协调。
- **`缺少 --rev（用 list 查当前 revision）` / `--rev 需要一个非负整数`**：`team` 命令参数错误，退出码 2。修法：从 `list --json` 取整数 rev；缺参数与版本冲突不是同一类错误。
- **`player-state 版本已变：期望 rev 0，实际 rev 1`**：总线提交用的 rev 不是当前最新。修法：重新 `luna_plan`，按包里的 `rev` 提交；首次才用 `--rev 0`，历史版本不能覆盖。
- **`接口版本已变，请重新获取 D4 的 pack`**：提交的 `version` 与契约当前接口版本不符。修法：接口迁移后重新 `luna_plan`，用新 `version` 与原 rev 提交新版数据。
- **`D4 上游缺失、过期或 inputs 与当前版本不符，请重新获取 luna_plan`**：提交时 `inputs` 与当前输入快照不一致。修法：重新 `plan` 并原样带新 `inputs`；不要在提交前现读最新输入冒充旧计算。
- **`task-1 输入已过期 player-state rev 2，请释放后重新认领`**：活动任务的输入过期，`plan`、`complete`、`approve` 都会被拒。修法：原执行人按当前 rev `release`，再 `plan` 与 `claim`。
- **`认领输入已过期，请重新认领` / `taskId / runId 与当前认领不符，请获取最新角色包`**：任务已释放或重新认领过，旧 run 失效。修法：放弃旧包，重新取包并重交所有声明输出。
- **`必引知识版本不符 <id>` / `缺少必引知识 <id> rev <rev>`**：认领时固定的知识版本与提交时不一致。修法：检查 Wiki 该页是否换版，重新 `plan` 后按新包引用；已发布旧版本通过 `luna_knowledge_get` 指定 rev 回查。
- **`验收期间依赖发生变化，请重新验收` / `复核资料已过期，请释放并重新认领`**：`complete`/`approve` 期间上游或交付变化，旧证据失效。修法：重新验，不要重复提交相同证据。
- **`D5 上游产物已过期，请按排期重跑` / `D5 上游产物尚未验收`**：`plan` 读到 stale 或未批准的上游。修法：先让上游 `rerun` 并完成验收，再重新 `plan`；`depends_on` 只表示流程顺序，`consumes` 才传递数据依赖。
- **任务列表出现 `status: "stale"`**：已完成任务的证据与当前输入、范围或源码不再一致。修法：对受影响任务按 `claim` 重新认领并重做，或接受上游已变更的事实重新交付；不要手工改 `tasks.jsonl` 里的 revision。

<!-- slice: acceptance -->
## 验收

**速查**　`node test/team.mjs`、`node test/mcp.mjs` 退出 0；示例 `affected[0].action` 为 `release_then_claim`，旧 `plan` 退出 1，释放重认领后退出 0。

```sh
node test/team.mjs
node test/mcp.mjs
```

- `node test/team.mjs` 退出码 0，输出含 `✓ revision 过期被拒绝`；`node test/mcp.mjs` 退出码 0，输出含 `✓ CLI / MCP 跨进程交接、旧 rev 拒绝、正反例及上下文重放`。
- 在临时副本里先用 D4 交付 `player-state` rev 1，让 D5 认领 task-1（rev 1 后变为 rev 2），再由 D4 提交 rev 2；`node bin/luna.mjs run --plan` 退出 0，JSON 中 `affected[0].role` 为 `D5`、`affected[0].action` 为 `release_then_claim`、`affected[0].reason` 含 `输入已过期`，且 `rerun` 含 `D5`。
- 同一状态下 `node bin/luna.mjs plan D5` 退出 1；`node bin/luna.mjs team list --json` 的 task-1 为 `in_progress` 且 `warnings` 含 `输入已过期`。按当前 rev 执行 `luna team release` 退出 0，`luna plan D5` 退出 0，再按释放后的 rev `claim` 退出 0。
- `luna_submit` 复用旧 rev 时退出码必须为 1，错误含 `版本已变`；用新包 `inputs`/`rev` 重新提交后返回的新 rev 比旧 rev 大，且 `luna check --json` 的 `orchestration.busErrors` 为空。
- 历史版本只读验证：对旧 rev 调 MCP `luna_artifact_get` 仍可读，但把旧 rev 填入新提交的 `inputs` 会被拒（`inputs 与当前版本不符`）。

<!-- slice: sources -->
## 来源

**速查**　版本链在 `src/team.mjs`、`src/bus.mjs`、`src/lineage.mjs`、`src/planning.mjs`；迁移与重取包流程见 `MCP.md` 的「从旧项目迁移到带依赖版本的交付」。

- [Luna MCP 使用指南](../../../MCP.md) 的「从旧项目迁移到带依赖版本的交付」与「第四轮升级与验收」：`stale`、`rerun`、`affected`、`release_then_claim` 与认领边界。
- [CLI.md](../../../CLI.md) 的「team —— 共享任务板」「角色编排与 MCP」「check —— 跑闸门」：rev 参数与命令入口。
- [orchestration/04_gates.md](../../../orchestration/04_gates.md) 的「假失败清单」：先排除状态机未进入或命令带错开关，再判断版本问题。
- 内部切片 `design/12_subsystems#parallelism`：两个任务要写的文件集合有交集就必须串行，解释了写范围与输入版本为何要一起核对。
- 源码与测试：`src/team.mjs`、`src/bus.mjs`、`src/lineage.mjs`、`src/planning.mjs`、`test/mcp.mjs`、`test/team.mjs`。
