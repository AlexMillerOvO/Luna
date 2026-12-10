# agents-luna

[![ci](https://github.com/AlexMillerOvO/Luna-CLI/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexMillerOvO/Luna-CLI/actions/workflows/ci.yml)

**让多个 AI agent 在一个游戏项目里并行干活，并且干完了能被证明。**

不是提示词合集，是一套可执行的制度：谁写哪块、怎么派活、什么算做完、怎么证明它没坏。规则落在 `AGENTS.md`，契约落在 `docs/contracts.json`，两者都能被工具检查。

> 只想读一份？[handbook.md](orchestration/handbook.md)，约 300 行，可以独立读完再决定要不要用。
> 想直接动手？[TUTORIAL.md](TUTORIAL.md)，10 分钟从空目录到第一个模块通过闸门。

---

## 适合谁，不适合谁

| 你现在的状态 | 适不适合 |
| --- | --- |
| 一个人带两三个 agent 做一个项目，经常“说做完了其实没做” | 适合 |
| 团队要并行开发，但接口总在集成时才撞车 | 适合 |
| 只想让 AI 补全几行代码 | 不适合，直接开编辑器更快 |
| 项目还没有任何验收命令 | 先别用，先把 `verify` 建起来 |

---

## 三条路径

| 你手上有什么 | 走这条 |
| --- | --- |
| 一个空目录，要从零开始 | 第 1 节，五步跑通 |
| 已有代码，只是没规矩 | `luna init` 会把规则和 `docs/` 骨架并入，不覆盖你已有的文件 |
| 已经有 `AGENTS.md` / `CLAUDE.md` | `luna init` 会把原文并进新文件的 §10 自定义区，原文件备份 `.bak` |

---

## 五步跑通

前置：Node ≥16。git 可选，只影响提交前闸门。

```bash
# 0. 看环境，缺什么它会告诉你怎么装
node agents-luna/bin/luna.mjs doctor

# 1. 初始化：AGENTS.md + docs 骨架 + contracts.json + 五个 agent 入口
node agents-luna/bin/luna.mjs init my-game --git

# 2. 跑一次闸门，应该是 PASS
cd my-game && node ../agents-luna/bin/luna.mjs check

# 3. 改 AGENTS.md 的三处：目录边界、目录所有权、命令入口
#    其余照抄，删掉 §3/§6/§7 它就失效了

# 4. 第一次提交（先过闸门再提交，Windows 也不需要钩子）
node ../agents-luna/bin/luna.mjs commit --all -m "init"
```

每步的验证信号：`doctor` 显示“环境可用”；`check` 显示 PASS；`commit` 有提交哈希。没有信号就是没成。

---

## 目录地图

```
agents-luna/
├── AGENTS.md            # 唯一规则入口（宿主自动加载）
├── CLI.md               # 每个命令的边界、参数、退出码
├── bin/luna.mjs         # CLI 本体（18 个命令）
├── src/blocks.mjs       # 契约 md ↔ json，往返逐字节一致
├── src/migrations.mjs   # schema 版本迁移链
├── tools/               # 自检、契约审计
├── orchestration/       # 11 篇：怎么协作
│   ├── handbook.md      #   单文件精华版
│   └── 00–09            #   分章细节
└── design/              # 15 篇：游戏怎么做（索引 + 单篇）
```

读法：**先索引后单篇**。`design/index.md` 是“我要做什么 → 读哪篇”的表，读完那一篇就停。

---

## 两个概念，决定它和普通提示词的区别

**契约**：模块之间怎么说话，写在 `docs/contracts.json`。`CONTRACTS.md` 由它生成，不手改。改了 json 不重新生成，`check` 会红——文档撒谎这件事被工具接住了。

**闸门**：什么算做完，必须是命令加退出码。`luna check` 在本地、`luna commit` 在提交前、CI 在推送后，三层拦同一件事。

---

## 常用命令

```bash
luna doctor                 # 环境自检
luna check [--json]         # 跑闸门
luna status [--check]       # 模块状态；--check 报过时欠账
luna find <词> [--all]      # 检索文档
luna get event:<名>         # 单条事件契约
luna plan <模块>            # 生成 8 段派活包骨架
luna add event <名> ...     # 往契约里加条目，自动重新生成 md
luna set event <名> --status ok  # 改现有条目，保持缩进
luna resolve <契约>         # 合并契约冲突
luna team <命令>            # 共享任务板（无原生团队能力时用）
luna log add "<决策>"       # 记一条决策，自动编号
luna commit --all -m "..."  # 先过闸门再提交
```

完整参数与边界见 [CLI.md](CLI.md)。

---

## 版本

`主.次.修`：结构大改 / 功能更新 / 修 bug。当前 `v0.2.3`。

**版本号由发布者指定**。1.0 之前属前期开发，提交不自动递增 `package.json` 的 `version`，也不自动打 tag——等发布者给号。

契约 schema 有独立版本号（`contracts.json` 的 `version`），升级用 `luna migrate`，会先备份。规则见 `orchestration/03_contracts.md`。

## 许可

MIT。
