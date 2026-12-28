# UI 视觉系统与状态

**主题**　visual-craft
**领域**　gameplay psychology
**关键词**　UI 视觉系统 visual system 字号 type scale 间距 spacing 4/8/12/16/24/32 状态 normal hover focus pressed disabled 过渡 transition 100-250ms 安全边距 safe margin 最小点击区 hit area 层级 hierarchy 可读性 截图审查

> 先选一句视觉方向，再把颜色、字号、间距、圆角、状态与过渡写成 token。交互元素必须有可区分的正常/悬停/焦点/按下/禁用状态，字号 4–5 档、间距用 4/8/12/16/24/32，留安全边距与至少 44px 的点击区；截图按层级、可读、对齐、缺陷、方向、行为、颜色七项检查。

<!-- slice: when -->
## 何时读我

**速查**　写第一个界面前，或界面层级混乱、字号间距不一、状态难辨、按钮太小、文字压在背景上读不清时读；先立 token 再画控件。

- 新做 HUD、菜单、弹窗或全屏界面，需要先确定视觉方向与一套可复用尺度。
- 界面看起来“能用但不好看”：间距随手、层级靠加粗、按钮/输入框还是默认外观。
- 交互元素只有正常态，悬停/焦点/按下/禁用分不清，键盘操作看不到焦点。
- 按钮小于可点击尺寸、HUD 贴着屏幕边、文字在亮场景上消失；或截图评审没有统一清单。

**不适用**：在浏览器里驱动状态矩阵与保存截图的测试流程看 [UI 状态测试](ui-state-testing.md)；完整设计系统、主题编辑器与品牌重做超出原型层。先有调色板与美术基调，再做这篇。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备一句视觉方向、调色板角色、参考分辨率与断点、4–5 档字号、间距刻度、形状/阴影规则、真实数据与状态清单。

- 视觉方向：一句话说明题材与气质，例如“暖色故事书咖啡馆：粗描边、圆角、琥珀强调”，所有控件服从它。
- 颜色角色：来自 [美术基调与调色板](art-bible-palette.md)：面板 2–3 档、一个主要强调色、语义色（生命/法力/成功/警告/稀有度）、主/次/禁用文字色。
- 参考分辨率与目标：通常以 1920×1080 为参考，再列出实际适配的视口与横竖屏；字号、间距、安全边距都在参考分辨率上定，再按断点缩放。
- 字号体系：4–5 档（如 14/18/24/32/48px）对应 caption/body/label/heading/display；1–2 个字重；说明文字用更暗的颜色而不是更小的字号，不出现比 caption 更小的正文。
- 间距与安全区：4/8/12/16/24/32px 的间距刻度，组件、面板、区块共用；1080p 下 HUD 距屏幕边缘 24–40px；可点击区至少 44×44 CSS 像素。
- 形状与深度：一个圆角家族、与方向匹配的描边宽度（1–2px 利落，4–6px 卡通）、面板的层级/底边/内高光/阴影规则；图标统一一种风格与一个尺寸网格（16/24/32/48 选一）。
- 状态清单与过渡：每个交互元素的 normal/hover/focus/pressed/disabled；悬停与按下的过渡 100–250ms；减少动效时改为即时切换但状态仍可辨。
- 真实内容与上下文：像游戏里会出现的名称、数字、道具、任务描述与最长文案；极端值；放在真实场景/背景上而不是空白色块；有控制器脚本能显示指定状态。

<!-- slice: steps -->
## 步骤

**速查**　先写方向与 token，再定字号层级、间距布局、形状深度与五态；过渡 100–250ms，最后用真实数据与背景截图，按七项清单修到通过。

1. 先写下视觉方向，再建 token 源：颜色、字号角色、间距、圆角、阴影、过渡时长都写成 CSS 自定义属性，组件只引用 token，不散落一次性的 px 与色值。
2. 定字号层级：只保留 4–5 档；生命、弹药、计时、分数等要扫一眼读出的值用最大最粗的数字，上方配小号、带字距的大写说明；正文与说明只用常规/粗体两个字重；说明文字靠降低对比度而不是缩小字号。
3. 按刻度排布局：所有 padding、margin、gap 从 4/8/12/16/24/32 取；同类面板内边距一致；HUD 留在安全边距内并对齐共同边与基线。全屏菜单（设置、背包、技能树）占参考宽度约 70–85%，用足够行数或侧栏预览填满，而不是缩字号硬塞或留下大片空白。
4. 用空间分组，线框只用来补充分隔；先保证最重要的信息最大、最亮、位于玩家自然视线处（HUD 在角落，提示在中央）。
5. 定形状与深度：一个圆角家族贯穿控件；用叠层面板、深色底边、内高光与阴影表现层级；每个不同事物有自己的图标，所有图标同风格、同网格；不要让两个不同功能共用同一图标。
6. 给每个交互元素做五态表，并保证“看得出来 + 行为不同”：

| 状态 | 触发 | 视觉差异 | 行为 |
| --- | --- | --- | --- |
| normal | 默认 | 基准表面与文字 | 可点击 |
| hover | 指针悬停 | 表面明度变化或强调色描边、轻微抬升 | 指针样式改变，不移动布局 |
| focus | 键盘/手柄聚焦 | 2–3px 高对比焦点环，亮度对比至少 3:1 | 不依赖悬停即可操作，焦点可见 |
| pressed | 按下或按住确认键 | 更深表面、内阴影或 1px 位移 | 触发一次，不重复触发 |
| disabled | 暂不可用 | 降低表面与文字对比，但文字仍至少 3:1 | 不响应点击/悬停，给出不可用语义 |

7. 五态必须彼此可区分；焦点环不能被 `outline: none` 无声删掉；多个状态不能只靠细微色差。所有过渡 100–250ms，且不在过渡中途截图评审；减少动效时去掉位移与长过渡，但保留不同状态的明暗/描边/文字差别。
8. 为数值变化加反馈：生命下降时脉冲、分数计数上升、拾取时弹一下、面板打开时淡入或滑入；按钮点击/选择预留音效绑定占位。规则与时序见 [游戏反馈与数值缓动](game-feel-feedback.md)。
9. 用可信的内容与上下文：真实感的名称、数字、稀有度与任务文字；把界面放在简单场景/背景上，HUD 至少在深、浅两种背景上各看一次；用控制器脚本让数值滚动、计时运行、状态可指定，截图才诚实。
10. 截图按顺序过七项：层级（眯眼看最重要的信息是否最先跳出）、可读（每段文字在真实背景上过对比度且不低于 caption 字号）、对齐与间距（共同边、基线、刻度）、缺陷（裁切/重叠/拉伸/空白/出屏）、方向（是否与选定气质一致）、行为（悬停/按下/禁用/数值变化可见；需要时再拍一张状态图）、颜色（颜色是否服务元素意图）。先修最显眼的一项，重拍，通常两三轮即可。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行 ui-states.mjs，检查字号/间距 token、五态×深浅背景对比、焦点环、100–250ms 过渡与 44px 点击区，并生成后清理静态 HTML 审查片段。

`examples/reference/visual-craft/ui-states.mjs` 导出 `TYPE_SCALE`、`SPACING_SCALE`、`STATES`、`THEMES`、`stateMatrix()`、`reviewChecklist()` 等；脚本在系统临时目录生成审查 HTML，验证后立即删除。

```sh
node examples/reference/visual-craft/ui-states.mjs
```

预期退出码 0，输出包含：

- `ok type scale has 5 steps (14/18/24/32/48px) and spacing uses 4/8/12/16/24/32 in real layout roles`
- `ok transitions stay within 100-250 ms; reduced-motion override is 0 ms; safe margin is 24px`
- `ok 5 states x 2 backgrounds pass: enabled text worst 11.38:1, disabled worst 4.40:1`
- `ok each theme has five distinct states, focus rings >= 3:1 against surface and page, disabled stays readable`
- `ok static HTML review has 10 forced-state cells + live states ... and is cleaned from temp`
- `ok screenshot review checklist covers hierarchy, readability, alignment, defects, direction, behavior and color`

生成的 HTML 用强制属性并排展示状态，便于逐格截图：

```html
<section data-theme="dark">
  <button type="button" class="button" data-state="normal">Continue</button>
  <button type="button" class="button" data-state="focus">Continue</button>
  <button type="button" class="button" data-state="disabled" aria-disabled="true">Continue</button>
</section>
```

<!-- slice: failures -->
## 常见失败

**速查**　读不清先查字号与背景，层级乱先查字号角色，间距乱先查 token 刻度，状态难辨先查五态差异，截图问题先查是否在过渡中途。

- **字号太多或太小，层级靠堆字重**：caption 小于 14px、同一屏出现七八种字号。修法：收到 4–5 档并绑定角色；次要信息降对比度而非降字号；缩略图与真实分辨率各看一次。
- **间距随手、边缘对不齐**：出现 13px/18px 这类不在刻度上的值。修法：所有 padding/margin/gap 只从 4/8/12/16/24/32 取，同类面板统一内边距，边与基线对齐。
- **hover 与 normal 几乎一样、pressed 没有位移**：用户不知道点没点上。修法：用表面明度差、强调色描边、内阴影/位移或阴影区分；过渡限制在 100–250ms。
- **disabled 看起来照样能点，或文字完全消失**：修法：disabled 要降低对比并移除交互反馈，同时保留至少 3:1 的标签可读性；用 `aria-disabled`/`disabled` 表达语义。
- **键盘看不到焦点**：全局 `outline: none` 或只给 hover 样式。修法：为 `:focus-visible` 提供 2–3px 焦点环，分别对表面和页面背景达到至少 3:1；用 Tab 键走一遍所有控件。
- **按钮太小或 HUD 贴边**：可点击区小于 44×44，手指或手柄容易误触/点不到。修法：扩大可点击区（可只扩大透明命中区），HUD 保持在 1080p 下距边 24–40px；实际触控/手柄再测。
- **文字压在亮部画面消失**：修法：加不透明度足够的背板、阴影或描边，或换成在两种背景上都够对比的文字；深、浅背景各截一帧，不用一种背景代表全部。
- **长名字、满值或空值撑坏布局**：修法：提前用最长名称、最大数字、空进度制作状态；允许换行/省略并设最小尺寸；空进度条断言轨道而不是填充宽度。
- **过场中途被截成“样式错误”**：修法：等过渡结束（模拟时间推进到所有过渡之后或监听 `transitionend`）再截图；减少动效时改用即时切换但保持状态差异。
- **面板很空、数据像占位**：修法：全屏面板撑到参考宽度 70–85%，用真实行数或预览侧栏填充；背景用真实场景/遮罩，不用纯白空页。
- **只评“好不好看”，不评行为**：修法：按七项清单逐项写通过/缺陷，单独再拍一张悬停/按下或数值变化状态；修最显眼的问题后重拍。

<!-- slice: acceptance -->
## 验收

**速查**　ui-states.mjs 退出 0，五态×两背景全部通过并输出六条 ok；一页状态表与截图清单齐全；真实界面按参考分辨率、按状态与背景逐格截图检查。

- 运行样例并断言退出码为 0、输出包含上述六条 `ok`；样例断言字号 5 档、间距严格为 4/8/12/16/24/32、五态×深浅背景共 10 个单元全过阈值、焦点环对表面与页面至少 3:1、最小点击区 44px、安全边距 24px、过渡均在 100–250ms、减少动效为 0ms、静态 HTML 恰好 10 个强制状态格且临时目录被清理：

```sh
node examples/reference/visual-craft/ui-states.mjs
```

- 交付一页 UI 状态表（normal/hover/focus/pressed/disabled 的触发、视觉与行为）和一页截图审查清单（层级/可读/对齐/缺陷/方向/行为/颜色）。
- 真实界面在参考分辨率（如 1920×1080）下截图：所有正文不小于 caption 档、按钮可点击区至少 44×44、安全边距在 24–40px、没有裁切/重叠/出屏；悬停、焦点、按下、禁用状态与数值变化各有一张可见证据；深、浅两种真实背景都通过可读性检查。
- 过渡结束后再截；减少动效模式下状态仍可辨；评审七项逐项给结论，低分项修完并重拍后才算完成。人眼评审无法自动化的部分，若未执行必须列为未验证项。
- **最低底线**：可读性、对比度与反馈可见不可省略。字号/间距体系的完备度、阴影、图标与过渡等成品级打磨按原型用途取舍，省略项必须逐条报告。

<!-- slice: sources -->
## 来源

**速查**　对比度、非文字对比与最小点击区看 WCAG；过渡与减少动效看 MDN；内部切片补 UI 组成、标签与验收。

- [W3C · WCAG 2.1 Contrast (Minimum)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html)
- [W3C · WCAG 2.1 Non-text Contrast](https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast.html)
- [W3C · WCAG 2.1 Target Size](https://www.w3.org/WAI/WCAG21/Understanding/target-size.html)
- [MDN · CSS transitions](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_transitions/Using_CSS_transitions)
- [MDN · prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
- 相关内部切片：`design/10_ui#overview`、`design/10_ui#components`、`design/10_ui#labels`、`design/10_ui#acceptance`
- 相关参考页：[美术基调与调色板](art-bible-palette.md)、[UI 状态测试](ui-state-testing.md)
