# Luna 第二轮改进建议

- 状态：已实施（2026-12-28，v0.4.1）
- 基线：v0.4.0（`b9b17a7`）
- 日期：2026-12-28
- 输入：第一轮优化结果 [optimization.md](optimization.md)（34 篇参考页 / 238 个切片 / 15 个样例 / 7 个子技能）与 `using-unity` 283 个 Markdown 的结构分析
- 修正：第一轮把「美观度、UI、反馈、完成度」排除在知识库之外，这个判断不成立。早期原型也要能看清、看懂、有反馈、有完成感；本轮把这组内容作为独立知识层吸收。

## 0. 目标与边界

本轮只做三件事：

1. 把 Unity `craft-game-floors` 与 UI 相关文档中可迁移的**美术基调、占位素材、反馈手感、UI 视觉系统、UI 状态测试、外壳流程、完成度评分**，改写成 HTML 原型的参考页和 Skill 步骤。
2. 把验证从「有断言/有截图」提升到「活着、闭环、有构建证据」：存活证明、可玩循环端到端驱动、完成门槛、证据新鲜度和明确未验证项。
3. 补上两个验证/工作流缺口：试玩埋点设计（registry-first 与事件配对）和原型启动的「默认路径 + 假设清单」，同时整理代理操作边界与状态路由。

明确不做：

- 不复制 Unity 引擎 API、组件、工具链、服务 SDK 与渲染管线；只吸收方法与验收标准，样例用 HTML/CSS/Canvas/WebGL/WebAudio 等价实现。
- 不改 Luna 的运行时契约、闸门语义、CLI 参数与产物格式。
- 不新增逐文档/逐切片的版本、复核日期、负责人等元数据维护与校验（仍由维护者自管）。
- 不新增第三方依赖；仓库样例保持 Node 内置模块、`node <file>` 可直接运行。
- 不把成品级美术流程设为每个原型的硬门槛。可读性、对比度和反馈是最低底线；视觉评分与打磨程度按原型用途决定，并可在报告中注明省略项。
- 不改 `package.json` 版本号、不打 tag、不发布；版本仍由发布者指定。

## 1. 知识库：新增 `visual-craft` 主题（建议 8 篇，P0–P1）

来源集中在 `craft-game-floors`（art-direction、placeholder-assets、game-feel、game-audio、game-shell、vfx、visual-scorecard）与 `create-ui`（ui-visual-design、uitk-testing）。每页沿用现有参考页契约：`design/reference/visual-craft/<页面>.md`，七个切片 `when / inputs / steps / example / failures / acceptance / sources`。

| 页面 | 吸收什么 | 必须覆盖 | 验收 |
| --- | --- | --- | --- |
| `art-bible-palette.md` | 三行美术基调、单一样板来源、配色角色与对比度 | 调色板 token、正文 4.5:1、大字 3:1、轮廓/形状语言、默认外观清单（默认字体、默认灰、无样式控件） | 运行 `examples/reference/visual-craft/contrast-palette.mjs`；给出一页调色板与对比度检查 |
| `placeholder-art-audio.md` | 占位素材也可以是有意图的风格；无素材时程序合成占位音 | 占位图形/图标的规则、占位音配方（拾取 blip、里程碑音、环境底噪、UI click）、5ms 淡入淡出、音量通道 | 样例退出 0；列出至少 3 个仍像「未完成」的失败例子和修法 |
| `game-feel-feedback.md` | 100ms 反馈、拾取/数值/里程碑/命中配方、可调参数 | 可见+可听回应、数值缓动不跳变、里程碑时刻、顿帧/震屏、可调参数暴露 | 运行 `examples/reference/visual-craft/feedback-timing.mjs`；测试触发后响应在时限内且回到基线 |
| `ui-visual-system.md` | 视觉方向、字号/间距体系、层级、状态、过渡、真实示例数据 | 4–5 档字号、4/8/12/16/24/32 间距、normal/hover/focus/pressed/disabled、100–250ms 过渡、安全边距 | 一页 UI 状态表 + 截图审查清单，含「层级/可读/对齐/缺陷/方向/行为/颜色」 |
| `ui-state-testing.md` | 多状态、极端数据、深浅背景、重置状态、断言尺寸、模拟时间 | 默认/极端/反馈/禁用状态；每态重置；深浅背景；断言元素尺寸；转移结束再截图 | 浏览器样例覆盖 4 个状态、2 种背景，退出码 0，保存状态截图 |
| `shell-and-flow.md` | 单一状态机的 Title/Paused/Settings/Ended；重开清状态 | 状态图、暂停遮罩、重开干净、过渡、重开计数断言 | 运行 `examples/reference/visual-craft/loop-shell.mjs`；断言「标题→开始→暂停→结束→重开→再开始」状态与计数 |
| `camera-and-motion.md` | 跟随/观察/2D 跟随的镜头、阻尼、死区、震屏、角色动作的生命感 | 镜头跟随与边界、震屏有上限且可关、角色 idle/移动/落地动作、节省动效的开关 | 给出可运行片段或样例；断言镜头/角色回到基线 |
| `visual-scorecard.md` | 六轴评分（调色板、风格统一、层次、剪影、UI、反馈）、1–5 分与底线 3 | 首次截图是草稿；评分 + 修复 + 重拍；构建产物证明；报告语法 | 一页评分记录 + 前后截图；每轴 `axis: n/5 — evidence`；低于 3 必须修 |

建议新增 4 个样例（`examples/reference/visual-craft/`），全部零依赖并可 `node` 运行：`contrast-palette.mjs`、`feedback-timing.mjs`、`loop-shell.mjs`、`ui-states.mjs`（后两个用纯 JS/DOM 状态模型或内联 HTML 检查；需要浏览器的部分在验收句中说明）。

### 现有页面同步修改

- [webaudio-sfx.md](design/reference/html-runtime/webaudio-sfx.md)：补程序合成占位音、默认声音清单、淡入淡出、主/音乐/音效通道与 ducking、触发后真的播放的断言。
- [responsive-canvas.md](design/reference/html-runtime/responsive-canvas.md)：补字号/间距体系、对比度、深浅背景可读性、安全边距和最小点击区。
- [pause-state-machine.md](design/reference/html-runtime/pause-state-machine.md)：补 Title/Paused/Settings/Ended 外壳状态与重开干净状态的验证。
- [screenshot-evidence.md](design/reference/verification/screenshot-evidence.md)：补「六轴评分」入口和「首次截图是草稿」的纪律。
- 七个品类参考页：在验收中加一条通用的「可读性 + 反馈可见」检查，指向 `visual-craft`，不重复展开。

## 2. 知识库：验证与完成度补强（P0）

| 页面 | 内容 | 来源 | 验收 |
| --- | --- | --- | --- |
| 新增 `verification/playable-loop-proof.md` | 端到端驱动：Ready → Running → 动作改变进度 → 胜利/失败 → 重开 → 再驱动一次；抓残留状态 | `craft-game-floors/references/playable-loop.md`、`game-shell.md` | 样例 `examples/reference/verification/loop-proof.mjs`；状态与计数断言通过 |
| 新增 `verification/playtest-instrumentation.md` | 先声明事件清单再接线；开始/结束配对；稳定 id；测试流量标记；无个人信息；从日志核对 | `instrument-game-telemetry`（registry / placement / verify） | 样例 `examples/reference/verification/telemetry-registry.mjs`；漏配对、未声明 id 均失败 |
| 更新 `verification/probe-anti-patterns.md` | 加「冻结帧/假活」「清空用户日志」「验证代码留在交付物」三类反例与修法 | `unity-cli` 守卫与 play-mode loop | 原有样例仍绿，新反例能失败 |
| 更新 `verification/screenshot-evidence.md` | 先证明逻辑在推进，再读错误，最后才信截图；截图绑定当前构建与当前帧 | play-mode-verification-loop、visual-scorecard | 样例仍绿；新增「未推进/旧构建/错误未清」三类拒绝 |
| 更新 `verification/frame-time-budget.md` | 先基线、再改动、同口径复测；运行时不可达时列出未验证项 | `optimize-web` | 报告包含基线/候选/差值/假设/未验证项 |

统一纪律（写进模板与测试，不只写在正文）：**每个验证结论要说明来源与时间，验证输出必须晚于它声称验证的最新源码；无法验证的部分列入「未验证/跳过」，不得写成已通过。**

## 3. Skill 与工作流（P0–P1）

1. **新增子技能 `luna-craft`**：放在 `skills/using-luna/references/luna-craft/luna-craft.md`，在 `SKILL.md` 的 Step 1 表与 Step 2 清单中登记。
   - Use when：原型能跑后要做可读性、UI、反馈、声音、外壳与完成度；Not for：只验证逻辑正确性、不做视觉与体验层。
   - 执行：先定三行美术基调 → 做最小 UI 视觉系统 → 第一版可玩循环 → 反馈手感 → 声音/外壳 → 视觉评分并修复 → 报告省略项。
2. **`luna-bootstrap` 吸收「默认路径 + 假设清单」**：在 `SKILL.md` 与 `luna-bootstrap.md` 中先打印默认构建链、目标形态、是否 MCP、是否建任务板等假设，用户可一次覆盖；结果出来后核对假设。来源：`new-unity-project` 的 paved/guided 模式与 assumptions manifest。
3. **`luna-gate` 吸收「完成门槛」**：分三层报告：能跑（探针/驱动）、做完（正反例 + 无错误 + 行为有证据）、能交付（单文件构建产物非空 + 当前构建摘要）。未验证项单列。
4. **`luna-recover` 改为状态路由**：把线性排障步骤改成「项目状态 → 下一步」表（探针失败、输入过期、锁/日志、范围越界、平台路径、构建失败），先只读诊断，再修复。
5. **`SKILL.md` 增加「操作边界」**：动手前确认恢复点；不删用户日志/状态；不把验证代码留进交付物；不静默重试或绕过失败；超时/失败先说清；改公共/全局配置前先问；修复无效先重读入口页。

## 4. 索引与 Skill 发现（P0–P1）

- 在 [using-luna.md](using-luna.md) 增加条目：`reference-craft`（指向 `design/index.md#reference-craft`）与 `luna-craft` 子技能引用；把「需要可读性/反馈/完成度」写入「按现象找入口」。
- 在 [design/index.md](design/index.md) 新增「视觉与完成度」参考层列表，链接 8 篇新页与 4 个样例。
- 在 [README.md](README.md)、[WIKI.md](WIKI.md)、[package.json](package.json) 中更新参考页/样例数量与 `skills` 文件说明。
- 路由规则补一条：视觉/手感问题不再归到「发布前」，而是「原型能跑后」由 `luna-craft` 接。

## 5. 建议实施顺序

**第一批（P0，先做）**

1. 4 篇核心视觉页：`art-bible-palette`、`ui-visual-system`、`game-feel-feedback`、`visual-scorecard`。
2. 2 篇验证页：`playable-loop-proof`、`verification` 现有页的存活/门槛/新鲜度补强。
3. `luna-craft` 子技能 + `SKILL.md` 操作边界 + `luna-bootstrap` 假设清单。
4. 对应 3–4 个 Node 样例与测试，更新版本锁与索引条目。

**第二批（P1）**

5. `ui-state-testing`、`placeholder-art-audio`、`shell-and-flow`、`playtest-instrumentation`。
6. `luna-gate` 完成门槛、`luna-recover` 状态路由、`frame-time-budget` 基线复测。
7. 更新品类页验收与 README/WIKI 文案。

**第三批（P2）**

8. `camera-and-motion` 与更细的品类化视觉指引；在真实原型上做一次前后对比评分，按结果决定是否增加更多样例。

## 6. 总验收

- 参考页从 34 篇增至 44 篇（新增 8 篇 `visual-craft` + 2 篇 `verification`），原有 192 个速查切片 id 不变；参考层全部按七切片结构；`node tools/knowledge-version.mjs --lock` 后 `wiki lint` 通过。
- 样例从 15 个增至 21 个（新增 6 个），全部 `node <file>` 退出 0；`npm test` 仍全绿，`node tools/selfcheck.mjs`、`node bin/luna.mjs check .` 通过。
- `test/reference.mjs` 扩展：新参考页可被检索；另建 20 条「视觉/反馈/UI/完成度」真实问题，前三条命中对应参考页不少于一半。
- `test/index-routes.mjs` 增加视觉与 `luna-craft` 相关路由题，至少 16/20 命中期望入口；`tools/validate-skills.mjs` 通过，并在 `SKILL.md` 中可发现 `luna-craft`。
- `npm pack --dry-run` 包含新增参考页、样例与 Skill 文件。
- 人工/浏览器验收一次：用一个最小 HTML 原型按 `luna-craft` 完成「三行美术基调 + 四状态 UI 截图 + 反馈触发 + 视觉评分」，产出前后对比；无法自动化的部分在报告中写明。

## 7. 不吸收清单（仍保持）

- Unity 实现层：Cinemachine、ParticleSystem、TextMesh Pro、URP/Shader Graph/Render Graph、ProBuilder、Sprite Atlas/Editor、Tile 调色板、AudioMixer 编辑器操作、NavMesh、XR、2D/3D 物理、Unity CLI/Pipeline 命令、编辑器 Console 游标；
- 在线服务与商业化实现：UGS 认证、云存档、Cloud Code、远程配置、成就、通行证、LevelPlay/广告格式 API、IAP/商店 SDK、Vivox、Netcode；
- 版本绑定的官方文档目录与版本升级策略。
- 以上只保留方法层（调色板、反馈时限、状态测试、完成门槛、事件配对、基线复测）并在 HTML 语境中重写。

## 8. 与第一轮的关系

第一轮交付的是「精确索引 + Skill 包 + 速查/参考/样例三层知识库」；第二轮补的是这三层里最容易漏掉、但对「原型是否真的可被理解和验证」最关键的一层：**视觉、反馈、完成度和证据纪律**。两轮都遵守同一约束：不改运行时语义、不维护逐文档元数据、不复制 Unity 内容。

## 9. 实施结果

- **参考层**：新增 `design/reference/visual-craft/` 8 篇（美术基调与调色板、占位素材与占位音、反馈手感、UI 视觉系统、UI 状态测试、外壳与流程、镜头与运动、视觉评分卡）与 `design/reference/verification/` 2 篇（可玩循环端到端证明、试玩埋点与事件注册表）。参考页共 44 篇、308 个参考切片；原有 192 个速查切片 id 与内容不变；`design/catalog.lock.json` 共 500 条，`wiki lint` 通过。
- **样例与模板**：新增 6 个零依赖样例，样例共 21 个，均可在仓库根用 `node <file>` 退出 0。新增 `templates/reference-page.template.md`，把证据来源、生成时间必须晚于最新源码/构建、未验证/跳过项写进模板；`test/reference.mjs` 同步校验这些纪律。
- **现有页面补强**：`webaudio-sfx`、`responsive-canvas`、`pause-state-machine`、`screenshot-evidence`、`frame-time-budget`、`probe-anti-patterns` 与 7 个品类页均按建议更新，保留原有七切片结构与数值断言。
- **Skill 与工作流**：新增子技能 `luna-craft`；`SKILL.md` 增加子技能入口与操作边界；`luna-bootstrap` 增加 A–G 默认路径与假设清单；`luna-gate` 增加「能跑 / 做完 / 能交付」三层门槛；`luna-recover` 改为状态路由；`luna-design` 补视觉参考层入口。子技能共 8 个，`tools/validate-skills.mjs` 通过。
- **索引与发现**：`using-luna.md` 增加 `reference-craft`、`luna-craft` 与视觉/现象入口；`design/index.md` 增加 `reference-craft` 参考层列表与 2 篇验证页；README/WIKI 更新为 44 篇、308 个参考切片、21 个样例、8 个子技能。
- **回归与打包**：`npm test` 107 个检查通过；`node tools/selfcheck.mjs`、`node bin/luna.mjs check .`、`node tools/validate-skills.mjs` 通过；`npm pack --dry-run` 共 241 个条目，包含 44 篇参考页、21 个样例、8 个子技能与模板。检索验收：34/34 个设计问题、20/20 个视觉/完成度问题前三条命中；索引路由：基础 29/29、视觉/完成度 20/20。
- **人工/浏览器验收**：用本机 Google Chrome headless 在临时最小 HTML 原型上完成三行美术基调、四状态（title/playing/paused/ended）× 深浅主题 8 张截图、反馈触发图与改前对照，共 10 张截图，全部在最终 HTML 修改之后生成并绑定到源文件摘要；反馈应用时刻测得 0.0ms（同一 tick），关键配色对比度最低 5.42:1；改前六轴均低于 3，改后六轴均 4/5。临时验收产物在 `/tmp/luna-round2-craft/`（`REPORT.md`、`manifest.json`、`shots/`），不随仓库提交。
- **未验证/跳过**：真实音频输出与合成器呈现延迟、真实键鼠/触控与读屏、Firefox/Safari、移动端横竖屏与 DPI 变化、正式构建链（临时原型是单文件静态页，未执行项目 build）。这些在验收报告里单列，不写成通过。
