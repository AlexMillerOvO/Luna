# 占位图形与占位音

**主题**　visual-craft
**领域**　gameplay psychology
**关键词**　占位素材 placeholder 程序化 procedural 图形 icon 图标 合成音 synth WebAudio 音效 sfx 拾取 blip 里程碑 sting 环境底噪 ambient 淡入淡出 fade 5ms 增益 gain 音量通道 默认字体 未完成

> 没有素材不是省略美术与声音的理由：占位图形只要服从调色板、比例与形状语言就是风格；占位音用 WebAudio 现场合成也能有意图。关键是统一规则、触发即有声有色、5ms 淡入淡出与干净的音量通道。

<!-- slice: when -->
## 何时读我

**速查**　缺美术或音频素材，但仍要画面统一、交互有声音时读；用调色板画程序化图形，用 WebAudio 合成占位音。

- 新原型还没有角色、道具、图标或背景素材，需要立刻能看清、能看懂。
- 界面只有默认按钮/默认字体/默认灰，或图标来自不同风格，看起来像临时拼装。
- 还没有任何声音：拾取、命中、按钮没有回应，或只有音量忽大忽小的测试音。
- 要在不下载、不引第三方库的前提下生成短音效、里程碑音与环境底噪。

**不适用**：专业混音、母带、自适应音乐分层与素材授权判断；也不负责生成最终位图素材。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备调色板角色、形状语言与图标网格、缺失素材与待发声交互清单，以及可用 WebAudio 能力和音量通道规划。

- 调色板与形状语言：来自 [美术基调与调色板](art-bible-palette.md)，每个占位图形必须落到某个颜色角色。
- 缺失素材与提示清单：角色、背景、道具、图标、UI 文本，以及拾取、确认、命中、里程碑、环境底噪、UI click 等必须发声的交互。
- 图标规则：统一 16/24/32/48 中的一个网格，统一实心或描边；每个功能有自己的几何图形，一眼可区分。
- WebAudio 能力：`window.AudioContext || window.webkitAudioContext`、振荡器、增益、滤波器与噪声缓冲；首次用户手势解锁，模块加载时不创建上下文。
- 音量通道：`master → music / sfx / ambient`；滑条分别控制 MusicVol 与 SFXVol；静音与 ducking 不能覆盖用户设置。
- 约束：零下载、零第三方依赖；每段占位音 5ms 淡入淡出；单类音效并发上限（如 4–8）；没有音频实现时返回 null 而不抛错。

<!-- slice: steps -->
## 步骤

**速查**　先定占位图形的几何与网格规则，再用四种声音配方现场合成；所有声音走增益通道，首尾 5ms 包络，触发前不等待网络。

1. 占位图形只用调色板颜色与选定形状语言：圆、胶囊、旋转矩形等基础图元即可组成图标与场景物件；统一描边宽度、圆角家族与图标网格。禁止品红占位块、默认中灰与未着色纯白。
2. 角色与道具要留出辨识度：至少两色（主体 + 腹部/面部次色 + 暗部点缀），剪影先立住，再把头部/尾巴/武器等识别特征稍微夸张；有机形体可以微缩放、微倾斜，不要全部与坐标轴对齐。
3. 图标与文字要“像选过”：每个功能用独有几何图标；文字使用选定字体栈、明显字重、少量字距与调色板颜色，必要时加深色描边或阴影，不能交付未着色、无字重、默认字体的白字。
4. 程序化纹理只做少量表面兴趣：条纹、棋盘、点阵、低八度噪声，明度变化控制在 10–15%，全部调色板着色；小纹理保持点采样清晰。别用增加几何来修“未完成感”，先改比例、颜色与轮廓。
5. 素材升级阶梯：图元 + 调色板（永远先做）→ 代码生成纹理/简单倒角（几分钟）→ 外部生成素材只在确实需要时替换；替换时保持同一美术基调与触发规则。
6. 音频图先搭好：首次 `pointerdown` 或 `keydown` 时惰性创建上下文并 `resume()`；`master` 连到输出，`sfx`、`music`、`ambient` 各经增益汇入 `master`。静音改增益、暂停停声不关闭上下文。没有 `AudioContext` 时所有播放调用返回 null。
7. 用这四种配方合成占位音（听感比“测试音”更像游戏）：

| 用途 | 配方 | 备注 |
| --- | --- | --- |
| 拾取 blip | 正弦 880→1320 Hz，90ms 内滑音并快速衰减 | 每次音高随机 ±8%，重复不刺耳 |
| 里程碑 sting | 大三和弦三音上行 523/659/784 Hz，各约 120ms、略微重叠 | 与闪光同刻开始 |
| 环境底噪 | 4–8s 低通噪声循环（棕噪声≈积分白噪声后钳制），低音量 | 可叠加慢速正弦起伏 |
| UI click | 20ms 滤波噪声脉冲 | 按钮点击、选择确认 |
| 所有音效 | 首尾各约 5ms 淡入淡出 | 用指数斜坡到 0.0001，避免生硬爆音 |

8. 每次播放新建节点并在 `ended` 后 `stop()`/`disconnect()`；限制同类并发数，多个来源共用一条音效总线时留出余量防止削波。拾取与点击在触发当帧启动，不等解码、不等网络。
9. 有素材与无素材走同一套触发事件：事件名（pickup、milestone、click）固定，音色实现可替换；随机音高使用可注入的随机源以便测试复现。
10. 留一张默认外观与声音清单：每个图形指向颜色与网格，每个交互指向音效名，每条音效指向通道；没有“待补”的空触发，没有默认控件的痕迹。

<!-- slice: example -->
## 最小可运行例子

**速查**　先跑 contrast-palette.mjs 查占位图形是否落入调色板与默认外观清单，再跑 feedback-timing.mjs 查拾取/里程碑音效的触发时刻。

```sh
node examples/reference/visual-craft/contrast-palette.mjs
node examples/reference/visual-craft/feedback-timing.mjs
```

- `contrast-palette.mjs` 退出 0，断言默认外观清单拒绝未选择字体、默认中灰与缺失状态，形状语言只有一种图标网格与一种填充。
- `feedback-timing.mjs` 退出 0，使用注入的音频接收器断言：`pickup` 声音在触发当刻记录、里程碑 `milestone-sting` 在 0ms 记录，可见与可听回应都在 100ms 内，所有效果结束时回到基线。真实 WebAudio 实现必须满足同一时间契约。

在浏览器中，用户手势之后可以用下面的最小拾取音合成（首尾 5ms 包络）：

```js
function blip(ctx, out, when, gain, pitch) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(880 * pitch, when);
  osc.frequency.exponentialRampToValueAtTime(1320 * pitch, when + 0.09);
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(gain, when + 0.005);
  amp.gain.setValueAtTime(gain, when + 0.085);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
  osc.connect(amp).connect(out);
  osc.start(when);
  osc.stop(when + 0.09);
}
// 首次 pointerdown/keydown 解锁 ctx 之后：
// blip(ctx, sfxBus, ctx.currentTime, 0.15, 1);
```

Node 样例只验证时间与清单，不验证真实音频输出；浏览器里的音频上下文状态与实际发声必须在项目里另行验证或列入未验证项。

<!-- slice: failures -->
## 常见失败

**速查**　至少三类“仍像未完成”：默认灰/默认控件的图形、杂糅风格图标、没有声音或测试音；先修颜色网格与触发，再修合成包络和通道。

- **仍像未完成 1：占位图形是默认灰/默认边框/原色素材**：与调色板无关，也没有形状语言。修法：所有占位图元改为角色 token、统一圆角/描边/网格，跑默认外观清单后重拍。
- **仍像未完成 2：默认字体与原生控件**：白底黑字、蓝色链接、没有字重/字距/状态的按钮。修法：选定字体栈与字重字距，给控件自定义状态、至少 44px 点击区与调色板颜色。
- **仍像未完成 3：图标像临时拼装**：有的实心有的描边、分辨率不一致、不同功能共用一个图标。修法：只用一个网格与一种填充规则，每个功能一个独有几何图形。
- **完全没有声音**：交互只改数据。修法：把 pickup / confirm / click / milestone 绑定到音效层；没有素材就用上面的合成配方；逐条确认事件真的触发了声音。
- **只有测试音**：单正弦长音、首尾爆音、音量不随滑块变化。修法：按四种配方做音高/包络/滤波，首尾 5ms 淡入淡出，所有声音进入对应增益通道。
- **第一次点击没声，第二次才有**：在自动播放策略生效前创建或没有在手势里恢复上下文。修法：惰性创建并 `resume()` 放在首次手势处理里，检查返回的 Promise；失败了在可见界面提示点击恢复。
- **音量滑条失灵或静音后音效复活**：把多个用途接到同一增益，或用同一个参数同时承担用户音量与 ducking。修法：分离总线与 ducking 通道；用户滑条只改总线增益；播放始终走总线。
- **节点泄漏/连点越来越响**：复用已结束的源，或从不 `disconnect`，也无并发上限。修法：每次新建节点、结束时断开、限制并发、保持总线余量。
- **无声卡环境直接抛错**：顶层创建 `AudioContext`。修法：特性检测、惰性创建、返回 null 的静音降级，失败记入错误列表而不阻塞主循环。
- **替换成正式素材后突然过响或风格跳变**：占位音与正式音没有共同响度/包络，或素材未按调色板重着色。修法：先定响度目标与包络，再替换；首次出正式素材时重跑对比度与默认外观检查。

<!-- slice: acceptance -->
## 验收

**速查**　两个样例退出 0；占位音在触发后 100ms 内可见且可听、5ms 包络、通道可静音；占位图形通过调色板与默认外观清单。

- 运行两个样例并断言退出码为 0、输出包含 `ok default-appearance checklist rejects stock font, default gray and missing control states`、`ok pickup gives visible + audible response within 100 ms` 与 `ok milestone layers fire at +0/+50/+400/+1500/+1700 ms`：

```sh
node examples/reference/visual-craft/contrast-palette.mjs
node examples/reference/visual-craft/feedback-timing.mjs
```

- 断言清单：每个占位图形都有颜色角色与网格；每个必须发声的交互都有音效名与通道；默认外观扫描为空。
- 浏览器中（实际执行后记录结果，否则列为未验证项）：首次手势后音频上下文进入 running；拾取、里程碑、按钮、环境底噪各触发一次都能听到，音效时长大于 0，首尾无爆音；静音只让对应总线归零，用户滑块值在取消静音后恢复；暂停时不再持续出声；无音频环境仍能进入首帧且播放调用返回 null。
- 占位画面近景截图：读起来是“刻意的风格”而不是“素材没做完”；否则先改比例、颜色、轮廓与网格，不靠加几何。
- **最低底线**：可读性、对比度与反馈可见必须达到；占位材质/音频的精细度按原型用途取舍。省略的正式美术、混音或浏览器验证项必须逐条报告，不能写成已通过。

<!-- slice: sources -->
## 来源

**速查**　WebAudio 的振荡器、增益、滤波与自动播放规则看 W3C 规范与 MDN；内部切片补合成、信号链与音量预算。

- [W3C · Web Audio API](https://www.w3.org/TR/webaudio/)
- [MDN · Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
- [MDN · OscillatorNode](https://developer.mozilla.org/en-US/docs/Web/API/OscillatorNode)
- [MDN · Autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Autoplay_guide)
- 相关内部切片：`design/08_audio#synthesis`、`design/08_audio#signal-chain`、`design/08_audio#budget`、`design/10_ui#labels`
- 相关参考页：[美术基调与调色板](art-bible-palette.md)、[游戏反馈与数值缓动](game-feel-feedback.md)
