# RPG 角色扮演原型：一场遭遇战、一次成长选择与剧情分支

**主题**　genres
**领域**　gameplay balance combat
**关键词**　rpg RPG 角色扮演 角色扮演游戏 role-playing 队伍 party 剧情 叙事 角色 技能树 skill-tree 回合制 战斗 成长 遭遇战 分支

> 用一场遭遇战和一次成长选择验证 RPG 的核心循环：战斗结果能否进入成长，成长能否改变下一战，剧情分支在队友缺席时是否仍可推进。

<!-- slice: when -->
## 何时读我

**速查**　做 RPG 早期 HTML 原型、验证战斗成长循环或剧情条件分支时读我。

- 你正在做角色扮演、队伍作战或剧情推进的早期 HTML 原型，目标是先跑通「一场遭遇战 + 一次成长选择」，而不是先做完整个游戏。
- 核心循环是：选择行动 → 结算伤害与资源 → 分出胜/负 → 获得经验或技能点 → 做出一次成长选择 → 进入下一场遭遇或剧情节点。若这些环节有任何一环没有状态变化，原型就还不算可玩。
- 你要回答的关键数值问题包括：几次命中击杀敌人、敌方出手几次、升级是否跨过命中次数断点、技能树点数是否够到目标节点、缺少某名队友时条件分支是否仍有出口。可配合 TTK 与线性成长试算（`design/17_combat#ttk`、`design/15_balance#breakpoint`）核对。
- 剧情线只用条件分支验证：同一任务至少有两条独立线索来源，NPC 缺席、拒绝入队或阵营变更后仍存在可完成的路径，而不必先做完整对话树。
- **常见问法**　RPG 原型最小可玩切片怎么验证成长和剧情？

**不适用**：纯文字视觉小说或没有战斗/成长的原型，直接验证阅读体验即可；需要瞄准、闪避、物理碰撞的动作 RPG，应先补输入与固定步长验证，再回来套用本页的遭遇与成长口径；多人联机、大地图与长剧情管线超出最小切片范围。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　先备齐角色、敌人、成长节点与剧情条件；固定随机源，只做一个遭遇切片。

- 队伍：1 至 3 名可行动角色，每人记录生命、伤害或技能、冷却/资源与行动顺序；先明确谁先手、敌人攻击谁、队员倒下后还能做什么（`design/20_rpg#encounters`）。
- 敌人：生命、每次伤害、攻击目标与至少一个可预告的重击或蓄力动作；没有预告时先补，否则「缺打断」无法验证。
- 成长：技能树节点写成数据，至少包含 id、花费、前置列表与战斗效果；准备初始已解锁节点和本次可用点数。效果要能回代到战斗结算，而不能只改面板文字（`design/27_patterns#skill-tree`、`design/20_rpg#tuning`）。
- 剧情：把任务条件写成地点、线索、阵营关系与人物状态；给出至少两条相互独立的线索来源，并约定所有来源都失效时如何提示（`design/20_rpg#pitfalls`）。
- 测量输入：战斗日志逐轮记录双方生命、伤害、命中数/回合数与胜者；记录成长选择、分支走向与玩家实际点击或游戏时长。随机事件用固定种子或固定序列，便于回放。
- 数值来源集中在一个配置对象中，别把伤害或生命写死在按钮事件里；HTML 界面只要按钮、数值条、日志与结果页即可。
- 范围约束：只做一场可打完的遭遇、一次成长选择与一个条件分支；不做完整背包、装备词缀、大地图、配音、多结局管线与存档系统。范围越清楚，越能判断是规则不成立还是内容没做。

<!-- slice: steps -->
## 步骤

**速查**　先跑纯函数战斗、成长与分支规则，再接最小界面，用同一敌人比较成长前后。

1. 写出核心循环和结束条件：战斗必须在有限回合内分出胜负，胜者获得成长点，败者显示失败原因；胜负两态都要进入结果页。没有结果页就先不要做动画。
2. 把数值放进一个配置对象，先用 `ceil(敌人生命 / 单次伤害)` 算命中次数，再跑回合结算。以 90 点生命的敌人为例，单次伤害从 28 升到 29 仍是 4 次命中，升到 30 才变成 3 次；升级若没有跨过发数、承伤或行动次数断点，就要给这一级安排新的战术用途（`design/20_rpg#tuning`、`design/17_combat#ttk`）。
3. 实现技能树：每个节点有花费与前置列表；从已拥有节点沿前置链计算解锁成本，再列出预算内的候选节点。不要按对象遍历顺序贪心加点，否则先拿防御节点可能无意中挤掉后续终极节点（`design/27_patterns#skill-tree`）。
4. 实现队伍与敌人行动：按同时可行动的人数和敌人出手顺序列出两轮行动表；分别测试缺治疗、缺打断、先手与后手四组，给重击同时准备打断和防御两条应对路线（`design/20_rpg#encounters`）。
5. 实现剧情条件分支：每条线索写成独立来源，任务日志与可访问地点同步；分别测试先拿物品、提前交任务、拒绝招募、阵营变更与读档五种情况（`design/20_rpg#pitfalls`）。
6. 接入最小界面：显示双方生命、可选行动、日志、结果与成长选择。玩家在确认成长前应能看到效果预览；首次构筑允许低成本试错，减少因误解而非探索产生的读档（`design/20_rpg#acceptance`）。
7. 让同一名玩家用相同初始状态跑两遍：一次选伤害成长，一次选防御成长，随后问「下一战你会怎么打」。若成长不改变下一战的行动、队伍职责或风险判断，回到数值与机制，不要先加内容。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行自包含探针：一场战斗、一次成长与一条线索分支，断言命中数、回合数与可达节点。

下面是不依赖第三方包的 Node 探针，只用内置 `assert`。它把「一场遭遇战 + 一次成长选择」写成纯函数：英雄 60 生命、28 伤害、先手；敌人 90 生命、每次反击 12 伤害。随后给同一场战斗分别施加伤害成长（升到 30）与防御成长（受到伤害降到 8），并核对技能树解锁预算与线索分支的回退路径。在仓库根目录把代码保存为 `genre-rpg-probe.mjs`（读者新建的探针，不是仓库自带文件），然后运行 `node genre-rpg-probe.mjs`。

```js
import assert from 'node:assert/strict';

// 一场遭遇战：英雄与敌人轮流行动，英雄先手。返回命中次数、轮数与剩余生命。
function fight({ heroHp = 60, damage = 28, incoming = 12, enemyHp = 90 }) {
  let hp = heroHp, enemy = enemyHp, rounds = 0;
  while (hp > 0 && enemy > 0) {
    rounds += 1;
    enemy -= damage;
    if (enemy <= 0) break;
    hp -= incoming;
  }
  return { win: hp > 0 && enemy <= 0, hits: Math.ceil(enemyHp / damage), rounds, hpLeft: Math.max(0, hp) };
}

// 技能树：列出在已解锁节点和有限点数下可达的节点。
const tree = {
  slash: { cost: 0, pre: [] },
  power: { cost: 1, pre: ['slash'] },
  guard: { cost: 1, pre: ['slash'] },
  finisher: { cost: 2, pre: ['power'] },
};
function unlockCost(id, owned) {
  if (owned.includes(id)) return 0;
  const node = tree[id];
  assert.ok(node, '未知技能节点 ' + id);
  return node.cost + node.pre.reduce((sum, p) => sum + unlockCost(p, owned), 0);
}
function options(owned, budget) {
  return Object.keys(tree)
    .filter((id) => !owned.includes(id) && unlockCost(id, owned) <= budget)
    .sort();
}

// 线索条件分支：证人缺席时仍可由登记簿推进。
function clueRoute(q) {
  if (q.witness) return 'witness';
  if (q.ledger) return 'ledger';
  if (q.faction === 'city') return 'captain';
  return null;
}

const base = { heroHp: 60, damage: 28, incoming: 12 };
console.log('base', fight(base));
const grow = fight({ ...base, damage: 30 });
const guard = fight({ ...base, incoming: 8 });
console.log('power', grow);
console.log('guard', guard);

assert.equal(Math.ceil(90 / 28), 4);
assert.equal(Math.ceil(90 / 29), 4, '加 1 点攻击不跨过击杀发数断点');
assert.equal(Math.ceil(90 / 30), 3, '加到 30 才让命中次数从 4 降到 3');
assert.deepEqual(fight(base), { win: true, hits: 4, rounds: 4, hpLeft: 24 });
assert.equal(grow.rounds, 3);
assert.equal(guard.rounds, 4);
assert.equal(grow.hpLeft, 36);
assert.notEqual(grow.rounds, guard.rounds);

assert.deepEqual(options(['slash'], 1), ['guard', 'power']);
assert.deepEqual(options(['slash'], 2), ['guard', 'power']);
assert.ok(!options(['slash'], 2).includes('finisher'), 'finisher 需要先修 power，合计 3 点，超出 2 点预算');
assert.deepEqual(options(['slash', 'power'], 2), ['finisher', 'guard']);

assert.equal(clueRoute({ witness: true, ledger: false, faction: 'city' }), 'witness');
assert.equal(clueRoute({ witness: false, ledger: true, faction: 'city' }), 'ledger');
assert.equal(clueRoute({ witness: false, ledger: false, faction: 'city' }), 'captain');
assert.equal(clueRoute({ witness: false, ledger: false, faction: 'none' }), null);
console.log('RPG probe PASS');
```

预期退出码为 0，输出包含 `base { win: true, hits: 4, rounds: 4, hpLeft: 24 }`、`power { win: true, hits: 3, rounds: 3, hpLeft: 36 }`、`guard { win: true, hits: 4, rounds: 4, hpLeft: 36 }` 与 `RPG probe PASS`。伤害成长让战斗从 4 轮缩到 3 轮，防御成长保持 4 轮但把剩余生命从 24 提到 36；两条路线结果不同，才值得让玩家选择。如果只想核对底层公式，仓库里已有可运行样例：`node examples/reference/simulation/ttk.mjs`（含换弹与目标窗口）与 `node examples/reference/simulation/growth.mjs`（线性成长首次跨档）。

<!-- slice: failures -->
## 常见失败

**速查**　先查只做界面、数值不跨断点、贪心解锁技能与唯一线索造成的软锁。

- **范围膨胀**：原型先做大地图、背包、配音与多结局，结果没有一场能打完的遭遇。修法：把范围锁在「一场遭遇 + 一次成长选择 + 一条条件分支」，其余写进待办。
- **只做 UI 不做循环**：按钮和血条都有，点击却不结算伤害、不推进行动、不出现结果。修法：先让纯函数探针通过，再让界面只负责显示与派发动作。
- **没有胜负或推进条件**：敌人生命归零后仍在行动，或玩家输了也没有失败页。修法：每轮结算后检查双方生命，明确胜、负、超时三态。
- **数值不可测**：伤害、生命散落在界面代码里，没有日志、没有随机种子。修法：集中配置，日志输出命中数、回合数与剩余生命，并固定随机源。
- **成长无感**：每次升级只加 1 点，命中次数不变（90 生命下 28 与 29 都是 4 发）。修法：让关键等级跨过断点，或提供改变行动顺序的主动技能（`design/20_rpg#tuning`）。
- **技能树贪心解锁**：按遍历顺序随便加点，先拿 `guard` 就再也够不到 `finisher`，玩家却以为预算足够。修法：按前置路径累计解锁成本，并把选择集合与预算分别断言；本页探针已覆盖该行为。
- **剧情软锁**：主线唯一线索挂在可离队或可死亡的 NPC 身上。修法：准备至少两条独立线索来源，任务日志和可访问地点同步更新（`design/20_rpg#pitfalls`）。
- **队伍缺位即必败**：没有治疗或打断就没有任何解法。修法：给重击至少两条应对路线，并分别测试缺治疗、缺打断、先手与后手（`design/20_rpg#encounters`）。
- **过早的长期承诺**：第一次加点就无法重置，玩家只能读档试错。修法：预览后果，首次构筑允许低成本洗点，把承诺留给真正重要的剧情选择（`design/20_rpg#acceptance`）。

<!-- slice: acceptance -->
## 验收

**速查**　运行探针退出码 0，并核对命中数、回合数、技能树可达集合与分支返回值。

- 运行 `node genre-rpg-probe.mjs`，退出码必须为 0，最后一行输出 `RPG probe PASS`。
- 命中断点必须成立：90 点生命对 28 伤害为 4 发，对 29 仍为 4 发，对 30 才为 3 发；探针用 `Math.ceil` 逐项断言。
- 战斗结果必须成立：基准为胜、4 轮、剩余 24 生命；伤害成长为胜、3 轮、剩余 36 生命；防御成长为胜、4 轮、剩余 36 生命。三组的 `win` 都必须为 `true`。
- 技能树必须成立：只拥有 `slash` 时，1 点或 2 点预算的可选集合都是 `guard` 与 `power`，不含 `finisher`；拥有 `slash` 与 `power` 且预算为 2 时，可选 `finisher` 与 `guard`。断言集合相等，不依赖遍历顺序。
- 剧情分支必须成立：证人在场返回 `witness`；证人缺席但登记簿在返回 `ledger`；两者皆无但阵营为 `city` 返回 `captain`；全部失效返回 `null`，界面必须把这个 `null` 显示成「暂时无路可走」，不能静默卡住。
- 浏览器原型验收：相同初始状态和固定随机源下，连续两次得到同一场战斗结果；胜负页、成长页与线索提示都可见；至少 5 名试玩者各跑两次，第二次能说出要改选的成长或打法。若无人改变下一战行动，回到数值或机制调整。
- 相关公式样例可加跑：`node examples/reference/simulation/ttk.mjs` 与 `node examples/reference/simulation/growth.mjs`，退出码均应为 0；它们与页面探针共享同一套计算口径。
- 可读性 + 反馈可见：按 [UI 视觉系统](../visual-craft/ui-visual-system.md) 与 [视觉评分卡](../visual-craft/visual-scorecard.md) 检查；关键数值与操作反馈在深浅背景上可读，操作后 100ms 内可见回应，不达标列为未通过项。

<!-- slice: sources -->
## 来源

**速查**　战斗与成长背景看外部资料，具体数值口径以仓库设计切片为准。

- [Hunicke 等 · MDA: A Formal Approach to Game Design and Game Research](https://www.cs.northwestern.edu/~hunicke/pubs/MDA.pdf)
- [D&D Basic Rules · Building Combat Encounters](https://www.dndbeyond.com/sources/dnd/basic-rules-2014/building-combat-encounters)
- [The Level Design Book · Blockout](https://book.leveldesignbook.com/process/blockout)
- 内部设计切片：`design/20_rpg#overview`、`design/20_rpg#tuning`、`design/20_rpg#resources`、`design/20_rpg#encounters`、`design/20_rpg#pitfalls`、`design/20_rpg#acceptance`、`design/27_patterns#skill-tree`、`design/17_combat#ttk`、`design/15_balance#breakpoint`、`design/14_gameplay#choice`
- 仓库可运行样例：`examples/reference/simulation/ttk.mjs`、`examples/reference/simulation/growth.mjs`
- 本页探针为本仓库编写并本地实测；外部链接只提供设计背景，具体数值需在目标项目验证。
