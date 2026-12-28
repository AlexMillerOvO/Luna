# 镜头与角色动作

**主题**　visual-craft
**领域**　gameplay level psychology
**关键词**　镜头 camera 跟随 follow 边界 bounds 阻尼 damping 死区 dead zone 前瞻 lookahead 震屏 shake 上限 可关闭 动作 motion idle 呼吸 落地 squash 减少动效 reduced motion 回基线

> 镜头是手感的一半：用阻尼、死区与前瞻跟随目标，并把视野限制在关卡边界内；震屏要有上限、可关闭、结束归零。角色不能像棋子一样平移：待机呼吸、移动摆动、落地压缩与停步过渡都得有，减少动效时保留状态提示，所有动作结束后回到基线。

<!-- slice: when -->
## 何时读我

**速查**　做第一个玩法镜头、镜头瞬移或看到关卡外、角色滑行像棋子、震屏停不下来，或要加减少动效开关时读。

- 要引入会跟随角色的镜头，需要决定死区、阻尼、前瞻与边界裁剪。
- 角色移动时整块平移、待机完全静止、停步卡在最后一帧，或落地没有重量。
- 震屏把镜头基准带偏、多段震动叠加失控、关不掉或没有减少动效选项。
- 暂停后镜头/角色还在动，或切到高刷新率屏幕时速度变了。

**不适用**：复杂遮挡剔除、电影化运镜、轨道相机控制系统；纯逻辑与碰撞的正确性用探针验证。先有可移动的角色与关卡边界，再读这篇。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备视口与缩放、关卡边界、目标位置与速度、镜头基准与跟随参数、震屏/Gait/Idle/落地参数，以及游戏时钟与减少动效偏好。

- 视口：Canvas 的 CSS 尺寸、DPR、每世界单位的像素数（zoom）；镜头可见半宽/半高由视口与缩放换算。
- 关卡边界：`minX/maxX/minY/maxY`；若关卡本身小于视口，镜头固定居中，不硬套裁剪公式。
- 跟随目标：世界坐标中的位置与速度；出生点直接对齐，不做“从原点飞过来”的阻尼；暂停时目标速度视为 0。
- 镜头跟随参数：水平/垂直阻尼时间常数（例如 τx≈0.12s、τy≈0.08s，以观感调）；死区大小（建议约占屏宽/屏高 5–10%，或等价的世界单位矩形）；前瞻时间 0.5–1s（按速度乘算）；每帧 `dt` 上限（如 0.05s）。
- 震屏参数：幅度上限（例如每轴 8 CSS px）、持续时间（约 180ms）、衰减曲线、频率/相位、是否启用；震屏基准偏移必须为 0，且与镜头基准分开存。
- 角色动作参数：归一化速度 `speed/maxSpeed`；待机呼吸周期约 2s、幅度约身高的 ±2%，尾巴/耳朵慢摆约 0.3Hz、±8°；满速步态起伏约 2.5Hz；摆臂/摆腿反相；加速度前倾约 8°、转向侧倾约 5°；跳跃上升拉伸 y≈1.1；落地压缩 y≈0.85、xz≈1.1 持续约 0.1s；次级动作滞后 0.05–0.1s；头部注视夹角约 60°并带阻尼。
- 变换结构与基线：身体/四肢/尾巴的父子变换或 Canvas 绘制组；记录初始缩放、旋转与位置，结束动画时回到它，不用写死的 1。
- 时钟与无障碍：游戏时钟用于玩法镜头与角色（暂停冻结）；UI 提示用未缩放时钟；`prefers-reduced-motion` 或显式“减少动效/关闭震屏”开关；开关状态可持久化。

<!-- slice: steps -->
## 步骤

**速查**　世界坐标里跟随：目标越出死区才更新、按速度前瞻、用指数阻尼收敛并夹进边界；震屏走独立衰减通道；角色按速度叠加呼吸/步态/倾斜/落地，停止时 0.3s 混回待机。

1. 镜头以一个世界坐标中心表示，绘制时换算到屏幕：`screen = (world - camera) * zoom + viewportCenter`。出生/重开时把镜头中心直接设到跟随目标（再夹入边界），不要从旧位置缓动过来。
2. 跟随目标先过死区：目标在镜头中心附近的小矩形内时，期望位置保持不动，避免呼吸或微小抖动引起镜头漂移。超出死区后再计算期望位置，并加上速度前瞻（`lookAhead` 秒，夹在合理范围）；方向反转时要阻尼，不要瞬间甩镜头。
3. 用与帧率无关的指数阻尼收敛，不使用固定每帧百分比：

```js
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const damp = (current, target, tau, dt) => current + (target - current) * (1 - Math.exp(-dt / tau));

function updateCamera(cam, target, velocity, view, bounds, tuning, dt) {
  const step = Math.min(dt, 0.05);
  const halfW = view.w / 2;
  const halfH = view.h / 2;
  const minX = bounds.minX + halfW;
  const maxX = bounds.maxX - halfW;
  const desiredX = clamp(target.x + velocity.x * tuning.lookAhead, minX, maxX);
  const desiredY = clamp(target.y, bounds.minY + halfH, bounds.maxY - halfH);
  cam.x = damp(cam.x, desiredX, tuning.tauX, step);
  cam.y = damp(cam.y, desiredY, tuning.tauY, step);
  cam.x = clamp(cam.x, minX, maxX); // 阻尼之后再夹一次，保证视野不出界
  cam.y = clamp(cam.y, bounds.minY + halfH, bounds.maxY - halfH);
  return cam;
}
```

4. 边界裁剪在阻尼之后执行；如果关卡宽度小于视口，直接 `cam.x = (minX + maxX) / 2`，纵向同理。检查四个角与最窄/最短关卡，视野内不应出现关卡外的空洞、黑边或墙面内部。
5. 阻尼按轴调：横版平台通常水平“松”、垂直“紧”（跟随更快），让跳跃时镜头不被带得上下猛甩。镜头只跟位置，不继承角色朝向；角色掉头时镜头不应跟着旋转。观感目标是镜头会“落定”而不是瞬移，也不是永远追不上。
6. 震屏单独做一个偏移通道：`offset = baseOffset + envelope(t) * wave`，每轴幅度不超过上限，随时间单调衰减，到持续时间精确回到 `{x: 0, y: 0}`。多次命中取最大强度或受限叠加，不能无上限累加；镜头基准不加震屏。
7. 震屏可关闭且默认尊重减少动效：开关打开时偏移立即为 0，不保留“隐形”幅度在恢复后弹出；关闭震屏不影响命中反馈的可见部分（描边、数字、粒子或声音）。状态切换/重开时清掉旧震动。
8. 角色动作从归一化速度驱动，逐层叠加：

```text
idle:   身体呼吸 sin(2πt/2.0s) × ±2% 身高；尾巴/耳朵约 0.3Hz、±8°
move:   步态起伏 sin(2πt·2.5Hz) × 幅度 × speedN；四肢相位相反
        起步/加速向前倾约 8°，转向侧倾约 5°，用阻尼收敛
        head look 朝移动/兴趣点，夹角夹到 ±60°，带阻尼
jump:   上升期纵向拉伸约 1.1；落地 y 压到约 0.85、xz 放到约 1.1，约 0.1s 回弹
follow: 尾巴、耳朵、披风等滞后父级 0.05–0.1s（指数阻尼）
stop:   步态幅度在约 0.3s 内混到 0，随后交给待机呼吸；禁止硬停
```

9. 用 Canvas 时把各部件放在可变换的绘制组里，用 `save/translate/rotate/scale/restore` 层叠；用 DOM 时用 transform 分组。像素风在最后一步把最终绘制位置按设备像素对齐，避免亚像素抖动叠加阻尼后看起来“沙沙响”。
10. 暂停：玩法镜头跟随、角色步态与次级动作跟随游戏时钟冻结；暂停菜单自己的过渡用未缩放时钟。减少动效开启时，关掉震屏、步态起伏、前倾与视差等大幅运动，保留状态可辨的待机/落地短提示与所有功能反馈，不把“减少动效”做成“角色静止、界面冻结”。
11. 验证采样要避开混叠：步态 2.5Hz 时不要按整数秒采样（1s 正好是 5 个半周期，可能拍回同一相位）；用约 0.7s 与 1.3s 的错开时刻比较姿态，或用模型按时间采样身体位移与一个肢体转角，三次必须不同。停步后隔 0.5s 再采两次仍应不同（已交给待机呼吸），否则是混出失败而不是“角色没动”。
12. 记录触发前基线，逐项断言回基线：镜头在目标停止后收敛进边界并在容差内不再动；震屏结束偏移为 0；角色落地压缩结束回到基础缩放；停步 0.3s 后步态幅度为 0 而待机仍有呼吸；暂停时玩法时钟不变。最后用移动中的真实帧与机器采样相互印证。

<!-- slice: example -->
## 最小可运行例子

**速查**　跑 loop-shell.mjs 与 feedback-timing.mjs 验证暂停冻结、震屏上限/关闭/归零，再跑内嵌 Node 片段验证镜头夹在边界内并收敛。

```sh
node examples/reference/visual-craft/loop-shell.mjs
node examples/reference/visual-craft/feedback-timing.mjs
```

- `loop-shell.mjs` 退出 0：暂停时对局时间冻结、界面仍推进；重启清空本局。
- `feedback-timing.mjs` 退出 0：输出包含 `ok hit-stop slows only game time; screen shake is capped, switchable and returns to zero`，并断言震屏峰值不超过上限、关闭为 0、结束后偏移为零。

镜头边界与收敛可直接内嵌运行（退出 0 输出一行 `ok`）：

```sh
node --input-type=module -e '
import assert from "node:assert/strict";
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const damp = (current, target, tau, dt) => current + (target - current) * (1 - Math.exp(-dt / tau));
const view = { w: 320, h: 180 };
const bounds = { minX: 0, maxX: 1000, minY: 0, maxY: 600 };
const minX = bounds.minX + view.w / 2, maxX = bounds.maxX - view.w / 2;
const minY = bounds.minY + view.h / 2, maxY = bounds.maxY - view.h / 2;
const cam = { x: minX, y: minY };
let maxShake = 0;
let lastOffset = 0;
for (let frame = 0; frame < 180; frame += 1) {
  const dt = Math.min(1 / 60, 0.05);
  const target = { x: 2000, y: -50 };
  const desired = { x: clamp(target.x, minX, maxX), y: clamp(target.y, minY, maxY) };
  cam.x = damp(cam.x, desired.x, 0.12, dt);
  cam.y = damp(cam.y, desired.y, 0.08, dt);
  assert.ok(cam.x >= minX - 1e-9 && cam.x <= maxX + 1e-9);
  assert.ok(cam.y >= minY - 1e-9 && cam.y <= maxY + 1e-9);
  const t = frame / 60;
  const envelope = t < 0.18 ? 8 * (1 - t / 0.18) ** 2 : 0;
  lastOffset = Math.abs(Math.sin(t * 37)) * envelope;
  maxShake = Math.max(maxShake, lastOffset);
}
assert.ok(Math.abs(cam.x - maxX) < 1e-3 && Math.abs(cam.y - minY) < 1e-3);
assert.ok(maxShake <= 8 + 1e-9);
assert.equal(lastOffset, 0);
console.log("ok camera stays inside bounds, settles, shake is capped at 8px and returns to base");
'
```

`idle`、移动步态与落地的混出需要真实绘制或浏览器中的模型采样；样例不替代那部分，按验收在项目里验证。

<!-- slice: failures -->
## 常见失败

**速查**　镜头瞬移先查阻尼与帧步长，出界先查边界夹取，角色僵硬先查待机/步态/落地混出；震屏失控先查是否独立通道、有上限、可关并归零。

- **镜头瞬移或持续细抖**：每帧硬跟目标、固定百分比阻尼、每帧多次更新或更新顺序受渲染影响。修法：用基于 `dt` 的指数阻尼，每帧只更新一次，出生时直接对齐；像素风最后一步对齐像素。
- **镜头看到关卡外/黑边**：阻尼后没有夹取，或半宽半高算错。修法：用视口与缩放计算半宽高，在阻尼后夹取；关卡小于视口时居中；四个角与最小关卡各测一次。
- **镜头跟着角色朝向甩**：把角色的朝向/偏航直接套给镜头。修法：只跟随位置，前瞻用阻尼；需要朝向时用阻尼代理；角色掉头时镜头不应旋转。
- **小动作让镜头漂移或来回振荡**：死区太小、前瞻瞬间切换或目标在死区边缘来回进入。修法：合适的死区、前瞻带阻尼、目标速度平滑；用固定输入逐步断言镜头会停住。
- **震屏把基准带偏/结束不复位**：直接改镜头中心，用后不重置。修法：只改独立偏移通道并在结束时归零；记录基准并断言相等。
- **震屏无限累积、关不掉**：每次命中叠加幅度，或开关只影响新震动。修法：每次取最大强度或受限合并、按持续时间衰减；关闭时立即为 0，并清掉当前震动。
- **减少动效后所有反馈都没了**：把整个动作层一起关掉。修法：只关大幅运动（震屏、步态、前倾、视差），保留待机细微提示、落地/受击的清晰静态或短提示、声音与文字。
- **角色像棋子、停步像急刹**：没有待机、步态、前倾与停步混合。修法：按归一化速度叠加呼吸/步态/肢体反相/倾斜；停步 0.3s 混回待机；用错开的采样时刻证明姿态在变。
- **落地一直压扁或弹不回**：压缩是持续状态而不是短包络。修法：0.1s 的落地包络结束后回到记录的基础缩放；不要以 1 代替真实基线。
- **步态检查永远“没变化”**：按整数秒采样，正好落在半周期倍数上；或只测了静止角色。修法：错开采样（如 0.7s、1.3s），同时采样身体位移与肢体转角；停步后再测待机。
- **暂停时镜头/角色还在动，或暂停菜单冻住**：所有东西共用一个时钟。修法：玩法运动用游戏时钟，UI 用未缩放时钟；暂停时冻结玩法、保留界面过渡；恢复不补时间。
- **高刷新率更快/掉帧时变慢**：用每帧常量而非秒。修法：所有 `sin` 用秒、阻尼用 `dt`，`dt` 设上限；必要时固定步长积分。
- **震屏太强导致瞄准困难**：强度/时长没有上限，所有命中都满强度。修法：幅度上限、短时长、按来源分级；提供关闭与减少动效设置；命中方向提示不要只靠震屏。

<!-- slice: acceptance -->
## 验收

**速查**　三条 Node 命令退出 0；真实项目中镜头被夹在四角边界内并收敛，震屏有上限可关归零，idle/移动/落地有差异且结束回基线，减少动效与暂停均可验证。

```sh
node examples/reference/visual-craft/loop-shell.mjs
node examples/reference/visual-craft/feedback-timing.mjs
```

再把上面内嵌的镜头断言作为第三条命令运行，三条均须退出 0。

- 断言样例输出包含：暂停冻结对局时间（样例内部断言）、`ok hit-stop slows only game time; screen shake is capped, switchable and returns to zero`、`ok camera stays inside bounds, settles, shake is capped at 8px and returns to base`。
- 真实项目（浏览器或无头驱动执行后记录）：
  - 把目标移到四角与边界，运行数秒后读取镜头中心：始终在 `[min+半宽, max−半宽]` 内，视口看不到关卡外；目标停止后在容差内收敛，不再持续漂移。
  - 采样身体位移与一个肢体转角：移动中约 0.7s、1.3s 两次不同；停步后 0.5s 两次仍不同（待机呼吸）；落地后缩放回到记录的基础值；停步 0.3s 后步态幅度为 0 但待机仍在。
  - 触发一次命中：震屏每轴幅度不超过上限，持续时间后偏移为 0、镜头基准不变；关闭“震屏/减少动效”后偏移立即为 0；减少动效下仍看得见命中状态变化（描边/数字/颜色/声音）。
  - 暂停时角色与镜头不再推进，暂停菜单过渡仍运动；恢复后从原位置继续，不补跑时间。
- 截图/录屏留证：移动中的两帧姿态不同（避开步态混叠采样）、落地压缩结束后的复位帧、震屏期间的帧与结束后基线帧。无法自动化的观感评审写清执行方式，未执行的浏览器检查列为未验证项。
- **最低底线**：可读性、对比度与反馈可见必须达到。镜头阻尼细节、角色次级动作与震屏表现等成品级打磨按原型用途取舍；省略的动作层、未测平台/输入或未执行的浏览器验证必须逐条报告。

<!-- slice: sources -->
## 来源

**速查**　Canvas 变换、动画帧与减少动效看 MDN，帧率无关的循环看 Game Programming Patterns；内部切片补反馈、界面与心理负担。

- [MDN · CanvasRenderingContext2D.translate()](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/translate)
- [MDN · Window.requestAnimationFrame()](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
- [MDN · prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
- [Game Programming Patterns · Game Loop](https://gameprogrammingpatterns.com/game-loop.html)
- 相关内部切片：`design/14_gameplay#feedback`、`design/10_ui#acceptance`、`design/19_psychology#overview`
- 相关参考页：[游戏反馈与数值缓动](game-feel-feedback.md)、[UI 视觉系统与状态](ui-visual-system.md)、[外壳与流程状态机](shell-and-flow.md)
