# 07 · 新项目脚手架

<a id="scaffold"></a>

> **何时读我**：要起一个新游戏项目时。按顺序做完 9 步，就能得到一个"能启动、能验收、能派活"的空工程。

## 目录树

```
<project>/
├── AGENTS.md                 # 唯一规则文件（预填版，改三处）
├── package.json
├── vite.config.js
├── index.html                # 只有一个 canvas + 启动页空壳
├── .gitignore                # node_modules/ dist/ .DS_Store *.log
├── src/
│   ├── main.js               # 唯一入口：装配顺序 + 主循环
│   ├── core/                 # C0 独占，分支只读
│   │   ├── ctx.js            # 依赖注入容器（window.__G）
│   │   ├── events.js         # 事件总线
│   │   ├── loop.js           # 主循环 + 模块耗时打点
│   │   ├── assemble.js       # 工厂装配 + 失败降级
│   │   ├── stubs.js          # 全部模块的兜底桩
│   │   ├── params.js         # URL 参数（show / shot / seed / autostart）
│   │   ├── quality.js        # 画质档
│   │   ├── rng.js            # 种子随机
│   │   └── verify.js         # __ready / __errors / __fatal / __stats
│   ├── showcase/
│   │   └── index.js          # registerShowcase 注册表
│   ├── <module>/             # 每个分支一个目录
│   │   ├── index.js          # create<Module>(ctx) + registerShowcase
│   │   └── tune.js           # 该模块的数值（镜像 docs/TUNING.md）
│   └── ...
├── tools/
│   ├── _browser.mjs          # 共享的 headless Chrome 启动器
│   ├── verify.mjs            # 闸门：退出码判 pass
│   ├── shot.mjs              # 固定机位截图
│   └── bench.mjs             # 性能采样
├── docs/
│   ├── SCOPE.md
│   ├── contracts.json        # 契约唯一来源
│   ├── CONTRACTS.md          # 由 luna gen 生成，不手改
│   ├── STATE.md
│   ├── TUNING.md
│   ├── ART.md
│   ├── ROADMAP.md
│   ├── LOG.md
│   └── shots/
└── build/                    # 交付物（单 HTML）
```

**不要一开始就铺满五个分支。** 第一步只需要 `core/` + 一个模块 + `verify`。分支数随内容量增长，见文末。

---

## 9 步，每步有判据

### 步 1 · 单文件构建链路

Vite + `vite-plugin-singlefile`，把 JS/CSS/依赖全部内联。

**判据**：`npm run build` 产出 `dist/index.html`，用 `file://` 直接打开能看到一个纯色背景。

### 步 2 · 机器可读信号

`core/verify.js` 挂四个全局量：

```js
window.__ready = false;   // 首帧后 true
window.__errors = [];     // 未捕获异常
window.__fatal = null;    // 必需模块失败
window.__stats = {};      // 各模块自检结果
```

**判据**：在浏览器控制台能读到这四个变量；故意抛一个错，`__errors` 会增长。

### 步 3 · 闸门脚本

`tools/verify.mjs` 用 headless Chrome 打开 `dist/index.html`，等 `__ready`，读四个全局量，**按退出码给结论**（0 过 / 1 挂 / 2 未构建）。

**判据**：改坏一行代码，`npm run verify` 退出码非 0；改回来后是 0。

> 这一步先做，不要等有内容了再补。补得晚，前几轮所有的"完成"都无法验证。

### 步 4 · ctx + 事件 + update(dt)

```js
// core/ctx.js
export function createCtx({ THREE, params, quality, events, rng }) {
  return { THREE, params, quality, events, rng, time: { t: 0, dt: 0, frame: 0 } };
}
```

主循环只认 `module.update(dt)`，逐模块 try/catch，单模块报错不拖垮全局。

**判据**：写一个只会 `console.log(dt)` 的假模块，主循环能驱动它。

### 步 5 · 桩表

`core/stubs.js` 给每个模块写一份空实现，字段与真实现一致。

**判据**：把真实现全部注释掉，游戏仍能启动（画面是空的，但不崩）。

### 步 6 · 第一个真模块

通常选渲染（它是必需的，其他模块都依赖它画出来）。

```js
export async function createRender(ctx) { ... return { update, frame, scene, camera }; }
registerShowcase('render', async (ctx) => { ... });
```

**判据**：`npm run verify -- --show=render --shot=docs/shots/render.png` 退出码 0，截图有内容。

### 步 7 · 契约文档

按 `../templates/CONTRACTS.template.md` 填五张表。此时只需要一张模块表和一个 showcase。

**判据**：一个没参与过项目的人只读这份文档，能说出"我要写的模块应该导出什么"。

### 步 8 · 项目 AGENTS.md

复制 `agents-luna/AGENTS.md`（已预填），改三处：目录边界、目录所有权表、命令入口。

**判据**：跑一次冷启动测试（见 `../README.md` 的 12 个问题），≥10/12 答对。

### 步 9 · 第一个波次

派 D1（渲染）和 D2（世界）并行——这两个目录完全不重叠。

**判据**：两边回报都带截图和退出码；C0 集成后 `verify` 全绿；打 `w1` tag。

---

## 最小可运行清单

起一个能派活的工程，实际只需要这些：

| 文件 | 多少行就够 |
| --- | --- |
| `core/ctx.js` | ~15 |
| `core/events.js` | ~30 |
| `core/loop.js` | ~30（先不做打点） |
| `core/assemble.js` | ~25 |
| `core/stubs.js` | 每模块 ~5 |
| `core/verify.js` | ~20 |
| `main.js` | ~80（先不做启动页） |
| `tools/verify.mjs` | ~90 |
| `docs/CONTRACTS.md` | 五张表 |

合计 300 行左右。**先把这 300 行做对，再花钱做内容**。

---

## 什么时候加分支

| 信号 | 动作 |
| --- | --- |
| 一个目录里开始出现"互相不认识"的功能（比如渲染目录里塞了 UI） | 拆出独立分支 |
| 两个任务改同一批文件、但彼此不依赖 | 拆目录，不要靠串行硬扛 |
| C0 开始频繁说"这个我顺手改一下" | 加分支——总控上手就是缺分支的信号 |
| 分支数 > 5，而每个分支每周改动 < 1 个文件 | 合并分支，减少协调成本 |

默认切法可以直接用：

```
D1 渲染/材质 · D2 世界/关卡 · D3 武器/敌人/特效 · D4 物理/玩家/判定/输入 · D5 音频/HUD/流程
```

这个切法的依据是"改动频率 + 耦合度"：渲染和材质总一起变，玩法和物理总一起变，HUD 和流程总一起变。同一类改动落在同一个 agent 手里，才能既不冲突也不重复。

---

## 复制本方案后，第一个小时

1. 把 `agents-luna/` 放到工作区根目录（它本身不需要进游戏仓库）。
2. 建游戏目录，按上面的树铺 `core/` + `tools/` + `docs/`。
3. 走完 9 步里的 1–4 步（构建、信号、闸门、ctx）。
4. 复制 `agents-luna/AGENTS.md` → 项目根 `AGENTS.md`，改三处。
5. 跑冷启动测试，答对 10 题以上再开始派活。

前四步不做完就派活，等于让五个 agent 在一个没有验收标准的工作区里并行：缺陷会以"已完成"的身份堆起来，最后一起爆。
