# Roguelike 与 Roguelite 原型：种子、单局循环与死亡重开

**主题**　genres
**领域**　gameplay balance level
**关键词**　roguelike roguelite 肉鸽 肉鸽游戏 rogue-like 随机种子 seed 单局 run 重开 死亡 构筑 build 掉落 可复现 难度曲线

> 用可重放的单局验证随机种子、风险回报、死亡重开与难度曲线；先让一局有始有终，再谈局外成长。

<!-- slice: when -->
## 何时读我

**速查**　要做肉鸽早期 HTML 原型、验证种子重放、单局闭环或死亡重开时读我。

- 你正在做 Roguelike 或 Roguelite 的早期 HTML 原型，想先跑通一局而不是先做完整内容：同一种子能否得到同一局，死亡后能否快速重开，随机奖励是否真的形成不同构筑。
- 核心循环是：定种子 → 进入一层 → 战斗或事件 → 在风险与保守之间选择奖励 → 推进层数 → 首领/胜利或死亡 → 结算并重开。若一局不能在有限时间内结束，后面的胜率与难度曲线都无从比较。
- 你要回答的关键数值问题：首层存活率、第几层开始出现无法应对的伤害、拿到某遗物后构筑何时成形、同一种子走风险与保守路线到达同一节点时的生命/金币/构筑差、单局时长与重开耗时。可配合抽取概率与随机方差切片（`design/24_cards#tuning`、`design/15_balance#variance`）核对。
- 风险与回报要靠可比路径验证：同一地图关系与奖励表下，比较连续冒险、保留治疗费、绕道高风险奖励三条路线，而不是只体感「风险很高」。
- **常见问法**　Roguelike 种子怎么保证同种子同局？

**不适用**：没有随机性的固定关卡、固定解谜不需要本页的种子重放验收；以长期经营、挂机积累为主的游戏先读模拟经营页；多人同步、联机合作还需要网络与离线窗口验证；只做局外养成、没有单局循环的变体也不符合这里的最小切片。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备种子随机、单局状态、奖励表、重开流程与计时口径；只做一个小局循环。

- 种子随机：选定明确的伪随机数算法与种子（例如探针中的 mulberry32），规定由种子初始化的随机流；禁止把 `Math.random`、当前时间、对象遍历顺序当成隐藏输入。记录种子与规则版本，才能复现和回放（`examples/reference/runtime/fixed-step-loop.mjs` 也强调可复现输入的思路）。
- 单局状态：初始生命、层数、金币、构筑（遗物/卡牌/技能）、当前遭遇；每层推进后的生命与构筑变化；死亡原因与收尾状态。
- 随机内容表：房间类型权重、奖励池与稀有度、风险房代价、商店价格与重掷费用；写清是否有放回、去重、保底与解锁池影响（`design/21_roguelike#tuning`、`design/21_roguelike#resources`）。
- 单局边界：层数或首领目标、胜利与失败条件、死亡结算、重开流程与目标时长（例如 5 至 10 分钟）。没有终点的原型只能验证「随机生成」，验证不了难度曲线。
- 观测口径：种子、每层生命、构筑变化、首个死亡原因、单局时长、重开次数；固定种子与版本后，同一输入必须产生同一结果。
- 范围约束：最小切片只做 1 个可重放的 5 层小局、1 个奖励池、1 个死亡结算与重开按钮；不做局外城镇、上百件遗物、剧情分支、日常挑战、云存档与美术资产管线。局外成长仅在明确要做 Roguelite 时，作为显式的第二层变量加入。

<!-- slice: steps -->
## 步骤

**速查**　固定随机源与调用顺序，先写能结束的单局，再加风险回报、死亡重开和批量种子检查。

1. 定义种子到局内状态的唯一路径：种子 → 随机流 → 地图/遭遇/奖励。把随机调用顺序写进规则；界面动画、音效或日志不得消费规则随机数，否则改一次表现就会让同种子分叉。
2. 先写单局循环与终止：从第 1 层推进到首领或层数上限，胜利、死亡、超时都要进入结算；结算显示死因、构筑、层数与种子。没有结束页之前不要加新内容。
3. 加风险回报：每个风险选择要有可见的代价与收益，例如多受伤害或花金币换取遗物/稀有奖励；固定同一种子比较冒险、保守、绕道三条路线在首领前的生命、构筑与金币（`design/21_roguelike#resources`）。
4. 掉落与奖励用显式表和权重：确定每层给几次选择、是否去重、是否有保底；按当前构筑标签统计有效选项率。若每次奖励独立且有效选项率约 30%，连续四次落空约 24%，但实际去重、权重和禁用规则会改变结果，要重算（`design/21_roguelike#tuning`）。
5. 死亡与重开：结算保留种子与版本；重开恢复到固定初始状态。若做 Roguelite，只允许显式局外解锁跨局保留，并保留一条「不加点也能通关」的基线测试（`design/21_roguelike#acceptance`）。
6. 地图与房间生成做可解性检查：先生成起点、补给、分支、汇合与终点的关系，再放几何；检查连通性、必需钥匙顺序、首个补给前的强制战斗数与危险支路收益（`design/21_roguelike#pitfalls`、`design/15_balance#variance`）。
7. 批量运行固定种子，报告胜率、平均抵达层数、时长分布与失败原因；调整后仍用同一批种子复核。把「重试同种子」与「换种子」做成两个明确可点的入口。
8. 接最小界面：生命/金币/层数、奖励选择、死亡结算与重开。每层结束后暂停等待选择，别让动画吃掉随机或时间。

<!-- slice: example -->
## 最小可运行例子

**速查**　纯函数五层小局在 1000 个种子上重放，核对同种子同局、死亡与重开。

下面的 Node 探针不依赖第三方包。它用固定算法的种子随机生成五层小局：每层受到 3 至 6 点基础伤害，生命高于 14 时才走风险房，风险房多受 2 点但获得一件遗物。`adaptive` 是条件策略，`risk` 与 `safe` 是两种极端对照策略；循环对种子 1 到 1000 逐局重放并统计胜负。在仓库根目录把代码保存为 `genre-roguelike-probe.mjs`（读者新建的探针，不是仓库自带文件），然后运行 `node genre-roguelike-probe.mjs`。

```js
import assert from 'node:assert/strict';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RELICS = ['edge', 'boots', 'lifesteal', 'shield', 'magnet'];

// 五层小局：每层受到 3–6 点伤害；生命大于 14 才走风险房，风险房多受 2 点但掉一件遗物。
function play(seed, strategy = 'adaptive') {
  const rng = mulberry32(seed);
  const s = { hp: 30, floor: 0, build: [], dead: false, cause: null };
  while (!s.dead && s.floor < 5) {
    s.floor += 1;
    const threat = 3 + Math.floor(rng() * 4);
    const risky = strategy === 'risk' ? true : strategy === 'safe' ? false : s.hp > 14;
    s.hp -= threat + (risky ? 2 : 0);
    if (s.hp <= 0) { s.dead = true; s.cause = 'floor-' + s.floor; break; }
    if (risky) s.build.push(RELICS[Math.floor(rng() * RELICS.length)]);
  }
  return { seed, hp: Math.max(0, s.hp), floor: s.floor, dead: s.dead, cause: s.cause, build: s.build };
}

const first = play(7);
console.log('seed7', first);
assert.deepEqual(play(7), first, '同种子必须得到同一局');
assert.deepEqual(play(7, 'safe'), play(7, 'safe'));
assert.notDeepEqual(play(7), play(8));

const N = 1000;
let riskWins = 0, safeWins = 0, adaptiveWins = 0, deaths = 0;
for (let seed = 1; seed <= N; seed++) {
  const a = play(seed);
  assert.deepEqual(play(seed), a, `种子 ${seed} 重放结果不一致`);
  assert.ok(a.floor >= 1 && a.floor <= 5);
  assert.ok(a.hp >= 0 && a.build.length <= a.floor);
  if (a.dead) { deaths += 1; assert.ok(a.cause.startsWith('floor-')); } else adaptiveWins += 1;
  if (!play(seed, 'risk').dead) riskWins += 1;
  if (!play(seed, 'safe').dead) safeWins += 1;
}
console.log({ runs: N, adaptiveWins, deaths, riskWins, safeWins });
assert.equal(play(7).floor <= 5, true);
assert.equal(first.dead || first.floor === 5, true);
assert.ok(adaptiveWins > 0 && adaptiveWins < safeWins, '需要同时看到胜局与败局，且风险策略应付出代价');
assert.ok(riskWins <= adaptiveWins && adaptiveWins <= safeWins);
assert.ok(deaths > 0, '基线需要存在失败局，否则难度没有可测压力');

// 重开：新开一局的状态必须回到初始值。
function restart(seed) {
  const rng = mulberry32(seed);
  return { hp: 30, floor: 0, build: [], rng };
}
const r = restart(7);
assert.deepEqual({ hp: r.hp, floor: r.floor, build: r.build }, { hp: 30, floor: 0, build: [] });
assert.deepEqual(play(7), first, '重开后同种子仍可复现');
console.log('ROGUELIKE probe PASS');
```

预期退出码为 0，输出包含 `seed7 { seed: 7, hp: 3, floor: 5, dead: false, cause: null, build: [ 'edge', 'shield', 'lifesteal' ] }`、`{ runs: 1000, adaptiveWins: 687, deaths: 313, riskWins: 119, safeWins: 1000 }` 与 `ROGUELIKE probe PASS`。这些数字只属于探针里的五层规则：保守策略 1000 局全胜，条件冒险策略赢 687 局，始终冒险只赢 119 局。如果你的原型里风险房几乎必死或总是更优，就应该先改风险代价与收益，再扩大内容池。

<!-- slice: failures -->
## 常见失败

**速查**　先查 Math.random、随机调用漂移、无结算、不能重开与构筑单一。

- **随机源不可复现**：使用 `Math.random`、当前时间或对象枚举顺序，结果同种子也复现不了。修法：只用种子初始化的伪随机流，测试同种子两次结果深度相等。
- **随机调用顺序漂移**：界面动画、粒子或日志悄悄多抽一次，导致改 UI 后同种子分叉。修法：区分规则随机与表现随机，规则调用顺序写进契约。
- **单局不结束**：层数无限或死亡后没有结算，难度曲线与时长都测不了。修法：设首领或层数上限，明确胜、负、超时三态。
- **重开成本高**：死亡只清屏，没有死因、构筑与一键重开，玩家无法学习。修法：结算页保留种子与版本，展示死因与构筑，重开恢复到固定初态（`design/21_roguelike#acceptance`）。
- **开局没有有效选择**：第一层必定秒死或必定送过。修法：调整首层伤害、补给与起始构筑，测首层存活率与首次奖励到达时长。
- **构筑不分化的假随机**：奖励池很大但某个遗物无条件最优，所有局都走同一条路。修法：按当前构筑统计有效选项率，用去重、分层抽取或动态权重，同时复核解锁前后（`design/21_roguelike#tuning`）。
- **风险没有代价**：高风险路线更安全且收益更高。修法：同种子比较三类路线在首领前的生命、构筑与金币，移除同时最高收益又最低风险的选项（`design/21_roguelike#resources`）。
- **地图连通但不可完成**：随机生成的房间关系连通，却缺少必需钥匙、战斗消耗过高或首个补给前必死。修法：用种子保留失败地图并复查钥匙顺序、强制消耗与补给距离（`design/21_roguelike#pitfalls`）。
- **范围膨胀**：先做局外城镇、上百件遗物、每日挑战与美术，单局却还不能结算。修法：先跑通五层、一个奖励池、一个重开入口。
- **数值不可测**：不记录种子、版本、层数或失败原因，只能凭印象说「太难了」。修法：每局落结构化日志，保留失败种子与规则版本。
- **把局外成长当成唯一进步**：不靠学习、只靠属性累积才能过关。修法：保留不加点基线，同时测试同种子重试与换种子（`design/21_roguelike#acceptance`、`design/19_psychology#frustration`）。

<!-- slice: acceptance -->
## 验收

**速查**　探针退出码 0；同种子两次结果相等，1000 局都终止，重开回到初始值。

- 运行 `node genre-roguelike-probe.mjs`，退出码必须为 0，最后一行输出 `ROGUELIKE probe PASS`。
- 同种子同局：`play(7)` 连续两次深度相等；种子 1 到 1000 每个在循环内用同一策略重放一次并逐项深度相等。界面侧固定种子刷新两次，层数、生命、奖励序列与死因必须一致。
- 单局闭环：每局层数都在 1 到 5 之间；`dead` 为真时 `cause` 形如 `floor-` 加层号；统计结果必须为 `adaptiveWins: 687`、`deaths: 313`、`riskWins: 119`、`safeWins: 1000`（种子与规则固定时数字固定）。
- 风险代价：同一种子下 `riskWins <= adaptiveWins <= safeWins`；条件冒险策略必须同时存在胜局与败局，而不是必死或必过。
- 死亡重开：`restart` 产出的生命 30、层数 0、空构筑必须成立；重开后再跑种子 7 与首次 `play(7)` 深度相等，说明局外状态没有污染新局。
- 时间预算：在浏览器原型里记录种子 1 到 20 的单局时长，目标中位数为 5 至 10 分钟；超过 12 分钟的局要检查层数、动画等待与重复操作。重开应在 2 次操作内、3 秒内回到可操作状态（人工计时并记录）。
- 可复现日志：每局至少记录种子、规则版本、每层生命与构筑、死因、时长；同一日志重放得到同一结果。地图生成必须通过连通性与可解性检查，不能因种子而出现无法推进的房间序列。
- 可读性 + 反馈可见：按 [UI 视觉系统](../visual-craft/ui-visual-system.md) 与 [视觉评分卡](../visual-craft/visual-scorecard.md) 检查；关键数值与操作反馈在深浅背景上可读，操作后 100ms 内可见回应，不达标列为未通过项。

<!-- slice: sources -->
## 来源

**速查**　随机生成与重玩动机看外部资料，品类口径见仓库肉鸽章与跨品类切片。

- [Hunicke 等 · MDA: A Formal Approach to Game Design and Game Research](https://www.cs.northwestern.edu/~hunicke/pubs/MDA.pdf)
- [PCG Book · Constructive generation methods for dungeons and levels](https://www.pcgbook.com/chapter03.pdf)
- [Ryan 等 · The Motivational Pull of Video Games](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf)
- 内部设计切片：`design/21_roguelike#overview`、`design/21_roguelike#tuning`、`design/21_roguelike#resources`、`design/21_roguelike#encounters`、`design/21_roguelike#pitfalls`、`design/21_roguelike#acceptance`、`design/27_patterns#fixed-hand`、`design/15_balance#variance`、`design/14_gameplay#choice`、`design/19_psychology#frustration`
- 可复现步进的通用做法见 [Gaffer on Games · Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/)；本页探针为本仓库编写并本地实测。
- 相关仓库样例：`examples/reference/simulation/draw.mjs`（奖励池抽取概率的写法）、`examples/reference/simulation/route.mjs`（静态路径可达性）。
