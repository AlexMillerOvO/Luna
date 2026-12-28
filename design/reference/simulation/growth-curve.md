# 线性成长曲线

**主题**　simulation
**领域**　balance level
**关键词**　跨档 成长曲线 线性成长 growth curve base step levels target firstLevel 升级 等级 卡关 终值 端点法 数值规划

> 用初值、每级固定增量和可用升级次数，估算成长终值与首次跨过目标阈值的等级，用来决定最小验证实验。

<!-- slice: when -->
## 何时读我

**速查**　需要核对固定增量成长在等级上限内能否达到目标、首次达到目标的等级，或判断线性模型是否适用时读本页。

- 需要回答“升到规划的最高等级后数值是多少”“第几级首次达到目标阈值”“是不是最后一级才刚好达标”。
- 用于设计早期比较基础值、每级增量、升级次数与目标阈值，决定只需验证哪些等级、哪一段关卡，而不是先搭完整数值表。
- 需要接口时，给 `luna_design_brief` 传 `growth`（`base`、`step`、`levels`、`target`）；若同时显式指定 `focus`，必须包含 `balance`。

**不适用**：乘法成长、指数成长、分段曲线、封顶、突破、重置等级、按等级改变增量或存在其他乘区时不能套用该端点公式。`src/simulation/conditions.mjs` 的 `growth` 规则会在文本或 `conditions.growth` 出现封顶、等级上限、突破、非线性、重置等级或乘区时阻断测算。等级成本递增、经验通胀、敌人成长或装备倍率也会让“第几级达标”不等于“多久达标”，需要另接成本与时间模型。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备 0 级初值、每级固定增量、可用升级次数与目标阈值；理解 firstLevel 是从 0 级起的升级次数。

- `base`：0 级的初始值（≥0）。本模型从 0 级起算，不读取游戏 UI 的显示等级编号。
- `step`：每次升级固定增加的值（≥0）。固定为 0 时代表数值完全不增长，不代表“没有升级次数”。
- `levels`：可用的升级次数（≥0），即最高可到 `levels` 级。`levels=0` 时终值就是初值。
- `target`：目标阈值（≥0），可以是需要的攻击力、生命值或其他线性指标。
- 输出：`final = base + levels * step`；`firstLevel` 为首次达到目标的升级次数（0 表示初值已达标，null 表示在可用次数内未达到或永远达不到）；另有 `source` 与 `assumptions`。
- 如果游戏把初始状态叫“1 级”，界面显示时应把 `firstLevel` 加 1 再展示；模型内部始终按“从 0 级升了几次”计数。
- 输入是整数且保持较小范围（接口限制为不超过一千万），乘积与总时长才落在安全整数范围内。

<!-- slice: steps -->
## 步骤

**速查**　先算终值判断计划内是否可达，再按 base 是否已达标、step 是否为零和向上取整求首次等级。

1. 固定 `base`（0 级）、`step`、`levels`（可用升级次数）与 `target`。确认 `levels` 指升级次数而不是 UI 显示的最高等级数字。
2. 算终值 `final = base + levels * step`。先看 `base >= target`：若成立，`firstLevel = 0`，无需升级，即使 `levels=0` 或 `step=0` 也一样。
3. 初值不足时，若 `step === 0`，永远达不到目标，`firstLevel = null`；模型内部不会把无穷大返回给调用方。否则首次等级为 `ceil((target - base) / step)`。
4. 把候选首次等级与 `levels` 比较：只在 `first <= levels` 时返回该等级，否则返回 null，表示在规划次数内未达到。例如 10、每级 5、4 次升级、目标 30 时终值 30、首次达到为 4 级；只给 3 次时终值 25、首次等级为 null。
5. 用端点复核：`firstLevel` 非空时，`base + firstLevel * step >= target`，且 `firstLevel > 0` 时再低一级的值严格小于目标；为 null 且初值不足时，终值必须低于目标（正增量时）。这些断言比逐级构造上下文更直接。
6. 解读边界：首次等级恰好等于 `levels` 说明只有最后一级才达标，成长余量很紧；base 已达标说明起点已经越过目标，检查目标是否过期或前期没有成长空间。目标可以带一点溢出，`final` 高于目标不自动说明有问题，除非溢出在玩法上造成断点。
7. 与成本、通胀或其他机制耦合时改判：本模型只回答“数值上第几级达到多少”，不包含升级所需金币、经验、时间、掉率或敌人成长。把每级成本另写求和（或时间）模型，再检查总时间是否超出关卡节奏；把分段曲线按区间拆成各自的 base/step 重算，或改用逐级事件模拟。`luna_design_brief` 发现封顶、突破、非线性等机制时会停止估算。
8. 用增长估算决定最小验证实验：若 `firstLevel` 恰好等于 `levels`，只需在游戏里对比前一级与这一级（同一敌人、同一装备）是否真的产生预期断点；若返回 null 且终值接近目标，分别只测“增加一次升级”“提高一级增量”“降低目标”三种最小改动的代价与收益；若 base 已达标，优先验证起点是否已经让前期目标失效。不要一开始铺满所有等级，先验证模型预测的临界等级及其相邻一级。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行仓库样例，核对首次等级、终值、零增量与等级上限边界。

仓库样例是 `examples/reference/simulation/growth.mjs`，导入 `src/simulation/models.mjs` 的 `growthEstimate`。它验证：0 级初值 10、每级 5、4 次升级、目标 30 时终值 30、首次等级 4；只允许 3 次升级时终值 25、首次等级 null；初值 30 对目标 30 时首次等级为 0；增量为 0 且初值不足时返回 null；基础 0、每级 3、升级 7 次、目标 20 时终值 21、首次等级 7；并遍历多组 base、step、levels 验证首次达标前后的端点不等式。

```sh
node examples/reference/simulation/growth.mjs
```

预期退出码为 0，并输出 `ok growth reaches target at level 4, misses it in 3 levels` 等 `ok` 行。也可向 `luna_design_brief` 传 `{"goal":"第五级能否达到伤害目标","focus":["balance"],"growth":{"base":10,"step":5,"levels":4,"target":30}}` 对照接口结果；若必须显式指定 `focus`，其中要包含 `balance`。

<!-- slice: failures -->
## 常见失败

**速查**　最常见的是把 0 级与 UI 的 1 级混用、把零增长写成无穷大，以及把线性达标等级当作解锁耗时。

- **显示等级差一**：模型返回首次升级次数 4，界面却显示为 4 级而忘记初值在 0 级。修法：明确 `firstLevel` 是升级次数；若 UI 从 1 级起显示，展示时加 1，并保持测试口径一致。
- **零增量返回无穷大**：`step=0` 且初值不足时内部值为无穷，但对外必须是 null。修法：只通过模型返回值展示，不把 `Infinity` 写进界面或 JSON。
- **超出升级上限仍报首次等级**：模型先算候选值，再与 `levels` 比较，超出时返回 null。修法：不要自己绕过这个上限判断，也不要把它钳到最高等级。
- **把乘法或分段成长套进线性公式**：指数、突破、封顶或等级改变增量会让端点失真。修法：按机制分段重算或改用逐级/逐事件模拟；出现相关关键词时 `luna_design_brief` 会阻断。
- **用首次达标等级当解锁时间**：升级成本逐级上升或经验通胀时，等级低不代表来得早。修法：单独建成本与时间模型，和本模型的结果交叉验证；参考 `design/16_economy#inflation`。
- **忽略敌人成长**：玩家数值按固定增量成长，敌人生命或伤害也同步提高，静态目标阈值不再代表实际卡关。修法：先固定装备换敌人或固定关卡换装备，再按相同等级比较；参考 `design/15_balance#curve`。
- **终值溢出被当成首次达标值**：`final` 是最高等级的值，不是刚好达到目标的值，两者可以相差很多。修法：分别展示 `final` 与 `base + firstLevel * step`，不要混用。
- **把目标当成“必须恰好等于”**：向上取整会自然溢出，例如基础 0、每级 3、7 次升级到目标 20 时终值 21。修法：检查“达到或超过”的断点与溢出是否符合设计意图，而非要求相等。
- **大数值溢出安全整数**：输入不断放大后乘法超出精确表示。修法：保持接口规定的较小整数范围，变更数量级前重新评估模型有效性。

<!-- slice: acceptance -->
## 验收

**速查**　样例必须退出码 0，并对首次等级、终值、零增量与上限边界给出断言。

- 运行 `node examples/reference/simulation/growth.mjs`，退出码必须为 0，输出包含 `ok` 行。
- 正常达标必须断言：初值 10、每级 5、4 次升级、目标 30 时 `final == 30`、`firstLevel == 4`；只允许 3 次升级时 `final == 25`、`firstLevel === null`。
- 起点已达标必须断言：初值 30、目标 30、升级 0 次时 `firstLevel == 0`、`final == 30`；初值 40、零增量、100 次升级时 `firstLevel == 0`、`final == 40`。
- 零增量必须断言：初值 10、目标 11 时 `firstLevel === null`、`final == 10`，且返回值不是 `Infinity`。
- 取整与上限边界必须断言：初值 0、每级 3、7 次升级、目标 20 时 `final == 21`、`firstLevel == 7`；只给 6 次时 `firstLevel === null`、`final == 18`；初值 0、每级 1、10 次升级、目标 10 时 `firstLevel == 10`。
- 样例遍历的多组参数必须始终满足：`final == base + levels * step`；`firstLevel` 非空时该等级达到或超过目标且前一级低于目标；为空且初值不足时终值低于目标。
- 验收断言可写成：

```js
assert.equal(reached.final, 30);
assert.equal(reached.firstLevel, 4);
assert.equal(short.firstLevel, null);
assert.equal(baseEnough.firstLevel, 0);
assert.equal(flatShort.firstLevel, null);
```

任一项不符即失败，先核对 0 级口径、向上取整与上限判断。

<!-- slice: sources -->
## 来源

**速查**　成长曲线与断点口径见平衡章；外部资料用成本曲线与线性函数条目，样例为本仓库实测。

- [Ian Schreiber · Transitive Mechanics and Cost Curves](https://gamebalanceconcepts.wordpress.com/2010/07/21/level-3-transitive-mechanics-and-cost-curves/)
- [Wikipedia · Linear function](https://en.wikipedia.org/wiki/Linear_function)
- 内部设计切片：`design/15_balance#curve`、`design/15_balance#breakpoint`、`design/16_economy#afford`、`design/16_economy#inflation`
- 可运行样例：`examples/reference/simulation/growth.mjs`
- 接口参考：`MCP.md`
