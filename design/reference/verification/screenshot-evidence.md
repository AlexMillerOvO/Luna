# 截图与摘要证据

**主题**　verification
**领域**　gameplay level
**关键词**　截图 screenshot 证据 evidence SHA-256 sha256 digest artifacts docs/shots 固定机位 重截 摘要 旧图 假通过 证据绑定 proof

> 先证明逻辑与帧在推进、本次新增错误为空，再谈截图；截图只有同时满足固定机位、当前构建与帧条件、可复算的 SHA-256 摘要和一条真正可失败的行为断言，才算证据而不是装饰。

<!-- slice: when -->
## 何时读我

**速查**　模块或 showcase 交付、`verify --shot` 产出截图，或怀疑旧图冒充新图、截图存在却无法证明改动时读。

- 任何带渲染内容的模块验收，需要把画面落到 `docs/shots/` 并随交付回报。
- 性能、碰撞或交互行为需要用截图证明“改前/改后”确实变了，或者证明模块没有退化。
- 验证脚本或评审流程需要区分“截图文件存在”“截图是这次构建的”“截图对应的行为断言通过”三件事。
- 需要区分“画面在动”与“截图是一张冻结帧”：静态截图不能证明主循环、逻辑或输入响应仍在推进。
- 首次截图要进入视觉评分并返工，而不是拍完就宣布通过。

**不适用**：纯数值行为（帧时间用 `design/reference/verification/frame-time-budget.md` 的预算探针，拾取、开火、暂停用正反例行为探针）；只靠截图不能证明事件结算、伤害或状态机正确。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备当前构建、固定场景参数、`docs/shots/` 输出路径，以及记录路径与摘要的清单生成器。

- 构建产物：当次从源码重新构建的 `dist/index.html`；用摘要绑定构建，不能用文件名或修改时间代替。
- 固定机位与帧条件：`?show=<模块>`、`?shot=<名称>`、固定种子、固定逻辑帧或冻结时间、固定 viewport 与 `deviceScaleFactor`；清单还要记录拍摄时的 `frame`/`simTime`/镜头与 `show`/`shot`，关闭随机粒子或改用固定种子。项目命令入口见 `AGENTS.md`：`npm run shot -- ... --out=docs/shots/x.png` 与 `npm run verify -- --show=<模块> --shot=docs/shots/<模块>.png`。
- 推进信号：操作前后各读一次可观察计数器（`window.__stats.logicFrames`、`simTime`、分数或实体的可观测状态）；同一操作后计数或状态不前进即判定未存活，截图仍然有画面也不算通过。
- 错误日志游标：操作前保存 `(window.__errors || []).length`，操作后只读 `slice(cursor)`；不要调用 `__errors.length = 0` 或任何清空操作，用户已有的日志必须保留。
- 视觉评分：首张截图标记为草稿，按 [视觉评分卡](../visual-craft/visual-scorecard.md) 的六轴（调色板、风格统一、层次、剪影、UI、反馈）打分，低分修复后重拍。
- 未验证项：报告单列 `unverified`（例如未测的真机、未做的视觉轴、未跑的运行时），不能从报告中省略或写成通过。
- 输出位置：截图必须写到 `docs/shots/`，文件名能看出模块与主题（例如 `weapon-muzzle.png`）；`docs/shots/` 全员可写，其他目录仍按所有权。
- 摘要：对文件原始字节计算 SHA-256（Node 用 `node:crypto` 的 `createHash('sha256')`，命令行可用 `sha256sum`），记录路径、字节数、宽高、摘要、构建 HTML 摘要、源码摘要与生成命令。
- 清单：由 verify 脚本在生成截图后当场写入（例如项目自定义的 JSON 旁路文件或验证 JSON 的 `shot` 字段），内容包含截图针对的构建摘要 `shotForHtml`；不要让截图与清单分两次手工维护。
- 证明字段：Luna 的 `browser: true` 探针要求 `proof.source` 与 `proof.html` 为 64 位小写十六进制；截图摘要可以放在项目自定义字段里，由探针脚本自检或作为 `metrics`/稳定布尔输出。

<!-- slice: steps -->
## 步骤

**速查**　先固定场景并重建，证明逻辑/帧在推进、本次新增错误为空，再用同一次 verify 截图落盘、算摘要、绑定构建与帧条件；首图是草稿，评分修复后重拍。

1. 固定场景：确定 `show`/`shot` 参数、种子、相机位置与朝向、视口、分辨率倍数和逻辑帧数；改关卡或相机后要更新这些输入并在回报中写明变化。
2. 重新构建并记录当前 `dist/index.html` 摘要；后续的推进、错误与截图证据都针对这次构建，不用上一次构建遗留的截图下结论。
3. 先证明活着与推进：保存错误游标后执行一次真实操作，等状态谓词，再读计数；逻辑、模拟时间或状态没有前进就停下修根因，不能用截图替代存活证据。

```js
const before = await page.evaluate(() => ({
  errors: (window.__errors || []).length,
  logicFrames: window.__stats?.logicFrames ?? 0,
  simTime: window.__stats?.simTime ?? 0,
}));
await page.keyboard.press('Space'); // 或真实点击一个游戏内操作
await page.waitForFunction(
  (b) => (window.__stats?.logicFrames ?? 0) > b.logicFrames,
  before,
  { timeout: 5000 },
);
const after = await page.evaluate((cursor) => ({
  logicFrames: window.__stats?.logicFrames ?? 0,
  simTime: window.__stats?.simTime ?? 0,
  newErrors: (window.__errors || []).slice(cursor),
}), before.errors);
if (after.logicFrames <= before.logicFrames) throw new Error('逻辑未推进：冻结帧不算存活');
```

   若页面只在渲染而不推进逻辑（或反之），`logicFrames`/`simTime` 不变即为假活；用 [可玩循环证明](playable-loop-proof.md) 的端到端驱动补上“动作改变进度”的证据。
4. 最后读错误日志：只取操作前保存游标之后的新增项 `after.newErrors`，断言为空（或只包含预期错误）；不调用清空操作，不清洗、不遗忘用户日志。读完后把游标与新增错误数写进报告，旧错误不能算到本次操作头上。
5. 在当前构建上运行带截图的验收命令（例如 `npm run verify -- --show=weapon --shot=docs/shots/weapon.png`），在截图写出后立即计算 SHA-256 并记录清单：截图相对路径、字节数、宽高、`sha256`、本次 `html` 摘要、`source` 摘要、拍摄时的 `frame`/`simTime`/种子/`show`/`shot`、命令与时间；时间只做排查线索，不作为新鲜度判据。只有命令退出码 0 且文件存在才是必要条件，缺一不可。
6. 绑定构建与帧条件：清单里保存截图拍摄时的构建摘要与帧条件，校验时重算当前 `dist/index.html` 的摘要并比较一致；新构建没有重拍、或帧条件与固定场景不符就报 stale/frame-mismatch。所有摘要必须从实际字节重算，不能只比较清单里的两个字段。
7. 探针输出稳定的判定字段：例如 verify 自己检查截图存在、摘要重算一致、清单构建摘要与当前构建一致、帧条件一致、操作后逻辑推进且无新增错误，然后把 `shot: { exists, matches, stale, ready, progressed, newErrors, sha256, bytes }` 写进 JSON；角色文件的 `assert` 只断言 `shot.matches`、`shot.progressed` 为 true 这类稳定布尔值，不要试图把每次都变的摘要写进 `equals`。
8. 用反例证明判定能失败：反例命令指向一张旧图、改动过的图、冻结页面或 `--stale-shot`，正常退出并输出 `matches: false`，让 Luna 比较后判“反例有效”；如果反例脚本自己退出非 0，Luna 会报“counterexample 退出…”，那不算有效反例。
9. 出现以下任一变化就重截，不复用同名旧文件：渲染管线、材质、贴图、模型、光照、后处理、材质资源、相机/视口、HUD/UI/布局、构建脚本、帧条件。修复 bug 后至少重跑对应模块的 `verify --shot`。
10. 首次截图是草稿：先按 [视觉评分卡](../visual-craft/visual-scorecard.md) 的六轴逐项给 `axis: n/5 — evidence`，低于 3 分先修复再重拍；评分与修复记录进报告，不能把首张草稿当最终证据。
11. 把“存在”“通过”“推进”组合成结论：`exit 0` + 操作后逻辑/帧确实推进 + 本次新增错误为空 + 截图在 `docs/shots/` 且大小非零 + 摘要重算一致且绑定当前构建与帧条件 + 对应行为探针通过；若要对外交付，再人工看一次画面内容（纯色图、错模块、黑屏都无法只靠摘要发现）。
12. 未验证项单列：把运行时不可达、未测机位/帧、未做的视觉轴或人工评分逐条写进 `unverified`，不写成“已通过”；只有必需的存活、错误、绑定与行为项都有证据时整体才可判通过。

防止旧图冒充新图的关键是：截图与清单在同一次验证中生成，清单记录它对应的构建摘要；评审或上游验收保留一份受版本控制的基线清单，发现摘要变化时能解释是重拍还是篡改。SHA-256 只能证明“清单封装后字节没变”，不能阻止有人手工把清单改成新构建摘要，所以清单的生成与提交要和代码评审绑定。

<!-- slice: example -->
## 最小可运行例子

**速查**　hash 样例仍验证摘要稳定、篡改与旧图失败；浏览器侧另存游标、证明逻辑推进，再读新增错误并把构建与帧条件写进清单。

`examples/reference/verification/sha256-evidence.mjs` 在临时目录里构造 source、html 与截图三个文件，封装清单后验证：篡改截图字节会失配，构建更新但沿用旧截图会报 `shot: stale for build`，重拍并重新封装才通过。

```sh
node examples/reference/verification/sha256-evidence.mjs
```

预期退出码 0，输出五行 `ok`，分别对应摘要稳定、清单绑定、篡改检测、旧图拒绝和临时目录清理。核心摘要写法：

```js
import crypto from 'node:crypto';
import fs from 'node:fs';
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const shotDigest = sha256(fs.readFileSync('docs/shots/weapon.png'));
// 清单同时记录 html 摘要，并保存 shotForHtml = htmlDigest；校验时全部重算。
```

存活、错误游标与帧条件的最小顺序：

```js
const cursor = await page.evaluate(() => (window.__errors || []).length);
const before = await page.evaluate(() => window.__stats?.logicFrames ?? 0);
await page.keyboard.press('Space');
await page.waitForFunction((n) => (window.__stats?.logicFrames ?? 0) > n, before, { timeout: 5000 });
const newErrors = await page.evaluate((n) => (window.__errors || []).slice(n), cursor);
if (newErrors.length) throw new Error(`本次操作新增错误：${JSON.stringify(newErrors)}`);
const shotMeta = {
  shotForHtml: htmlDigest,
  show: 'weapon', shot: 'weapon', seed: 1,
  frame: await page.evaluate(() => window.__stats?.logicFrames),
  simTime: await page.evaluate(() => window.__stats?.simTime),
};
```

<!-- slice: failures -->
## 常见失败

**速查**　先分“文件不存在”“字节变了”“构建/帧条件换了没重拍”“逻辑没推进或只拍冻结帧”“新增错误未清”“画面不对”六类，再分别修命令、绑定、存活探针、重截或评分。

- **旧图冒充新图**：构建已变但沿用上次截图。修法：校验清单的 `shotForHtml` 与当前构建摘要；在 verify 内重拍并重写清单，不手改清单字段。仓库样例会明确输出 `shot: stale for build`。
- **只检查文件存在**：截图是上一模块、黑屏或空白仍通过。修法：固定输出路径包含模块名，检查宽高与非零字节，人工复核一次画面，并加上行为探针；存在性不能替代正确性。
- **用修改时间判断新旧**：复制或检出文件会重置时间，旧图也能通过。修法：用内容 SHA-256 绑定，时间只记作线索。
- **摘要校验后有人改了一字节**：截图被重新编码或压缩，摘要不匹配。修法：重算并失败报错；如果 PNG 元数据导致同内容摘要不稳定，先查随机源、动画时间、device scale 与编码器差异，必要时改为对解码后的 RGBA 像素计算摘要并在清单中注明算法，不能直接比较两个不同的摘要。
- **截图落到临时目录或仓库外**：回报找不到文件，评审无法复核。修法：用项目根解析后的 `docs/shots/` 绝对路径，写入前确保目录存在；清单用相对仓库根的路径。
- **Windows 路径与哈希文本错误**：反斜杠转义、以文本方式读写图片导致换行转换。修法：文件读写保持 Buffer/二进制，清单路径分隔符统一用 `/`，摘要针对原始字节。
- **把动态摘要写进 `assert.equals`**：每次构建摘要都变，角色文件无法静态填写。修法：脚本自检摘要后输出稳定的 `shot.matches: true` 或 `shot.fresh: true`，角色探针只断言这个布尔；摘要放在 `proof` 或清单里供审计。
- **反例脚本退出非 0**：Luna 先检查退出码再比字段，反例直接被判失败。修法：让反例正常退出并输出 `matches: false`；用命令参数切换旧图/篡改图，而不是让脚本崩溃。
- **verify 只退出 0 但没有截图**：模块闸门判据是“退出 0 + 截图存在”，缺图时只能算部分完成。修法：在 verify 末尾断言截图文件存在且非空，否则退出非 0。
- **冻结帧或假活被截图放行**：页面停在某一帧仍能截出漂亮画面，`ready` 与截图都不证明逻辑在推进。修法：操作前后读取 `logicFrames`/`simTime`/分数等推进信号并断言变化；截图只能补充画面证据，不能作为存活证据（见 [可玩循环证明](playable-loop-proof.md)）。
- **探针清空用户日志**：`window.__errors.length = 0` 或重新赋值把旧错与本次新增错一起抹掉，事后无从追查。修法：操作前保存游标，操作后只读 `slice(cursor)`；不清空、不过滤用户已有日志，报告同时记录 cursor 与新增错误。
- **第一张截图直接当终稿**：拍完没有评分与修复，低质量画面进入交付。修法：首图标为草稿，按六轴评分记录证据，低于 3 分的轴修复后重拍；评分记录随报告保留。
- **只绑定构建、没绑定帧条件**：同一构建下换了动画帧、相机或种子，两次截图被当成同一状态比较。修法：清单记录 `frame`/`simTime`/种子/`show`/`shot` 并校验一致，帧条件变化即重拍或报 frame-mismatch。
- **把未验证项写成通过**：没跑运行时、没做视觉评分或没测真机，报告里只写“通过”。修法：`unverified` 逐条列出原因与影响，整体结论只覆盖确有证据的部分。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；同一构建重跑摘要一致，篡改/换构建/丢推进/新增错误都失败，`docs/shots/` 有绑定当前构建与帧条件的可复算图。

- 运行仓库样例，退出码为 0，输出包含“新构建沿用旧截图被清单拒绝”和“临时证据目录已清理”：

```sh
node examples/reference/verification/sha256-evidence.mjs
```

- 项目命令与断言：

```sh
npm run build && npm run verify -- --show=weapon --shot=docs/shots/weapon.png
```

  断言退出码为 0、`docs/shots/weapon.png` 存在且字节数大于 0、清单中的 `sha256` 为 64 位小写十六进制且与重新 `sha256sum` 的结果相等、清单的 `shotForHtml` 等于当前 `dist/index.html` 的摘要。
- 篡改检查：临时把截图改名移走或替换为旧图后再次校验，断言校验命令退出非 0 并报缺失或 `shot: stale for build`；恢复后通过。
- 可重复性：同一构建、同一固定机位连续生成两次截图，断言摘要一致；不一致时按“常见失败”定位随机源，而不是放宽比较。
- 存活与错误断言：在正常流程中执行一次真实输入后，断言 `logicFrames` 或 `simTime` 严格增加、`newErrors` 为空；对“冻结逻辑只渲染”的反例页面运行同一脚本，断言其退出非 0 或输出 `progressed: false`，截图不得把它判成存活。
- 日志不改写断言：操作前在 `__errors` 预置一条旧错误，执行一次无错操作后断言旧错误仍在、报告只统计游标后的新增项为 0；探针代码中不得出现对 `__errors` 的清空或整体重赋值。
- 绑定当前帧条件：清单中 `shotForHtml`、`frame`、`simTime`、种子与 `show`/`shot` 齐全，当前构建或帧条件任一不一致时校验失败（stale/frame-mismatch），并各保留一条能正常退出、输出判定为 false 的反例。
- 六轴评分：首张截图必须有一份 [视觉评分卡](../visual-craft/visual-scorecard.md) 记录（每轴 `axis: n/5 — evidence`），低于 3 的轴修复后重拍；没有评分或评分未修复的项写入 `unverified`，不能记作通过。

<!-- slice: sources -->
## 来源

**速查**　摘要算法与浏览器截图 API 看 MDN、Node 与 Playwright 官方文档；`docs/shots/` 与命名约定看本仓库规则。

- [MDN · SubtleCrypto.digest()](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest)
- [Node.js · Crypto](https://nodejs.org/api/crypto.html)
- [Playwright · Page.screenshot](https://playwright.dev/docs/api/class-page#page-screenshot)
- 本仓库可运行样例：`examples/reference/verification/sha256-evidence.mjs`
- 相关内部切片：`design/12_subsystems#acceptance`、`design/12_subsystems#template`
