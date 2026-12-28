# 确定性随机与种子

**主题**　html-runtime
**领域**　gameplay balance
**关键词**　确定性 随机 deterministic random PRNG 种子 seed mulberry32 xorshift 重放 replay 可复现 Math.random 状态快照

> 用种子驱动的小型 PRNG 取代逻辑里的 Math.random，让重放、测试和截图对比都可复现。

<!-- slice: when -->
## 何时读我

**速查**　关卡生成、掉落、分支或测试需要同一颗种子得到同一结果时，用种子 PRNG 替换逻辑里的 Math.random。

- 玩家可以输入种子重开，或从失败局面带着种子复现同一局。
- 自动化测试、截图对比与问题复现需要“同一时间线得到同一状态”。
- 暂停、存档或回放后，随机序列要能接着走而不是重来。

**不适用**：生成令牌、密码、会话 ID 等安全用途必须用 `crypto.getRandomValues`，不能用这里的 PRNG；完全不影响逻辑的装饰随机可以单独一条流，但为了截图稳定也建议固定种子。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备一个 32 位种子来源、确定性 PRNG 算法、可序列化的状态、按系统划分的随机流，以及固定的消费顺序。

- 种子来源：URL 参数（如 `?seed=level-1`）、玩家输入或默认数值；字符串可用 FNV-1a 散列成 uint32。新局只在开始时选一次种子，不要在每帧重取。
- 算法：mulberry32（状态 32 位、周期 2^32，实现短）或 xorshift32（同样 32 位，但需要避免状态为 0）。小型原型用其中一个即可，不要混用多种随机源。
- 状态与快照：PRNG 的状态要么能用 `snapshot()` 取出、`restore()` 放回，要么在存档里同种子一起保存状态；只保存种子而忘了已消费次数，读档后的序列会错位。
- 随机流隔离：逻辑流（关卡、掉落、AI）一条，表现流（粒子、镜头抖动、装饰贴图）另一条，都由同一个种子派生；表现层多调用一次不会改变逻辑结果。
- 消费位置：只在固定步逻辑中按稳定顺序调用；不要在渲染、resize、音频调度或异步回调里消费逻辑流。
- 区间与洗牌：用 `next()` 实现 `int(min, max)`、`pick(list)`、Fisher-Yates `shuffle(list)`；不要用 `sort(() => random() - 0.5)`。

<!-- slice: steps -->
## 步骤

**速查**　先定 32 位种子并在 HUD 显示，再用 mulberry32 实现 next；范围随机都从 next 派生；只在逻辑位置消费，并保存种子与状态。

1. 入口处确定种子：解析 URL 参数，没有时生成一次新种子（可用 `crypto.getRandomValues` 或时间戳，但只在开局边界）：

```js
const params = new URL(location.href).searchParams;
const seedText = params.get('seed') || crypto.getRandomValues(new Uint32Array(1))[0].toString();
const rng = createRng(seedText);
showSeed(seedText); // HUD 上始终显示，可复制
```

2. 实现并核对算法。样例 `examples/reference/runtime/deterministic-rng.mjs` 使用 mulberry32：

```js
export function createRng(seed = 1) {
  let state = (typeof seed === 'string' ? hashSeed(seed) : Number(seed)) >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    snapshot() { return state; },
    restore(saved) { state = saved >>> 0; },
    // int / pick / shuffle 见样例
  };
}
```

3. 所有范围随机都从 `next()` 派生：`int(min, max)` 用 `min + Math.floor(next() * (max - min + 1))`；`shuffle` 对副本做 Fisher-Yates；`pick` 对空数组直接拒绝或返回 undefined。
4. 把随机流放进 `ctx`，让每个系统显式取用（参见 `design/12_subsystems#contracts`）；不要用模块级全局随机函数，也不要在工厂初始化时提前抽随机数，除非这段初始化顺序固定且可重放。
5. 在固定步逻辑里按固定顺序消费：先更新输入意图与 AI，再结算掉落，再生成关卡；数组遍历用稳定顺序（含索引的普通数组），不要依赖异步加载完成顺序或带时间戳的排序。
6. 存档保存 `seed`、`rng.snapshot()` 以及输入记录（若做回放）；读档时 `restore(state)`。如果只想复现整局，也可以只存种子并从开局回放输入，二者选一种并写进验收。
7. 把种子显示在 HUD 或调试面板，支持复制链接；测试与截图命令固定种子，例如 `?seed=level-1`。

<!-- slice: example -->
## 最小可运行例子

**速查**　固定向量、状态恢复与区间断言见 `examples/reference/runtime/deterministic-rng.mjs`。

样例导出 `hashSeed`、`createRng`，返回对象带 `next()`、`int()`、`pick()`、`shuffle()`、`snapshot()`、`restore()`。核心用法：

```js
const rng = createRng('level-1');
const roll = rng.int(1, 6);
const drop = rng.pick(['common', 'rare', 'epic']);
const deck = rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8]);

const saved = rng.snapshot();
rng.restore(saved); // 之后的序列与保存前走到的位置一致
```

运行核对：

```sh
node examples/reference/runtime/deterministic-rng.mjs
```

退出码应为 0，输出包含 `ok same seed repeats`、`ok string seed stable`、`ok state snapshot restores tail`、`ok bounds and mean`。

<!-- slice: failures -->
## 常见失败

**速查**　同种子结果不同查调用位置与顺序；掉率不对查 Math.random 混入；xorshift 全零查零种子；读档错位查状态未保存。

- **同一种子两次结果不同**：在渲染、resize 或加载回调里也消费了逻辑流，或对象遍历顺序、异步完成顺序变了。修法：逻辑流只在固定步里按固定顺序消费，表现层用独立随机流。
- **掉率与测试对不上**：逻辑代码里混入了 `Math.random()`。修法：把 RNG 通过 `ctx` 传入或显式参数传入，加入扫描/代码评审规则；验收命令检查逻辑目录没有 `Math.random`。
- **xorshift 种子为 0 后序列永远是 0**：全零状态是固定点。修法：归一化种子时保证非零，或改用 mulberry32。
- **`int(1, 6)` 永远取不到 6，或结果越界**：用了 `round(next() * (max - min))` 或漏了加 min。修法：`min + Math.floor(next() * (max - min + 1))`，并断言边界值能出现。
- **洗牌结果有明显偏差**：`arr.sort(() => rng() - 0.5)` 不是均匀洗牌，且不同浏览器排序不同。修法：复制数组后做 Fisher-Yates，避免修改原数组。
- **读档后随机序列错位**：只保存了种子，没有保存已消耗次数/PRNG 状态。修法：同时保存 `rng.snapshot()`，恢复后验证后续序列一致。
- **暂停期间抽了随机数**：在暂停菜单或失焦回调里调用了逻辑流。修法：通过状态机门控所有消费点，或把暂停期间的随机改到表现流。
- **种子展示是一个大整数，别人输不回去**：字符串被散列后只显示了散列值，或没有显示原值。修法：HUD 同时显示原始种子文本与可接受的数值形式，并在 URL 里回放。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；固定种子与输入时间线重放在固定步后状态摘要一致；换种子结果不同；逻辑目录没有 Math.random。

```sh
node examples/reference/runtime/deterministic-rng.mjs
node --input-type=module -e '
import fs from "node:fs";
import path from "node:path";
const bad = [];
const walk = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (/\.(m?js|ts)$/.test(entry.name) && /Math\.random\s*\(/.test(fs.readFileSync(file, "utf8"))) bad.push(file);
  }
};
["src/core", "src/game"].forEach(walk);
if (bad.length) { console.error("Math.random in:", bad.join(", ")); process.exit(1); }
console.log("ok no Math.random in logic");
'
```

- 两条命令退出码均为 0，分别输出包含 `ok state snapshot restores tail` 与 `ok no Math.random in logic`；把扫描目录改成目标项目的逻辑目录（如 `src/core`、`src/game`）后仍需通过。
- 样例断言：种子 123 的前三个 `next()` 固定为 0.7872516233474016、0.1785435655619949、0.49531551403924823；同一种子两次调用序列逐项相等；不同种子序列不同。
- 样例断言：取快照后继续消费，再 `restore()` 回来，接下来 4 个值与原序列完全一致；`int(1, 6)` 的 6000 次结果全部在 1 到 6 且六个面都出现；20000 次 `next()` 的均值在 0.48 到 0.52 之间。
- 浏览器验收：以 `?seed=level-1` 两次冷启动，执行同一套固定输入 600 步后状态摘要逐字相等；把参数改成 `?seed=level-2` 后摘要不同；HUD 显示的种子可复制并复现。
- 浏览器验收：刷新页面并输入同一颗种子，重放结果一致；在存档里恢复 `seed` 与 PRNG 状态后，后续随机序列与此前连续运行一致。
- 固定 `?seed=level-1` 的两次固定机位截图字节一致（配合 `design/12_subsystems#showcase` 的固定机位要求）。

<!-- slice: sources -->
## 来源

**速查**　Gaffer on Games 的确定性锁步文章说明可复现随机与固定顺序；MDN 覆盖 Math.random 与 Math.imul；样例锁定固定向量。

- [Gaffer on Games · Deterministic Lockstep](https://gafferongames.com/post/deterministic_lockstep/)
- [MDN · Math.random()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/random)
- [MDN · Math.imul()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/imul)
- [Wikipedia · Xorshift](https://en.wikipedia.org/wiki/Xorshift)
- 本仓库可运行样例：`examples/reference/runtime/deterministic-rng.mjs`
- 相关参考与速查：`design/reference/html-runtime/fixed-step-loop.md`、`design/12_subsystems#showcase`、`design/12_subsystems#contracts`
