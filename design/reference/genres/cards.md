# 卡牌与牌库构筑原型：起手、费用曲线与卡手

**主题**　genres
**领域**　gameplay balance combat
**关键词**　cards 卡牌 卡牌游戏 牌组构筑 组牌 deckbuilder deckbuilding 抽牌 起手 费用曲线 卡手 组合技 mulligan 回合

> 用固定牌库、回合流程与可测起手概率验证抽牌、费用、出牌与胜负循环；先证明起手能否行动，再谈组合技与牌池扩展。

<!-- slice: when -->
## 何时读我

**速查**　要做卡牌或牌库构筑早期 HTML 原型，验证起手命中率、卡手、费用曲线或组合技时读我。

- 你正在做卡牌对战或牌库构筑的早期 HTML 原型，目标是最小切片「固定牌库 + 回合流程 + 可测起手概率」，而不是先做卡牌美术、抽卡养成或几百张牌的牌池。
- 核心循环是：洗牌 → 抽起手 → 回合开始抽牌与回费 → 出牌（校验费用、目标与时机，结算效果）→ 结束回合 → 检查胜负、抽空或回合上限。任何一步没有状态变化，就还不能验证费用曲线。
- 你要回答的关键数值问题：起手至少有一张可用牌的概率、第一回合有没有能打出的牌、起手「抽到」与「真的打出」差多少、平均第几回合能稳定出牌、费用曲线是否让高费牌被低费牌挤掉、组合技需要几张组件同时到手、整套牌在固定策略下的胜率与平均回合数。可配合 `design/24_cards#tuning` 的起手公式。
- 卡手必须被拆开：抽不到可用牌是起手概率问题；抽到却因费用、目标或顺序打不出是规则问题；牌序差是方差问题。三者的修法不同，不能都用「加一张启动牌」解决。
- **常见问法**　卡牌起手卡手和费用曲线怎么验证？

**不适用**：只做卡牌收集、图鉴展示或无对局构筑的界面，不需要本页的概率验收；实时动作出牌需要先验证输入时序；多人联机还需要网络同步、重连与反作弊验证。构筑游戏如果长期留存目标远大于单局循环，仍应先通过这一最小切片再扩展。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备固定牌库、费用与抽牌规则、胜负条件、出牌策略与起手概率口径。

- 固定牌库：总张数、每张牌的费用/伤害或效果/目标要求、可独立启动的可用牌数量；明确哪些牌能单独启动，哪些必须组合才能用（`design/24_cards#tuning`）。
- 抽牌规则：起手张数、每回合抽几张、手牌上限、洗牌与回洗时机、换牌（mulligan）规则；换牌是否先放回、是否消耗随机数都要写明（`design/24_cards#resources`、`design/27_patterns#redraw`）。
- 费用与回合：每回合能量/费用上限与重置方式、费用可否返还、是否有每回合次数上限、弃牌/消耗规则；抽牌堆与弃牌堆如何切换。
- 胜负与推进：敌人生命或目标进度、玩家生命、回合上限、抽空牌库是否判负或回洗；没有这些，整局无法自动结束。
- 出牌策略：脚本或玩家的出牌顺序（先廉价牌还是高费牌）、目标选择、是否保留手牌；固定策略才能比较不同牌库与概率模型。
- 观测：种子与牌序、起手手牌、每回合费用/手牌/牌堆/弃牌、实际打出的牌与原因、抽到但打不出的次数、胜/负与用时；概率口径记录 N、K、n 与假设。
- 范围约束：只做 30 张固定牌、1 至 2 种费用、1 个敌人/目标、1 个胜负条件、10 回合上限与固定策略；不做卡牌动画/稀有度抽卡/升级/遗物/多阶段首领/多人，也不要把 300 张卡的牌池一次加进来。

<!-- slice: steps -->
## 步骤

**速查**　先分清抽到与能打出，用 drawEstimate 对公式，再跑固定牌库的回合流程和 N 局模拟。

1. 先定义「可用」与「可启动」：抽到不等于打出，必须同时满足费用、目标与时机；分别统计起手抽到率与第一回合实际打出率。探针以 1 费、造成 2 点伤害的牌为启动牌。
2. 独立算起手概率：均匀无放回抽 n 张，牌库 N 张中 K 张单独可用，至少一张的概率为 1 − C(N−K,n) / C(N,n)。30 张中 6 张可用、起手 5 张约 70.17%；多一张可用牌约 76.39%，只提高约 6.21 个百分点。注意公式假设无换牌、无放回、每张可用牌可独立启动（`design/24_cards#tuning`、`design/24_cards#overview`）。
3. 写固定牌库与回合状态机：用种子洗牌 → 抽起手 → 每回合抽牌 → 重置费用 → 逐张出牌（检查手牌、费用与目标）→ 结束回合 → 检查伤害/胜负与回合上限。非法出牌不得扣费、不得移除手牌或牌库牌（`design/24_cards#encounters`）。
4. 费用曲线要能被感觉到：同一敌人、同一牌序下比较「跳过、加入、替换一张低费牌」后的前两回合可行操作与首次凑齐组合的回合；费用曲线与抽牌机会要同时限制强牌（`design/24_cards#overview`）。
5. 组合技与多组件：需要 A 与 B 同时到手时，用容斥或枚举联合抽取，不能把两个单张概率相加；有换牌时按首手状态逐状态计算（`design/27_patterns#joint-draw`、`design/27_patterns#redraw`）。需要固定起手则直接检查固定位置，再对剩余牌抽样（`design/27_patterns#fixed-hand`）。
6. 防无限循环：检查回费、抽牌、弃牌回洗与触发是否回到同一完整状态仍能净赚。耗 1 回 1 再抽 1 的牌，费用与手牌净变化为零，是否成环取决于回洗与触发顺序（`design/24_cards#resources`、`design/27_patterns#trigger-loop`）。
7. 跑 N 局固定策略模拟：记录起手命中率、胜率、平均回合数、平均出牌数与非法出牌次数；与概率模型对照，偏差超出容差先查抽样、种子、换牌或「可用」定义。
8. 接最小界面：显示牌面费用/效果、手牌/牌库/弃牌计数、当前费用、回合与胜负；不能打出的牌要显示原因。动画可以复核通过后再加，不能让动画改变抽牌或费用状态。

<!-- slice: example -->
## 最小可运行例子

**速查**　导入仓库里的 drawEstimate 对照起手率，再用 2000 局固定牌库回合模拟量胜率。

下面的 Node 探针从 `src/simulation/models.mjs` 导入真实的 `drawEstimate`，先核对「30 张牌、6 张可用、起手 5 张」的至少一张命中率，再用固定牌库跑 2000 局：6 张 1 费启动牌与 24 张 2 费填充牌，每张造成 2 点伤害，每回合 3 费、抽 1 张、贪心打出能支付的牌，10 回合内打满 26 点伤害即胜。每次出牌都断言「牌来自固定牌库且费用不超过剩余能量」，因此非法出牌会立即失败。在仓库根目录把代码保存为 `genre-cards-probe.mjs`（读者新建的探针，不是仓库自带文件），然后运行 `node genre-cards-probe.mjs`。

```js
import assert from 'node:assert/strict';
import { drawEstimate } from './src/simulation/models.mjs';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 固定牌库：6 张 1 费启动牌、24 张 2 费填充牌，每张造成 2 点伤害；每回合 3 费。
const DECK = [
  ...Array.from({ length: 6 }, (_, i) => ({ id: 'start-' + i, cost: 1, damage: 2 })),
  ...Array.from({ length: 24 }, (_, i) => ({ id: 'filler-' + i, cost: 2, damage: 2 })),
];

function playGame(seed) {
  const rng = mulberry32(seed);
  const deck = shuffle(DECK.map((c) => ({ ...c })), rng);
  const hand = deck.splice(0, 5);
  const openingHit = hand.some((c) => c.cost === 1);
  let energy = 0, damage = 0, turn = 0, plays = 0;
  while (turn < 10 && damage < 26) {
    turn += 1;
    if (turn > 1 && deck.length > 0) hand.push(deck.shift());
    energy = 3;
    for (;;) {
      const i = hand.findIndex((c) => c.cost <= energy);
      if (i < 0) break;
      const [card] = hand.splice(i, 1);
      // 合法性断言：牌来自本局固定牌库，且费用不超过本回合剩余能量。
      assert.ok(card && DECK.some((d) => d.id === card.id), '非法出牌：牌不在固定牌库');
      assert.ok(card.cost >= 1 && card.cost <= energy, '非法出牌：费用超过本回合能量');
      energy -= card.cost;
      damage += card.damage;
      plays += 1;
    }
  }
  return { openingHit, win: damage >= 26, turns: turn, damage, plays };
}

const est = drawEstimate({ deck: 30, usable: 6, hand: 5 });
console.log('drawEstimate', { probability: est.probability, withOneMore: est.withOneMore });
assert.ok(Math.abs(est.probability - 0.7017) < 0.0001);
assert.ok(est.withOneMore > est.probability);

const N = 2000;
let hits = 0, wins = 0, turns = 0, plays = 0;
for (let seed = 1; seed <= N; seed += 1) {
  const g = playGame(seed);
  if (g.openingHit) hits += 1;
  if (g.win) wins += 1;
  turns += g.turns;
  plays += g.plays;
  assert.ok(g.plays > 0, '每局至少打出一张合法牌');
  assert.ok(g.turns <= 10);
}
const hitRate = hits / N, winRate = wins / N;
console.log({ N, hitRate, winRate, avgTurns: turns / N, avgPlays: plays / N });
assert.ok(Math.abs(hitRate - est.probability) < 0.04, '2000 局起手命中率应收敛到理论值附近');
assert.ok(winRate > 0 && winRate < 1, '固定牌库与固定策略下应同时存在胜局与败局');
assert.deepEqual(playGame(11), playGame(11), '同种子发牌与结果必须一致');
console.log('CARDS probe PASS');
```

预期退出码为 0，输出包含 `drawEstimate { probability: 0.7017388741526673, withOneMore: 0.7638766087041948 }`、`{ N: 2000, hitRate: 0.7085, winRate: 0.5965, avgTurns: 9.8125, avgPlays: 12.533 }` 与 `CARDS probe PASS`。其中胜率只属于这套固定牌库、贪心出牌策略与「10 回合内打满 26 伤害」的目标，不代表真人玩家，也不能用来证明牌池平衡；它的作用是证明「概率模型、回合同步、合法性与胜负判定」能在同一套样例里复现。仓库里另有 `node examples/reference/simulation/draw.mjs` 专门核对超几何公式与输入边界，可作为公式侧的补充验收。

<!-- slice: failures -->
## 常见失败

**速查**　先查把抽到当打出、概率相加出错、无限回费、只做动画和没有胜负条件。

- **把抽到当打出**：起手有牌就宣称「不卡手」，但费用不够、没有合法目标或时机不对。修法：分开统计抽到率与打出率，不能打出的牌显示原因，再调整费用曲线或可用牌定义（`design/24_cards#tuning`）。
- **概率模型用错**：需要两张不同组件同时到手时，把两个单张概率相加；有换牌却按独立抽样算；忽略洗回与去重规则。修法：组合技改用容斥或联合枚举，换牌按真实状态逐步计算（`design/27_patterns#joint-draw`、`design/27_patterns#redraw`）。
- **无限回费/无限抽牌**：耗 1 回 1 再抽 1 的牌与回洗触发形成零成本闭环，回合永不结束。修法：写出完整状态并检查是否回到原状态仍净赚；给触发源每回合次数上限或移出本局（`design/24_cards#resources`、`design/27_patterns#trigger-loop`）。
- **只做 UI 不做循环**：拖拽、翻牌与粒子动画很好看，但不出伤害、不扣费用、不判胜负。修法：先跑纯函数回合状态机，界面只读状态并派发合法动作。
- **没有胜负或推进**：牌库抽空后卡住，或敌人不出手导致没有压力。修法：明确敌人生命/目标进度、玩家生命与回合上限；抽空要么回洗、要么判负。
- **卡手只凭体感**：没有模拟起手分布，也没有固定牌序对照。修法：固定牌库跑 2000 局，与 1 − C(N−K,n) / C(N,n) 对照；换牌、固定起手与多组件另算。
- **非法出牌没有测试**：界面能拖出任何牌，费用或目标不合法也照样结算。修法：所有出牌走同一个校验函数，非法时费用、手牌、牌库与胜负都不变，并用断言覆盖。
- **数值不可测**：没有种子、没有每回合日志，无法复盘某次失败是牌序还是选择。修法：记录种子、起手、每回合抽牌/出牌/费用与胜负；同种子必须复现（`design/24_cards#acceptance`）。
- **稀有牌成为单解**：必经敌人只能靠唯一稀有牌解决，基础牌组或最差起手必败。修法：用基础牌组、偏攻、偏守与无稀有牌套牌重放关键路线（`design/24_cards#pitfalls`）。
- **范围膨胀**：先做稀有度抽卡、卡牌升级、遗物、多阶段首领与多人对战，结果固定牌库还没验证。修法：先做 30 张牌、一个敌人、一个胜负条件与 10 回合。

<!-- slice: acceptance -->
## 验收

**速查**　探针退出码 0；起手率、胜率、平均回合与非法出牌零次的断言全部通过。

- 运行 `node genre-cards-probe.mjs`，退出码必须为 0，最后一行输出 `CARDS probe PASS`。
- 起手模型：`drawEstimate({ deck: 30, usable: 6, hand: 5 })` 的 `probability` 必须在 0.7017 到 0.7018 之间，`withOneMore` 必须在 0.7638 到 0.7639 之间；探针用 `Math.abs(probability - 0.7017) < 0.0001` 与单调性断言覆盖。另运行 `node examples/reference/simulation/draw.mjs`，退出码为 0，并输出逐项 `ok`。
- N 局模拟：2000 局（种子 1 到 2000）必须输出 `hitRate: 0.7085`、`winRate: 0.5965`、`avgTurns: 9.8125`、`avgPlays: 12.533`；模拟起手率与理论概率的绝对差小于 0.04，胜率必须严格在 0 与 1 之间。
- 非法出牌零次：每张打出的牌必须来自固定牌库、由当前手牌取出、费用不超过剩余能量；任一条件不满足时断言必须抛出。每局至少打出 1 张牌、回合数不超过 10。
- 同种子可复现：`playGame(11)` 连续两次深度相等；浏览器原型固定种子刷新两次，起手手牌、回合抽牌与最终胜负必须一致。
- 状态与结束：每局在 10 回合内结束，胜利条件为伤害至少 26；牌库/手牌/费用/弃牌在界面可见，非法拖拽有明确反馈且不改变状态。
- 概率解释留档：记录本次统计的 N、可用牌定义、是否换牌、是否固定起手与模拟种子；若后续加入换牌或组合技，必须更换对应的概率口径，不能继续套用单张超几何结果。
- 试玩侧验收：同一起手分别比较「保留手牌」与「立刻打出」两种选择，记录后续回合与胜负；玩家应能说出失败来自牌序、费用还是选择（`design/24_cards#acceptance`）。
- 可读性 + 反馈可见：按 [UI 视觉系统](../visual-craft/ui-visual-system.md) 与 [视觉评分卡](../visual-craft/visual-scorecard.md) 检查；关键数值与操作反馈在深浅背景上可读，操作后 100ms 内可见回应，不达标列为未通过项。

<!-- slice: sources -->
## 来源

**速查**　超几何分布与费用曲线看外部资料，卡牌口径见仓库卡牌章与跨品类机制。

- [Penn State STAT 414 · Hypergeometric Distribution](https://online.stat.psu.edu/stat414/Lesson07)
- [Ian Schreiber · Transitive Mechanics and Cost Curves](https://gamebalanceconcepts.wordpress.com/2010/07/21/level-3-transitive-mechanics-and-cost-curves/)
- [Hunicke 等 · MDA: A Formal Approach to Game Design and Game Research](https://www.cs.northwestern.edu/~hunicke/pubs/MDA.pdf)
- 内部设计切片：`design/24_cards#overview`、`design/24_cards#tuning`、`design/24_cards#resources`、`design/24_cards#encounters`、`design/24_cards#pitfalls`、`design/24_cards#acceptance`、`design/27_patterns#joint-draw`、`design/27_patterns#fixed-hand`、`design/27_patterns#redraw`、`design/27_patterns#trigger-loop`、`design/15_balance#variance`
- 仓库可运行样例：`examples/reference/simulation/draw.mjs`；公式实现：`src/simulation/models.mjs`
- 本页探针为本仓库编写并本地实测；外部链接提供方法背景，数值需在目标项目验证。
