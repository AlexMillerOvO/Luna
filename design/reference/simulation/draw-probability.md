# 起手命中率与卡手

**主题**　simulation
**领域**　balance gameplay
**关键词**　起手 卡手 抽牌 概率 超几何分布 hypergeometric 关键牌 上手率 牌库 无放回 mulligan 换牌 保底

> 用超几何分布估算均匀洗牌、无放回、单张即可启动的起手至少有一张可用牌的概率，并识别模型不适用的抽取规则。

<!-- slice: when -->
## 何时读我

**速查**　需要评估起手至少一张可用牌的概率、比较替换一张牌后的差异，或判断均匀无放回模型是否适用时读本页。

- 需要回答“第一回合至少见到一张能启动的牌的概率是多少”，或调整牌库总数、可用牌数、起手张数后比较命中率。
- 用于在卡牌或构筑原型里定位“卡手”是起手概率问题，还是费用、目标或出牌顺序问题。
- 需要走接口时，给 `luna_design_brief` 的 `draw` 显式传 `drawMode: "random"`、`requirement: "any_of"`、`redrawAllowed: false`，并提供 `deck`、`usable`、`hand`；参考 `examples/design/draw.json` 与 `MCP.md`。

**不适用**：固定起手、按顺序抽取、有放回、加权抽取、先抓后选、两张组件必须同时到手、换牌或保底都会改变概率。`src/simulation/conditions.mjs` 的 `draw` 规则和 `luna_design_brief` 的模式路由会据此停止或要求补规则；两条不同组件也不能把张数相加套进单张命中模型，应改用联合枚举或逐事件模拟。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备牌库总张数、单独可启动的牌数与起手张数，并确认均匀无放回、单张即可启动、不换牌。

- `deck`（N）：牌库总张数，至少为 1。`hand`（n）：一次起手抽取的张数，满足 0 ≤ n ≤ N。
- `usable`（K）：单独抽到就能启动的牌数，满足 0 ≤ K ≤ N。费用够不够、目标在不在、是否需要连招，都不计入这一个计数。
- 计算规则：均匀洗牌、无放回、一次抽 n 张、每张可用牌都能独立启动、不换牌。模型检查 `usable > deck` 与 `hand > deck`，越界直接抛错。
- 输出：`probability`（至少一张可用的概率，范围 0 到 1）、`withOneMore`（多一张可用牌时的概率；全可用时为 null）、`assumptions`、`source` 与 `nextTest`。
- 接口前置：应按约定显式声明 `drawMode: "random"`、`requirement: "any_of"`、`redrawAllowed: false`；不写这三个字段时，接口也只会根据目标文本确认均匀随机、无换牌、单张即可启动，`usable` 缺失时要求澄清。`draw` 还与品类路由联动，固定起手、联合抽取、换牌三种模式会被判为不适用并返回冲突提示。

<!-- slice: steps -->
## 步骤

**速查**　先固定 N、K、n 与三个规则假设，再算补集概率；边界与单调性用独立断言复核。

1. 固定牌库总数 N、起手张数 n 和“单独可用”的牌数 K。若需要两类不同牌同时在手，定义联合事件而不是把它们都算成 K。
2. 至少一张可用牌的补集是“n 张全部来自 N-K 张非可用牌”，因此概率为 `1 - C(N-K, n) / C(N, n)`。当 n 大于 N-K 时，补集为空，概率直接为 1。
3. 实现时不要用普通浮点数直接算 `1 - 连乘`，极小命中率容易因相减而失真。模型用对数累加 `logMiss = Σ log1p(-K / (N - i))`，再取 `-expm1(logMiss)`；结果为 0 时归为 0。大牌库、小 K、小 n 的样例也据此验证。
4. 检查边界：K=0 时概率为 0；K=N 时概率为 1 且 `withOneMore` 为 null；n=0 时概率为 0；非可用牌少于起手张数时概率为 1。K 在 0 到 N 间递增、n 在 0 到 N 间递增时，概率都不得下降。
5. 解释 `withOneMore`：它等于把一张非可用牌替换为可用牌后的命中率，即 K+1 的概率；当 K < N 时应等于下一档 `probability`。用它做“替换一张低费牌”的对照，而不是同时改牌库大小。
6. 把概率翻译成后续测试：比较替换前后的起手命中率，再用真实规则检查有可用牌却因费用、目标或顺序无法打出的局面。若需要换牌、保底、固定起手或联合组件，先按真实规则枚举或模拟，不沿用本公式。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行仓库样例，核对 30 张牌中 6 张可用、起手 5 张约 70.17%，以及全可用、无可用和单调性。

仓库样例是 `examples/reference/simulation/draw.mjs`，导入 `src/simulation/models.mjs` 的 `drawEstimate`，并用 BigInt 独立计算组合数作对照。它验证 30 张牌、6 张可用、起手 5 张的概率约 70.17%，全可用为 1，无可用为 0，单张起手等于可用牌占比，非可用牌不足起手张数时必中，越界输入抛错，以及概率随可用牌数和起手张数单调不减。

```sh
node examples/reference/simulation/draw.mjs
```

预期退出码为 0，并输出 `ok 30 cards, 6 usable, hand 5 is 70.17%` 等 `ok` 行。对应的接口示例是 `examples/design/draw.json`：`deck` 为 30、`usable` 为 6、`hand` 为 5，规则为随机、单张即可启动、不换牌。也可向 `luna_design_brief` 传 `{"goal":"新手频繁卡手","draw":{"drawMode":"random","requirement":"any_of","redrawAllowed":false,"deck":30,"usable":6,"hand":5}}`。

<!-- slice: failures -->
## 常见失败

**速查**　最常见的是把两类组件张数相加、忽略换牌或固定起手，以及把“可用”误当成“当前费用下能打出”。

- **需要两张不同组件却套单张公式**：把两类张数相加得到虚高命中率。修法：做联合组合枚举（多元超几何或按顺序枚举），并分别测试各组件数量；参考 `design/27_patterns#joint-draw`。
- **有换牌或保底仍用无换牌公式**：换牌后牌库组成、放回与否、保留张数都会改变条件概率。修法：按“先抽、留牌、弃牌、补抽”的逐事件规则重算；参考 `design/27_patterns#redraw`。
- **固定起手、带顺序或按组抽牌**：起手不是均匀无放回的 n 张样本。修法：直接枚举起手集合或按顺序模拟；参考 `design/27_patterns#fixed-hand`，`luna_design_brief` 会返回冲突提示。
- **把“可用”定义成“强牌”或“能用的牌”**：忽略了费用、目标、连招和出牌顺序。修法：先在原型中检查实际可打出的局面，再决定 K 的口径；有牌打不出属于另一层问题。
- **自定义实现用 `1 - 连乘` 导致精度丢失**：极小概率变成 0 或负数。修法：采用对数累加和 `expm1`，并用大牌库、小 K 的样例对比解析值。
- **非可用牌不足起手张数时仍算出小于 1 的值**：采样上已经必然命中。修法：处理 `hand > deck - usable` 的边界并断言概率为 1。
- **无可用牌时把 0 当作缺失值**：K=0 是合法输入，概率就是 0，`withOneMore` 仍可大于 0。修法：不要用真值判断区分 0 与缺失。
- **全可用时还去比较 `withOneMore`**：此时它返回 null。修法：先判断是否为 null，再展示“牌库已全部可用”的提示。
- **输入越界被悄悄钳制**：K 或 n 大于 N 应当报错，而不是截断后给一个看似合理的概率。修法：遵循模型约束并在调用前校验。

<!-- slice: acceptance -->
## 验收

**速查**　样例必须退出码 0，并把 70.17% 与组合数对照、边界和单调性写成可执行断言。

- 运行 `node examples/reference/simulation/draw.mjs`，退出码必须为 0，输出包含 `ok` 行。
- 30 张牌、6 张可用、起手 5 张时必须断言 `probability` 在 0.7017 与 0.7018 之间，并与 `1 - C(24, 5) / C(30, 5)` 的差值小于 `1e-12`；样例实测约为 70.173887%。
- 边界必须断言：30 张全可用、起手 5 张时 `probability == 1` 且 `withOneMore === null`；0 张可用时 `probability === 0`；单张起手从 30 张中取 6 张可用时为 0.2。
- 精度必须断言：10000 张牌、1 张可用、起手 500 张时概率为 0.05（误差小于 `1e-12`），且概率始终为 0 到 1 的有限数。
- 单调性必须断言：固定起手 5 张时，`usable` 从 0 递增到 30，`probability` 不下降，且除全可用外 `withOneMore` 等于下一档概率；固定 6 张可用时，`hand` 从 0 递增到 30，概率不下降。
- 越界输入必须断言抛错：`usable > deck` 与 `hand > deck` 都抛出包含“不能超过牌库大小”的错误。
- 验收断言可写成：

```js
assert.ok(base.probability > 0.7017 && base.probability < 0.7018);
assert.equal(all.probability, 1);
assert.equal(none.probability, 0);
assert.throws(() => drawEstimate({ deck: 5, usable: 6, hand: 1 }));
```

任一项不符即失败，先用组合数公式与大牌库边界定位实现问题。

<!-- slice: sources -->
## 来源

**速查**　起手可用率与卡手的口径见卡牌章；超几何分布公式与组合解释来自 Penn State STAT 414 与维基百科，样例为本仓库实测。

- [Penn State STAT 414 · Lesson 7: Hypergeometric Distribution](https://online.stat.psu.edu/stat414/Lesson07)
- [Wikipedia · Hypergeometric distribution](https://en.wikipedia.org/wiki/Hypergeometric_distribution)
- 内部设计切片：`design/24_cards#tuning`、`design/27_patterns#joint-draw`、`design/27_patterns#redraw`、`design/27_patterns#fixed-hand`
- 可运行样例：`examples/reference/simulation/draw.mjs`
- 接口示例：`examples/design/draw.json`、`MCP.md`
