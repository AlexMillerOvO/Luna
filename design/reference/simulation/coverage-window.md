# 塔防覆盖窗口

**主题**　simulation
**领域**　balance combat
**关键词**　塔防 覆盖窗口 射程 首次命中 攻击间隔 有效出手 离开边界 命中数 总伤害 coverage range tower defense

> 用单段覆盖时长、含锁定与飞行的首次命中时刻和固定命中间隔，计算目标经过一座塔时能被打中几次、总伤害多少，以及多覆盖多久才能再打一发。

<!-- slice: when -->
## 何时读我

**速查**　估算塔在一段连续覆盖内能命中几次、总伤害与再覆盖多久能多打一发，或核对离开毫秒边界时读本页。

- 需要回答“同一座塔换一个位置能否多打一次”，或比较射程、攻速、减速后的有效出手与伤害。
- 用于塔防或单段持续输出原型，把路径覆盖时间转成命中数、总伤害，并定位首次命中延迟与离开边界。
- 需要接口时，给 `luna_design_brief` 传 `coverage`（`windowMs`、`firstHitMs`、`intervalMs`、`damage`），参考 `examples/design/coverage.json`。

**不适用**：目标多次进出射程、切换目标、转向、弹道变化、多段覆盖、提前击杀或持续射线按帧结算时，不能把多段命中合并成一个窗口。`src/simulation/conditions.mjs` 的 `coverage` 规则会在文本或 `conditions.coverage` 出现转向、切换目标、弹道、射程变化或多段覆盖时阻断测算，要求补逐发事件。提前击杀会减少实际命中次数，模型给出的是“目标活得够久时的潜在命中”，不是最终伤害。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备单段覆盖毫秒数、进入至首次命中的毫秒数、命中间隔与单次伤害，并确认目标只经过一次。

- `windowMs`：目标从进入射程到离开射程的连续覆盖时长（≥0 毫秒）。进入时刻计入，离开时刻不计入命中。
- `firstHitMs`：从进入到第一次命中的毫秒数（≥0），已经包含锁定时间与首发弹道飞行时间，不是单纯的攻击前摇。
- `intervalMs`：两次命中之间的固定间隔（≥1 毫秒）。`damage`：单次有效伤害（≥1），已计入减伤或护甲后的结算值。
- 假设：单个目标、单段覆盖、固定命中间隔、整毫秒结算、不切换目标、不考虑提前击杀。所有时间按整毫秒计算，不混用帧时间与真实时间。
- 输出：`hits`、`totalDamage`、`extraMsForNextHit`、`source`、`assumptions`、`nextTest`。其中 `extraMsForNextHit` 是让窗口从当前离开时刻再延长多少毫秒才能包含下一发命中。
- 如果要回答“目标还会不会移动出射程”，先用路径长度除以速度并加上停顿，得到 `windowMs`；锁定时间与飞行时间另填入 `firstHitMs`。

<!-- slice: steps -->
## 步骤

**速查**　先判断窗口是否越过首次命中，再用向上取整计算严格早于离开时刻的命中数。

1. 把命中时刻写成 `firstHitMs + k * intervalMs`（k 从 0 开始），只有严格小于 `windowMs` 的时刻才计入，因为离开时刻不命中。
2. 如果 `windowMs <= firstHitMs`，首次命中发生在离开时刻或之后，`hits = 0`。否则 `hits = ceil((windowMs - firstHitMs) / intervalMs)`。
3. 总伤害 `totalDamage = hits * damage`。下一发命中时刻是 `firstHitMs + hits * intervalMs`，再覆盖多久能命中它由 `extraMsForNextHit = firstHitMs + hits * intervalMs + 1 - windowMs` 给出。
4. 检查压线边界：2000 毫秒窗口、200 毫秒首次命中、600 毫秒间隔时，命中在 200、800、1400 毫秒，共 3 次；2000 毫秒的下一发恰好落在离开时刻，不计入，所以需要 1 毫秒额外覆盖才能命中。窗口改成 2001 毫秒后命中 4 次。
5. 若覆盖窗口等于首次命中时刻（例如 200 毫秒窗口、200 毫秒首次命中），应命中 0 次；多 1 毫秒才命中首发。间隔为 1 毫秒、首次命中为 0 时，0 毫秒窗口为 0 次，1 毫秒窗口为 1 次，5 毫秒窗口为 5 次。
6. 把模型结论转回设计：若需要下一发，优先增加覆盖距离或缩短首次命中延迟；若计算结果比实测多，检查是否提前击杀、目标切换、重新锁定或多段进出。提前击杀时按剩余生命截断命中次数，并在死亡后重新计算新目标的首次锁定与飞行。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行仓库样例，核对 2000 毫秒窗口的 3 次命中、离开边界与 1 毫秒间隔的极端情况。

仓库样例是 `examples/reference/simulation/coverage.mjs`，导入 `src/simulation/models.mjs` 的 `coverageEstimate`。它验证：2000 毫秒覆盖、200 毫秒首击、600 毫秒间隔、25 伤害得到 3 次命中、总伤害 75、再多 1 毫秒即可命中下一发；200 毫秒恰好等于首击时为 0；1400 与 1401 毫秒相差一次命中；2000 与 2001 毫秒相差一次命中；1 毫秒间隔的首发与离开边界；以及 `extraMsForNextHit` 恒为正整数。

```sh
node examples/reference/simulation/coverage.mjs
```

预期退出码为 0，并输出 `ok 2000ms window gives 3 hits and 75 damage` 等 `ok` 行。`examples/design/coverage.json` 保存了同一组示例输入。也可以在 `luna_design_brief` 中传 `{"goal":"这座塔的覆盖是否足够","coverage":{"windowMs":2000,"firstHitMs":200,"intervalMs":600,"damage":25}}` 对照接口结论；`nextTest` 会提示对比覆盖 2000 与 2001 毫秒两条路径。

<!-- slice: failures -->
## 常见失败

**速查**　最常见的是把离开时刻那一发算进去、把锁定与飞行时间漏出首击，以及让提前击杀复用同一个总伤害。

- **离开时的命中被多算一次**：2000 毫秒窗口把恰在 2000 毫秒的命中也算入，得到 4 次。修法：严格早于 `windowMs` 才计入，使用向上取整公式并测试 2000 与 2001 毫秒。
- **用 `floor` 或少加一次**：首发已占一个偏移，命中数应覆盖所有严格小于离开时刻的整点。修法：用 `ceil((windowMs - firstHitMs) / intervalMs)`，以 200、800、1400 毫秒的序列复核。
- **首次命中只填攻击前摇**：漏掉锁定与弹道飞行，结果偏多。修法：用日志或首帧记录量出进入至第一次实际命中的总毫秒数。
- **窗口小于首次命中仍算 1 次**：认为“至少有一次机会”。修法：`windowMs <= firstHitMs` 时强制为 0，并单测窗口恰等于首击的边界。
- **用 `nextHitMs - windowMs` 算额外时间**：在下一发恰落在离开时刻时算出 0，仍会少 1 毫秒。修法：使用 `nextHitMs + 1 - windowMs`，因为离开时刻不计命中。
- **提前击杀后仍报 `hits * damage` 为实际伤害**：目标可能在命中序列中间死亡，后续命中不存在。修法：按剩余生命逐发扣减，死亡后停止该目标并处理重新锁定；模型值只作潜在命中上限。
- **多次进出射程或切目标被合并为一个窗口**：第二段要重新锁定与飞行，首击不再沿用原来的偏移。修法：按每段覆盖分别计算再求和，或写逐事件时间线；机制存在时 `luna_design_brief` 会要求补充。
- **转向、弹道或射程变化仍套固定间隔**：实际命中间隔会变化。修法：用逐发事件或采样结果；参考 `design/25_tower-defense#encounters` 区分火力不足与目标被占用。
- **把帧时间四舍五入进整毫秒公式**：边界附近会多出或少掉一次命中。修法：统一按整毫秒结算，并在框架中单独处理渲染插值时间。

<!-- slice: acceptance -->
## 验收

**速查**　样例必须退出码 0，并对首发边界、离开边界、1 毫秒间隔和额外时间给出数值断言。

- 运行 `node examples/reference/simulation/coverage.mjs`，退出码必须为 0，并输出多行 `ok`。
- 示例参数（2000 毫秒覆盖、200 毫秒首次命中、600 毫秒间隔、25 伤害）必须断言：`hits == 3`、`totalDamage == 75`、`extraMsForNextHit == 1`，且 `nextTest` 提到 2000 与 2001 毫秒。
- 首发边界必须断言：199 毫秒与 200 毫秒窗口的 `hits` 都为 0，201 毫秒窗口的 `hits` 为 1；200 毫秒窗口的 `extraMsForNextHit == 1`，201 毫秒窗口为 600。
- 整间隔边界必须断言：1400 毫秒窗口 `hits == 2`，1401 毫秒窗口 `hits == 3`；2000 毫秒窗口 `hits == 3`，2001 毫秒窗口 `hits == 4` 且 `totalDamage == 40`（单次伤害 10）。
- 极端间隔必须断言：首次命中 0、间隔 1 毫秒、伤害 7 时，0、1、5 毫秒窗口分别得到 0、1、5 次命中，5 毫秒窗口的 `totalDamage == 35`、`extraMsForNextHit == 1`。
- 对边界窗口集合，必须断言 `totalDamage == hits * damage`，`extraMsForNextHit` 为大于等于 1 的整数。
- 验收断言可写成：

```js
assert.equal(base.hits, 3);
assert.equal(base.totalDamage, 75);
assert.equal(base.extraMsForNextHit, 1);
assert.equal(atFirst.hits, 0);
assert.equal(includeNext.hits, 4);
```

任一项不符即失败，先用严格小于离开时刻的条件逐项核对命中时刻。

<!-- slice: sources -->
## 来源

**速查**　覆盖时间与有效出手的口径见塔防章；取整与离散时刻的背景见维基百科与 Gaffer on Games，样例为本仓库实测。

- [Wikipedia · Floor and ceiling functions](https://en.wikipedia.org/wiki/Floor_and_ceiling_functions)
- [Gaffer on Games · Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/)
- [A NEAT Approach to Wave Generation in Tower Defense Games](https://www.open-access.bcu.ac.uk/13568/)
- 内部设计切片：`design/25_tower-defense#tuning`、`design/25_tower-defense#encounters`、`design/18_level#navigation`
- 可运行样例：`examples/reference/simulation/coverage.mjs`
- 接口示例：`examples/design/coverage.json`
