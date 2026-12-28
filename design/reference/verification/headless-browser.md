# 无头浏览器探针

**主题**　verification
**领域**　gameplay level
**关键词**　无头浏览器 headless browser Playwright Puppeteer Chrome verify __ready pageerror console file:// dist/index.html browser proof 超时 清理 跨平台 headless shell

> 用无头浏览器加载当前构建，等待机器可读信号，收集页面异常，在超时与清理受控的前提下给出退出码、JSON 证据与截图。

<!-- slice: when -->
## 何时读我

**速查**　需要真实渲染、`__ready` 信号、截图或 `browser: true` 探针时读；纯逻辑校验不要启动浏览器。

- 模块闸门与可玩闸门要跑 `dist/index.html`：等待 `window.__ready`、读取 `__errors`/`__fatal`/`__stats`、截图，或作为 `browser: true` 的 Luna 探针。
- 需要复现只在浏览器里出现的问题：`pageerror`、console error、WebGL 空白、`file://` 加载失败、启动超时。
- 探针命令在 CI 或别的机器上表现不同，需要处理 Windows 路径、无 GPU 的 headless shell、进程清理。

**不适用**：验证 Node 模块的数值或状态机；那用 `node` 直接跑并用 `spawnSync` 检查退出码与 JSON，见 `design/reference/verification/probe-contract.md`。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备当前构建、浏览器库或本机 Chrome、页面入口 URL、错误监听和明确超时；浏览器库自带依赖不算 Luna 样例的依赖。

- 构建产物：`dist/index.html`，验证前执行 `npm run build`；如果构建依赖本地资源或 `fetch` 相对文件，改用只监听回环地址的临时静态服务，并把地址传给页面。
- 浏览器运行时：项目里的 Playwright 或 Puppeteer 开发依赖，或本机 Chrome。Playwright 首次使用需安装浏览器（例如 `npx playwright install chromium`）；按所选库自身的 Node 版本要求安装，Luna 本身要求 Node 16 及以上。
- 入口地址：优先 `pathToFileURL(path.resolve('dist/index.html')).href`；不要手工拼 `file://` 字符串，Windows 盘符与空格会出错。
- 页面信号：`window.__ready`、`__errors`、`__fatal`、`__stats`，约定见 `design/reference/verification/ready-errors-stats.md`；探针的等待条件是 ready 或 fatal，而不是固定睡眠。
- 错误收集：在 `goto` 之前注册 `pageerror` 与 `console` 监听；需要时加 `requestfailed`，但网络失败是否致命由项目策略决定。
- 时间预算：Luna 浏览器探针 `timeout_ms` 最大 90000，默认 10000 常不足以覆盖冷启动、着色器编译与截图；脚本内部等待应短于外层超时，以便捕获现场并关闭浏览器。
- 浏览器证据：`browser: true` 的正反例都要在 JSON 中输出 `proof.source` 与 `proof.html`（各为 64 位小写十六进制 SHA-256）；源码摘要的计算口径由项目在契约中固定并由探针自己校验。

<!-- slice: steps -->
## 步骤

**速查**　每次新起浏览器进程先挂监听，再打开页面等 ready 或 fatal，最后读快照、判定、截图并在 finally 关闭。

1. 每个探针运行都新起浏览器进程或至少独立 context；冷启动测量必须用全新进程与全新用户目录，不复用上一轮的页面或缓存。
2. 启动无头浏览器并固定 viewport；先注册监听再导航：`page.on('pageerror', ...)`、`page.on('console', (m) => m.type() === 'error' && ...)`。监听里的内容放到数组，不要直接 `console.log` 到 stdout，stdout 只能留给最终 JSON。
3. 打开构建入口：`await page.goto(url, { waitUntil: 'load' })`；随后等待 `window.__ready === true || window.__fatal !== null`，用库自带的 `waitForFunction` 并以脚本内超时结束等待。不得用 `waitForTimeout` 代替状态等待。
4. 到终态后一次 `evaluate` 读取 `{ ready, fatal, errors, stats }`（以及必要时的 `__G` 只读字段），在 Node 侧做判定：ready 为 true、fatal 为 null、errors 为空、必填 stats 满足；等待超时也判失败。失败时把快照写到 stderr 并退出 1。
5. 判定通过后截图到 `docs/shots/<模块>-<主题>.png`，记录文件摘要与本次构建摘要；控制台日志与页面错误不要截进证据里冒充正常结果。截图细节与防旧图方法见 `design/reference/verification/screenshot-evidence.md`。
6. 成功时在 stdout 输出一个 JSON：至少包含稳定的判定字段、`proof.source` 与 `proof.html`；若角色文件还要断言行为，输出行为字段原值，让 `src/gates.mjs` 按 `assert.path`/`equals` 比较，而不是在脚本里重复比较一遍就完事。
7. 用 `try/finally` 保证 `await browser.close()`（或 Puppeteer 的 `browser.close()`）与本地静态服务 `close()` 总会执行；不留下浏览器子进程、监听端口与临时目录。即使外层被 `timeout_ms` 的 SIGKILL 终止，下次运行也不应受残留锁文件影响。

Playwright 的最小骨架（需要项目已安装 `playwright`）：

```js
import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  const url = pathToFileURL(path.resolve('dist/index.html')).href;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true || window.__fatal !== null, null, { timeout: 30000 });
  const state = await page.evaluate(() => ({
    ready: window.__ready === true,
    fatal: window.__fatal ?? null,
    errors: Array.isArray(window.__errors) ? [...window.__errors] : null,
    stats: window.__stats ?? null,
  }));
  // 在 Node 侧判定 state 与 problems；失败写 stderr 并 exit 1。
  process.stdout.write(JSON.stringify(state));
} finally {
  await browser.close();
}
```

<!-- slice: example -->
## 最小可运行例子

**速查**　无依赖环境先跑仓库探针契约样例；装好 Playwright 后可用上面的骨架打开构建并读取信号。

本仓库的参考样例都不依赖第三方浏览器库：`examples/reference/verification/probe-contract.mjs` 用 `process.execPath` 演示正反例与退出码契约，正好可作为浏览器 verify 脚本的外层判据。运行：

```sh
node examples/reference/verification/probe-contract.mjs
```

退出码应为 0，输出包含“ok 子进程退出码：正例 0，故障例 2”。

在具体项目里，把上面的 Playwright 骨架保存为 `tools/verify.mjs`，让它在通过时输出含 `proof` 的单个 JSON 并以 0 退出、失败时以 1 退出；角色文件这样登记：

```json
{
  "id": "boot-and-render",
  "run": ["node", "tools/verify.mjs"],
  "pass": { "exit": 0 },
  "assert": { "path": "ready", "equals": true },
  "counterexample": ["node", "tools/verify.mjs", "--broken"],
  "browser": true,
  "timeout_ms": 90000
}
```

<!-- slice: failures -->
## 常见失败

**速查**　超时先看页面错误与等待条件；空白先看 headless shell 与 file 限制；卡住先看 finally 是否关闭浏览器。

- **等待 ready 超时**：页面确实没 ready，或 fatal 时仍在等 ready。修法：等待条件加入 `__fatal !== null`，收集 `pageerror`、console error 与失败请求；先修页面或加载路径，不要延长超时掩盖死锁。
- **`browser: true` 探针仍报超时**：`timeout_ms` 用了默认 10000，冷启动加截图不够。修法：显式设到真实最慢耗时之上（上限 90000），同时让脚本内等待短于外层超时，这样外层 SIGKILL 之前还能输出诊断并关闭浏览器。
- **引导阶段异常没出现在证据里**：监听器在 `goto` 之后才注册。修法：先注册 `pageerror`/`console` 再导航；启动脚本顶层抛错不会等到 ready。
- **命令不退出、留下孤儿进程**：浏览器或本地服务没关闭。修法：`try/finally` 中 `browser.close()`、服务 `close()`；避免未清除的 `setInterval`。Luna 超时会 SIGKILL 父进程，不能依赖它替你清理。
- **`file://` 下页面空白或模块加载失败**：浏览器对本地文件的模块、`fetch`、Worker 有额外限制。修法：用单文件构建打开，或在 `127.0.0.1` 的临时静态服务上加载；不要给浏览器加 `--disable-web-security` 当作修复。
- **无头模式下 WebGL 空白或极慢**：旧 headless shell 与带 GPU 的正常浏览器在字体、编解码、WebGL 实现上不同，可能回退到 SwiftShader。修法：Playwright 可尝试 `channel: 'chromium'` 的新 headless 模式，或用 `executablePath` 指定本机 Chrome；把渲染环境与基线一起记录，不把环境差异当成代码回归。
- **Windows 上找不到页面**：手拼 `file://` 加反斜杠或盘符导致 URL 无效。修法：统一用 `pathToFileURL(path.resolve(...)).href`，路径经 argv 数组传递，`spawnSync` 保持 `shell: false`。
- **stdout 解析失败**：库或调试日志写到了 stdout。修法：所有日志写 stderr，最后只输出一个 JSON；Luna 用 `JSON.parse(result.stdout)` 读整段输出。
- **`浏览器探针缺少源码或构建凭据` / `探针未验证同一构建`**：正反例少了 64 位十六进制的 `proof.source` 或 `proof.html`，或两者摘要不同。修法：两条命令使用同一构建产物，各自重新计算并输出同一对摘要；确认反例不是拿旧 `dist` 跑出来的。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；项目 verify 正常退出 0 且 JSON 满足 ready、fatal、errors 条件；断网或坏构建时退出非 0。

- 运行仓库样例，退出码为 0：

```sh
node examples/reference/verification/probe-contract.mjs
```

- 在项目里构建后运行 `node tools/verify.mjs`，断言退出码 0，且 stdout 是单个 JSON，满足 `ready === true && fatal === null && errors.length === 0`，并包含 64 位小写十六进制的 `proof.source` 与 `proof.html`；同时断言脚本在超时预算内返回、`browser.close()` 已执行（进程不再存活）。
- 负向：故意让页面启动抛出必需模块错误后重新构建，断言 `node tools/verify.mjs` 退出 1 且 stderr 含错误原因；把反例脚本（例如 `--broken`）的输出改成 `state: "playing"` 且退出 0，确认 Luna 能判“反例有效”。若配置了浏览器探针，运行 `luna check` 并断言 `orchestration.probes` 中该探针 `status === 'passed'`、`run.proof` 与 `counterexample.proof` 的摘要相同。
- 跨平台回归：在 Windows 路径含空格的检出目录下运行同一条命令，断言仍退出 0；检查命令参数没有经过 shell 拼接。

<!-- slice: sources -->
## 来源

**速查**　等待函数、浏览器安装与截图 API 以 Playwright/Puppeteer 官方文档为准；路径转 URL 用 Node 文档。

- [Playwright · Page.waitForFunction](https://playwright.dev/docs/api/class-page#page-wait-for-function)
- [Playwright · Browsers](https://playwright.dev/docs/browsers)
- [Puppeteer · Page.waitForFunction](https://pptr.dev/api/puppeteer.page.waitforfunction)
- [Node.js · pathToFileURL](https://nodejs.org/api/url.html#urlpathtofileurl)
- 本仓库可运行样例：`examples/reference/verification/probe-contract.mjs`
- 相关内部切片：`design/12_subsystems#acceptance`、`design/12_subsystems#template`
