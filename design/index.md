# 设计模块 · 索引

> **写代码之前**　用 `luna wiki brief "设计问题"` 选取相关策划条目。先确定玩家要做的选择和放弃方案的条件，再查技术实现。
>
> **助手检索**　已知品类和领域时，直接调用 `luna_knowledge_search`，例如 `{"genre":"塔防","domain":"combat"}`。
>
> **按需展开**　先看速查句。用 `luna_knowledge_get` 按 id 取 `detail=experiment` 等字段。人工查阅时可在下表定位章节。
>
> **按角色派活**时，`luna plan <角色>` 只把角色声明的切片放进上下文包。旧项目仍可用 `luna plan <模块>` 查找推荐篇目。

## 查找和引用切片

在选中的文档里搜索 `<!-- slice:`。锚点独占一行，从下一行开始取内容，直到下一个锚点或文件末尾。每篇都有 `overview`（定位）、`pitfalls`（常见坑）和 `acceptance`（验收判据）。

例如，在 `roles/D4.json` 里配置 `"slices": ["design/12_subsystems#input-pause", "design/11_ai#pathing-budget"]`，D4 就会收到失锁验收示例和寻路预算。文件名可带 `.md`。项目内的同名文档优先，文件不存在时才读取 Luna 自带的编号章节。缺失、重复或内容为空的锚点会阻止派工。

<a id="design-index"></a>
## 这个模块管什么

游戏内容与技术的设计方法：资产怎么造、技术怎么实现、哪里会翻车。
**协作规则不在这里**——派活、闸门、版本、判断在上一层（`../README.md` 与 `../orchestration/`）。

## 策划决策

| 设计问题 | 章节 | 筛选领域 |
| --- | --- | --- |
| 核心循环、取舍、反馈、重玩和原型 | [14_gameplay.md](14_gameplay.md) | gameplay |
| 成本曲线、伤害断点、概率和胜率 | [15_balance.md](15_balance.md) | balance |
| 资源收支、定价、通胀、套利和破产 | [16_economy.md](16_economy.md) | economy |
| 击杀时间、预警、反制、遭遇战和死因 | [17_combat.md](17_combat.md) | combat |
| 灰盒、导航、钥匙门、节奏和检查点 | [18_level.md](18_level.md) | level |
| 动机、认知负担、挫败、回流和访谈 | [19_psychology.md](19_psychology.md) | psychology |

每章六个独立条目。参考链接提供方法背景，具体提案、数值和推翻条件由 Luna 编写，需在目标项目验证。

## 游戏品类

先选主品类，再按问题定位领域。每章不超过 130 行，共六个可独立引用的条目。对照用法见 [策划指南](../WIKI.md)。

| 品类 | 章节 | 选择参数 | 代表性问题 |
| --- | --- | --- | --- |
| RPG | [20_rpg.md](20_rpg.md) | rpg | 队友缺席时还能推进剧情吗 |
| Roguelike 与 Roguelite | [21_roguelike.md](21_roguelike.md) | roguelike | 哪些种子只能靠特定掉落通关 |
| SLG | [22_slg.md](22_slg.md) | slg | 占下首矿会不会锁定胜局 |
| 模拟经营 | [23_management.md](23_management.md) | management | 为什么扩产后仍然无法按期交货 |
| 卡牌 | [24_cards.md](24_cards.md) | cards | 起手至少有一张启动牌的概率是多少 |
| 塔防 | [25_tower-defense.md](25_tower-defense.md) | tower-defense | 路线增加多少覆盖时间才多一次命中 |
| 三消 | [26_match3.md](26_match3.md) | match3 | 连锁落定后没有可交换的组合怎么办 |

[跨品类机制](27_patterns.md) 按条件定位，覆盖联合抽取、固定起手、换牌、技能树、炮塔跟踪和触发循环。

品类章节的六个锚点依次为 `overview`、`tuning`、`resources`、`encounters`、`pitfalls`、`acceptance`。各条的第一个关键词依次为 gameplay、balance、economy、combat、level、psychology。维护时运行 `node test/genres.mjs` 校验品类与领域的对应关系。

## 工程实现

| 你要做的事 | 读这篇 | 行数 |
| --- | --- | --- |
| 不确定整体资产怎么生成、先看全貌 | `00_pipeline.md` | 72 |
| 新增/修改一种程序化贴图；贴图发白/有接缝/发糊 | `01_textures.md` | 128 |
| 金属和布料看起来一样；要调 PBR 参数 | `02_materials.md` | 101 |
| 零件太多、draw call 高；贴图错位 | `03_geometry.md` | 111 |
| 搭/改关卡、加道具；门洞堵死、头顶漏空 | `04_level-props.md` | 106 |
| 做第一人称武器、换弹动画、手部 | `05_weapons.md` | 103 |
| 做敌人外形、步态、死亡动画 | `06_enemies.md` | 116 |
| 做命中/爆炸/曳光/弹壳/贴花；粒子卡顿 | `07_fx.md` | 97 |
| 做枪声/脚步/环境音/音乐；没声音/糊 | `08_audio.md` | 109 |
| 天空、环境光、室内外切换、雨雪雷 | `09_sky.md` | 99 |
| HUD、菜单、屏幕标记、场景文字 | `10_ui.md` | 80 |
| 敌人行为、难度、寻路卡死 | `11_ai.md` | 119 |
| 后处理链、色调映射、曝光、光照对比 | `13_post-processing.md` | 111 |
| 多个子系统并行开发、单跑好集成坏 | `12_subsystems.md` | 97 |

## 工程章节的组合阅读

有些任务天然跨两篇。**最多读两篇**，再多就说明任务没拆开：

| 任务 | 读 |
| --- | --- |
| 材质不够清楚、想调观感 | 02 + 13 |
| 关卡暗、看不清纹理 | 04 + 13 |
| 武器/敌人在暗处看不见 | 05 或 06 + 13 |
| 天气（雨 + 闪电 + 湿滑） | 09 + 08 |
| 命中反馈（特效 + 音效） | 07 + 08 |

## 参考层：从速查到做法

速查切片回答「先试哪个方向」，参考层回答「具体怎么做、怎么验」。参考页在 `design/reference/<主题>/<页面>.md`，同样以 `<!-- slice -->` 锚点被 `luna_knowledge_search` / `luna_knowledge_get` 检索和引用。每页固定七段：何时读我、输入与前置条件、步骤、最小可运行例子、常见失败、验收、来源；可运行样例在 `examples/reference/`。原有 192 个速查切片保持不变，参考层不替代它们。

<a id="reference-runtime"></a>
### HTML 原型运行时

| 页面 | 什么时候读 |
| --- | --- |
| [单文件 HTML 构建](reference/html-runtime/single-file-build.md) | 要把 JS/CSS/资源内联成一个可直接打开的 HTML；处理相对路径、跨域与产物校验 |
| [固定步长主循环](reference/html-runtime/fixed-step-loop.md) | 帧间隔不稳定、暂停后补跑、切后台瞬移或需要可复现步进 |
| [键盘与鼠标输入](reference/html-runtime/keyboard-mouse-input.md) | 要处理按键边沿、失焦清理、画布坐标换算与输入采样 |
| [指针锁与失锁暂停](reference/html-runtime/pointer-lock-pause.md) | 第一人称或鼠标锁定原型的失锁、暂停与恢复 |
| [暂停与状态机](reference/html-runtime/pause-state-machine.md) | 需要显式状态转换表、暂停冻结逻辑与恢复不补时间 |
| [存档与读档](reference/html-runtime/save-and-load.md) | 要设计版本化存档、校验、迁移与损坏降级 |
| [WebAudio 音效](reference/html-runtime/webaudio-sfx.md) | 音效需要用户手势解锁、预加载、复用与静音降级 |
| [响应式画布与可读性](reference/html-runtime/responsive-canvas.md) | 要处理 DPR、缩放、横竖屏、可读字号与最小点击区 |
| [确定性随机与种子](reference/html-runtime/deterministic-random.md) | 需要种子、重放、随机序列与固定步配合 |
| [资源加载与就绪](reference/html-runtime/asset-loading.md) | 要处理预加载、超时、失败上抛与 `__ready` 置位时机 |

<a id="reference-craft"></a>
### 视觉与完成度

| 页面 | 什么时候读 |
| --- | --- |
| [美术基调与调色板](reference/visual-craft/art-bible-palette.md) | 要先定三行美术基调、配色角色、对比度与轮廓语言 |
| [占位素材与占位音](reference/visual-craft/placeholder-art-audio.md) | 没有正式素材时，要让占位图形与程序合成音也像有意设计 |
| [反馈手感](reference/visual-craft/game-feel-feedback.md) | 状态变化 100ms 内没有可见/可听回应，数值瞬跳、命中没分量 |
| [UI 视觉系统](reference/visual-craft/ui-visual-system.md) | 要定字号、间距、层级、状态、过渡与安全边距，避免默认控件感 |
| [UI 状态测试](reference/visual-craft/ui-state-testing.md) | 要覆盖多状态、极端数据、深浅背景与稳定截图，不只截一张图 |
| [外壳与流程](reference/visual-craft/shell-and-flow.md) | 要统一 Title/Paused/Settings/Ended，重开必须回到干净状态 |
| [镜头与运动](reference/visual-craft/camera-and-motion.md) | 镜头跟随、阻尼、死区、震屏上限与角色 idle/移动/落地动作 |
| [视觉评分卡](reference/visual-craft/visual-scorecard.md) | 要按六轴打分、修复低于 3 分的项并留下改前/改后证据 |

可运行样例：[contrast-palette.mjs](../examples/reference/visual-craft/contrast-palette.mjs)、[feedback-timing.mjs](../examples/reference/visual-craft/feedback-timing.mjs)、[loop-shell.mjs](../examples/reference/visual-craft/loop-shell.mjs)、[ui-states.mjs](../examples/reference/visual-craft/ui-states.mjs)。

<a id="reference-verification"></a>
### 验证

| 页面 | 什么时候读 |
| --- | --- |
| [探针契约](reference/verification/probe-contract.md) | 要写 `run` 与 `counterexample`、退出码断言与正反例 |
| [机器可读信号](reference/verification/ready-errors-stats.md) | 要设计 `__ready`、`__errors`、`__fatal`、`__stats` 与防伪就绪 |
| [无头浏览器探针](reference/verification/headless-browser.md) | 要用无头浏览器打开构建产物、等就绪、收集错误与截图 |
| [截图与摘要证据](reference/verification/screenshot-evidence.md) | 要让截图可追溯到当前构建、防止旧图冒充新图 |
| [帧时间与性能预算](reference/verification/frame-time-budget.md) | 要采样帧耗时、算 p99/worst 并设性能红线 |
| [探针反模式](reference/verification/probe-anti-patterns.md) | 探针假通过、只判就绪、写死坐标或没有反例时 |
| [可玩循环证明](reference/verification/playable-loop-proof.md) | 要从 Ready 驱动到胜负、重开并再驱动一次，抓残留状态 |
| [试玩埋点](reference/verification/playtest-instrumentation.md) | 要先声明事件清单，再核对配对、稳定 id、测试标记与无个人信息 |

<a id="reference-simulation"></a>
### 策划试算

| 页面 | 什么时候读 |
| --- | --- |
| [击杀时间 TTK](reference/simulation/ttk.md) | 要算命中数、换弹次数、TTK 边界与最小伤害 |
| [经济可得性](reference/simulation/economy-affordability.md) | 要算净收入、首次购买时间、不可达与目标局数 |
| [起手命中率与卡手](reference/simulation/draw-probability.md) | 要算超几何概率、均匀无放回条件与换牌改判 |
| [塔防覆盖窗口](reference/simulation/coverage-window.md) | 要算单段覆盖的命中次数与下一次命中等待 |
| [成长曲线](reference/simulation/growth-curve.md) | 要算线性成长、首次跨档与目标可达 |
| [路径与关卡节奏](reference/simulation/route-budget.md) | 要把最短路转成时间预算、绕路与钥匙门验证 |

<a id="reference-genres"></a>
### 品类参考

| 页面 | 什么时候读 |
| --- | --- |
| [RPG](reference/genres/rpg.md) | 角色扮演原型的最小切片、成长与剧情分支验证 |
| [Roguelike](reference/genres/roguelike.md) | 种子、单局循环、死亡重开与风险回报 |
| [SLG](reference/genres/slg.md) | 地图、扩张、资源节点与对局节奏 |
| [模拟经营](reference/genres/management.md) | 产线、库存、订单、现金流与瓶颈 |
| [卡牌](reference/genres/cards.md) | 起手、费用曲线、卡手、组合技与牌库构筑 |
| [塔防](reference/genres/tower-defense.md) | 路线、覆盖、放置、升级与波次 |
| [三消](reference/genres/match3.md) | 棋盘、交换、消除、掉落、连锁与死局 |

<a id="reference-troubleshooting"></a>
### 排障

| 页面 | 什么时候读 |
| --- | --- |
| [探针失败定位](reference/troubleshooting/failing-probe.md) | `luna check` 红了、要区分环境、范围、输入与断言 |
| [版本过期与输入重取](reference/troubleshooting/stale-revision.md) | rev 冲突、提交被拒、上游换版与重放 |
| [锁与日志恢复](reference/troubleshooting/lock-and-log-recovery.md) | 任务板状态重建、锁残留、日志与产物断档 |
| [写入范围越界与归属](reference/troubleshooting/scope-and-ownership.md) | scope 越界、`.DS_Store`、跨目录需求与任务板 |
| [跨平台路径与换行](reference/troubleshooting/cross-platform-paths.md) | Windows 路径、`sh` 依赖、CRLF 与 CI 双平台 |

## 每篇的结构

按主题选择结构。

- **策划型**（14 至 27）每章不超过 130 行，六个切片均包含关键词、速查（最多 60 字符）、问题、建议、备选、验证、改判和参考。保留字段格式，供 `luna_design_brief` 读取。
- **工艺型**（01/02/03/04/05/06/09/10/13）：定位 → 流水线 → 关键实现 → 坑表 → 验收判据
- **系统型**（07/08/11/12）：定位 → 关键组成 → 坑表 → 预算/旋钮 → 验收判据

坑表标题可以是「常见坑」「必须避开的问题」「最常坏的三处」，语义相同。

看"坑"那一栏最快：如果症状对得上，直接跳到修法，不用读实现。

## 不看这个模块的情况

- 要定的是"谁写哪块、怎么验收" → 回上一层读 `../README.md` 的编排部分。
- 要查的是本项目的具体接口 → 读项目的 `docs/CONTRACTS.md`，不是这里。
- 要查的是某个具体数值 → 读项目的 `docs/TUNING.md`。

## 新增一篇的规矩

1. 主题必须能一句话说清，且不和现有篇重叠（重叠就并进已有篇）。
2. 单篇 ≤130 行；超过就说明它该拆成两篇。
3. 必须带"坑"表和"验收判据"两节，否则不收。
4. 建完在本页表格里加一行（需求 → 文件 → 行数）。
5. 在每个二级标题前加唯一的切片锚点，名称限英文字母、数字、下划线和连字符。

## 参考页的规矩

1. 参考页只放在 `design/reference/<主题>/<页面>.md`，主题与文件名只使用小写英文、数字和连字符。
2. 每页顶部写 `**主题**`、`**领域**`、`**关键词**` 三行；每个切片的标题下先给一行 `**速查**`，方便 `detail=card` 只返回速查句。
3. 七个切片锚点按顺序写全：`when`、`inputs`、`steps`、`example`、`failures`、`acceptance`、`sources`。
4. `example` 与 `acceptance` 必须能执行：给出真实命令或仓库里存在的样例路径；`failures` 写症状与修法，不写泛泛提醒。验收要写明证据来源与生成时间，验证输出必须晚于最新源码或构建，并列出未验证/跳过项；模板见 [`templates/reference-page.template.md`](../templates/reference-page.template.md)。
5. 新增或修改参考页后先归档旧切片再运行 `node tools/knowledge-version.mjs --lock`，并跑 `test/reference.mjs` 与 `npm test`。
