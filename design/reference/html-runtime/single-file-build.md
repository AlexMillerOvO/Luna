# 单文件 HTML 构建

**主题**　html-runtime
**领域**　level
**关键词**　单文件 singlefile single-file 构建 vite vite-plugin-singlefile 打包 内联 bundle file:// 离线 原型

> 用 Vite 把 JS、CSS 和静态资源内联进一个 dist/index.html，双击 file:// 就能离线运行。

<!-- slice: when -->
## 何时读我

**速查**　需要双击打开、离线交付或发给别人试玩时，用单文件构建把 JS、CSS 与资源内联进一个 HTML。

- 原型要发给别人试玩，对方不应安装 Node、启动服务器或访问 CDN。
- 自动化截图与验收要求交付物只有一个 HTML 文件，打开即可看到首帧。
- 需要归档一份可复现的构建产物，或在无网络环境演示。

**不适用**：需要多页路由、按需分包加载的大型应用，或资源必须从远端流式获取的产品；这些场景用常规多文件构建并部署静态服务器。单文件里塞过大的图片和音频也会拖慢解析与首帧。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备 Vite 工程、满足 Vite 要求的 Node、入口 HTML 和可导入的资源；不要让资源只存在于 public 目录或远端 URL。

- Node 版本以所选 Vite 的 engines 为准：Vite 5 要求 Node 18 以上，当前的 Vite 8 要求 Node 20.19 以上（或 22.12 以上）；Luna CLI 自身只要求 Node 16 以上。
- 一个能运行 `vite build` 的 Vite 工程，入口 `index.html` 引用模块脚本，例如 `<script type="module" src="/src/main.js"></script>`。
- 开发依赖 `vite` 与 `vite-plugin-singlefile`（当前主版本 2.x）。
- 资源通过 `import` 或 CSS `url()` 进入依赖图：图片、字体、JSON 模块都由 Vite 处理；`public/` 里的文件会被原样复制，不会内联。
- 约定产物路径为 `dist/index.html`，并准备一个读取产物、检查外链与体积的脚本，接入验收闸门。

<!-- slice: steps -->
## 步骤

**速查**　安装插件并写进 vite.config，确认资源走 import，构建后检查是否残留外部引用，再以 file:// 打开验证 `__ready`。

1. 安装插件：`npm i -D vite vite-plugin-singlefile`。
2. 在 `vite.config.js` 启用插件。推荐配置会自动把 `base` 设为相对路径、关闭 CSS 拆分、内联动态导入，并把被导入资源的体积上限放宽到始终内联：

```js
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile({ removeViteModuleLoader: true })],
  build: { target: 'es2020', sourcemap: false },
});
```

3. 把资源放进依赖图。图片用 `import coverUrl from './cover.png'`，字体在 CSS 里用 `url()` 引用，JSON 用 `import level from './level.json'`。不要写 `fetch('./data.json')`，不要引用 `public/` 或 CDN 上的文件。
4. 运行 `npm run build`（脚本为 `vite build`）。插件会在生成阶段把 JS/CSS 替换成内联标签；如果终端提示 `asset not inlined`，按文件名把该资源移出 `public/` 或改成导入。
5. 检查产物：`dist/index.html` 存在且体积正常，没有指向外部脚本或样式的 `src`/`href`。如果 `dist/` 里还有必须一起带的 `assets/` 文件，说明有资源没被内联。
6. 用真实浏览器以 `file://` 打开 `dist/index.html`，等待首帧，检查 `window.__ready === true`、`window.__errors` 为空、`window.__fatal === null`。不要只用本地开发服务器验证。

<!-- slice: example -->
## 最小可运行例子

**速查**　最小工程只需一个入口、一个配置和一条构建命令；仓库的 `examples/ui/agentluna.html` 是已内联的单文件参照。

入口 `index.html`：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>单文件原型</title>
  </head>
  <body>
    <canvas id="game" width="960" height="540"></canvas>
    <script type="module" src="/src/main.js"></script>
  </body>
</html>
```

`src/main.js` 只验证启动信号：

```js
window.__ready = false;
window.__errors = [];
window.__fatal = null;
requestAnimationFrame(() => {
  window.__ready = true;
});
```

构建后应得到唯一的运行入口 `dist/index.html`。仓库里现成的单文件样例是 `examples/ui/agentluna.html`，可先用下面的命令确认它没有外部 script/link：

```sh
node --input-type=module -e '
import fs from "node:fs";
import assert from "node:assert/strict";
const html = fs.readFileSync("examples/ui/agentluna.html", "utf8");
assert.ok(html.length > 20000);
assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/);
assert.doesNotMatch(html, /<link\b[^>]*rel="stylesheet"[^>]*\bhref=/);
console.log("ok existing single html", html.length);
'
```

如果原型要把仓库的主循环样例内联进单文件，先确认它的逻辑基线：`node examples/reference/runtime/fixed-step-loop.mjs` 退出码 0。

<!-- slice: failures -->
## 常见失败

**速查**　先看是不是还有外部引用、资源留在 public 目录或运行时用了 fetch；再看 CSP 和 file:// 对存储与 Worker 的限制。

- **双击白屏，控制台报模块跨域或加载失败**：还有外部 JS/CSS 或动态资源没内联。修法：启用插件、资源全部改 import、检查构建日志里的 `asset not inlined`，并确认 `base` 是相对路径。
- **读取数据文件失败并报 CORS**：运行时 `fetch` 读取相对路径在 `file://` 下会被拒绝。修法：改成 JSON/JS 模块导入，或把数据直接内联成常量。
- **字体或图片丢失**：资源放在 `public/` 或来自远端 URL，构建不会把它内联。修法：移到 `src/` 并用 import 或 CSS `url()` 引用，或改用系统字体与程序化贴图。
- **CSP 拦住内联脚本**：页面里的 `<meta http-equiv="Content-Security-Policy">` 不允许 inline script/style。修法：移除该 meta，或给 `script-src`/`style-src` 加 `'unsafe-inline'` 或对应哈希。
- **`file://` 下存不了档、Worker 起不来**：本地文件来源的存储行为未定义，Worker 与 Service Worker 也常被限制。修法：存储做 try/catch 降级；Worker 改主线程或 Blob 方案；存档验收走本地 HTTP。
- **产物过大、首屏卡顿**：把大图和大音频以 base64 内联进 HTML。修法：压缩尺寸、改成程序化生成或合成，并设置体积预算；单文件不等于无限制。

<!-- slice: acceptance -->
## 验收

**速查**　`npm run build` 退出 0，产物无外链脚本或样式；`file://` 首帧后 `__ready` 为 true 且错误通道为空。

构建后执行：

```sh
npm run build
node --input-type=module -e '
import fs from "node:fs";
import assert from "node:assert/strict";
const html = fs.readFileSync("dist/index.html", "utf8");
assert.ok(html.length > 500, "产物过小，疑似未构建");
assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/);
assert.doesNotMatch(html, /<link\b[^>]*rel="stylesheet"[^>]*\bhref=/);
assert.match(html, /<script[^>]*>/);
console.log("ok single file", html.length);
'
```

- 两条命令退出码均为 0；`dist/index.html` 是唯一运行入口，没有必须一起发的 `assets/` 目录。
- 用浏览器以 `file://` 打开产物，控制台没有网络失败；首帧后 `window.__ready === true`、`window.__errors.length === 0`、`window.__fatal === null`。
- 断网并清空缓存后重复打开，仍能进入首帧；DevTools 网络面板没有失败请求。
- 仓库已有单文件产物的静态自检可按 `example` 中的命令检查 `examples/ui/agentluna.html`，退出 0 并输出 `ok existing single html`。

<!-- slice: sources -->
## 来源

**速查**　Vite 的构建文档与 vite-plugin-singlefile 仓库给出内联配置；file:// 的来源限制见 MDN。

- [Vite · Building for Production](https://vite.dev/guide/build)
- [vite-plugin-singlefile · GitHub](https://github.com/richardtallent/vite-plugin-singlefile)
- [MDN · Window.localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
- 本仓库单文件参照：`examples/ui/agentluna.html`
- 相关速查：`design/00_pipeline#constraints`、`design/12_subsystems#acceptance`
