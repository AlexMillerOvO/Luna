# 模拟经营原型：一条产线、一个订单与现金流

**主题**　genres
**领域**　gameplay economy balance
**关键词**　management 模拟经营 经营游戏 经营 生产链 产线 库存 订单 期限 现金流 瓶颈 扩产 排队 tycoon

> 用一条产线和一个有期限的订单验证生产链、库存与瓶颈，以及收款前的现金流是否撑得住。

<!-- slice: when -->
## 何时读我

**速查**　要做模拟经营早期 HTML 原型，验证产线瓶颈、扩产是否交货、订单或现金流时读我。

- 你正在做模拟经营或生产管理的早期 HTML 原型，想用「一条产线 + 一个订单」先验证核心循环，而不是一开始就做多工厂与科技树。
- 核心循环是：获得原料 → 加工 → 进入库存/在途 → 在期限内交付订单 → 收款 → 支付成本或扩产 → 进入下一张订单。库存堆积不算交付，只有真正发货并计入订单的数量才算。
- 你要回答的关键数值问题：各工序换算成成品后的稳定吞吐由谁限制、扩产哪个工位才能缩短交期、原料/加工/发货分别缺料或阻塞多久、完成首批订单要多久、订单期限是否合理、收款前的最低现金是多少。可配合 `design/23_management#tuning` 与 `design/23_management#resources` 的拆算方法。
- 你还需要验证「扩产为何不交货」：只升级非瓶颈工序时，稳定吞吐不会提高，订单完成时间不变；升级到瓶颈后瓶颈会迁移到下一道工序，必须重新测量。
- **常见问法**　模拟经营扩产为什么不交货，订单瓶颈怎么验证？

**不适用**：只有挂机累积、没有产能与现金约束的放置游戏不需要本页；城市建造如果不含生产/资金约束，先明确真正的决策再选参考；服务业排班、等候与满意度可用同一思路，但要把库存换成不可储存的人力与峰谷时段（`design/23_management#overview` 的备选）。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备原料、加工、发货产能，库存与订单期限，以及收付款时点和最低余额口径。

- 产线参数：原料到货率、配方比例（例如 2 份原料做 1 件成品）、加工能力、发货/运输能力；所有产能先换算为同一单位（件/分钟或件/期），否则无法比较瓶颈。容量上限、批量发车间隔也要说明。
- 库存与队列：原料、在制、成品、在途各自的数量与上限；哪些可以互相替代、哪些会被阻塞。用时间线记录每个缓冲的堆积与清空，而不是只看最终库存。
- 订单：数量、截止期限、单价或报酬、逾期后果；至少准备一个能完成与一个会延迟的对照，便于观察期限是否为真实约束。
- 现金：初始现金、固定营业成本、收款时点与账期、扩产的一次性投入；按收付款发生顺序列出每期最低余额（`design/23_management#resources`、`design/16_economy#afford`）。
- 观测：每期原料/在制/库存/在途/已交付/现金、各工位缺料与阻塞时间、瓶颈位置、首批订单完成时间与首笔收款时间；固定配置与随机源。
- 范围约束：只做 1 条产线、1 种原料、1 种成品、1 个订单（可加第二个对照订单）；不做多工厂、多品类、员工排班、道路物流、复杂科技树与自动化托管。先把「投哪里能多交货」测清楚。

<!-- slice: steps -->
## 步骤

**速查**　把所有产能换成同一单位找瓶颈，再按分钟结算订单、库存与现金，最后才接界面。

1. 把全部产能换算成同一单位（成品件/分钟），稳定吞吐等于原料折算、加工能力、运输/发货能力中的最小值；把取到最小值的那一道标为当前瓶颈（`design/23_management#tuning`）。
2. 写离散时间结算函数，固定每期的处理顺序：扣营业费 → 入库原料 → 加工（消耗原料、增加成品）→ 发货（扣成品、增加已交付）→ 若订单完成则收款 → 检查期限与现金。每步记录缓冲量与缺口，不能跳步。
3. 做最小切片：订单 40 件，原料 12 件/分钟、加工 8 件/分钟、发货 5 件/分钟；配方为 2 原料做 1 件。瓶颈在发货，稳定吞吐 5 件/分钟，第 8 分钟交清。把加工升到 10 不会缩短交期；把发货升到 7 后第 7 分钟交清，原料成为新瓶颈（`design/23_management#tuning`）。
4. 接入现金流：同一张订单同时记录每期成本与收款时点。以初始现金 30、每期营业成本 5、交付时一次收 120 为例，第 8 分钟收款前现金为负 10，说明账面盈利不等于撑得到收款；把初始现金提高到 45 后最低余额为 5（`design/23_management#resources`）。
5. 只做一个最小界面：开始/暂停/加速、各工序与缓冲、订单剩余与期限、现金与下一笔收付款；正在堵塞或缺料的工位要高亮，并显示它限制的是哪道工序的吞吐。不要只显示总库存。
6. 每次只改一处（原料/加工/发货/初始现金），记录下一张订单的完成时间与最低现金；扩产不见效时先查瓶颈是否迁移，而不是继续加机器。
7. 加入一个突发事故做取舍，例如停机、断供或紧急插单，分别在现金充足与紧张时测；失败要有可读原因与恢复入口（`design/23_management#encounters`）。
8. 检查推进条件：订单完成或逾期、现金断裂、或到达时间上限都要结束本次模拟；若总在等待而没有新事件，说明循环没有推进或时间尺度失衡。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行 40 件订单的分钟结算探针，核对瓶颈、完成分钟、扩产效果与现金低点。

下面的 Node 探针把产线写成两个纯函数：`estimate` 把原料、加工、发货换算成件/分钟并找出瓶颈；`simulate` 按分钟结算订单、库存与现金。它依次测试基准、只扩加工、扩发货、多备现金与同时打开原料和发货瓶颈五种情况。在仓库根目录把代码保存为 `genre-management-probe.mjs`（读者新建的探针，不是仓库自带文件），然后运行 `node genre-management-probe.mjs`。

```js
import assert from 'node:assert/strict';

// 把各工序换算成“件/分钟”，取最小值即稳定吞吐；最小值所在就是当前瓶颈。
function estimate({ rawRate, processRate, deliveryRate }) {
  const caps = { raw: rawRate / 2, process: processRate, delivery: deliveryRate };
  const [bottleneck] = Object.entries(caps).sort((a, b) => a[1] - b[1])[0];
  return { caps, bottleneck, throughput: Math.min(...Object.values(caps)) };
}

// 每分钟：扣营业费 → 入库原料 → 加工（2 原料 1 件）→ 发货 → 完成订单后收款。
function simulate({
  orderQty = 40, rawRate = 12, processRate = 8, deliveryRate = 5,
  openingCash = 30, opCost = 5, revenue = 120, maxMinutes = 30,
}) {
  let raw = 0, stock = 0, delivered = 0, cash = openingCash, minCash = cash, minute = 0;
  const trail = [];
  while (delivered < orderQty && minute < maxMinutes) {
    minute += 1;
    cash -= opCost;
    minCash = Math.min(minCash, cash);
    raw += rawRate;
    const made = Math.min(processRate, Math.floor(raw / 2));
    raw -= made * 2;
    stock += made;
    const shipped = Math.min(deliveryRate, stock, orderQty - delivered);
    stock -= shipped;
    delivered += shipped;
    if (delivered === orderQty) cash += revenue;
    trail.push({ minute, raw, stock, delivered, cash });
  }
  return { done: delivered === orderQty, minute, delivered, cash, minCash, raw, stock, trail };
}

const base = estimate({ rawRate: 12, processRate: 8, deliveryRate: 5 });
console.log('estimate', base);
assert.equal(base.throughput, 5);
assert.equal(base.bottleneck, 'delivery');

const a = simulate({});
console.log('baseline', { done: a.done, minute: a.minute, minCash: a.minCash, stock: a.stock });
assert.equal(a.done, true);
assert.equal(a.minute, 8, '40 件订单在第 8 分钟交清');
assert.equal(a.minCash, -10, '第 8 分钟收款前现金为 -10，先款后货会断资');
assert.equal(a.stock, 8, '富余成品是库存积压，不是交付');

const b = simulate({ processRate: 10 });
console.log('process=10', { minute: b.minute, minCash: b.minCash });
assert.equal(b.minute, 8, '只扩加工不改变交付，因为发货仍限 5 件/分钟');

const c = simulate({ deliveryRate: 7 });
console.log('delivery=7', { minute: c.minute, minCash: c.minCash });
assert.equal(c.minute, 7, '把交付从 5 提到 7 后第 7 分钟交清');
assert.equal(estimate({ rawRate: 12, processRate: 8, deliveryRate: 7 }).bottleneck, 'raw');

const d = simulate({ openingCash: 45 });
console.log('openingCash=45', { minute: d.minute, minCash: d.minCash });
assert.equal(d.minute, 8);
assert.equal(d.minCash, 5, '多备 15 现金即可跨过收款前的最低点');

const e = simulate({ rawRate: 14, deliveryRate: 7 });
console.log('raw=14 delivery=7', { minute: e.minute, minCash: e.minCash });
assert.equal(e.minute, 6, '原料瓶颈打开后 40 件在第 6 分钟交清');
console.log('MANAGEMENT probe PASS');
```

预期退出码为 0，输出包含 `bottleneck: 'delivery'`、`throughput: 5`，基准 `minute: 8`、`minCash: -10`、`stock: 8`，只扩加工仍为 `minute: 8`，扩发货后 `minute: 7`，多备现金后 `minCash: 5`，原料与发货同时打开后 `minute: 6`，最后是 `MANAGEMENT probe PASS`。想复核首次购买的收支公式，可再运行仓库样例 `node examples/reference/simulation/economy.mjs`，它会把净收入、首次购买局数与不可达情形逐项断言。

<!-- slice: failures -->
## 常见失败

**速查**　先查只扩非瓶颈、库存当交付、只做界面、没有期限和无视收款前现金。

- **扩产了却不交货**：升级的是非瓶颈工序（例如发货固定为 5 件/分钟时把加工升到 10），稳定吞吐仍是 5。修法：先把所有工序换算成成品件/分钟，只升级最小值所在工序；升级后重新识别瓶颈迁移（`design/23_management#tuning`）。
- **把库存当交付**：成品堆在仓库里就宣布订单完成，或只看累计产量不看发货量。修法：订单只由实际发货量推进，库存、在途与已交付分列显示。
- **只做 UI 不做循环**：有按钮、进度条和数字，但没有时间推进与状态变化。修法：先让纯函数 `simulate` 跑通，界面只渲染它返回的状态与播放速度。
- **订单没有期限或失败**：订单永远能拖，扩产没有代价，玩家也不需要优先级。修法：给出期限、违约后果或至少逾期标记，并在结束页显示延误原因。
- **账面盈利但现金断裂**：订单完成后有利润，却在收款前因工资或采购耗尽现金。修法：按收付款发生顺序列现金表，提前显示最低余额与下一次收款时点（`design/23_management#resources`、`design/16_economy#pitfalls`）。
- **忽略批量与在途**：期均产能足够但发车间隔或装卸位造成排队，交付仍晚。修法：显式模拟发车、运输、排队与装卸位竞争，记录排队时长（`design/23_management#pitfalls`）。
- **只看到总量看不到卡点**：知道库存增加或交付慢，却无法说出哪道工序缺料/阻塞。修法：每期记录各缓冲与工位状态，高亮当前瓶颈并显示原因。
- **突发事故没有选择**：停机只扣钱，没有抢修、改道或取消订单的取舍。修法：让故障同时影响两张订单，比较三种响应在不同现金下的结果（`design/23_management#encounters`）。
- **自动化过早**：玩家还没手动跑过一次，就解锁全套托管，结果只剩等待。修法：先手动完成一个订单，再给阈值补货、例外提醒与可回看的自动决策（`design/23_management#acceptance`）。
- **范围膨胀**：先做多建筑、员工排班、道路物流与完整科技树，结果一条产线都运行不完整。修法：先固定 1 条产线、1 种成品、1 个订单与 1 个瓶颈，扩展前先让首批订单可测。

<!-- slice: acceptance -->
## 验收

**速查**　探针退出码 0；基础、扩产、加现金三组数字与可解释的瓶颈迁移断言通过。

- 运行 `node genre-management-probe.mjs`，退出码必须为 0，最后一行输出 `MANAGEMENT probe PASS`。
- 产能与瓶颈：原料 12、加工 8、发货 5 时，稳定吞吐 `throughput === 5`、`bottleneck === 'delivery'`；发货升到 7 后瓶颈必须迁移为 `raw`，吞吐变为 6。
- 交付时间：基准 40 件订单完成于第 8 分钟且 `done === true`；只把加工升到 10 仍为第 8 分钟；把发货升到 7 后为第 7 分钟；原料 14 且发货 7 时第 6 分钟。逐个断言分钟数。
- 库存与现金：基准完成时库存为 8（积压不是交付）；初始现金 30 时收款前最低现金为负 10；初始现金 45 时最低现金为 5。两项都必须断言，并在界面显示。
- 浏览器原型必须给出可读的推进与结束：固定配置下点击开始后，订单按分钟推进；完成、逾期或现金断裂都会进入明确状态，不允许卡在等待。
- HUD 同时显示原料、在制、成品、在途、已交付、现金与订单期限；当前瓶颈有高亮与原因文本。只显示最终库存或总产量不算通过。
- 至少运行 5 次不同的订单需求序列（或 5 个不同随机种子），记录首批订单完成时间、最低现金与瓶颈迁移；任一扩产没有缩短交期时，必须能从 HUD 或日志指出瓶颈未迁移（`design/23_management#tuning`）。
- 相关样例：运行 `node examples/reference/simulation/economy.mjs`，退出码为 0，核对净收入、首次购买时间与不可达分支的断言。
- 失败可判定：收款前现金为负必须触发警告或失败提示，不能静默继续；订单逾期必须能看到延误的是哪道工序，而不是只有最终数字。
- 可读性 + 反馈可见：按 [UI 视觉系统](../visual-craft/ui-visual-system.md) 与 [视觉评分卡](../visual-craft/visual-scorecard.md) 检查；关键数值与操作反馈在深浅背景上可读，操作后 100ms 内可见回应，不达标列为未通过项。

<!-- slice: sources -->
## 来源

**速查**　工业与资源流背景看外部资料，经营口径见仓库模拟经营章和经济章。

- [OpenTTD Manual · Industries](https://wiki.openttd.org/en/Manual/Industries)
- [Machinations · Framework Basics](https://machinations.io/docs/framework-basics)
- [Hunicke 等 · MDA: A Formal Approach to Game Design and Game Research](https://www.cs.northwestern.edu/~hunicke/pubs/MDA.pdf)
- 内部设计切片：`design/23_management#overview`、`design/23_management#tuning`、`design/23_management#resources`、`design/23_management#encounters`、`design/23_management#pitfalls`、`design/23_management#acceptance`、`design/16_economy#afford`、`design/16_economy#pitfalls`、`design/15_balance#curve`
- 仓库可运行样例：`examples/reference/simulation/economy.mjs`
- 本页探针为本仓库编写并本地实测；外部资料只提供方法背景，具体产能、价格与期限需在目标项目验证。
