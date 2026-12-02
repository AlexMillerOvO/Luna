# CONTRACTS · 示例

> 这是一份用于 round-trip 测试的最小契约。

## 1. ctx 字段

| 字段 | 来源 | 说明 |
| --- | --- | --- |
| `ctx.events` | core | 事件总线 |
| `ctx.rng` | core | 随机源 |

## 3. 事件表

| 事件 | 载荷 | 发送方 → 消费方 | 状态 |
| --- | --- | --- | --- |
| `ping` | `{}` | a → b · c | ✅ |
| `pong` | `{ id }`，id 为整数 | b → a | ⚠️ |

> 备注：这一行是表格之后的散文，必须原样保留。

## 4. 模块表

### a（D1）
`createA(ctx) → { update }`

### b（D2）
`createB(ctx) → { update, reset() }`

**`reset()`（新增）**：把 b 重置到初始状态。

## 5. 桩表

| 模块 | 桩字段要点 |
| --- | --- |
| a | `stub, update` |
| b | `stub, update, reset` |

## 6. 顺序

先 a 后 b。
