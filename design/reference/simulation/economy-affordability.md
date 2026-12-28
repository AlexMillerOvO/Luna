# 经济可得性与首次购买

**主题**　simulation
**领域**　economy balance
**关键词**　经济可得性 affordability 可负担性 首次购买 商店 定价 攒钱 净收入 购买局数 targetRuns minNetForTarget 余额

> 用固定的开局余额、每局收入与支出，估算首次买得起目标物品要打几局，并区分“买得起”和“愿意买”。

<!-- slice: when -->
## 何时读我

**速查**　需要估算打几局才买得起目标物品、反推每局最低净收入，或区分买得起与愿意买时读本页。

- 需要回答“目标玩家要完成多少局才买得起第一件有用物品”，或给定最迟购买局数时反推最低每局净收入。
- 用于设定首件商品价格、开局余额与每局固定收支，判断是价格太高、收入太低，还是玩家买得起却不想买。
- 需要与项目基线对照时，在 `luna_design_brief` 传 `economy` 参数，或参考 `MCP.md` 的“项目测算与实验”和 `examples/design/design-model.json`。

**不适用**：本模型假设固定收支、局前或局后结算、先领固定收入再付必要支出，不含入场费、预付费、余额上限、负债、随机收入或购买后改变收入的情况。`src/simulation/conditions.mjs` 的 `economy` 规则会在文本或 `conditions.economy` 出现这些机制时阻断计算，需要按事件顺序补账。商品价值或信息不足导致的“买得起但不买”也不是公式能判定的，必须用真实试玩记录。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备开局余额、每局固定收入、每局固定支出、目标价格；可选最迟购买局数用于验收。

- `opening`：开局余额（≥0），指第一局开始前可动用的金额。`price`：目标物品价格（≥0）。
- `income`：每局固定收入（≥0）；`expense`：每局固定支出（≥0）。模型先收入、后支出，用最小整数单位记账。
- 每局净得 `net = income - expense`；购买缺口 `gap = max(0, price - opening)`。模型不含利息、手续费、税费或多币种兑换。
- `targetRuns`：可选验收目标（≥0），表示希望最迟在第几局结束后买得起，0 表示开局立即能买。模型要求 `runs <= targetRuns`。
- 假设：开局和每局结算后可购买；没有其他消费、借贷、上限或一次性奖励；`balanceAtPurchase` 是购买前余额。
- 输出：`net`、`runs`、`reachable`、`balanceAtPurchase`、`assumptions`、`source`；传了 `targetRuns` 后另有 `withinTarget` 与 `minNetForTarget`。

<!-- slice: steps -->
## 步骤

**速查**　先算净收入和缺口，再算向上取整的局数；买得起之后仍要验证购买意愿。

1. 固定一局的记账顺序：开局余额 → 每局先领 `income` → 再付 `expense`。若顺序相反或收入随机，这组公式不成立。
2. 计算 `net = income - expense` 与 `gap = max(0, price - opening)`。如果缺口为 0，首次可购买就是开局，`runs = 0`，即使净收入为负也不影响这次购买。
3. 缺口大于 0 时：`net > 0` 则 `runs = ceil(gap / net)`；`net <= 0`（包括恰好为 0）则 `runs = null`、`reachable = false`。不要用除零或 `Infinity` 代替 `null`。
4. 购买前余额 `balanceAtPurchase = opening + runs * net`（不可达时为 null）。因为向上取整，它可能高于 `price`，超出的部分是整局结算造成的自然结余，不是模型错误。
5. 给定 `targetRuns` 时：`withinTarget = runs !== null && runs <= targetRuns`；`minNetForTarget` 在缺口为 0 时为 0，否则按 `ceil(gap / targetRuns)` 计算。`targetRuns` 为 0 且缺口大于 0 时无法靠每局净收入在开局前补齐，该字段为 null，并提示缺口数值。
6. 注意分支细节：`runs` 为 null 且传了正的 `targetRuns` 时，模型会先给“固定售价与初始余额下每局至少净得多少”的提示，而不是“当前路径无法攒够”；`targetRuns=0` 且开局付不起时则先提示缺口。只有未传目标或没有命中验收分支时，不可达路径才直接提示无法攒够。
7. 用失败、常规和高收益三条路线复算，在商店实际开放时核对可买性。记录首次买得起与首次愿意购买之间的局数差；如果玩家买得起却不买，先查商品价值、展示信息与替代选择，不要先提高发钱量。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行仓库样例，核对首次购买局数、不可达 null、目标边界和向上取整。

仓库样例是 `examples/reference/simulation/economy.mjs`，导入 `src/simulation/models.mjs` 的 `economyEstimate`。它验证：开局 20、每局收入 20、支出 5、售价 100 时净得 15、需 6 局且购买前余额 110；开局可买时为 0 局；净收入为 0 或负数时返回 null；`targetRuns` 的压线边界；以及 `targetRuns=0` 时的缺口提示。

```sh
node examples/reference/simulation/economy.mjs
```

预期退出码为 0，并输出 `ok reachable economy needs 6 runs with balance 110` 等 `ok` 行。若用 `luna_design_brief`，可传入 `{"goal":"首件武器是否太贵","economy":{"opening":0,"income":10,"expense":0,"price":100,"targetRuns":10}}`，观察 `estimates.economy` 的 `runs` 与 `withinTarget`；默认每局收入 10 时需要 10 局，正好压线。项目模型示例见 `examples/design/design-model.json`。

<!-- slice: failures -->
## 常见失败

**速查**　最常见的是把目标局数边界判错、把零或负净收入算成无限局，以及把买得起当成愿意买。

- **目标局数差一局**：`runs == targetRuns` 应判为达标却判成失败。修法：`withinTarget` 用 `<=`，并单测 10 局目标下 10 局成功、9 局失败且需要每局净得 12。
- **净收入为 0 或负数时出现 Infinity 或负局数**：模型应返回 `runs = null`、`reachable = false`、`balanceAtPurchase = null`。修法：先判断 `net > 0`，再执行向上取整。
- **开局余额已够却判不可达**：把负净收入直接当成无法购买。修法：先算 `gap`；缺口为 0 时 `runs = 0`，不受后续净收入影响。
- **忘了把缺口下限截为 0**：价格低于开局余额时产生负局数。修法：`gap = max(0, price - opening)`，并测试余额高于售价的情况。
- **把“买得起”当“愿意买”**：数值上第 6 局可购买，玩家却继续跳过。修法：单独记录首次愿意购买的时点，检查商品价值、信息与替代选择，不要直接加收入。
- **`targetRuns=0` 时读取 `minNetForTarget` 为 0**：缺口大于 0 时该字段为 null，因为开局前没有“每局净收入”可摊。修法：区分“开局已够”（0）与“靠局数来不及”（null）。
- **固定收入假设不成立**：收入随胜负、随机掉落、购买或任务一次性奖励变化，或被预付费、上限、负债打断。修法：按事件顺序记账，或拆成失败/常规/高收益路线；`luna_design_brief` 可能因此停止测算。
- **商店开放时点与模型终点不一致**：模型按“每局结算后”可买，实际商店只在下一局开始或离开关卡时开放。修法：把购买时点与结算时点写入假设，并用真实开放时点复核。
- **只看余额增长就断言通胀或定价合理**：余额变多可能只是储蓄。修法：另查常用商品价格、净投放与购买次数，参考 `design/16_economy#inflation`。

<!-- slice: acceptance -->
## 验收

**速查**　样例必须退出码 0，并对可达、不可达、目标边界和余额结余给出数值断言。

- 运行 `node examples/reference/simulation/economy.mjs`，退出码必须为 0，且每段输出以 `ok` 开头。
- 常规例子必须断言：开局 20、每局净得 15、售价 100 时 `runs == 6`、`reachable == true`、`balanceAtPurchase == 110`。
- 不可达必须断言：净收入为 0 或负数时 `runs === null`、`reachable === false`、`balanceAtPurchase === null`；未传目标时提示包含“无法攒够”。
- 目标边界必须断言：缺口 100、每局净得 10 时，`targetRuns = 10` 使 `withinTarget == true`、`minNetForTarget == 10`；`targetRuns = 9` 使 `withinTarget == false`、`minNetForTarget == 12`。
- `targetRuns = 0` 且开局缺口 100 时必须断言 `withinTarget == false`、`minNetForTarget === null`，提示中包含缺口“还差 100”。
- 开局已够的边界必须断言 `runs == 0`，且即使每局净收入为负也 `reachable == true`。
- 验收断言可写成：

```js
assert.equal(used.runs, 6);
assert.equal(used.balanceAtPurchase, 110);
assert.equal(zeroNet.runs, null);
assert.equal(zeroNet.reachable, false);
assert.equal(missed.minNetForTarget, 12);
```

任一项不符即失败，先回到缺口与净收入的取整规则排查。

<!-- slice: sources -->
## 来源

**速查**　资源流与首次可负担时间的口径见经济章；外部资料用 Machinations 的框架文档，样例为本仓库实测。

- [Machinations · Framework Basics](https://machinations.io/docs/framework-basics)
- 内部设计切片：`design/16_economy#afford`、`design/16_economy#inflation`、`design/16_economy#pitfalls`
- 可运行样例：`examples/reference/simulation/economy.mjs`
- 接口与项目模型：`MCP.md` 的“项目测算与实验”、`examples/design/design-model.json`
