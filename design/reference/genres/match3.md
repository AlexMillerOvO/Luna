# 三消原型：8×8 棋盘、合法交换与连锁结算

**主题**　genres
**领域**　gameplay balance level
**关键词**　match3 三消 消除 三消游戏 match-3 棋盘 交换 连锁 下落 补充 死局 重排 初始盘

> 用 8×8 棋盘、一次交换和连锁落定验证三消核心循环，以及无初始三连、必有合法步、可重排与连锁终止这四个不变量。

<!-- slice: when -->
## 何时读我

**速查**　要做三消早期 HTML 原型，验证 8×8 棋盘、合法交换、连锁或死局重排时读我。

- 你正在做交换消除或三消的早期 HTML 原型，目标是最小切片「8×8 棋盘 + 一步交换 + 连锁结算」，而不是先做特殊棋子、冰块、步数道具与 100 个关卡。
- 核心循环是：生成无三连的初始盘 → 玩家交换相邻两格 → 有消除则结算，否则回滚 → 收集并清除命中集合、计分 → 下落与顶部补充 → 再次检查，直到稳定 → 检查目标/步数/是否有合法交换，无解则重排 → 等待下一次操作。
- 你要回答的关键数值问题：初始盘是否保证没有三连、每步之后是否至少有一个合法交换、无解时重排要几次才能得到合法盘、一次交换能触发几轮连锁、每轮清除多少格、交叉格是否只计一次、分数能否由日志逐项核对、连锁会不会永不终止。可配合 `design/26_match3#tuning` 与 `design/26_match3#pitfalls`。
- 「可复跑」是原型底线：同一种子、同一个交换序列必须得到同一个棋盘与同一个分数；否则无法判断是规则改了还是补位随机变了。
- **常见问法**　三消棋盘无初始三连和死局重排怎么测？

**不适用**：不交换棋子、以固定拼图或点击消除为主的益智游戏不需要本页的交换合法性检查；实时物理三消还要额外验证输入与碰撞；完整关卡目标、体力、步数道具与特殊棋子属于后续验证，先把 8×8 基础盘的不变量与连锁终止跑通。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备棋盘尺寸、颜色数、交换与消除规则、补位随机源、计分口径和不变量检查。

- 棋盘：尺寸（最小 8×8）、颜色或棋子类型数、种子或固定初盘、补充随机源。明确初始盘生成规则，保证没有初始三连（`design/26_match3#pitfalls`）。
- 交换与合法性：是否只能交换相邻格、是否必须形成至少一个三连才生效、非法交换是否回滚且不扣步/不消耗随机数（`design/26_match3#overview`）。
- 消除与计分：横竖连续三个及以上、同轮交叉格取集合并集、每格每轮只计一次；倍率是否随连锁轮次增加；最小切片不需要特殊棋子，若后续加入，爆炸/横扫的触发队列要单独验证（`design/26_match3#tuning`、`design/26_match3#encounters`）。
- 下落与补充：每一列向下压实、空位由顶部新棋子按固定顺序补充；补位后必须重新查找三连并继续，随机调用顺序影响复跑。
- 不变量：无初始三连；落定后无空洞、无残留三连；至少存在一个合法交换，否则触发重排；重排后仍无三连且有合法交换（最小切片没有锁定格与关卡目标，加入后要保留它们）；连锁在有限轮内终止（例如设上限 50 轮并断言）。
- 观测：种子、初盘、交换坐标、每轮清除格数、连锁轮数、分数、最终盘面、非法交换回滚、死局触发与重排后的盘面。没有这些日志就无法判断分数是否可核对（`design/26_match3#acceptance`）。
- 范围约束：只做 8×8、6 色、普通三连、相邻交换、下落补充、连锁、计分与无解重排；不做特殊棋子/炸弹/冰块、道具锤子与加步、体力、关卡目标与多关卡，也不先做复杂消除动画。

<!-- slice: steps -->
## 步骤

**速查**　先写无三连初始盘与匹配扫描，再写交换回滚、连锁落定、死局检测与重排。

1. 固定种子与颜色数，按行优先逐格生成：每格避开与左侧两个、上方两个相同的颜色，保证初始盘没有三连。生成后再枚举所有相邻交换，若没有合法交换就重排（`design/26_match3#pitfalls`）。
2. 写匹配扫描：分别检查每一行与每一列中长度至少为 3 的连续同色段，把命中的坐标放进集合；横竖交叉格自动去重，不要先清除再扫描，否则交叉格会被重复计分（`design/26_match3#tuning`）。
3. 写合法步检测：只尝试相邻交换，交换后存在匹配即合法并恢复原盘；该检测用于初始盘、每次落定后与死局判断。不要只在生成时检查一次。
4. 写交换：非相邻格直接报错；交换后若没有任何匹配，必须回滚棋盘且不扣步、不改分数、不消耗补位随机数；若形成匹配，则进入连锁结算（`design/26_match3#overview`）。
5. 写连锁结算循环：找出匹配 → 记录本轮清除格数并计分（例如每格 10 分乘本轮轮次）→ 清除 → 每列下落并补新棋子 → 再找匹配；每轮先计分再补位，直到没有匹配。设最大轮数并断言，防止事件闭环导致无限连锁（`design/26_match3#tuning`、`design/27_patterns#trigger-loop`）。
6. 落定后复查：盘面完整无空洞、无残留三连、至少一个合法交换；若没有合法交换，触发重排并保留锁定格与本局目标（最小版可先只保证无三连且有步）。重排要限制尝试次数，不能无限重抽（`design/26_match3#pitfalls`）。
7. 接最小界面：8×8 棋子、相邻两格点击/拖动、分数、连锁数、步数与目标提示；非法交换回弹且分数不变；无解时给出重排入口或自动重排提示。同一种子刷新页面应恢复同一盘。
8. 用固定种子与固定交换序列验收：每步后检查无三连、无空洞、有合法步（或已重排），分数等于逐轮清除数乘轮次之和；再用 20 个不同种子检查初始盘无三连且要么有合法步、要么重排后合法。

<!-- slice: example -->
## 最小可运行例子

**速查**　自包含 8×8 探针让种子 29 的首步产生 6、3、3 连锁，共 210 分，并测非法交换。

下面的 Node 探针不依赖第三方包。它用种子随机生成 8×8、6 色的无三连棋盘，枚举相邻交换找第一步，再按「收集匹配并集 → 计分 → 清除 → 下落 → 顶部补充」循环到稳定。它同时验证：非法交换回滚且不消耗补位随机数；落定后无空洞、无残留三连；分数等于各轮清除格数乘轮次的合计；同种子可复跑；一个四色拉丁方死局可被重排成有合法步的盘面。在仓库根目录把代码保存为 `genre-match3-probe.mjs`（读者新建的探针，不是仓库自带文件），然后运行 `node genre-match3-probe.mjs`。

```js
import assert from 'node:assert/strict';

const SIZE = 8, COLORS = 6;
const rngFor = (a) => () => {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clone = (b) => b.map((row) => row.slice());

function matches(b) {
  const hit = new Set();
  const scan = (line, keyOf) => {
    let run = 1;
    for (let i = 1; i <= line.length; i++) {
      if (i < line.length && line[i] !== null && line[i] === line[i - 1]) run += 1;
      else {
        if (run >= 3) for (let k = i - run; k < i; k++) hit.add(keyOf(k));
        run = 1;
      }
    }
  };
  for (let r = 0; r < b.length; r++) scan(b[r], (c) => r + ',' + c);
  for (let c = 0; c < b[0].length; c++) scan(b.map((row) => row[c]), (r) => r + ',' + c);
  return hit;
}

function* pairs(b) {
  for (let r = 0; r < b.length; r++) for (let c = 0; c < b[0].length; c++) {
    if (c + 1 < b[0].length) yield [{ r, c }, { r, c: c + 1 }];
    if (r + 1 < b.length) yield [{ r, c }, { r: r + 1, c }];
  }
}
function isMove(b, a, z) {
  [b[a.r][a.c], b[z.r][z.c]] = [b[z.r][z.c], b[a.r][a.c]];
  const ok = matches(b).size > 0;
  [b[a.r][a.c], b[z.r][z.c]] = [b[z.r][z.c], b[a.r][a.c]];
  return ok;
}
const legalMove = (b) => {
  for (const [a, z] of pairs(b)) if (isMove(b, a, z)) return { a, z };
  return null;
};
const illegalMove = (b) => {
  for (const [a, z] of pairs(b)) if (!isMove(b, a, z)) return { a, z };
  return null;
};

function createBoard(rng) {
  const b = Array.from({ length: SIZE }, () => []);
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    let v;
    do { v = Math.floor(rng() * COLORS); }
    while ((c > 1 && b[r][c - 1] === v && b[r][c - 2] === v) ||
           (r > 1 && b[r - 1][c] === v && b[r - 2][c] === v));
    b[r][c] = v;
  }
  return b;
}

function reshuffle(b, rng) {
  const flat = b.flat(), w = b[0].length;
  for (let tries = 0; tries < 500; tries++) {
    for (let i = flat.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [flat[i], flat[j]] = [flat[j], flat[i]];
    }
    const next = Array.from({ length: b.length }, (_, r) => flat.slice(r * w, (r + 1) * w));
    if (matches(next).size === 0 && legalMove(next)) return next;
  }
  throw new Error('重排 500 次仍无合法步');
}

function settle(start, rng) {
  const b = clone(start), history = [], points = [];
  for (let round = 1; ; round++) {
    const hits = matches(b);
    if (hits.size === 0) break;
    assert.ok(round <= 50, '连锁超过结算上限');
    history.push(hits.size);
    points.push(hits.size * 10 * round);
    for (const key of hits) { const [r, c] = key.split(',').map(Number); b[r][c] = null; }
    for (let c = 0; c < SIZE; c++) {
      const kept = [];
      for (let r = SIZE - 1; r >= 0; r--) if (b[r][c] !== null) kept.push(b[r][c]);
      for (let r = SIZE - 1; r >= 0; r--) {
        const next = kept[SIZE - 1 - r];
        b[r][c] = next === undefined ? Math.floor(rng() * COLORS) : next;
      }
    }
  }
  return { board: b, history, score: points.reduce((sum, x) => sum + x, 0) };
}

function swap(b0, rng, a, z) {
  if (Math.abs(a.r - z.r) + Math.abs(a.c - z.c) !== 1) throw new Error('只能交换相邻格');
  const b = clone(b0);
  [b[a.r][a.c], b[z.r][z.c]] = [b[z.r][z.c], b[a.r][a.c]];
  if (matches(b).size === 0) return { legal: false, board: b0, history: [], score: 0 };
  return { legal: true, ...settle(b, rng) };
}

function run(seed) {
  const rng = rngFor(seed);
  let board = createBoard(rng);
  let move = legalMove(board);
  if (!move) { board = reshuffle(board, rng); move = legalMove(board); }
  const after = swap(board, rng, move.a, move.z);
  let stable = after.board, reshuffled = false;
  if (!legalMove(stable)) { stable = reshuffle(stable, rng); reshuffled = true; }
  return { move, history: after.history, score: after.score, board: stable, reshuffled };
}

const seed = 29, rng = rngFor(seed);
let board = createBoard(rng);
assert.equal(board.length, 8);
assert.ok(board.every((row) => row.length === 8));
assert.equal(matches(board).size, 0, '初始盘不得有三连');
const move = legalMove(board);
assert.ok(move, '初始盘必须有合法交换');
const snapshot = clone(board);
const illegal = illegalMove(board);
const rngA = rngFor(seed + 1), rngB = rngFor(seed + 1);
const bad = swap(board, rngA, illegal.a, illegal.z);
assert.equal(bad.legal, false);
assert.equal(bad.score, 0);
assert.deepEqual(board, snapshot, '非法交换必须回滚原盘');
assert.equal(rngA(), rngB(), '非法交换不得消耗补位随机数');

const after = swap(board, rng, move.a, move.z);
assert.equal(after.legal, true);
assert.ok(after.history.length >= 1 && after.history[0] >= 3);
assert.ok(after.board.every((row) => row.length === 8 && row.every((v) => v !== null)), '落定后不允许空洞');
assert.equal(matches(after.board).size, 0, '落定后不允许残留三连');
assert.equal(after.score, after.history.reduce((sum, n, i) => sum + n * 10 * (i + 1), 0));
console.log('seed', seed, 'move', move, 'history', after.history, 'score', after.score);
assert.deepEqual(run(seed), run(seed), '同种子必须复现同一盘与分数');
console.log('replay', run(seed).history, run(seed).score);

const dead = [[0, 1, 2, 3], [1, 2, 3, 0], [2, 3, 0, 1], [3, 0, 1, 2]];
assert.equal(matches(dead).size, 0);
assert.equal(legalMove(dead), null, '死局不应有合法交换');
const fixed = reshuffle(dead, rngFor(1));
assert.equal(matches(fixed).size, 0);
assert.ok(legalMove(fixed), '重排后必须有合法交换');
for (let s = 1; s <= 20; s++) {
  const rngS = rngFor(s);
  const b = createBoard(rngS);
  assert.equal(matches(b).size, 0);
  if (!legalMove(b)) assert.ok(legalMove(reshuffle(b, rngFor(s + 100))));
}
console.log('MATCH3 probe PASS');
```

预期退出码为 0，输出包含 `seed 29 move { a: { r: 0, c: 0 }, z: { r: 0, c: 1 } } history [ 6, 3, 3 ] score 210`、`replay [ 6, 3, 3 ] 210` 与 `MATCH3 probe PASS`。种子 29 的首步在 8×8 盘面上先清 6 格、再连锁清 3 格、再连锁清 3 格，按「每格 10 分乘轮次」合计为 6×10 + 3×20 + 3×30 = 210 分；分数可以从每轮清除数逐项复算。这个探针验证基础交换、连锁、死局重排与复跑，不包含特殊棋子、锁定格与关卡目标，扩展时需要在重排与结算中保留这些状态。

<!-- slice: failures -->
## 常见失败

**速查**　先查初始三连、非法交换不回滚、交叉格重复计分、连锁不终止与死局遗漏。

- **初始盘自带三连**：随机填色后没有避开已有连续同色，玩家一进关就看到自动消除。修法：逐格生成时检查左侧两个与上方两个，生成后再扫描一次并断言（`design/26_match3#pitfalls`）。
- **非法交换处理错误**：交换不形成三连也生效，或回滚时扣了步数、改了分数、消耗了补位随机数。修法：交换后先查匹配，没有匹配就原样回滚；探针用状态快照与随机流对照断言。
- **交叉格重复计分**：同一轮里横向与纵向同时命中的格子被计两次或被清除两次。修法：把坐标放进集合求并集，每格每轮只计一次（`design/26_match3#tuning`）。
- **落定后不复查**：补位后又形成三连却不继续消除，棋盘上留着可消除组。修法：每次补位后重新查找匹配，循环到稳定；同时验证落定后无残留三连、无空洞。
- **死局检测遗漏或太窄**：只看普通三连，忽略特殊棋子组合或可用道具，或者只在初始盘检测一次。修法：每次落定后枚举相邻交换与可用特殊行动；全部无解才重排，重排后复查可走步（`design/26_match3#pitfalls`）。
- **死局重排无限重试**：随机洗牌一直洗不出无三连且有解的盘，界面卡死。修法：限制尝试次数，失败时用预先验证的保底布局或提示（`design/26_match3#pitfalls`）。
- **连锁不终止**：特殊效果或触发队列互相命中，或者错误地重复处理同一批棋子。修法：给棋子稳定标识与每轮已触发集合，先清空本轮再补位，并设连锁上限与断言（`design/26_match3#encounters`、`design/27_patterns#trigger-loop`）。
- **只做 UI 不做循环**：拖动动画很顺，但消除、下落、补位、计分都没接；或棋盘能点却没有目标与结束条件。修法：先让纯函数探针通过，再让界面只渲染状态；给关卡补目标、步数或分数上限。
- **复跑不一致**：补位使用 `Math.random` 或随机调用顺序随动画变化，同种子得不到同一盘。修法：固定种子随机，补充顺序固定；记录种子与交换序列（`design/26_match3#acceptance`）。
- **范围膨胀**：先做特殊棋子、冰块、锤子道具、体力与 100 关，基础盘还不稳定。修法：先跑通 8×8 普通三连与四个不变量，再逐个添加机制并补测试。

<!-- slice: acceptance -->
## 验收

**速查**　探针退出码 0；无三连、必有合法步、可重排、连锁终止且分数可核对的断言通过。

- 运行 `node genre-match3-probe.mjs`，退出码必须为 0，最后一行输出 `MATCH3 probe PASS`。
- 初始盘不变量：8×8 棋盘完整、无空洞、`matches(board).size === 0`；种子 1 到 20 各自生成的初始盘都必须无三连，若没有合法交换则重排后必须有合法交换。
- 合法交换与回滚：存在至少一个合法相邻交换；选择一个非法相邻交换执行后，`legal === false`、`score === 0`、棋盘与快照深度相等，且随机流下一次取值与未调用交换的对照流一致（不消耗补位随机数）。
- 连锁与稳定：种子 29 的首步 `history` 必须为 `[6, 3, 3]`、`score === 210`；落定后每个格子都不为 `null`、`matches` 为空、至少存在一个合法交换（或已明确重排）。分数必须等于各轮清除数乘轮次之和，可由界面日志逐项复算。
- 死局与重排：四色拉丁方盘面无三连且 `legalMove` 为 `null`；用固定种子重排后必须无三连且有合法交换。完整原型若加入锁定格或目标，重排不得改变这些状态（`design/26_match3#pitfalls`）。
- 可复跑：`run(29)` 连续两次深度相等；同一种子刷新后初始盘、首步结果与分数一致。界面必须显示分数与连锁数，并在每轮清除后更新。
- 可操作与终止：每次玩家操作后（包括非法交换回滚与自动连锁）棋盘都保持完整，连锁在 50 轮内结束；无合法步时要么已重排，要么有明确的重排提示，不能出现「还能点但已经无解」却无提示的状态。
- 验收日志至少包含种子/初盘标识、交换坐标、每轮清除格数、连锁轮数、分数与最终盘面，便于人工按公式复核（`design/26_match3#acceptance`）。
- 可读性 + 反馈可见：按 [UI 视觉系统](../visual-craft/ui-visual-system.md) 与 [视觉评分卡](../visual-craft/visual-scorecard.md) 检查；关键数值与操作反馈在深浅背景上可读，操作后 100ms 内可见回应，不达标列为未通过项。

<!-- slice: sources -->
## 来源

**速查**　三消机制背景看外部资料，棋盘口径见仓库三消章与横竖交叉去重说明。

- [Hunicke 等 · MDA: A Formal Approach to Game Design and Game Research](https://www.cs.northwestern.edu/~hunicke/pubs/MDA.pdf)
- [Ian Schreiber · Transitive Mechanics and Cost Curves](https://gamebalanceconcepts.wordpress.com/2010/07/21/level-3-transitive-mechanics-and-cost-curves/)
- [The Level Design Book · Blockout](https://book.leveldesignbook.com/process/blockout)
- 内部设计切片：`design/26_match3#overview`、`design/26_match3#tuning`、`design/26_match3#resources`、`design/26_match3#encounters`、`design/26_match3#pitfalls`、`design/26_match3#acceptance`、`design/27_patterns#trigger-loop`、`design/15_balance#variance`、`design/19_psychology#frustration`
- 本页探针为本仓库编写并本地实测；仓库样例 `examples/reference/simulation/draw.mjs` 可作固定牌库/随机流写法的参考，外部链接仅提供机制背景，数值需在目标项目验证。
