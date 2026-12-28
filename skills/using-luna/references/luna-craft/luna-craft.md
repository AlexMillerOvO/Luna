# luna-craft

<a id="luna-craft"></a>

**Use when**：原型逻辑已经能跑，但画面平、文字难读、动作没有反馈、界面像默认控件、没有开始/结束/重开，或需要一个可复核的视觉完成度判断。
**Not for**：只验证数值、接口或逻辑正确性（用 `luna-gate` / `luna-simulate`）；正式发布基线审批（用 `luna-release`）；某个 Unity 引擎特性的 API 用法。

## 什么时候用

- `luna check` 已绿，但用户说「能玩，但不像一个游戏」「界面很平」「不知道发生了什么」。
- 需要在第一版可玩循环之后补齐美术基调、UI 视觉系统、反馈、声音与外壳，而不是等到发布前。
- 试玩前要固定视觉底线、状态截图与六轴评分，留下可比较的前后证据。

## 先读什么

- 视觉与完成度：`luna/design/reference/visual-craft/` 的 8 篇——`art-bible-palette`、`placeholder-art-audio`、`game-feel-feedback`、`ui-visual-system`、`ui-state-testing`、`shell-and-flow`、`camera-and-motion`、`visual-scorecard`。
- 证明与证据：`luna/design/reference/verification/playable-loop-proof.md`、`screenshot-evidence.md`、`probe-anti-patterns.md`。
- 对接实现：`luna/design/reference/html-runtime/webaudio-sfx.md`、`pause-state-machine.md`、`responsive-canvas.md`。
- 项目已有美术方向、配色或控件风格时保留它，只补缺失的底线；差异写进报告，不把默认方案当成用户选择。

## 执行

1. **先证明当前版本能跑**。重新构建并运行项目检查，确认 `__ready`、逻辑帧或逻辑时间在推进、错误日志无新增，再记录构建摘要。先读 `luna/design/reference/verification/playable-loop-proof.md` 的完成判据；没有可复现的当前版本时，先交给 `luna-gate`，不要用美化掩盖未验证的逻辑。
2. **定三行美术基调**。写清配色与色调、形状/轮廓语言、气质各一句，所有颜色从一组 token 派生。正文对比度至少 4.5:1、大字与标题至少 3:1；默认字体、默认灰、无样式控件、无语境的占位图都要处理掉。占位素材也要遵守同一套配色与比例。
3. **搭最小 UI 视觉系统**。选 4–5 档字号与 4/8/12/16/24/32 的间距节奏，定义层级、对齐、安全边距、最小点击区（目标 44px，最低不低于 24px）和 normal/hover/focus/pressed/disabled 状态；过渡用 100–250ms。界面里放真实可信的示例数据，状态切换要能复现。
4. **闭合可玩循环**。确认一个动词、一个目标、一个压力、明确的胜利/失败与重开。用 `luna/examples/reference/visual-craft/loop-shell.mjs` 与 `shell-and-flow.md` 的约束实现外壳；重开后旧分数、临时实体、计时器与监听必须清空。暂停/恢复细节按 `luna/design/reference/html-runtime/pause-state-machine.md`。
5. **补反馈手感**。每个玩家可见的状态变化在 100ms 内有可见与可听的回应；数值用缓动而不是瞬跳；拾取、伤害、里程碑和命中各配最小反馈；震屏与顿帧有上限、可关闭。把时长、幅度、冷却暴露为可调参数，测试触发后能回到基线。
6. **补声音与占位音**。没有素材时用振荡器、噪声和滤波器合成占位音：拾取 blip、里程碑音、环境底噪、UI click。给音效、音乐、环境与总输出分通道，提供 5ms 淡入淡出与 ducking；音频图要在首次用户手势里解锁，暂停时停声，音频不可用时可静默降级。断言应证明触发后确实有 source 在播放，而不只是函数没报错。
7. **测 UI 状态而不是只截一张图**。至少覆盖默认、悬停/按下/禁用等关键状态，深色与浅色背景各看一遍；每个状态从重置后的确定性状态进入，等过渡结束后断言元素尺寸、可读性与点击区，再保存截图。浏览器自动化用项目自己的 `tools/verify.mjs` 或等价脚本，不把一次性验证代码留在交付页面。
8. **做六轴视觉评分**。首次截图只是草稿。按调色板、风格统一、光影/对比层次、剪影识别度、UI 用心程度、反馈可见性各打 1–5 分，底线 3；每轴写 `axis: n/5 — evidence`，低于 3 的项先修再重拍。保留改前/改后画面与修复说明；构建证据同时要求构建命令退出 0、零构建错误、产物存在且非空，截图绑定当前构建与当前帧。
9. **报告结论**。给出改了什么、评分与证据、当前构建摘要、运行过的命令与退出码。没有做满成品级美术流程时，明确写「省略项」与是否影响本次验证；无法自动化的浏览器检查列入「未验证/跳过」，不写成已通过。

## 证据纪律

- 先证明逻辑在推进，再读错误日志，最后才信截图；冻结帧的截图不算存活证据。读日志从操作前保存的游标开始，不清空用户已有日志。
- 所有证据的时间必须晚于它声称验证的最新源码或构建；任何相关源码、样式、素材或构建改变后，重跑并重拍，不复用旧摘要。
- 验证脚本放在项目的验证资产中；截图、清单与运行输出可追溯。交付页面只保留产品功能。

## 样例与命令

安装后的 Skill 自带这些可运行样例（也可在仓库根直接运行同路径的 `examples/reference/visual-craft/`）：

```sh
node "$SKILL_DIR/luna/examples/reference/visual-craft/contrast-palette.mjs"
node "$SKILL_DIR/luna/examples/reference/visual-craft/feedback-timing.mjs"
node "$SKILL_DIR/luna/examples/reference/visual-craft/loop-shell.mjs"
node "$SKILL_DIR/luna/examples/reference/visual-craft/ui-states.mjs"
```

样例只验证纯逻辑与状态；真实浏览器里的字体加载、`AudioContext` 手势解锁、对比度计算后的像素检查和截图，必须在项目里用浏览器验收。需要重新检索时读 `luna/design/index.md` 的 `reference-craft` 小节，或按切片 id 用 `luna wiki get` / `luna_knowledge_get` 读取。

## MCP 路径

没有专门的视觉 MCP 工具；用 `luna_check` 读构建与探针状态，用 `luna_knowledge_search` / `luna_knowledge_get` 读 `design/reference/visual-craft/` 的切片。浏览器验收和截图由项目自己的 verify 脚本或 CLI 完成。没有 MCP 时使用上文的 CLI 与样例。

## 完成条件

- 有当前构建上的三行美术基调、配色 token 与通过的对比度检查；可读性和最小点击区达到下限。
- 有一个动词驱动的可玩循环、明确胜负与干净重开，反馈在 100ms 内发生且能回到基线；声音可用、暂停能停声、静音可恢复。
- 关键 UI 状态在两种背景上经过检查，至少一张当前构建的改前/改后截图；六轴评分有证据，低于 3 的项已修或明确列为省略项。
- 报告包含实际命令、退出码、构建摘要、未验证/跳过项与仍存在的完成度缺口。
