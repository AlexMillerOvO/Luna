# luna-recover

**Use when**：提交/认领被拒、版本号过期、锁文件残留、写入范围越界、任务板日志或状态不一致，或探针失败需要定位。
**Not for**：全新功能设计，或没有错误要恢复的普通检查（用 `luna-gate`）。

## 什么时候用

- 命令报「版本已变」「expectedRevision 过期」「输入缺失」或旧 `rev` 被拒。
- 任务板 `.team/tasks.jsonl` 与 `state.json` 不一致、`list` 看不到任务、锁未释放。
- `luna check` 报 scope 越界、`.DS_Store` 或未跟踪文件；或需要删 `state.json` 后重建。
- 探针失败需要先判断是环境、范围、输入还是断言问题。

## 排查顺序（只读优先）

1. **看真实错误与范围**：

   ```sh
   luna check --json
   ```

   `failures` 会指出具体对象；先不要删文件或重放写操作。常见分类与修法见 `<SKILL_DIR>/luna/design/reference/troubleshooting/`（`failing-probe`、`stale-revision`、`lock-and-log-recovery`、`scope-and-ownership`、`cross-platform-paths`）。

2. **版本/输入过期**：重新读取当前状态，而不是重发旧命令：

   ```sh
   luna inbox <角色> <项目根>
   luna plan <角色> <项目根>
   luna run --plan <项目根>
   ```

   `luna_run_plan` 的 `affected` / `rerun` 会指出上游换版影响谁；按新 rev 重新生成角色包、重新提交。`luna_submit` 必须带当前 `--rev`（及接口版本），旧 rev 会被拒绝；失败不落盘。

3. **任务板/锁/日志恢复**：先备份项目的 `.team/`、`.luna/`、`docs/` 与共享 Wiki，再做恢复。任务状态以追加日志 `.team/tasks.jsonl` 为准，`state.json` 是缓存；可用

   ```sh
   luna team rebuild <项目根>
   ```

   从日志重建状态。陈旧锁通常会在超时后回收；不要手工删除正在写入的锁，先确认没有活进程。

4. **写入范围越界**：`roles/<角色>.json` 的 `scope` 之外不能写；`readonly` 排除子目录。检查是否把 `.DS_Store`、临时文件或构建产物误带进受检范围；必要时在测试复制或忽略规则里过滤，不要放宽真正的所有权边界。跨目录需求报给 C0，不自行改对方目录。

5. **跨平台**：路径用 `fileURLToPath`、`path.join`，不要用 `new URL(...).pathname` 拼本地路径；测试不依赖 `sh`；检查 CRLF 与 Git 换行配置影响。

6. **再验证**：每修一项都用原命令复跑，记录退出码与前后差异。若属于探针断言/构建问题，转 `luna-gate`；属于发布门槛，转 `luna-release`。

## MCP 路径

`luna_check`、`luna_run_plan`、`luna_inbox`、`luna_plan`、`luna_tasks`、`luna_task_update` 可做只读诊断与带版本的任务恢复；修改前先读当前 `rev` 与 `owner`/`ready`，不要并发覆盖。

## 完成条件

- 原始错误已复现、归类并解释根因；修复后原命令成功（记录退出码）。
- 未伪造证据、未绕过版本检查或写入范围；恢复操作有备份与可回滚路径。
- 如果有未解决的阻断（缺环境、缺 git、上游未交付），明确写出阻断条件与下一步。
