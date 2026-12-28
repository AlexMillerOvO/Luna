# 04 · 验收闸门

<a id="gates"></a>

> **何时读我**：每次集成前；或者有人说"已经修好了"但你想确认的时候。

## 一条原则

**闸门只认退出码和数字，不认描述。**

"我看着没问题"不是验收。每条闸门都必须满足两个条件：命令能直接复制运行；结果是退出码或布尔值。

典型事故：`verify` 只判 `ready` / `fatal` / `errors` 三项，于是"敌人打不中玩家""暂停键不存在""拾取是死事件"这类缺陷全部通过闸门，在"playable"状态里挂好几轮。它能证明"没崩"，证明不了"能玩"。

---

## 五类闸门

| # | 闸门 | 回答的问题 | 命令 | 判据 |
| --- | --- | --- | --- | --- |
| 1 | 模块 | 这个模块自己能跑吗 | `verify --show=<模块> --shot=…` | exit 0 + 截图存在 |
| 2 | 可玩 | 玩家真的能玩吗 | `verify --pausetest / --autotest / --pickuptest / --spreadtest` | `failures=[]` |
| 3 | 性能 | 会不会卡 | 读 `window.__perf` | 整帧 p99 < 16.7ms、worstFrame < 200ms |
| 4 | 启动 | 第一次打开要等多久 | 读 `window.__bootPerf`（冷启动） | ready < 8s、首帧 < 50ms |
| 5 | 契约 | 文档有没有撒谎 | `node audit-docs.mjs .` | exit 0 或差异仅在已知基线 |

集成时**五类一起跑**，只跑第 1 类等于没验。

> `audit-docs.mjs` 默认在方案目录 `agents-luna/tools/` 下，两种用法等价：
> 复制到项目 `tools/` 后 `node tools/audit-docs.mjs .`；或直接用相对路径 `node ../agents-luna/tools/audit-docs.mjs .`。

---

## 1 · 模块闸门

```
npm run verify -- --show=weapon --shot=docs/shots/weapon.png
```

- `--show` 会只装配目标模块，其余全用桩——这就是 showcase 契约的用途。
- 判据：退出码 0，且截图确实生成。
- 每个内容模块都必须有 showcase，否则这条闸门跑不了。

**常见坑**：`--show=play` 时 `game.state` 是 `showcase`，任何依赖 `playing` 状态的自检在这条命令下都会假失败。跑状态机相关的测试不要带 `--show`。

## 2 · 可玩闸门

当前已实现的四条：

| 参数 | 验什么 | 判据 |
| --- | --- | --- |
| `--pausetest` | 暂停 / 恢复 / 真实失锁 / 切枪 | `before=playing`、`paused=paused`、`resumed=playing`、`lostState=paused`、`weapon2=chaingun` |
| `--autotest` | 能否移动、撞墙、开火命中 | `moved`、`fireHit` 均为 true |
| `--pickuptest` | 拾取钥匙 / 医疗包 | `keyPicked > 0`、`hpAfter > hpBefore` |
| `--spreadtest` | 霰弹枪 8 颗弹丸是否散开 | `impacts >= 2`、`maxDist > 0.01` |

**最容易漏的两条**（建议项目一开始就补上）：

| 参数 | 应该验什么 | 判据 |
| --- | --- | --- |
| `--fighttest` | 敌人能不能打到你 | 刷一只远程敌人在正前方，3 秒内玩家血量必须下降 |
| `--ammotest` | 弹药拾取是否生效 | `weapon.reserve` 必须增长 |

这两条对应最隐蔽的一类缺陷：**"看起来在打架，其实伤害没结算"**。没有它们的闸门是有洞的。

## 3 · 性能闸门

读 `window.__perf`（主循环每次 tick 打点，环形缓冲 120 帧）：

```js
// 控制台
window.__perf.modules        // 每个模块的 avg / p99 / max
window.__perf.worstFrame     // 最慢那一帧的完整拆分（模块级）
window.__slowLog             // 所有超过 50ms 的模块级卡顿
```

判据（三条通用红线，基线按项目实测标定）：

| 指标 | 红线 | 为什么 |
| --- | --- | --- |
| 整帧 p99 | < 16.7 ms | 60fps 的一帧预算 |
| 单帧 worst | < 200 ms | 超过就是可感知的卡顿 |
| 单个模块单帧 | < 50 ms | 超过记一条 `__slowLog` |

首次集成时把实测值记进 `docs/STATE.md`，之后拿它当基线，突增即红。

**专项压力场景**要单独测，而且要想清楚"最坏局面是什么"。典型的一种：玩家躲到掩体后，全场敌人同时丢失视线、同一帧集体重新寻路——单次搜索几十毫秒，累加起来就是一秒的冻结。

## 4 · 启动闸门

```
window.__bootPerf   // { compileMs, warmRenderMs, firstFrameMs, programs, readyMs }
```

判据：

| 指标 | headless 基线 | 红线 |
| --- | --- | --- |
| 首帧 render | 1.5 ms | 50 ms |
| ready（冷启动） | 14 s（SwiftShader） | 8 s（真机估算 4–6s） |

**必须用冷启动测**（每次新浏览器 profile）。否则很容易定错默认值：热启动下"首帧 1.4ms"看起来完美，冷启动其实是几秒——差别在着色器缓存。

## 5 · 契约闸门

```
cd game/
node ../agents-luna/tools/audit-docs.mjs .     # 或复制到 tools/ 后 node tools/audit-docs.mjs .
```

检查四类差异：幽灵事件、黑户事件、空监听、模块表与实现不符。细节见 `03_contracts.md`。

---

## 假失败清单

这三类会让闸门"红得没道理"，先排除再改代码：

| 假失败 | 症状 | 原因 | 修法 |
| --- | --- | --- | --- |
| 自检写死坐标 | `keyPicked=0` 但从游戏里走过去明明能捡 | 关卡重排后钥匙坐标变了，自检还指旧位置 | 自检从 `ctx.level.objectives` 读坐标，不写死 |
| 热启动当冷启动 | 首帧快得离谱 | 浏览器缓存了 shader | 每次用新的 profile 测 |
| 状态机没进 playing | `pausetest.before=showcase` | 命令里带了 `--show`，game 是桩 | 跑状态机测试不要带 `--show` |

---

## 观感问题怎么变成数字

"太红""贴图没平铺""不够细"这类反馈，必须先量化再派活，否则分支只能猜。

| 主观描述 | 可量化指标 | 怎么读 |
| --- | --- | --- |
| 偏色 / 太红 | RGB 通道占比、G/B 比 | 逐通道占比，偏哪一路一目了然；改完对比前后两组数 |
| 贴图没平铺 | 边缘列差 ÷ 内部相邻列差；跨构件 UV 偏移的种类数 | 比值接近 1 = 接缝与正常像素变化无异；偏移种类降到 1 才算跨构件连续 |
| 贴图糊了 | 亮度剖面的极小值计数（数"缝"） | 在固定距离上数结构线，少于预期就是分辨率或缝宽不够 |
| 材质没区分 | metalness / roughness 实测值 | 金属 0.8–1.0，布料/石材 0；对不上就是材质表填错 |
| 模型太糙 | 三角形 / mesh / 材质三个数一起看 | 只涨三角形不涨材质，观感不会变好；mesh 数暴涨则拖 draw call |

量化之后派活，分支才知道"改到多少算够"。

---

## 集成时的一次跑法

```bash
cd game/

# 1. 构建
npm run build

# 2. 五类闸门
npm run verify                              # 基础：能启动、无 fatal
npm run verify -- --pausetest               # 可玩：暂停/失锁/切枪
npm run verify -- --autotest                # 可玩：移动/碰撞/开火
npm run verify -- --pickuptest              # 可玩：拾取
npm run verify -- --spreadtest              # 可玩：散布

# 3. 契约
node ../agents-luna/tools/audit-docs.mjs .

# 4. 交付物
cp dist/index.html build/
```

五条全绿才提交、才打 tag。

---

## 红了先看哪里

| 红的闸门 | 第一个怀疑对象 | 怎么定位 |
| --- | --- | --- |
| 模块 | 模块自己的 showcase 或装配顺序 | `--show=<模块>` 单独跑，看 console |
| 可玩 | 事件链断了 | 从事件表倒查：谁该 emit、谁在 on |
| 性能 | 某一帧的某个模块 | `__perf.worstFrame.breakdown` |
| 启动 | 着色器编译 / 贴图上传 | `__bootPerf` 三段耗时 |
| 契约 | 有人改了事件没同步文档 | audit 输出的三类差异 |

不要从"最近改了哪行"开始猜——先让闸门告诉你哪一环断了。
