# 塔防原型：一条路线、一座塔与一波敌人

**主题**　genres
**领域**　gameplay balance combat
**关键词**　tower-defense 塔防 塔防游戏 tower defense 路线 射程 覆盖 波次 布防 炮塔 放置 升级 漏怪 DPS

> 用一条路线、一座塔和一波敌人验证覆盖窗口、首击延迟、漏怪与首波经济；先证明放置能多打一发，再扩展塔种与波次。

<!-- slice: when -->
## 何时读我

**速查**　要做塔防早期 HTML 原型，验证路线覆盖、漏怪、放置升级或波次经济时读我。

- 你正在做塔防或波次防守的早期 HTML 原型，目标是最小切片「1 条路线 + 1 座塔 + 1 波敌人」，而不是先做几十种塔、双路线与首领。先确认放置位置、射程与升级是否真的改变命中次数和漏怪。
- 核心循环是：预览波次 → 用金币建塔/升级 → 敌人沿路线行进 → 进入射程覆盖窗 → 按首击延迟与攻击间隔造成伤害 → 敌人死亡或离开 → 统计漏怪/通关 → 波末结算金币。每一步都要推进状态。
- 你要回答的关键数值问题：一个敌人经过某段射程能被打中几次、首击延迟和攻击间隔如何改变命中数、覆盖边界差 1 毫秒会不会多一发、放这座塔能少漏几只、升级伤害或扩大覆盖后能否多杀一只、首波之后的可用金币够不够买下一波反制。可配合 `design/25_tower-defense#tuning` 的覆盖公式。
- 漏怪必须能归因：是总伤害不足（DPS 不够）、首击太慢、覆盖窗口太短，还是塔在打低威胁目标。只看到总伤害榜不能验收。
- **常见问法**　塔防路线覆盖和漏怪怎么验收？

**不适用**：没有固定路线与波次的即时战斗、动作射击不适用本页的覆盖模型；纯建造经营若没有战斗压力，先读模拟经营页；多入口、可迷宫改路、飞行/转火与大量单位性能优化属于后续验证，先通过单路线单塔单波，再按 `design/25_tower-defense#pitfalls` 与 `design/25_tower-defense#encounters` 扩展。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备路线长度与移速、塔的首击延迟与间隔、敌人生命、波次与金币规则。

- 路线：入口、终点、折线路径或路径点、总长度与移速、塔位与阻挡规则；至少能计算出敌人进入和离开某段覆盖区的时刻。多入口与改路暂时不做。
- 塔：覆盖区间或射程圈、首击延迟（锁定 + 首发延迟 + 可选弹道时间）、攻击间隔、单发或持续伤害、目标选择规则、造价、升级效果与费用；首击延迟不能当成 0（`design/25_tower-defense#tuning`、`design/27_patterns#tracking`）。
- 敌人：生命、移速、数量、出怪间隔或波次、是否护甲；最小示例用 1 波 4 只相同敌人，每只依次进入覆盖区，互不同时在场，便于先核对单目标窗口。
- 经济：初始金币、建塔/升级费用、击杀奖励、波末保底收入、漏怪扣除的生命或计数、失败条件；下一波开始前要检查可用现金（`design/25_tower-defense#resources`）。
- 观测：路径长度与覆盖毫秒数、理论命中时刻与伤害、实际命中日志、击杀/漏怪数、剩余生命、每波结束金币、边界前/上/后的命中差；固定参数与随机源。
- 范围约束：只做 1 条固定路线、1 种塔（至少 1 个升级项）、1 波 4 只敌人、1 个生命/漏怪失败条件与 1 个回合上限；不做多入口、迷宫改路、飞行单位、多塔种、特殊技能与 50 波关卡。先让单座塔的数学成立。

<!-- slice: steps -->
## 步骤

**速查**　先算单个目标在覆盖窗内的命中次数，再接波次与金币；边界前后各差一毫秒复测。

1. 画出路线与每座塔的射界重叠段，量出每个敌人经过覆盖区的毫秒窗口；约定进入时刻计入、离开时刻不计。首击时刻是锁定、首发延迟与弹道时间的总和，不要只按面板 DPS 乘停留时间（`design/25_tower-defense#tuning`）。
2. 用 `coverageEstimate` 或公式计算：窗口不大于首击时刻时命中数为 0；否则命中数为 `ceil((窗口毫秒 − 首击毫秒) / 间隔毫秒)`。例如覆盖 2000 毫秒、首击 200 毫秒、间隔 600 毫秒时，命中发生在 200、800、1400，离开的 2000 不计，共 3 次；覆盖延长到 2001 毫秒才是 4 次（`design/25_tower-defense#tuning`）。实际原型用真实模拟步长，在边界前、边界、边界后各复测一次。
3. 设基准波：4 只 60 点生命的敌人依次经过，塔每次 25 伤害、首击 200 毫秒、间隔 600 毫秒。覆盖 1800 毫秒可命中 3 次共 75 伤害，刚好击杀；覆盖 1400 毫秒只能命中 2 次共 50 伤害，4 只全部漏掉。先验证单目标窗口，再引入多目标切换。
4. 首波经济：初始金币 100、建塔 80、波末奖励 20、击杀每只 5；零漏时波末金币为 100 − 80 + 20 + 4 × 5 = 60，全漏时为 40。逐波加入保底收入与实际击杀金，检查下一波开始前能否买得起必要反制（`design/25_tower-defense#resources`）。
5. 设失败与推进：敌人走完路线仍未死亡就记漏怪并扣生命或累计漏怪；漏怪超过上限或生命归零则失败；本波全部出完且没有失败则进入波末结算与下一波。敌人消失但未结算不算推进。
6. 只接最小界面：路线、塔位、射程/覆盖高亮、金币/生命/波次、开始波次、放置与升级按钮、命中日志（时刻与伤害）。建造预览必须显示放置后的路线仍然可从所有入口到达终点（`design/25_tower-defense#pitfalls`）。
7. 每次只改一个旋钮（覆盖窗口、首击、伤害、造价、奖励），记录命中次数、漏怪与金币；升级后如果命中次数没增加、击杀数没提高，就不要把「面板 DPS 提高」当成已经改善。再测试多目标、转火与减速（`design/25_tower-defense#encounters`、`design/27_patterns#tracking`）。
8. 把失败回放做进日志：首个漏怪走的路线、离开最后射界时的剩余生命、当时塔的目标与下次可攻击时刻；固定敌人队列重跑时，这些数字必须与日志一致（`design/25_tower-defense#acceptance`）。

<!-- slice: example -->
## 最小可运行例子

**速查**　导入仓库里的 coverageEstimate 核对 2000 与 2001 毫秒边界，再算一波漏怪和金币。

下面的 Node 探针从 `src/simulation/models.mjs` 导入真实的 `coverageEstimate`，先核对 2000、2001 与 1400 毫秒三个覆盖窗口的命中数，再用同一公式模拟 4 只敌人的一波：敌人依次进入覆盖区、互不同时在场，塔每次 25 伤害，依次测试 1800 毫秒覆盖、1400 毫秒覆盖与伤害升级到 35 的结果。波末金币按「开局金 − 建造费 + 波次奖励 + 击杀奖励」计算，未击杀的敌人计为漏怪。在仓库根目录把代码保存为 `genre-tower-defense-probe.mjs`（读者新建的探针，不是仓库自带文件），然后运行 `node genre-tower-defense-probe.mjs`。

```js
import assert from 'node:assert/strict';
import { coverageEstimate } from './src/simulation/models.mjs';

const tower = { firstHitMs: 200, intervalMs: 600 };
function windowEstimate(windowMs, damage) {
  return coverageEstimate({ windowMs, ...tower, damage });
}
// 四只敌人依次经过同一段射程，互不同时在场。波末收入 = 开局金 - 建造费 + 波次奖励 + 击杀奖励。
function simulateWave({
  count = 4, enemyHp = 60, windowMs = 1800, damage = 25,
  startingGold = 100, towerCost = 80, waveBonus = 20, killGold = 5,
}) {
  const est = windowEstimate(windowMs, damage);
  const hitsNeeded = Math.ceil(enemyHp / damage);
  const killed = est.hits >= hitsNeeded;
  const kills = killed ? count : 0;
  const leaks = count - kills;
  return {
    windowMs, hitsAvailable: est.hits, hitsNeeded, kills, leaks,
    gold: startingGold - towerCost + waveBonus + kills * killGold,
    log: est.hits,
  };
}

const edge = windowEstimate(2000, 25);
console.log('window 2000', edge);
assert.equal(edge.hits, 3, '在 200、800、1400 毫秒命中，2000 毫秒离开时刻不计');
assert.equal(edge.totalDamage, 75);
assert.equal(edge.extraMsForNextHit, 1, '延长 1 毫秒才轮到下一发');

const edgePlus = windowEstimate(2001, 25);
console.log('window 2001', edgePlus);
assert.equal(edgePlus.hits, 4);
assert.equal(edgePlus.totalDamage, 100);

const enough = simulateWave({});
console.log('wave 1800', enough);
assert.equal(enough.hitsAvailable, 3);
assert.equal(enough.hitsNeeded, 3);
assert.equal(enough.leaks, 0);
assert.equal(enough.gold, 60, '100 - 80 + 20 + 4 × 5');

const short = simulateWave({ windowMs: 1400 });
console.log('wave 1400', short);
assert.equal(short.hitsAvailable, 2);
assert.equal(short.leaks, 4);
assert.equal(short.gold, 40);

const upgraded = simulateWave({ windowMs: 1400, damage: 35 });
console.log('wave 1400 upgraded', upgraded);
assert.equal(upgraded.hitsNeeded, 2);
assert.equal(upgraded.leaks, 0, '升级伤害后两次命中即可击杀');
assert.equal(upgraded.gold, 60);
console.log('TOWER-DEFENSE probe PASS');
```

预期退出码为 0，输出包含 `window 2000` 的 `hits: 3`、`totalDamage: 75`、`extraMsForNextHit: 1`，`window 2001` 的 `hits: 4`、`totalDamage: 100`，`wave 1800` 的 `leaks: 0`、`gold: 60`，`wave 1400` 的 `leaks: 4`、`gold: 40`，`wave 1400 upgraded` 的 `leaks: 0`、`gold: 60`，最后是 `TOWER-DEFENSE probe PASS`。这个探针只验证单段覆盖与串行敌人；多敌人转火、首击被快速目标穿过、减速与弹道仍要在游戏循环里另测。仓库里还有 `node examples/reference/simulation/coverage.mjs` 专门核对覆盖窗口公式与边界，可作为公式侧补充。

<!-- slice: failures -->
## 常见失败

**速查**　先查忽略首击延迟、离开边界算错、只做拖塔、没有漏怪失败与多目标未验证。

- **覆盖时间算错**：按整秒、整帧或粗略距离估窗口，导致离开时刻多发一发或少算首发。修法：用毫秒窗口与明确边界，进入计入、离开不计，并在边界前/上/后各复测（`design/25_tower-defense#tuning`）。
- **忽略首击延迟与攻击间隔**：只看面板 DPS 乘停留时间，没扣掉锁定、首发飞行与攻击间隔。修法：用窗口命中次数或逐发事件时间线，首击延迟单独记录；移动快或转向慢的目标还要看炮塔跟踪（`design/27_patterns#tracking`）。
- **只做 UI 不做循环**：能拖塔、能点开始，但敌人不移动、不受伤、不扣生命。修法：先把路线、覆盖窗口、波次与金币写成纯函数，再让界面渲染并派发事件。
- **没有漏怪或失败条件**：敌人走到终点直接消失，塔永远胜利；或敌人无限出。修法：明确漏怪计数、生命或失败结算，并展示本波结果与下一波入口。
- **只测理想塔位**：把路径拉长 1 毫秒来「多打一发」当作实际可玩改动。修法：用游戏的实际模拟步长复测边界，并把转向、弹道、减速与多目标纳入（`design/25_tower-defense#acceptance`、`design/25_tower-defense#encounters`）。
- **把多目标当单目标**：用单目标覆盖公式直接推算整波伤害，忽略选敌、转火与过量伤害。修法：先单目标验收，再用日志记录每个目标的进入/离开/受击时刻；必要时改选敌优先级或分区布防。
- **建塔堵死路线或多入口无解**：一次建造让敌人无路可走，或某个入口永远进不了射程。修法：每次预览都检查所有开放入口到终点仍有通路，波中改路与拆建都测（`design/25_tower-defense#pitfalls`）。
- **经济无约束或首波必败**：金币无限使选址没有代价，或漏一只就破产使失败不可恢复。修法：分别测零漏、漏一只高价值敌人与一次错建拆除后的可用现金，必要时补恢复渠道（`design/25_tower-defense#resources`）。
- **只看总伤害榜**：漏怪后无法知道先漏谁、哪座塔在打谁、离开射界时还剩多少生命。修法：记录首个漏怪的路径、剩余生命与当时目标，允许按波重试并保留波前快照（`design/25_tower-defense#acceptance`）。
- **范围膨胀**：先做 20 种塔、双路线、空军、BOSS 与技能树，单路线单塔单波却无法稳定通过。修法：先把这一个小切片的命中、漏怪与金币全部锁定，再逐项扩展。

<!-- slice: acceptance -->
## 验收

**速查**　探针退出码 0；命中数、漏怪数、金币和边界差一毫秒的断言全部通过。

- 运行 `node genre-tower-defense-probe.mjs`，退出码必须为 0，最后一行输出 `TOWER-DEFENSE probe PASS`。
- 覆盖公式断言：`coverageEstimate({ windowMs: 2000, firstHitMs: 200, intervalMs: 600, damage: 25 })` 必须得到 `hits === 3`、`totalDamage === 75`、`extraMsForNextHit === 1`；窗口改为 2001 时必须得到 `hits === 4`、`totalDamage === 100`；窗口 1400 时必须得到 `hits === 2`。
- 波次断言：4 只 60 生命敌人、塔 25 伤害、首击 200 毫秒、间隔 600 毫秒时，覆盖 1800 毫秒必须 `leaks === 0`、`gold === 60`；覆盖 1400 毫秒必须 `leaks === 4`、`gold === 40`；伤害升到 35 后覆盖 1400 毫秒必须 `leaks === 0`、`gold === 60`。
- 运行 `node examples/reference/simulation/coverage.mjs`，退出码必须为 0，并输出多行 `ok`；该样例核对公式与边界，但不能代替真实步长下的游戏内复测。
- 浏览器原型：固定参数下完整跑一波，日志显示命中时刻 200、800、1400 毫秒，漏怪数、金币与剩余生命与预期一致；把覆盖延长 1 毫秒后命中数应多一发，延长更多但未跨下一发则不变。
- 重复运行同一波至少 3 次，漏怪数、金币、命中时刻与最终生命必须完全一致（固定参数与出怪顺序）。
- 失败路径可判定：至少存在 1 条明确失败路径（生命归零或漏怪达到上限）；失败时能看到首个漏怪的路径、离开最后射界时的生命与塔当时的目标。没有明确失败条件的原型不通过（`design/25_tower-defense#acceptance`）。
- 建造合法性：任何可点击的建造预览都不会堵死所有入口到终点的通路；若允许波中改路，必须在真实步长下测试是否会逼敌人无限折返。
- 可读性 + 反馈可见：按 [UI 视觉系统](../visual-craft/ui-visual-system.md) 与 [视觉评分卡](../visual-craft/visual-scorecard.md) 检查；关键数值与操作反馈在深浅背景上可读，操作后 100ms 内可见回应，不达标列为未通过项。

<!-- slice: sources -->
## 来源

**速查**　波次生成与成本曲线看外部资料，塔防口径见仓库塔防章和炮塔跟踪切片。

- [A NEAT Approach to Wave Generation in Tower Defense Games](https://www.open-access.bcu.ac.uk/13568/)
- [Ian Schreiber · Transitive Mechanics and Cost Curves](https://gamebalanceconcepts.wordpress.com/2010/07/21/level-3-transitive-mechanics-and-cost-curves/)
- [The Level Design Book · Blockout](https://book.leveldesignbook.com/process/blockout)
- 内部设计切片：`design/25_tower-defense#overview`、`design/25_tower-defense#tuning`、`design/25_tower-defense#resources`、`design/25_tower-defense#encounters`、`design/25_tower-defense#pitfalls`、`design/25_tower-defense#acceptance`、`design/27_patterns#tracking`、`design/17_combat#ttk`、`design/18_level#navigation`
- 仓库可运行样例：`examples/reference/simulation/coverage.mjs`
- 本页探针为本仓库编写并本地实测；外部链接提供方法背景，具体射程、伤害与波次数值需在目标项目验证。
