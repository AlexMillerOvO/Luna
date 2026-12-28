# 锁与日志恢复

**主题**　troubleshooting
**领域**　level gameplay
**关键词**　锁 lock 残留 .team/lock .luna/bus/.lock tasks.jsonl state.json 重建 rebuild recover migrate-log 文件锁 获取锁超时 日志损坏 尾记录 历史不连续 缺 rev 备份 恢复 任务板 state.json 丢了怎么从日志重建，锁残留怎么办

> 写操作卡在锁、`state.json` 丢失或 `tasks.jsonl` 尾部损坏时，用追加日志恢复视图与缓存、只截断可恢复的尾记录并保留备份，不手改历史或伪造产物版本。

<!-- slice: when -->
## 何时读我

**速查**　先按报错分流：`获取锁超时` 看锁与写者，列表异常看 `tasks.jsonl`，只有缓存缺失看 `state.json`；恢复前停写并备份。

- 适用：写命令报 `获取锁超时（另一个进程正在写）`，或 `.team/lock`、`.luna/bus/.lock`、`.luna-wiki.lock` 残留。
- 适用：`.team/state.json` 被误删、内容损坏，或 `luna team list` 仍能显示任务但缓存文件不见了。
- 适用：`luna team` 报 `任务日志第 N 行 JSON 损坏`、`链式摘要不匹配`、`revision 不连续`，或旧日志提示 `旧版任务日志尚未迁移`。
- 适用：`luna check` 的 `busErrors` 报 `历史不连续或有非法文件，缺 rev N`、`bus 存在未声明的接口或文件`；或 Wiki 报 `发布未完成，请执行 luna wiki recover`。
- 不适用：没有锁或日志报错时不要删锁文件；`state.json` 不是唯一真相，`tasks.jsonl` 才是追加日志，产物总线版本不可覆盖。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　需要项目根的 `.team/`、`.luna/`、`docs/`，以及最近一次备份；任务板真相是 `.team/tasks.jsonl`，`state.json` 只是可重建缓存，锁文件需要先确认没有活写者。

- 任务板文件：`.team/tasks.jsonl`（追加日志，新事件带 `previous`/`hash` 链）、`.team/state.json`（缓存）、`.team/lock`、`.team/lead`、`.team/inbox/`。`luna team rebuild` 与 `luna team recover` 都会调用 `recoverTaskLog` 后重放日志并 `saveState`；`recover` 是 `rebuild` 的别名，尾部可恢复时先截断再重建。
- 锁协议：`withFileLock` 用 `openSync(file, 'wx')` 创建文件并写入 `{pid, at}`；命令正常或抛错退出都会在 `finally` 关闭并删除。锁文件 mtime 超过 10 秒且 pid 已不存在时才视为废弃并自动回收；总等待超过 3 秒仍拿不到锁则报 `获取锁超时（另一个进程正在写）`。活进程的锁不会被按时间强行回收。
- 旧日志迁移：`luna team migrate-log` 为没有摘要链的旧事件补齐连续摘要，先复制备份为 `tasks.jsonl.legacy-<时间戳>`；混合摘要格式会被拒绝。旧日志未迁移时追加新事件会报 `旧版任务日志尚未迁移，请先执行 team migrate-log`。
- 产物总线：`.luna/bus/<接口>/<rev>.json` 只追加；`count` 按 `1.json` 到 `N.json` 校验连续性，`.DS_Store` 被忽略，`.lock` 与临时文件由审计跳过。缺版本或存在未声明接口目录会进入 `busErrors`。
- Wiki 发布：审核先把事务写到 `.luna-publish.json`，以 `reviews.json` 原子替换为提交点；中断后在同一 Wiki 执行恢复，再用巡检确认。恢复用锁是 `.luna-wiki.lock`，恢复只继续原审核，不重新生成时间或署名。
- 备份范围：升级或排障前停掉旧写入端，备份项目的 `.team`、`.luna`、`docs` 与共享 Wiki；恢复时整套放回，保留总线与任务日志，最后用任务板重建、Wiki 巡检和 `luna check` 复核。

<!-- slice: steps -->
## 步骤

**速查**　按锁、缓存、日志尾、总线断档的顺序定位：先停写，`state.json` 用 `rebuild`，只允许 `recover` 截断最后一条损坏记录，中间损坏或总线断档从备份恢复。

1. 先停止所有写命令与 MCP 写入端，记录报错原文与命令。任务板与总线各有一把锁：任务板是 `.team/lock`，产物总线是 `.luna/bus/.lock`，Wiki 是 `.luna-wiki.lock`。
2. 处理锁：读锁文件里的 `pid` 与 `at`，确认对应进程是否仍在运行。活写者只需等待；活进程的锁不会因超过 10 秒被回收。进程崩溃后，正常重试会在锁超过 10 秒且 pid 不存在时自动回收；若已确认无人写入但自动回收还没发生，先把锁文件改名备份再重试，不要直接删掉可能是活进程的锁。
3. 恢复 `state.json`：`luna team list --json` 直接回放 `tasks.jsonl`，所以删掉 `state.json` 后仍能列出任务并重建视图，但该命令**不会**写回 `state.json`。要恢复缓存，执行 `luna team rebuild` 或等价的 `luna team recover`；两者成功都会写出 `state.json`。
4. 恢复损坏日志：先试 `luna team recover`。它只允许截断最后一个非空行，并要求剩余前缀仍能通过解析；成功时把原文件备份为 `tasks.jsonl.recovery-<时间戳>`，再重建 `state.json`。若损坏在中间行、摘要链不匹配或 revision/状态不连续，`recover` 会报错而不是继续删，此时停写并从 `.team` 备份恢复。
5. 处理旧日志与总线断档：旧格式先 `luna team migrate-log`；总线出现 `缺 rev N` 时不要新建空版本或改名凑数，先 `luna check --json` 看 `busErrors` 并停写，从备份恢复缺失的 `<N>.json`。若出现 `bus 存在未声明的接口或文件`，确认后只隔离多余文件或目录，不删除已声明的历史版本。恢复后重跑 `luna check --json`，确认 `busErrors` 为空。
6. 处理 Wiki 中断：执行 `luna wiki recover`（共享库带相同的 `--wiki-root`），再执行 `luna wiki lint` 检查历史、链接与发布页；若报孤立文件或与审核记录不一致，先与备份核对来源，不要直接删历史或手改 `reviews.json`。
7. 从备份恢复：停写后把备份的 `.team`、`.luna`、`docs` 与共享 Wiki 整套放回；启动写入前先 `luna team rebuild` 校验任务日志，`luna wiki lint` 检查知识库，最后 `luna check --json` 确认闸门与总线版本。保留 `tasks.jsonl` 与 `.luna/bus`，否则任务历史与产物版本无法重放。

<!-- slice: example -->
## 最小可运行例子

**速查**　仓库的 `test/team.mjs` 已覆盖“命令失败后锁释放”和“state.json 从日志重建”；下面的临时目录命令可手工看到删缓存、重建与截断损坏尾记录。

```sh
node test/team.mjs
```

该文件的 `命令失败后锁被释放` 与 `state.json 可从日志重建` 两个用例会断言 `.team/lock` 不存在、`rebuild` 前后 `state.json` 一致。手工复现：

```sh
repo=$(pwd)
work=$(mktemp -d)
cd "$work"
node "$repo/bin/luna.mjs" team init --by lead
node "$repo/bin/luna.mjs" team create A --by lead
node "$repo/bin/luna.mjs" team claim task-1 --by d1 --rev 1
rm .team/state.json
node "$repo/bin/luna.mjs" team list --json
node "$repo/bin/luna.mjs" team rebuild
node "$repo/bin/luna.mjs" team claim task-1 --by d2 --rev 1
test ! -e .team/lock && echo lock-released
printf '{"op":"create","id":"task-2"' >> .team/tasks.jsonl
node "$repo/bin/luna.mjs" team recover
```

预期：删除 `state.json` 后 `list --json` 仍返回 task-1，此时文件尚未重建；`rebuild` 输出 `✓ 已从日志重建 state.json（1 个任务）`；旧 rev 的 `claim` 退出 1 并输出 `task-1 版本已变：期望 rev 1，实际 rev 2（别人先改了，先 list 再看）`，但不留 `.team/lock`；向日志追加半行后再 `recover`，输出 `✓ 已移除损坏尾记录（第 3 行），已从日志重建 state.json（1 个任务）`，并生成 `.team/tasks.jsonl.recovery-<时间戳>` 备份。

<!-- slice: failures -->
## 常见失败

**速查**　锁超时先确认活进程再等待；`state.json` 问题用 `rebuild`；日志尾损坏用 `recover` 且只删最后一行；摘要链或中间行损坏必须从备份恢复；总线缺版本不能自造。

- **`获取锁超时（另一个进程正在写）`**：另一个写者仍持有锁，或锁文件未满 10 秒。修法：查锁内 pid 是否存活、等待写者结束；只有确认进程已死且锁够旧时才由下一次尝试自动回收，必要时改名备份后再试。
- **`任务日志第 N 行 JSON 损坏：...`**：最后一行可能是半截写入；中间行损坏不可安全截断。修法：停写后先 `luna team recover`；它拒绝处理中间行或不可恢复的记录，此时从备份恢复整个 `.team` 日志，不要手工删除中间行。
- **`任务日志第 N 行链式摘要不匹配` / `任务日志第 N 行缺少链式摘要`**：日志被手改、拼接或混入了其他内容，摘要链已断。修法：从备份恢复原日志；`recover` 只处理最后一条损坏记录，不会重算摘要。
- **`旧版任务日志尚未迁移，请先执行 team migrate-log`**：日志还是无摘要旧格式，追加被拒。修法：执行 `luna team migrate-log`，确认 `.legacy-*` 备份存在后再继续写入；混合格式会提示 `任务日志包含混合摘要格式，不能自动迁移`。
- **`任务日志第 N 行 revision 不连续，期望 M` / `状态 X 不能执行 Y`**：事件顺序与状态机不一致，通常是坏日志或并发写。修法：停写并从备份恢复；恢复后重放验证，不要改事件里的 revision。
- **`<接口> 历史不连续或有非法文件，缺 rev N`**：总线目录里缺少某个版本号，或混入了非 `.json` 文件。修法：停写后从备份找回缺失的 `<N>.json`，不要新建占位文件；修复后 `luna check --json` 的 `busErrors` 应为空。
- **`bus 存在未声明的接口或文件：<名字>`**：总线根目录出现了角色契约未声明的目录或文件。修法：确认来源后移走或从备份恢复，不要删除已声明接口的历史版本；总线版本是交付证据，不能手工重建摘要。
- **`发布未完成，请执行 luna wiki recover` / `存在未完成发布，请先执行 luna wiki recover`**：Wiki 审核事务停在 `.luna-publish.json`。修法：在同一 `--wiki-root` 下执行 `luna wiki recover`，再用 `luna wiki lint` 验证；不要直接删 `reviews.json` 或孤立正式页。
- **`state.json` 内容不完整或与日志不一致**：它是缓存，不是真相。修法：直接 `luna team rebuild` 从 `tasks.jsonl` 重放；不要手改 `state.json`。`list` 能读日志不代表已经写回缓存。
- **`luna doctor` 显示 `! 团队能力：未启用`**：这只说明文件任务板未建立，不是日志恢复。需要文件任务板时运行 `luna doctor --fix-team`（只动项目内 `.team` 与 `AGENTS.md`），已有 `.team` 时不会覆盖。

<!-- slice: acceptance -->
## 验收

**速查**　`node test/team.mjs` 退出 0；临时目录删 `state.json` 后 `list` 仍返回任务、`rebuild` 恢复文件，失败命令不留锁，`recover` 移除坏尾行并备份。

```sh
node test/team.mjs
```

- 命令退出码 0，输出含 `✓ 命令失败后锁被释放` 与 `✓ state.json 可从日志重建`。
- 在临时目录按「最小可运行例子」执行：`rm .team/state.json` 后 `node bin/luna.mjs team list --json` 退出 0 且返回 task-1（此时 `.team/state.json` 仍不存在）；`team rebuild` 退出 0 后 `.team/state.json` 重新存在。
- 用过期 rev 执行 `team claim task-1 --by d2 --rev 1` 退出 1，输出含 `版本已变`，随后 `test ! -e .team/lock` 成立，且 `team list --json` 仍可运行。
- 向 `.team/tasks.jsonl` 追加半行后执行 `team recover`：退出 0，输出含 `已移除损坏尾记录`，`.team/tasks.jsonl.recovery-*` 存在，`team list --json` 仍只返回 task-1，损坏尾行不再出现。
- 在临时示例副本中删除 `.luna/bus/player-state/1.json` 后 `node bin/luna.mjs check --json` 退出 1，`failures` 含 `历史不连续或有非法文件，缺 rev 1`；放回该文件后退出 0，`busErrors` 为空。
- 恢复前确认所有写入端已停止；备份包含 `.team`、`.luna`、`docs` 与共享 Wiki，恢复后 `luna team rebuild`、`luna wiki lint`、`luna check --json` 均退出 0。

<!-- slice: sources -->
## 来源

**速查**　锁与日志实现看 `src/lock.mjs`、`src/runs.mjs`、`src/team.mjs`，总线实现看 `src/bus.mjs`；升级前备份与恢复边界见 `MCP.md` 的「数据和迁移」。

- [Luna MCP 使用指南](../../../MCP.md) 的「数据和迁移」与「第四轮升级与验收」：`tasks.jsonl` 链式摘要、损坏尾记录先停写、备份 `.team`/`.luna`/`docs` 与共享 Wiki。
- [CLI.md](../../../CLI.md) 的「team —— 共享任务板」与「doctor —— 环境检查」：`rebuild`/`recover`/`migrate-log` 与单写者、10 秒陈旧锁的说明。
- [WIKI.md](../../../WIKI.md) 的「人工审核」「索引、版本与校验」「测算输入与发布恢复」：`luna wiki recover`、`wiki lint` 与 `.luna-publish.json` 事务恢复。
- 内部切片 `design/00_pipeline#principles`：一切可复现，恢复必须依据可重放的输入与记录。
- 内部切片 `design/12_subsystems#parallelism`：多个写者是否可并行取决于要写的文件集合，与单写者锁和范围重叠检查对应。
- 源码与测试：`src/lock.mjs`、`src/runs.mjs`、`src/team.mjs`、`src/bus.mjs`、`src/wiki/store.mjs`、`test/team.mjs`。
