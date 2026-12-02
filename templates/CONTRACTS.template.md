# CONTRACTS · 接口契约（{{项目名}}）

> 唯一权威的接口定义。模块只认这里 + 自己目录的代码。
> 改这里 = 改契约：必须同步 `core/stubs.js`、记 `docs/LOG.md`，由 C0 执行。
> 更新者：C0。更新时机：每次契约变更后。**分支只读。**

## 0. 五件套

每个模块必须：`ctx` 注入 / 事件总线 / `update(dt)` / 兜底桩 / showcase。
理由与违反后果见 `agents-luna/orchestration/03_contracts.md`。

## 1. ctx 字段

只列**跨模块共享**的字段。

| 字段 | 来源 | 说明 |
| --- | --- | --- |
| `ctx.THREE` | main | 引擎引用 |
| `ctx.params` | core/params | URL 参数 |
| `ctx.events` | core/events | 事件总线 |
| `ctx.rng` | core/rng | 种子随机 |
| `ctx.time` | main | `{ t, dt, frame }` |
| `ctx.quality` | core/quality | 画质档名 |
| `ctx.<模块>` | assemble | 各模块装配后挂这里 |

## 2. URL 参数

| key | 值 | 作用 |
| --- | --- | --- |
| `show` | 模块名 | 单跑该模块 showcase |
| `seed` | int | 种子随机 |
| `cam` | `x,y,z,tx,ty,tz` | 固定机位 |
| `q` | 档名 | 覆盖画质档 |
| `autostart` | - | 跳过手势直接启动 |
| `noaudio` | - | 静音 |

## 3. 事件表

**三条硬规则**：每行必须有发送方与消费方；命名 `主体:动作`；载荷列全字段（审计工具要按字段比对）。

| 事件 | 载荷 | 发送方 → 消费方 |
| --- | --- | --- |
| `{{weapon:fire}}` | `{{ { origin, dir, damage, spread, pellets, range } }}` | `{{weapon}}` → `{{combat / fx / audio}}` |
| `{{enemy:hit}}` | `{{ { enemy, damage, part, point } }}` | `{{combat}}` → `{{enemies / fx}}` |

## 4. 模块表

每节：工厂签名、返回字段、归属分支。

### {{render}}（必需，{{D1}}）
- `{{createRender(ctx) → { renderer, scene, camera, frame(dt) } }}`
- 职责：{{...}}

### {{<模块>}}（{{D?}}）
- `{{create<Module>(ctx) → { update, ... } }}`
- 职责：{{...}}

## 5. 桩表

与 §4 一一对应。**改实现字段必须同步这里和 `stubs.js`**，三处一致。

| 模块 | 桩字段 |
| --- | --- |
| `{{weapon}}` | `{{ { stub, update, reset, name, ammo, magSize, reserve, ads, spread, state } }}` |

## 6. 顺序

**boot 装配**：`{{render → mats → physics → ... → game → onLevelReady()}}`

**主循环**：`{{input → game → (playable: player → weapon → enemies) → fx → ... → hud → render.frame}}`

## 7. 变更流程

1. 分支在回报里提出需求。
2. C0 判断是否改契约。
3. 改：先改本文件 → 再改 `stubs.js` → 记 `LOG.md` → 再派活。
4. 集成时跑 `audit-docs`，确认文档与代码一致。
