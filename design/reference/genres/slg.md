# SLG 策略原型：一张小图、一次占领决策与可结束对局

**主题**　genres
**领域**　gameplay balance economy
**关键词**　slg SLG 策略 策略游戏 战略 4X 地图 资源点 占矿 占领 扩张 行军 回合制 对局 战线

> 用小地图和一次占矿决策验证扩张的机会成本、首矿到首战节奏与胜负锁定；原型必须能结束。

<!-- slice: when -->
## 何时读我

**速查**　要做 SLG 早期 HTML 原型，验证一张小图上的占领决策、扩张节奏或对局结束时读我。

- 你正在做回合制策略或领土扩张的早期 HTML 原型，想先验证「一张小图 + 一次占领决策」，而不是先做完整 4X：地图节点、资源点、行军时间、扩张与回防、对局如何结束。
- 核心循环是：回合开始 → 收入结算 → 选择占矿、征兵、行军或防守 → 战斗或控制变更 → 检查胜负/回合上限。任何一步没有改变可观测状态，就还不能算策略循环。
- 你要回答的关键数值问题：双方最早几回合到达首矿与隘口、占矿投入何时回本、从首矿到首战隔几回合、先手多出的收益是否滚雪球、领先方能否在对手反应前锁定胜局、对局能否在回合上限前结束。可先读 `design/22_slg#tuning` 与 `design/22_slg#resources` 的拆算方法。
- 扩张决策必须有代价：出征部队离开驻防位、占用调动时间，玩家能看见收益、回防所需回合与敌方可能到达的位置（`design/22_slg#overview`）。
- **常见问法**　SLG 首矿滚雪球怎么在原型里验证？

**不适用**：实时 RTS 的微操、寻路与单位控制需要先做输入和固定步长；完整 4X 的科技树、外交、间谍与多胜利条件超出最小切片；异步多人还要额外验证离线窗口、联盟协作与夜袭损失（`design/22_slg#acceptance`）。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备小地图、行军与占领规则、资源产出、胜负条件与回合上限。

- 地图：节点或格子的邻接关系、每段行军回合数或地形成本、至少一个资源点与一个敌方目标/出口；留出可绕行或可防守的支路，不要只有一条直线。
- 初始状态：双方出生点、初始兵力与资源、驻防/守军、已有建筑或控制点；确保先后手与出生点可交换测试（`design/22_slg#pitfalls`）。
- 规则：每回合行动数或指令点、占矿所需兵力和留守人数、征兵成本与耗时、战斗结算与守军规则、收入结算顺序。一次循环内同一批资源只能结算一次。
- 胜负与上限：攻下目标、存活到回合上限、积分或淘汰等明确条件；必须设置回合上限与结束画面，否则无法比较对局节奏。
- 观测：首矿回合、首次战斗回合、每回合控制点/资源/兵力、结束回合与胜者；记录使用的策略脚本、对手策略和固定种子（若规则含随机）。
- 范围约束：只做 1 张 5 至 9 个节点的小图、1 种资源、1 种兵、1 个占领目标、1 个回合上限；不做多兵种树、外交、联盟、复杂运输、战争迷雾与长线内政。先把「一次占领是否值得」测清楚，再扩展。

<!-- slice: steps -->
## 步骤

**速查**　先算双方最早抵达回合，再写可结束的回合机，比较先矿与快攻两种脚本策略。

1. 画出小图并先算行程：按地形成本计算双方到首矿、隘口、第二扩张点与敌方目标的最少回合；交换部署和先后手，检查是否有一方因行动回合边界天然慢一拍（`design/22_slg#pitfalls`、`design/18_level#gates`）。
2. 定义唯一的回合状态机与结算顺序：收入 → 行动（占矿/征兵/行军/固守）→ 到达与战斗 → 控制权变化 → 胜负与回合上限检查。把「什么行动占用多少兵力或指令」写清楚（`design/22_slg#overview`）。
3. 做最小切片：地图上只留两个值得比较的选择，例如「先占矿再出击」与「放弃矿直接快攻」。初始条件参考：己方 3 兵、目标守军 3、征兵 4 金 1 兵、每回合基础收入 2 金、矿每回合 3 金。
4. 写脚本策略并记录：先矿与快攻在同一初始条件下各自的首矿回合、首战回合与结束回合；交换先后手、出生点与策略各重跑，标出首次不可追赶的回合（若出现）。把「首矿收益是否在结束前回本」单独列一行。
5. 检查首矿收益与滚雪球：拆开领地额外收入、可多征的兵、抵达前线的延迟；用上一步的回合日志看领先方是否能不防守就复利扩张。若占矿立刻锁胜，延迟产出兑现或增加占领/驻守成本；若占矿被快攻支配，调整产出、距离或结束条件（`design/22_slg#tuning`、`design/22_slg#resources`）。
6. 加入胜/负/回合上限：没有胜者时按控制点、剩余兵力或目标归属判胜或平局，禁止无提示地进入下一回合。回合上限与结束原因必须在界面可见。
7. 只接最小界面：节点地图、相邻边与行军回合、每方兵力/资源、当前行动、结束原因；点击节点时预览将改变的状态，不做花哨动画或战争迷雾。
8. 每次只改一个旋钮（产出、成本、行军、守军、回合上限），记录首矿回合、首战回合与结束回合；同一输入必须得到同一日志，确认策略差异不是随机噪声。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行纯函数回合机，核对先矿与快攻的首矿回合、首战回合和结束回合。

下面的 Node 探针是极度简化的 SLG 切片：己方基地每回合产出 2 金，矿每回合产出 3 金但占矿要留守 1 兵，敌方基地有 3 名守军；征兵花 4 金得 1 兵，兵数多于守军即可出征，行军 1 回合后结算。它比较「先矿」与「快攻」两种固定策略，并额外测试矿产出为 0 时的对照。在仓库根目录把代码保存为 `genre-slg-probe.mjs`（读者新建的探针，不是仓库自带文件），然后运行 `node genre-slg-probe.mjs`。

```js
import assert from 'node:assert/strict';

// A_home 产出 2 金/回合；mine 产出 3 金/回合，需留守 1 兵；B_home 有 3 守军。
// 一回合一个行动：占矿、征兵（4 金 1 兵）或出征（多 1 兵即可胜，行军 1 回合）。
function play(policy, { mineIncome = 3, defender = 3, maxTurns = 12 } = {}) {
  const s = { turn: 0, gold: 0, army: 3, mine: false, firstMineTurn: null, firstBattleTurn: null, winTurn: null };
  while (s.turn < maxTurns && s.winTurn === null) {
    s.turn += 1;
    s.gold += 2 + (s.mine ? mineIncome : 0);
    const canStrike = s.army > defender;
    if (canStrike && (policy === 'rush' || s.mine)) {
      s.firstBattleTurn ??= s.turn + 1;
      s.winTurn = s.turn + 1;
      break;
    }
    if (policy === 'mine-first' && !s.mine && s.army >= 2) {
      s.army -= 1;
      s.mine = true;
      s.firstMineTurn = s.turn;
      continue;
    }
    if (s.gold >= 4) { s.gold -= 4; s.army += 1; }
  }
  return { ...s, ended: s.winTurn !== null };
}

const mineFirst = play('mine-first');
const rush = play('rush');
console.log('mine-first', mineFirst);
console.log('rush', rush);

assert.equal(mineFirst.ended, true);
assert.equal(mineFirst.firstMineTurn, 1);
assert.equal(mineFirst.firstBattleTurn, 5);
assert.equal(mineFirst.winTurn, 5);
assert.equal(rush.ended, true);
assert.equal(rush.firstMineTurn, null);
assert.equal(rush.firstBattleTurn, 4);
assert.equal(rush.winTurn, 4);
assert.ok(mineFirst.winTurn <= 12 && rush.winTurn <= 12);

// 如果占矿后收益不能改变结果，必须把“占矿被快攻支配”写进原型报告。
const zeroMine = play('mine-first', { mineIncome: 0 });
assert.equal(zeroMine.winTurn, 6, '无收益时占矿拖慢一回合');
console.log('zeroMineIncome', zeroMine);
console.log('SLG probe PASS');
```

预期退出码为 0，输出包含先矿路线 `firstMineTurn: 1`、`firstBattleTurn: 5`、`winTurn: 5`，快攻路线 `firstMineTurn: null`、`firstBattleTurn: 4`、`winTurn: 4`，以及矿收益为 0 时先矿路线 `winTurn: 6`，最后是 `SLG probe PASS`。这个玩具规则说明了一件具体的事：快攻在占矿回本前就结束了，所以「先矿」在这组数值下反而慢一回合；它不是所有 SLG 的结论，而是提醒你必须在自己的原型里把回本时点与结束条件放在一起看，再决定是否调产出或地图距离。

<!-- slice: failures -->
## 常见失败

**速查**　先查对局不结束、只画地图、首矿锁胜或占矿被快攻支配。

- **对局不结束**：没有胜负条件或回合上限，玩家只能一直点「下一回合」。修法：定义目标归属、淘汰或积分条件，同时设置回合上限与平局结算，界面必须显示结束原因。
- **只做地图 UI 不做状态**：点击节点会变色，但收入、兵力、行军与战斗都不变化。修法：先让纯函数回合机通过日志断言，界面只渲染状态与派发动作。
- **首矿即锁胜**：矿的产出立即变成不可反超的兵力差，落后方没有可见反制窗口。修法：延迟产出兑现，增加占领/驻防成本或给对手切断补给的机会，并用交换先后手重测（`design/22_slg#tuning`）。
- **占矿被快攻支配**：矿还没回本，快攻已经结束对局。修法：调整矿产出、征兵成本、地图距离或结束条件；把回本回合与结束回合同时记录，不要只对比终局资源。
- **行军瞬移或忽略回防**：任何部队都能同时扩张与守家，占领没有机会成本。修法：出征占用驻防兵力与调动时间，并展示回防所需回合（`design/22_slg#overview`）。
- **先手或出生点不对等**：地图几何对称，但一方到首矿差一个行动回合。修法：交换双方部署与先后手，逐回合列出最早占领、支援、撤离时点，标出哪一方多等一轮（`design/22_slg#pitfalls`）。
- **资源结算混乱**：同一批收入或维护费在一个回合里结算多次，或仓库与前线库存重复计数。修法：集中到一个回合结算函数，逐回合输出库存、收入、维护与日志，保证每批物资只结算一次（`design/22_slg#resources`）。
- **兵种克制不可反制**：侦察到敌方兵种时已来不及训练或抵达。修法：核对训练加抵达时间与情报提前量，或开放地形/阵型替代解法（`design/22_slg#encounters`）。
- **范围膨胀**：一开始就做多兵种、科技树、外交、联盟与 50 回合长局，却没有任何一局能打完。修法：先做 5 至 9 个节点、一种兵、两个策略、一个回合上限。
- **数值不可测**：没有记录首矿回合、首战回合、每回合资源与结束回合，只能凭感觉说「太慢」。修法：从状态机发出结构化事件，固定初始局面与策略后重复运行。

<!-- slice: acceptance -->
## 验收

**速查**　探针退出码 0；固定策略的最早回合与胜负断言通过，对局在回合上限前结束。

- 运行 `node genre-slg-probe.mjs`，退出码必须为 0，最后一行输出 `SLG probe PASS`。
- 先矿策略必须断言：`ended === true`、`firstMineTurn === 1`、`firstBattleTurn === 5`、`winTurn === 5`。
- 快攻策略必须断言：`ended === true`、`firstMineTurn === null`、`firstBattleTurn === 4`、`winTurn === 4`；所有对局在 12 回合内结束。
- 矿收益对照：`mineIncome` 设为 0 时先矿路线 `winTurn === 6`，说明占矿本身有可测的拖慢代价，收益必须能被观察到。
- 浏览器原型必须能结束对局：任意合法策略在 12 回合内出现胜者、平局或回合上限结算之一，不能无提示停在循环中；结束页显示首矿回合、首战回合与结束原因。
- 交换先后手与出生点各重跑至少 20 局脚本对局，记录两个策略的首矿/首战/结束回合与胜率；同策略下若某一方胜率超过 15/20 且无法用地图距离解释，先调地图或补偿再继续。
- 每回合日志可导出，包含回合、行动、控制点、资源、兵力，以及策略名与初始局面标识；相同初始局面与策略重复运行必须得到同一份日志。
- 数值可测：首矿到首战间隔（回合）与矿回本回合必须出现在 HUD 或导出日志中，并与「结束回合」并列核对，避免只看到胜利而看不到回本失败。
- 可读性 + 反馈可见：按 [UI 视觉系统](../visual-craft/ui-visual-system.md) 与 [视觉评分卡](../visual-craft/visual-scorecard.md) 检查；关键数值与操作反馈在深浅背景上可读，操作后 100ms 内可见回应，不达标列为未通过项。

<!-- slice: sources -->
## 来源

**速查**　战棋与扩张成本看外部资料，SLG 口径以仓库战略章切片为准。

- [Wesnoth Wiki · Getting Started](https://wiki.wesnoth.org/GettingStarted)
- [Ian Schreiber · Transitive Mechanics and Cost Curves](https://gamebalanceconcepts.wordpress.com/2010/07/21/level-3-transitive-mechanics-and-cost-curves/)
- [The Level Design Book · Blockout](https://book.leveldesignbook.com/process/blockout)
- 内部设计切片：`design/22_slg#overview`、`design/22_slg#tuning`、`design/22_slg#resources`、`design/22_slg#encounters`、`design/22_slg#pitfalls`、`design/22_slg#acceptance`、`design/18_level#gates`、`design/16_economy#afford`、`design/14_gameplay#choice`
- 路径与可达性公式可参考仓库样例 `examples/reference/simulation/route.mjs`；本页探针为本仓库编写并本地实测，外部链接只提供背景，数值需在目标项目验证。
