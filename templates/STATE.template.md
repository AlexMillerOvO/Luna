# STATE · 模块状态与目录所有权（{{项目名}}）

> 状态：`stub` → `partial` → `playable` → `done`（定义见 `agents-luna/orchestration/06_docs.md`）。
> **更新者：C0。更新时机：每次集成后。分支只读**——分支在回报里说状态，C0 汇总成表。

## 目录所有权

| 角色 | 拥有目录 | 职责 |
| --- | --- | --- |
| C0 总控 | `core/` `tools/` `build/` `docs/` | 契约 / 集成 / 回报 / 提交 |
| {{D1}} | `{{src/render/ src/mats/}}` | {{...}} |
| {{D2}} | `{{src/geo/ src/world/}}` | {{...}} |
| {{D3}} | `{{src/weapon/ src/enemies/ src/fx/}}` | {{...}} |
| {{D4}} | `{{src/physics/ src/player/ src/combat/ src/input/}}` | {{...}} |
| {{D5}} | `{{src/audio/ src/hud/ src/game/}}` | {{...}} |

**例外**：{{写明哪些文件不按上表归属，例如某个共享验收场景归谁、截图目录全员可写}}。

## 模块状态

| 模块 | 状态 | 负责 | 最近验收 | 阻塞 / 下一步 |
| --- | --- | --- | --- | --- |
| `{{core}}` | done | C0 | - | 契约冻结 |
| `{{render}}` | playable | {{D1}} | {{verify --show=render}} | {{...}} |

**状态只能按闸门结果填**：
- `playable` 需要可玩闸门通过。
- `done` 需要模块闸门 + 可玩闸门 + 截图三项齐。

## 验收口径

见 `agents-luna/orchestration/04_gates.md`。本项目的实际命令：

```bash
npm run build
npm run verify{{ -- --show=<模块>}}
npm run verify{{ -- --pausetest / --autotest / --pickuptest / --spreadtest}}
```

**未实现的回归写成显式欠账**（不要写成"已补齐"）：

| 参数 | 状态 |
| --- | --- |
| `{{--pausetest}}` | ✅ 已实现 |
| `{{--fighttest}}` | ❌ 待补（{{ROADMAP P1}}） |

## Git 纪律

- 分支不执行 git 写命令。
- C0 按目录拆 commit，message 带分支名。
- 每个波次打 tag 做回滚点。
- 细节见 `agents-luna/orchestration/05_versioning.md`。
