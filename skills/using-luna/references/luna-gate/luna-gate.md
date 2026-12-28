# luna-gate

**Use when**：要运行检查、读 `luna check` 的输出、写探针，或判断模块/项目是否真的做完。
**Not for**：建立正式发布基线或审批发布（用 `luna-release`）。

## 什么时候用

- `luna check` 红了，或退出码 0 但用户怀疑没有真的做完。
- 要给 `roles/<角色>.json` 写一条探针：正例 `run` 与能区分正反例的 `counterexample`。
- 有人回报「已完成」，需要核对命令、退出码与关键数字。

## 执行

1. **先跑检查**：

   ```sh
   luna check --json
   luna check --role <角色> --json   # 只看某个角色的范围
   ```

   看顶层 `pass` / `code` / `contracts` / `failures`；有角色编排时看 `orchestration` 里的 `probes`、`scope`、`playable`、`projectPlayable`、`inputs`。退出码：0 通过，1 未过，2 用法错误。只有命令退出码和数字算证据，文字描述不算。

2. **定位失败属于哪一类**：

   - 契约/文档：`contracts` 或 `failures` 提到事件、模块、`CONTRACTS.md` → 读 `luna-contract`。
   - 探针：`probes[].status` 是 `failed` → 读该探针的 `run` 与 `counterexample`，在项目里直接复制命令运行，看退出码与 stdout/stderr。
   - 输入/版本/锁：`inputs` 缺版本、rev 冲突、范围越界 → 读 `luna-recover`。
   - 发布门槛：需要 `releaseReady` / 基线 → 读 `luna-release`。

3. **写或修探针**。在 `roles/<角色>.json` 的 `probes` 中声明（结构以 `src/gates.mjs` 和你项目的实际版本为准）：

   ```json
   {
     "id": "lock-loss-pauses",
     "run": ["node", "src/input/verify.mjs"],
     "pass": { "exit": 0 },
     "assert": { "path": "state", "equals": "paused" },
     "counterexample": ["node", "src/input/verify.mjs", "--keep-lock"]
   }
   ```

   正例要退出 0 且断言成立；反例要真的失败（非 0 或断言不成立）。没有反例的探针只能证明「没崩」，不能证明判据有效。浏览器探针需要 `browser:true` 时还要提交源码与构建 HTML 的 SHA-256。

4. **再跑一次确认**：修完后 `luna check --json` 退出码 0，正例通过、反例按预期失败；若之前失败的是反例，不能为了让整体变绿而删掉它。

5. **给出判断**：检查通过不等于功能完整。对照任务验收条件逐条给命令与输出；没有证据的部分标为未完成，并写清下一步。

## 三层完成门槛

按从下到上的顺序报告，每一层都要有本轮实际运行产生的证据：

1. **能跑**：构建/启动命令退出 0；`__ready` 为 true 且无 fatal；逻辑帧、逻辑时间或状态计数在推进；探针 `run` 通过且 `counterexample` 按预期失败。截图、页面返回 200 或探针只判 ready 都不等于"活着"。
2. **做完**：真正驱动改动过的行为，覆盖正常路径与至少一条失败/边界路径；可玩循环走通 Ready → Running → 动作使进度变化 → 胜负 → 重开 → 再驱动一次，重开后旧状态被清空；`__errors` 无新增。需要视觉完成度时按 `luna-craft` 检查，不把"能跑"当成"做完"。
3. **能交付**：构建命令退出 0 且零构建错误；单文件或其他交付物存在、非空并能打开；截图/清单绑定当前构建摘要与当前帧条件；证据生成时间晚于它声称验证的最新源码与构建，改动后已重跑；未验证、跳过或环境不支持的部分单列，不能写成通过。

判定口径：`check` 退出 0、构建成功、行为通过是三条不同主张，不能互相替代；缺失证据的层最多报 `partial`。相关做法见 `luna/design/reference/verification/playable-loop-proof.md` 与 `luna/design/reference/visual-craft/visual-scorecard.md`。

## MCP 路径

调用 `luna_check`（参数 `{}` 或 `{"role":"D4"}`）。MCP 默认不执行项目探针，需启动时加 `--allow-probes` 且确认脚本可信。

## 完成条件

- 已运行 `luna check` 并记录退出码、`failures`、探针正反例结果。
- 每条相关正例通过、反例失败；失败的根因与修法明确。
- 按「能跑 / 做完 / 能交付」三层给出证据、证据时间与最新源码/构建的对应关系；重开后残留状态已检查。
- 交付说明中只把有命令证据的部分标为完成，其余写明阻断原因与未验证项。
