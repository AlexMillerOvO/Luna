# 击杀时间 TTK

**主题**　simulation
**领域**　combat balance
**关键词**　TTK 击杀时间 time to kill 击杀耗时 换弹 reload 弹匣 magazine 射击间隔 伤害断点 命中数 overkill DPS

> 在“首发即中、满弹匣起手”的理想条件下，计算击杀所需命中数、换弹次数与耗时；给定目标窗口时，反推最低单发伤害与下一步验证。

<!-- slice: when -->
## 何时读我

**速查**　比较武器或敌人耐久、判定目标窗口是否达标、定位弹匣与换弹边界时先读本页。

- 需要回答“这把武器打这个敌人要几发、多久、换几次弹”，或在给定毫秒窗口内反推最低单发伤害。
- 用于设计早期把面板数字变成可验证的量：命中数、换弹次数、过量伤害、目标窗口与换弹断点。
- 需要与项目基线对照时，在 `luna_design_brief` 传 `combat` 参数，或参考 `MCP.md` 的“项目测算与实验”和 `examples/design/design-model.json`，用 `luna_design_impact` 比较改动前后。

**不适用**：存在移动靶、瞄准与换位耗时、回复、护盾、减伤或阶段切换时，这个理想值不能当作实际击杀时间。`src/simulation/conditions.mjs` 会按文本和 `conditions.combat` 阻断计算或要求补充机制。逐发取整、换弹被打断、飞行时间和瞄准时间也必须用逐事件测试或实际试玩核对。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备生命、单发结算伤害、射击间隔、弹匣容量与换弹额外停顿；可选目标毫秒数决定是否产出验收判定。

- `hp`：目标总生命（≥1）。模型不扣护甲、护盾或减伤；有这些机制时先转换为逐发结算时间线。
- `damage`：每次命中的最终结算伤害（≥1），不是武器面板伤害，也不是未取整的浮点期望。
- `intervalMs`：相邻两发命中的正常间隔（≥1 毫秒）。`magazine`：起手满弹匣容量（≥1 发）。
- `extraReloadMs`：每次换弹相对正常射击节奏额外增加的毫秒数（≥0）。若换弹时长已经包含下一发的正常间隔，先扣掉重叠部分再加。
- `targetMs`：可选的验收窗口（≥0 毫秒，含边界）。不传时不产出 `withinTarget`、`minDamageForTarget` 与 `nextTest`。
- 模型假设：首发立即命中（t=0）、满弹匣起手、恒定伤害、全命中、无回复或阶段切换；实际瞄准、移动、脱靶和掩体耗时另测。
- 结果字段：`hits`、`reloads`、`ttkMs`、`overkill`、`assumptions`、`source`，以及传入目标后的三个验收字段。

<!-- slice: steps -->
## 步骤

**速查**　先算命中数和换弹次数，再算时间；窗口不达标时按同一时间轴反推最低单发伤害。

1. 命中数 `hits = ceil(hp / damage)`，过量伤害 `overkill = hits * damage - hp`。伤害必须为正，否则除法无法给出可用的击杀发数。
2. 换弹次数 `reloads = floor((hits - 1) / magazine)`。首发已经在弹匣里，最后一发后不再换弹；恰好打空一匣（`hits == magazine`）仍为零次，多一发才多一次换弹。
3. 击杀时间 `ttkMs = (hits - 1) * intervalMs + reloads * extraReloadMs`。首发给在 0 毫秒，所以只有 `hits - 1` 个正常间隔；换弹停顿按每次额外增加计算。
4. 判定 `withinTarget = ttkMs <= targetMs`，等号算达标。不达标时，模型在目标窗口内做单调搜索：上界为 `1 + floor(targetMs / intervalMs)`，按含换弹的同一时间轴找最多可容纳命中数，再算 `minDamageForTarget = ceil(hp / low)`。
5. 用建议伤害复测：把 `damage` 设为该值，重算 `hits` 与 `ttkMs`，必须不大于 `targetMs`。同时检查低生命敌人是否被进一步压缩到一发击杀，从而失去预警或反制窗口。
6. 理想值达标后，再用移动靶记录实际首发至击杀时间，把脱靶、换位和掩体耗时分开记录。若仅实测偏慢，先定位瞄准、躲避或换弹空窗；若理想值本身已越线，先核对弹匣边界与换弹断点，再决定减血、改弹匣或改暴露窗口。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行仓库样例，即可同时核对整弹匣边界、换弹边界、目标压线与最低单发伤害。

仓库样例是 `examples/reference/simulation/ttk.mjs`，导入 `src/simulation/models.mjs` 的 `combatEstimate`，不依赖第三方包。它覆盖示例项目（150 生命、18 伤害、13 发弹匣、160 毫秒间隔、换弹额外 1500 毫秒、目标 1200 毫秒）、恰好一匣与多一发、一发击杀、目标压线、跨换弹的最低伤害搜索，以及不传 `targetMs` 时字段保持缺失。

```sh
node examples/reference/simulation/ttk.mjs
```

预期退出码为 0，并输出 `ok base estimate: 9 hits, 0 reloads, 1280ms, min damage 19` 等 `ok` 行。也可以把同一组 `combat` 参数写入项目模型，用 `luna_design_brief` 或 `luna_design_impact` 对照基线；例如把 `{"combat":{"damage":19}}` 作为单次测算候选，观察击杀与购买时间的变化。`targetMs` 决定是否产出验收判定，不传它时不要读取 `withinTarget` 与 `minDamageForTarget`。

<!-- slice: failures -->
## 常见失败

**速查**　最常见的是末发后多算换弹、压线用错比较符，以及把理想全命中数字当成移动靶实测值。

- **恰好一匣却多出一次换弹**：`hits == magazine` 时耗时多出 `extraReloadMs`。修法：使用 `floor((hits - 1) / magazine)`，并单测“恰好打空”和“多一发”两个边界。
- **目标压线被误判失败**：900 毫秒恰好击杀却按 `<` 判为未达标。修法：`withinTarget` 用 `<=`，并保留“目标减一毫秒”的失败断言。
- **最低伤害建议不可行**：只按命中发数反推，忽略了时间轴可能跨换弹。修法：用同一时间轴含换弹搜索，再以建议伤害重算 `ttkMs` 验证；样例断言了 1300 毫秒窗口需要 25 伤害而不是 20。
- **目标窗口为 0 时误以为要两发**：首发给在 0 毫秒，`hits=1` 时 `ttkMs=0`、`reloads=0`。修法：单独覆盖一发击杀，并检查 `overkill` 是否过大。
- **理想 1280 毫秒、实测远高于它**：把瞄准、移动、脱靶和躲避混进了理想模型，或直接拿移动靶否定数值。修法：分开记录理想耗时与实际耗时，再定位是瞄准、换位还是换弹空窗。
- **低生命敌人被秒杀**：最低伤害建议可能让目标在玩家看清预警前死亡。修法：调参后复查低生命目标的反制窗口与识别时间，必要时改预警或增加第二维度。
- **存在回复、护盾、减伤或多阶段**：单一 `ttkMs` 会低估实际耗时。修法：按逐击时间线重算，或按 `luna_design_brief` 的冲突提示补充时间线，不要继续套用本公式。
- **未传目标却读取目标字段**：字段为 `undefined`。修法：先判断是否传入 `targetMs`，再决定是否展示目标判定与提示。

<!-- slice: acceptance -->
## 验收

**速查**　样例必须退出码 0，并对示例组合、整匣边界和目标压线给出可复现的数值断言。

- 运行 `node examples/reference/simulation/ttk.mjs`，退出码必须为 0，并输出多行 `ok`。
- 示例组合（150 生命、18 伤害、13 发弹匣、160 毫秒间隔、1500 毫秒换弹、目标 1200 毫秒）必须断言：`hits == 9`、`reloads == 0`、`ttkMs == 1280`、`overkill == 12`、`withinTarget == false`、`minDamageForTarget == 19`。
- 整匣边界必须断言：10 发弹匣、每发 10 伤害打 100 生命时 `reloads == 0`、`ttkMs == 900`；打 110 生命时 `hits == 11`、`reloads == 1`、`ttkMs == 1500`。
- 目标边界必须断言：900 毫秒窗口对 10 发命中的 `ttkMs == 900` 判为达标；899 毫秒窗口判为不达标且 `minDamageForTarget == 12`。用 12 伤害复测时 `hits == 9`、`ttkMs == 800`、`withinTarget == true`。
- 验收断言可写成：

```js
assert.equal(base.ttkMs, 1280);
assert.equal(base.reloads, 0);
assert.equal(base.withinTarget, false);
assert.equal(base.minDamageForTarget, 19);
```

数值偏离任一断言即失败，必须回到公式或弹匣边界排查。

<!-- slice: sources -->
## 来源

**速查**　公式与设计口径见战斗章的击杀时间切片；外部资料补充敌人设计与成本曲线背景，样例为本仓库实测。

- [The Level Design Book · Enemy design](https://book.leveldesignbook.com/process/combat/enemy)
- [Ian Schreiber · Transitive Mechanics and Cost Curves](https://gamebalanceconcepts.wordpress.com/2010/07/21/level-3-transitive-mechanics-and-cost-curves/)
- 内部设计切片：`design/17_combat#ttk`、`design/15_balance#breakpoint`、`design/17_combat#telegraph`
- 可运行样例：`examples/reference/simulation/ttk.mjs`
- 接口与项目模型：`MCP.md` 的“项目测算与实验”、`examples/design/design-model.json`
