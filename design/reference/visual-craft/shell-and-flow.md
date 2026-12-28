# 外壳与流程状态机

**主题**　visual-craft
**领域**　gameplay psychology
**关键词**　外壳 shell 状态机 state machine Title Running Paused Settings Ended 暂停 pause 设置 settings 结束 ended 重开 restart 计数 count 清理 cleanup 过渡 fade 标题

> 让一台状态机独占 Title、Running、Paused、Settings、Ended；每个界面都是当前状态的表现。暂停冻结游戏时钟但保留界面运动，设置返回打开它的界面，结束后展示本局数据；重开先让旧局失效并清空全部状态，再计数、回到标题并开始新的一局。

<!-- slice: when -->
## 何时读我

**速查**　原型开机直接进游戏、暂停后乱掉、设置不回原处、重开还有旧分数或要补标题/结束界面时读；用一台状态机收拢流程。

- 载入就进入玩法、没有标题界面；或结束后只停住，没有结算与重开路径。
- 暂停/继续会出现逻辑没冻住、界面也卡住、音频没变化，或切标签页回来时间突然补跑。
- 重开后分数、道具、计时器或特效残留；暂停中重开不算次数，或设置关闭后回到错误界面。
- 需要验证完整流程、状态转换表、暂停遮罩与干净重开。

**不适用**：存档格式与版本迁移、指针锁定/失锁细节、关卡流程与任务脚本；这些由对应运行时或关卡参考处理。开场演出、手感触感见 [游戏反馈与数值缓动](game-feel-feedback.md)。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备统一的状态与事件清单、要清理的本局字段、运行代号、各界面表现（标题/暂停/设置/结束）、音频总线与过渡遮罩。

- 状态清单：`Title`、`Running`、`Paused`、`Settings`、`Ended`；事件如 `start`、`pause`、`resume`、`openSettings`、`closeSettings`、`end`、`restart`、`toTitle`。每个事件只在合法状态下生效，其余拒绝并计数。
- 状态转换表：`start` 只从 Title、`pause` 只从 Running、`resume` 只从 Paused、`end` 只从 Running、`restart` 从 Paused/Ended、`openSettings` 从 Title/Paused、`closeSettings` 回到打开它的状态；Title 的“开始”与重开后的“开始”走同一入口。
- 本局字段清单：分数、等级、经验、用时、背包/已收集、待播反馈、计时器/冷却、结果、镜头和角色状态；要能一项项清空。另备运行代号（run id/generation），拒绝旧回调写入。
- 各界面表现：Title 用实时游戏场景作背景并隐藏 HUD；Paused 用调色板深色半透明遮罩和 Resume/Restart/Quit；Settings 用音量滑条与减少动效开关；Ended 显示胜负、分数/等级/用时与 Restart/Title。
- 标题布局与配色：游戏名居中约 60% 屏高、最大字号；提示行居中约 25% 屏高、小号带字距；名称用强调色加深色阴影，提示用中性亮色约 70% 不透明度，文字底下的暗角用调色板最深色 60–80% 不透明度、不用纯黑。
- 音量与持久化：`master → music / sfx / ambient` 通道；MusicVol/SFXVol 分别绑定滑条；暂停时 ducking 约 −6dB 走独立通道或独立参数，不能覆盖用户滑条；音量/减少动效等偏好与单局状态分开保存。
- 输入与时钟：玩法用游戏时钟、暂停/设置冻结；界面过渡、提示脉冲与淡入用未缩放时钟；Esc/手柄返回、焦点初始位置与返回原触发点；切后台/失焦是否自动暂停。
- 过渡：每次状态改变经过约 0.3s 的调色板颜色全屏淡入淡出；必须有开始与结束，结束后遮罩完全退场。
- 截图与验证计划：Title/Paused/Settings/Ended 各一张，重开前后各一张本局数据；流程断言与重开计数。

<!-- slice: steps -->
## 步骤

**速查**　用一张转换表驱动五个状态；标题叠在实时场景上，暂停冻结逻辑并压暗音频，设置回到打开者，结束展示结算；重开先失效旧局清空数据、计数，再回标题开始新局。

1. 只留一台状态机与一张转换表：

```text
Title --start--> Running
Running --pause--> Paused
Paused --resume--> Running
Running --end--> Ended
Title/Paused --openSettings--> Settings --closeSettings--> opener
Paused/Ended --restart--> Title   (restartCount += 1, 旧局失效并清空)
Paused/Ended --toTitle--> Title   (放弃当前局，不计重开)
```

   不在任何组件里再存第二份 `isPaused`/`isPlaying` 布尔；状态机拒绝非法事件且不改状态。
2. Title 表现：背景是正在运行的游戏场景（暂停或慢慢平移/呼吸），隐藏 HUD；游戏名居中约 60% 屏高、全屏最大字号，提示行在约 25% 屏高、小号带字距。名称、提示、暗角都取调色板角色；2D 背景用慢视差平移（约 0.5 单位/秒，各层不同速度），不要用静态占位图。提示透明度在 0.5↔1.0 间以约 1.6s 周期用未缩放时钟脉动，让它看起来可交互。
3. Paused：冻结游戏时钟；叠加调色板深色半透明遮罩；提供 Resume（继续）、Restart（重开）、Quit（回标题）；暂停时音乐与音效走单独 ducking 通道降约 6dB，不改变滑条值。首焦点放在 Resume，Esc/手柄返回等于 Resume；暂停期间界面过渡与提示仍用未缩放时钟。失焦/切后台可自动暂停；恢复时不补跑暂停期间的时间。
4. Settings：Music 与 SFX 滑条分别绑定到对应增益通道；绑定前确认通道存在，没有音频实现时禁用滑条并显示说明，而不是让滑条空转；减少动效/震屏开关也放在这里。从 Title 打开就回 Title，从 Paused 打开就回 Paused（记录打开者）；打开期间冻结游戏时钟，关闭后恢复原来的遮罩/状态；偏好写入持久存储，不进入本局数据。
5. Ended：游戏时钟停止；用里程碑式表现显示胜/负横幅（闪光→音效→横幅），再显示本局分数、等级、用时与 Restart/Title；保持结算直到玩家选择。横幅期间不再推进玩法，结束后输入可用；按钮保持可点击尺寸与焦点顺序。
6. 重开要做干净：把旧局标记失效并清空——分数/等级/经验/用时归零，背包、待播反馈、计时器与效果数组清空，结果清空，镜头和角色回到初始位置，旧回调因运行代号不匹配被拒绝；`restartCount += 1`；转换到 Title。下一次 `start` 创建带新运行代号的新局，数据全为初始值；音量/减少动效等偏好保留。
7. 所有状态改变经过一个约 0.3s 的全屏淡入淡出遮罩（颜色取调色板最深值），用未缩放时钟；过渡结束时遮罩透明度精确为 0 且可移除；不要硬切，也不要在过渡结束后还拦截输入。减少动效时缩短过渡，但保留状态变化与遮罩的结束清理。
8. 音频生命周期：首次用户手势解锁/恢复音频上下文；暂停时按上一条压暗通道，恢复时写回原增益；静音通过增益而不是关闭上下文；进入设置不重复创建上下文或叠加音源。
9. 验证流程并留证：按状态顺序驱动并逐步断言当前状态、是否冻结游戏时钟、界面是否仍可过渡；重开后断言旧局全部字段清空且写入被拒，新局数据归零、`restartCount` 增加；再走一次 start/pause/end，确认不会残留上一轮遮罩或音频状态。截取 Title/Paused/Settings/Ended 四态与重开前后对比。
10. 报告写清：哪些状态与界面已验证、重开计数与字段清理证据、音频滑条/暂停 ducking 的检查结果、未验证的平台/输入方式与省略的打磨项。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行 loop-shell.mjs，驱动 Title→start→pause→Settings→close→resume→end→restart→start，断言状态、重开计数、旧局清空与非法事件拒绝。

`examples/reference/visual-craft/loop-shell.mjs` 导出 `STATES`、`TRANSITIONS`、`nextState` 与 `ShellMachine`；只有一张转换表，所有本局字段与界面状态都在同一个机器里。

```sh
node examples/reference/visual-craft/loop-shell.mjs
```

预期退出码 0，输出包含：

- `ok title -> start -> pause -> resume -> end lands in Title/Running/Paused/Ended with the same run`
- `ok restart increments restartCount, disposes the old run and clears score, xp, level, time, items, feedback and timers`
- `ok a second start creates a fresh run and rejects stale writes; pause restart also counts`
- `ok settings returns to its opener (Title or Paused) and invalid events are rejected`
- `ok one transition table owns Title/Running/Paused/Settings/Ended`

样例中 `restart` 先把旧局处置掉并回到 Title（计数加一），随后的 `start` 才创建新局；这也解释了为什么同一入口既能开始新游戏，也能在重开后干净开始。若产品选择“重开直接回到 Running”，仍应先完成同样的失效、清空与新建，再从新的 Running 继续验证；不要跳过清理。

<!-- slice: failures -->
## 常见失败

**速查**　没有标题先补外壳；重开有残留先清旧局并拒绝旧回调；暂停错乱先分时钟；设置回错界面先记打开者；音频不随暂停先查增益通道与解锁。

- **开机直接进玩法**：没有标题外壳，交付物像演示。修法：补上 Title 状态、实时场景背景、标题/提示与开始动作；隐藏游戏 HUD。
- **两套状态变量互相打架**：暂停布尔、玩法枚举、界面标志各自更新，出现“暂停了还能打”或“设置了还在计时”。修法：只保留一台状态机与一张表，删除其余布尔；所有界面从当前状态派生。
- **重开后分数、道具、计时器还在**：只重置了分数或只清空了一个数组。修法：用字段清单逐项清零/清空，标记旧局失效并递增运行代号；旧回调写入必须被拒绝；测试第二次开始时新局全为零。
- **重开不计数或暂停中重开不算**：只在 Ended 处理重开。修法：Paused/Ended 的 restart 都走同一个“计数 + 处置旧局 + 回 Title”分支；断言计数递增。
- **暂停冻住了界面，或没冻住游戏**：一个时钟或一个时间倍率控制所有东西。修法：拆开游戏时钟与未缩放时钟；暂停时只冻结玩法，菜单/提示脉冲/淡入淡出继续按未缩放时间推进；恢复不补时间。
- **设置关闭后回错界面**：从 Paused 打开设置却回了 Title，或忘记恢复遮挡。修法：记录打开者并在 `closeSettings` 返回它；设置打开期间冻结游戏时钟；从两种入口各测一次。
- **暂停后音频继续响或恢复后声音变小**：没有压低通道，或 ducking 改了用户滑条。修法：用独立的 ducking 增益/参数，恢复时精确写回原值；绑定滑条前检查通道存在。
- **第一次点击没声音、切后台回来时间跳跃**：没有在用户手势里解锁音频；切后台期间游戏继续计时。修法：首次手势创建/恢复上下文；失焦切后台自动暂停，回来后继续而不补跑。
- **过渡硬切、遮罩卡住不消失**：状态一改就清空遮罩，或过度结束时仍拦截点击。修法：用一个遮罩时间线，未缩放时钟推进，结束精确到透明度 0 并解除输入拦截；减少动效时缩短而非省略清理。
- **暂停/设置里键盘焦点丢失或困住**：无初始焦点、Tab 顺序混乱、关闭后焦点没回到触发处。修法：打开时聚焦首按钮，Esc/返回关闭，关闭时恢复原焦点；键盘与手柄各走一遍。
- **重开后旧计时器又加分**：闭包/计时器仍持有旧局对象，运行代号没有检查。修法：旧局失效、代际校验、回调进入前确认仍为同一代局；测试重开后等待若干秒再断言分数不变。

<!-- slice: acceptance -->
## 验收

**速查**　loop-shell.mjs 退出 0 并输出五条 ok；真实流程按 Title→start→pause→resume→end→restart→start 驱动，断言状态、重开计数、旧局清空、新局归零与设置返回打开者。

- 运行样例并断言退出码为 0、输出包含上述五条 `ok`；样例断言暂停/设置冻结本局时间但 UI 仍推进、`restartCount` 递增、旧局对象失效且分数/经验/等级/时间/背包/反馈/计时器全部清空、旧局写入被拒、新局 id 不同且全为零、Settings 从 Title/Paused 都回原处：

```sh
node examples/reference/visual-craft/loop-shell.mjs
```

- 真实页面流程：驱动 Title → start → pause → resume → end → restart → start（可插入 Settings 往返），每步断言当前状态与界面一致；暂停时游戏不再推进、重开后旧数据为零、第二次重开计数为 2、旧局异步回调不再写入。
- 截图留证：Title（实时场景背景、HUD 隐藏、标题与提示配色正确）、Paused（遮罩与 Resume/Restart/Quit 可见）、Settings（两个音量滑条与减少动效开关）、Ended（胜负横幅与本局数据、Restart/Title），以及重开前后对比；保存到 `docs/shots/` 并绑定当前构建摘要。
- 音频与输入：暂停时通道按约 −6dB 压暗、恢复后回到滑条值；设置滑条确实改变对应通道；键盘/手柄能进入并离开暂停与设置，焦点可见；切后台自动暂停。浏览器未执行的部分列为未验证项。
- **最低底线**：可读性、对比度与反馈可见必须达到。标题演出、转场与菜单的成品级打磨按原型用途取舍，省略或未验证的项逐条报告；重开清理、暂停冻结与状态一致性不能省略。

<!-- slice: sources -->
## 来源

**速查**　自动播放与手势解锁、页面可见性与 WebAudio 看 MDN，状态机模式看 Game Programming Patterns；内部切片补菜单、玩法与验收。

- [MDN · Autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Autoplay_guide)
- [MDN · Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)
- [MDN · Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
- [Game Programming Patterns · State](https://gameprogrammingpatterns.com/state.html)
- 相关内部切片：`design/10_ui#menu`、`design/10_ui#acceptance`、`design/14_gameplay#overview`
- 相关参考页：[游戏反馈与数值缓动](game-feel-feedback.md)、[镜头与角色动作](camera-and-motion.md)
