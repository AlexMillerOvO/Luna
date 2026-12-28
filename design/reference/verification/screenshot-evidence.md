# 截图与摘要证据

**主题**　verification
**领域**　gameplay level
**关键词**　截图 screenshot 证据 evidence SHA-256 sha256 digest artifacts docs/shots 固定机位 重截 摘要 旧图 假通过 证据绑定 proof

> 截图只有同时满足固定机位、当前构建、可复算的 SHA-256 摘要和一条真正可失败的行为断言，才算证据而不是装饰。

<!-- slice: when -->
## 何时读我

**速查**　模块或 showcase 交付、`verify --shot` 产出截图，或怀疑旧图冒充新图、截图存在却无法证明改动时读。

- 任何带渲染内容的模块验收，需要把画面落到 `docs/shots/` 并随交付回报。
- 性能、碰撞或交互行为需要用截图证明“改前/改后”确实变了，或者证明模块没有退化。
- 验证脚本或评审流程需要区分“截图文件存在”“截图是这次构建的”“截图对应的行为断言通过”三件事。

**不适用**：纯数值行为（帧时间用 `design/reference/verification/frame-time-budget.md` 的预算探针，拾取、开火、暂停用正反例行为探针）；只靠截图不能证明事件结算、伤害或状态机正确。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备当前构建、固定场景参数、`docs/shots/` 输出路径，以及记录路径与摘要的清单生成器。

- 构建产物：当次从源码重新构建的 `dist/index.html`；用摘要绑定构建，不能用文件名或修改时间代替。
- 固定机位：`?show=<模块>`、`?shot=<名称>`、固定种子、固定逻辑帧或冻结时间、固定 viewport 与 `deviceScaleFactor`；关闭随机粒子或改用固定种子。项目命令入口见 `AGENTS.md`：`npm run shot -- ... --out=docs/shots/x.png` 与 `npm run verify -- --show=<模块> --shot=docs/shots/<模块>.png`。
- 输出位置：截图必须写到 `docs/shots/`，文件名能看出模块与主题（例如 `weapon-muzzle.png`）；`docs/shots/` 全员可写，其他目录仍按所有权。
- 摘要：对文件原始字节计算 SHA-256（Node 用 `node:crypto` 的 `createHash('sha256')`，命令行可用 `sha256sum`），记录路径、字节数、宽高、摘要、构建 HTML 摘要、源码摘要与生成命令。
- 清单：由 verify 脚本在生成截图后当场写入（例如项目自定义的 JSON 旁路文件或验证 JSON 的 `shot` 字段），内容包含截图针对的构建摘要 `shotForHtml`；不要让截图与清单分两次手工维护。
- 证明字段：Luna 的 `browser: true` 探针要求 `proof.source` 与 `proof.html` 为 64 位小写十六进制；截图摘要可以放在项目自定义字段里，由探针脚本自检或作为 `metrics`/稳定布尔输出。

<!-- slice: steps -->
## 步骤

**速查**　先固定场景并重建，再用同一次 verify 截图落盘、算摘要、绑定构建；任何相关改动后必须重拍。

1. 固定场景：确定 `show`/`shot` 参数、种子、相机位置与朝向、视口、分辨率倍数和逻辑帧数；改关卡或相机后要更新这些输入并在回报中写明变化。
2. 重新构建，再运行带截图的验收命令，例如 `npm run verify -- --show=weapon --shot=docs/shots/weapon.png`；只有退出码 0 且文件存在才算模块闸门通过，缺一不可。
3. 在截图写出后立即计算 SHA-256 并记录清单：截图相对路径、字节数、宽高、`sha256`、本次 `html` 摘要、`source` 摘要、命令与时间；时间只做排查线索，不作为新鲜度判据。
4. 绑定构建：清单里保存截图拍摄时的构建摘要，校验时重算当前 `dist/index.html` 的摘要并比较；新构建没有重拍就报 stale。所有摘要必须从实际字节重算，不能只比较清单里的两个字段。
5. 探针输出稳定的判定字段：例如 verify 自己检查截图存在、摘要重算一致、清单构建摘要与当前构建一致，然后把 `shot: { exists, matches, stale, sha256, bytes }` 写进 JSON；角色文件的 `assert` 只断言 `shot.matches` 为 true 这类稳定布尔值，不要试图把每次都变的摘要写进 `equals`。
6. 用反例证明判定能失败：反例命令指向一张旧图、改动过的图或 `--stale-shot`，正常退出并输出 `matches: false`，让 Luna 比较后判“反例有效”；如果反例脚本自己退出非 0，Luna 会报“counterexample 退出…”，那不算有效反例。
7. 出现以下任一变化就重截，不复用同名旧文件：渲染管线、材质、贴图、模型、光照、后处理、材质资源、相机/视口、HUD/UI/布局、构建脚本。修复 bug 后至少重跑对应模块的 `verify --shot`。
8. 把“存在”与“通过”组合成结论：`exit 0` + 截图在 `docs/shots/` 且大小非零 + 摘要重算一致且绑定当前构建 + 对应行为探针通过；若要对外交付，再人工看一次画面内容（纯色图、错模块、黑屏都无法只靠摘要发现）。

防止旧图冒充新图的关键是：截图与清单在同一次验证中生成，清单记录它对应的构建摘要；评审或上游验收保留一份受版本控制的基线清单，发现摘要变化时能解释是重拍还是篡改。SHA-256 只能证明“清单封装后字节没变”，不能阻止有人手工把清单改成新构建摘要，所以清单的生成与提交要和代码评审绑定。

<!-- slice: example -->
## 最小可运行例子

**速查**　运行仓库样例可看到同内容摘要稳定、篡改一字节失败、新构建沿用旧图被判 stale、最后临时目录被清理。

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

<!-- slice: failures -->
## 常见失败

**速查**　先分“文件不存在”“字节变了”“构建换了没重拍”“画面不对”四类，再分别修命令、摘要绑定、重截或探针。

- **旧图冒充新图**：构建已变但沿用上次截图。修法：校验清单的 `shotForHtml` 与当前构建摘要；在 verify 内重拍并重写清单，不手改清单字段。仓库样例会明确输出 `shot: stale for build`。
- **只检查文件存在**：截图是上一模块、黑屏或空白仍通过。修法：固定输出路径包含模块名，检查宽高与非零字节，人工复核一次画面，并加上行为探针；存在性不能替代正确性。
- **用修改时间判断新旧**：复制或检出文件会重置时间，旧图也能通过。修法：用内容 SHA-256 绑定，时间只记作线索。
- **摘要校验后有人改了一字节**：截图被重新编码或压缩，摘要不匹配。修法：重算并失败报错；如果 PNG 元数据导致同内容摘要不稳定，先查随机源、动画时间、device scale 与编码器差异，必要时改为对解码后的 RGBA 像素计算摘要并在清单中注明算法，不能直接比较两个不同的摘要。
- **截图落到临时目录或仓库外**：回报找不到文件，评审无法复核。修法：用项目根解析后的 `docs/shots/` 绝对路径，写入前确保目录存在；清单用相对仓库根的路径。
- **Windows 路径与哈希文本错误**：反斜杠转义、以文本方式读写图片导致换行转换。修法：文件读写保持 Buffer/二进制，清单路径分隔符统一用 `/`，摘要针对原始字节。
- **把动态摘要写进 `assert.equals`**：每次构建摘要都变，角色文件无法静态填写。修法：脚本自检摘要后输出稳定的 `shot.matches: true` 或 `shot.fresh: true`，角色探针只断言这个布尔；摘要放在 `proof` 或清单里供审计。
- **反例脚本退出非 0**：Luna 先检查退出码再比字段，反例直接被判失败。修法：让反例正常退出并输出 `matches: false`；用命令参数切换旧图/篡改图，而不是让脚本崩溃。
- **verify 只退出 0 但没有截图**：模块闸门判据是“退出 0 + 截图存在”，缺图时只能算部分完成。修法：在 verify 末尾断言截图文件存在且非空，否则退出非 0。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；项目里同一构建重跑摘要一致，篡改或换构建不重拍会失败，`docs/shots/` 有可复算的图。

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

<!-- slice: sources -->
## 来源

**速查**　摘要算法与浏览器截图 API 看 MDN、Node 与 Playwright 官方文档；`docs/shots/` 与命名约定看本仓库规则。

- [MDN · SubtleCrypto.digest()](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest)
- [Node.js · Crypto](https://nodejs.org/api/crypto.html)
- [Playwright · Page.screenshot](https://playwright.dev/docs/api/class-page#page-screenshot)
- 本仓库可运行样例：`examples/reference/verification/sha256-evidence.mjs`
- 相关内部切片：`design/12_subsystems#acceptance`、`design/12_subsystems#template`
