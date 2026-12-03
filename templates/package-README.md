# luna-cli v{{VERSION}} · 测试包

## 这是什么

一套**多个 AI agent 分工做一个游戏**的规则与工具。

分工是固定的：一个总控（C0）只做诊断、派活、集成、验收，不写业务代码；五个分支 agent 各写一个目录。规则落在 `AGENTS.md`，契约落在 `docs/contracts.json`，两者都能被命令检查——所以"做完了"不是一句话，是退出码。

## 怎么用

1. 需要 Node ≥16（`node -v` 看一眼）。git 可选。
2. 把 `agents-luna/` 整个目录放到你的工作区，不要单独拷里面的文件。
3. 在工作区里跑：

```bash
node agents-luna/bin/luna.mjs doctor     # 查环境
node agents-luna/bin/luna.mjs init my-game --git
cd my-game
node ../agents-luna/bin/luna.mjs check   # 应该 PASS
```

4. 想先读一遍再动手：`agents-luna/TUTORIAL.md`（10 分钟六步）。

## 包里有什么

| 目录 | 内容 |
| --- | --- |
| `agents-luna/AGENTS.md` | 规则本体：分工、目录所有权、三条硬规则、完成定义 |
| `agents-luna/orchestration/` | 11 篇协作方法（派活、回报、闸门、契约、判断） |
| `agents-luna/design/` | 15 篇游戏设计方法（资产、技术实现、坑） |
| `agents-luna/examples/demo/` | 一个能通过闸门的最小项目 |
| `agents-luna/bin/luna.mjs` | 18 个命令 |

不含 git 历史。

## 出问题

把命令原文、退出码、报错贴给我。
