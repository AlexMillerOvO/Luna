# 教程：从空目录到第一个模块

> 10 分钟，跟着敲。每步都有"应该看到什么"，看不到就是没成。
> 前置：Node ≥16；git 可选（只影响提交钩子）。

---

<a id="tutorial"></a>
## 0. 看环境

```bash
node agents-luna/bin/luna.mjs doctor
```

```
✓ node 22.22.2
✓ git version 2.54.0
✗ 既不是项目也不是标准目录 → 先 luna init
! 不是 git 仓库 → git init
[END] 1 项阻塞，先补齐再让 agent 动手
```

**看什么**：`✗` 是硬阻塞，`!` 只是建议。缺 node 或 git 时按提示装好再继续；没有 git 也能用，只是装不上提交钩子。

---

## 1. 初始化

```bash
node agents-luna/bin/luna.mjs init my-game --git
```

```
✓ 已初始化 /path/my-game
  AGENTS.md            ← 改三处：工程路径 / 分支目录 / 命令入口
  docs/contracts.json  ← 契约唯一来源
  docs/CONTRACTS.md    ← 由它生成，不手改
  docs/STATE.md        ← 模块状态表
  docs/TUNING.md       ← 数值权威表
  5 个 agent 入口文件（CLAUDE.md / .cursor / copilot / windsurf / cline）
✓ 已安装 .git/hooks/pre-commit → luna check
```

**看什么**：`docs/contracts.json` 存在。它是契约的唯一来源，`CONTRACTS.md` 由它生成。

接着改 `AGENTS.md` 的三处：目录边界、目录所有权、命令入口。其余照抄。

---

## 2. 加一个模块

```bash
cd my-game
node ../agents-luna/bin/luna.mjs add module core --group C0
```

```
✓ 模块 core（C0）已加入，CONTRACTS.md 已重新生成
  记得建 src/core/index.js 并导出工厂，否则 check 会红
```

这一步改的是 `contracts.json`，`CONTRACTS.md` 自动跟着变。不用手写 JSON 结构。

---

## 3. 写实现

```bash
mkdir -p src/core
```

`src/core/index.js`：

```js
export function createCore(ctx) {
  ctx.events.emit('game:start', { wave: 1 });
  return { update() {} };
}
```

约定：工厂名字是 `create` + 模块名首字母大写，接收 `ctx`，返回带 `update(dt)` 的对象。

---

## 4. 加一条事件

```bash
node ../agents-luna/bin/luna.mjs add event game:start --payload "{ wave }" --from core --to hud
```

```
✓ 事件 game:start 已加入，CONTRACTS.md 已重新生成
  记得在代码里 emit / on，否则 check 会把它算作幽灵事件
```

---

## 5. 跑闸门

```bash
node ../agents-luna/bin/luna.mjs check
```

```
[audit] 事件：文档 1 / emit 1 / on 0
✓ 幽灵事件（文档有，代码无）：无
✓ 未记录事件（代码有，文档无）：无
✓ 空监听（有人 on，没人 emit）：无

[audit] 模块表：文档 1 个
✓ 全部有对应实现

✓ 契约生成物一致
PASS
[END]
```

**看什么**：最后一行是 `PASS`，退出码 0。`on 0` 是正常的——现在还没有消费方。

---

## 6. 提交

```bash
node ../agents-luna/bin/luna.mjs commit --all -m "feat(core): 开局事件"
```

先跑 `check`，过了才执行 `git commit`。不通过会中止，不会产生半成品提交。

---

## 三个常见卡点

**`check` 报"幽灵事件"**
事件写进契约了，但代码里既没有 `emit` 也没有 `on`。补上实现，或从契约里删掉。

**模块表报"缺少实现"**
`contracts.json` 里有这个模块，但 `src/<名字>/index.js` 不存在，或没有导出 `create<Name>`。

**"契约生成物不一致"**
`CONTRACTS.md` 被手改了。改 `contracts.json` 后跑 `luna gen`，别改 md。

---

## 接下来

- 想看懂整套设计：读 `orchestration/handbook.md`（约 300 行）。
- 想知道每个命令的边界：`CLI.md`。
- 想找一种资产的造法：`design/index.md`，按需求查，只读命中那一篇。
- 想跑一个更完整的例子：`examples/demo/`，两个模块、两条事件，`luna check examples/demo` 能过。
