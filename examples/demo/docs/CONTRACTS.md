# CONTRACTS · demo

> 示例项目：两个模块、两条事件。用于教程与 CI 回归。

## 3. 事件表

| 事件 | 载荷 | 发送方 → 消费方 | 状态 |
| --- | --- | --- | --- |
| `game:start` | `{ wave }` | core → hud | ✅ |
| `hud:toast` | `{ text }` | hud → （暂无消费方） | ⚠️ |

## 4. 模块表

### core（C0）

`createCore(ctx) → { update }`

### hud（D5）

`createHud(ctx) → { update }`
