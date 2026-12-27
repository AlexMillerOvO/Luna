# AGENTS.md · luna 标准（多 agent 协作做游戏）

> 本目录里是 **luna**：一套让多个 AI agent 分工做一个游戏项目的规则与工具。
> 不是提示词合集，是带闸门的制度——谁写哪块、怎么派活、什么算做完、怎么证明没坏。

| 要做什么 | 读哪份 |
| --- | --- |
| 先搞清分工与边界 | `agents-luna/AGENTS.md`（规则本体，改三处即用） |
| 十分钟从空目录跑通 | `agents-luna/TUTORIAL.md` |
| 命令怎么用、边界在哪 | `agents-luna/CLI.md` |
| 查某个设计做法 | `luna_knowledge_search` 查短条，`luna_knowledge_get` 按 id 取所需字段 |
| 全景与失效模式 | `agents-luna/orchestration/handbook.md` |

**第一步**：

```bash
node agents-luna/bin/luna.mjs doctor
```

然后 `init` 一个项目，或把 `agents-luna/AGENTS.md` 接到已有项目根。需要 Node ≥16；git 可选，只影响提交钩子。
