# luna-recover

**Use when**：提交/认领被拒、版本号过期、锁文件残留、写入范围越界、任务板日志或状态不一致，或探针失败需要定位。
**Not for**：全新功能设计，或没有错误要恢复的普通检查（用 `luna-gate`）。

## 什么时候用

- 命令报「版本已变」「expectedRevision 过期」「输入缺失」或旧 `rev` 被拒。
- 任务板 `.team/tasks.jsonl` 与 `state.json` 不一致、`list` 看不到任务、锁未释放。
- `luna check` 报 scope 越界、`.DS_Store` 或未跟踪文件；或需要删 `state.json` 后重建。
- 探针失败、构建失败、证据过期，需要先判断是环境、范围、输入、产物还是断言问题。

## 先只读诊断

1. 保留原始命令、完整错误、退出码与发生时间；不要先删文件、清日志或重放写操作。
2. 运行只读检查并读分类结果：

   ```sh
   luna check --json
   ```

   `failures` 会指出具体对象；有角色时看 `orchestration.probes`、`scope`、`playable`、`inputs`。完整分类见 `luna/design/reference/troubleshooting/`。
3. 在下面的表里按当前状态选一行，先执行「先看/先跑」，确认根因后再修改。不要把多个症状混成一个修法。
4. 涉及任务板、锁、日志、状态缓存的修复，先备份项目的 `.team/`、`.luna/`、`docs/` 与共享 Wiki。修复后重跑原命令，并记录退出码与前后差异。

## 状态路由

| 当前状态 | 先看 / 先跑 | 下一步 |
| --- | --- | --- |
| 探针报红、超时、`ETIMEDOUT` 或断言失败 | 读角色文件里的 `run` / `counterexample`，在原项目复制运行，区分环境、范围、输入与断言 | 断言问题修实现或探针，环境问题修依赖；读 `luna/design/reference/troubleshooting/failing-probe.md`，修完转 `luna-gate`，不改阈值或删反例 |
| 检查看似通过，但画面/状态没有推进（冻结帧、假活） | 对比逻辑帧、逻辑时间或状态计数前后值；从操作前保存的错误游标读日志；确认截图绑定当前构建 | 修运行逻辑或探针，不靠重拍截图掩盖；读 `luna/design/reference/verification/playable-loop-proof.md` 与 `screenshot-evidence.md` |
| 输入过期、旧 `rev`、提交/认领被拒 | 重新读取当前状态，不重发旧命令：`luna inbox <角色> <项目根>`、`luna plan <角色> <项目根>`、`luna run --plan <项目根>` | 按 `affected` / `rerun` 与最新 rev 重新生成角色包并提交；旧 rev 失败不落盘。读 `luna/design/reference/troubleshooting/stale-revision.md` |
| 任务板状态不一致、锁残留、日志缺档 | 以追加日志 `.team/tasks.jsonl` 为准，`state.json` 是缓存；先确认没有活进程，不手工删正在写入的锁 | 备份后运行 `luna team rebuild <项目根>` 或 `luna team recover` 从日志重建；读 `luna/design/reference/troubleshooting/lock-and-log-recovery.md` |
| 写入范围越界、`.DS_Store`、跨目录需求 | 读 `roles/<角色>.json` 的 `scope` 与 `readonly`，定位越界文件是源码、构建产物还是临时文件 | 清理自己的生成物或在测试/忽略规则里隔离；不放宽真正的所有权边界，跨目录需求报给 C0。读 `luna/design/reference/troubleshooting/scope-and-ownership.md` |
| 跨平台路径或换行问题 | 检查是否用 `new URL(...).pathname` 拼本地路径、是否依赖 `sh`、测试是否受 CRLF/Git 换行配置影响 | 改用 `fileURLToPath` 与 `path.join`，让测试跨平台可跑；读 `luna/design/reference/troubleshooting/cross-platform-paths.md` |
| 构建失败、产物为空或打不开 | 读构建命令的完整 stderr 与退出码，检查产出路径、文件大小、单文件内联与资源引用 | 修构建链或源码后重建，再跑验证；产物非空且在当前构建上通过才能进入 `luna-gate` / `luna-release` |
| 证据过期、无法复现或日志被清 | 记录当前源码/构建时间与最后一次真实运行时间；回到干净状态重跑原始命令 | 重跑并重新生成证据；无法复现或日志缺失的部分列入「未验证/跳过」，不编造通过结论 |

## 继续定位与修复

- **版本/输入**：`luna_run_plan` 的 `affected` / `rerun` 指出上游换版影响谁；`luna_submit` 必须带当前 `--rev`（及接口版本），按新 rev 重新生成角色包、重新提交。
- **任务板恢复**：状态以 `.team/tasks.jsonl` 为准；删除 `state.json` 后 `luna team list` 可能回放日志但不会写回缓存，需要 `luna team rebuild` 或 `luna team recover`。
- **范围越界**：先区分源码、构建产物、临时文件与测试夹具；不要为了变绿放宽范围或提交别人的目录。构建产物若在 `readonly` 中，应在验证脚本里生成到允许的临时目录或按项目约定清理。
- **再验证**：每修一项都用原命令复跑，记录退出码与前后差异。若属于探针断言/构建问题，转 `luna-gate`；属于发布门槛，转 `luna-release`。

## MCP 路径

`luna_check`、`luna_run_plan`、`luna_inbox`、`luna_plan`、`luna_tasks`、`luna_task_update` 可做只读诊断与带版本的任务恢复；修改前先读当前 `rev` 与 `owner`/`ready`，不要并发覆盖。没有 MCP 时使用上面的 CLI。

## 完成条件

- 原始错误已复现、归类并解释根因；修复后原命令成功（记录退出码）。
- 未伪造证据、未绕过版本检查或写入范围；恢复操作有备份与可回滚路径。
- 有未解决的阻断（缺环境、缺 git、上游未交付、证据过期）时，明确写出阻断条件与下一步，列入「未验证/跳过」。
