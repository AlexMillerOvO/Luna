# 跨平台路径与换行

**主题**　troubleshooting
**领域**　level
**关键词**　跨平台 Windows 下 new URL pathname 路径错误怎么修 fileURLToPath import.meta.url path.join CRLF LF .gitattributes shell bash CI ubuntu windows spawnSync process.execPath 路径 换行

> 用 `fileURLToPath` 与 `node:path` 处理脚本自身路径和项目内路径，把 `sh`/`bash` 依赖换成本仓库已有的 Node 脚本，并用 LF 与双平台 CI 固定行为。

<!-- slice: when -->
## 何时读我

**速查**　Windows 报 `EINVAL`/`ENOENT`、拼出 `C:\C:\...`，或无 `bash` 跳过时读；先查 `pathname`、路径拼接与换行。

- 适用：Windows 上 `new URL(import.meta.url).pathname` 拼路径出现 `C:\C:\...`、`D:\C:\...`、`EINVAL` 或 `ENOENT`；路径含空格时出现 `%20`。
- 适用：测试或脚本依赖 `sh`、`bash`、`sed`、`cp`、`/tmp`，在 Windows 上命令找不到或行为不同。
- 适用：字符串比较、快照或 `git status` 结果夹带 `\r`；`.gitattributes` 与 CI 的换行策略需要核对。
- 适用：新增探针、测试、CLI 包装器，准备让 `.github/workflows/ci.yml` 在 ubuntu 与 windows 同时通过。
- 不适用：浏览器页面里的 `URL` 构造器（用于解析网页地址）与 Node 的 `node:url` 文件路径 API 不是一回事；纯浏览器逻辑不涉及磁盘路径时不强行改。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　需要 Node ≥16 的 `node:url`/`node:path`/`node:fs`/`node:os`、`.gitattributes` 与 CI 矩阵；测试/探针避免 shell，临时目录用 `os.tmpdir()`。

- 路径 API：`import { fileURLToPath } from 'node:url'` 配合 `import path from 'node:path'`；`fileURLToPath(new URL('./x', import.meta.url))` 返回当前系统原生路径，并解码空格等百分号编码。
- 本仓库用法：`src/core/check.mjs` 用 `fileURLToPath(new URL(audit, import.meta.url))` 定位随包脚本；`src/planning.mjs`、`src/slices.mjs`、`src/wiki/query.mjs` 用同样方式定位仓库目录；`src/team.mjs` 用 `path.resolve(fileURLToPath(import.meta.url))` 判断是否作为 CLI 直接运行。
- 临时目录：测试用 `fs.mkdtempSync(path.join(os.tmpdir(), 'prefix-'))`，并传 `cwd` 或使用 `process.execPath`，不要假设 `/tmp` 存在。`test/team.mjs` 与 `test/mcp.mjs` 都是这么起临时项目的。
- 换行策略：仓库根 `.gitattributes` 只有 `* text=auto eol=lf`，文本按 LF 检出；读取可能来自 Windows 的文本时先 `replace(/\r\n/g, '\n')` 再比较（`src/core/check.mjs`、`src/wiki/query.mjs` 均有此处理）。MCP stdio 的 `readline` 也设置了 `crlfDelay: Infinity`，协议行以 CRLF 结束仍可解析。
- CI：`.github/workflows/ci.yml` 使用 `runs-on: ${{ matrix.os }}` 与 `os: [ubuntu-latest, windows-latest]`，Node 20，依次跑 `node bin/luna.mjs doctor`、`npm test`、`node bin/luna.mjs check .`、fixture 检查、示例检查与契约往返。
- 探针执行：`src/gates.mjs` 用 `spawnSync(..., { shell: false, windowsHide: true })` 运行 argv；第一项恰好是 `node` 时替换为 `process.execPath`。其它命令依赖 PATH 且不经过 shell；Windows 的 `.cmd`/`.bat` 不能像可执行文件一样直接传给 `shell: false`。

<!-- slice: steps -->
## 步骤

**速查**　用 `fileURLToPath(import.meta.url)` 求目录，再 `path.join`/`path.resolve` 拼路径；移除 shell 与 `/tmp`，统一 LF，并让 CI 双平台跑。

1. 从 `import.meta.url` 求当前文件目录：

   ```js
   import path from 'node:path';
   import { fileURLToPath } from 'node:url';

   const here = path.dirname(fileURLToPath(import.meta.url));
   const repo = path.resolve(here, '..');
   const script = path.join(here, '..', 'src', 'team.mjs');
   ```

   不要取 `.pathname` 再交给 `path.join` 或直接拼字符串；Windows 上 `.pathname` 以 `/C:/...` 开头，拼接后可能得到 `C:\C:\...`，含空格时还会留下 `%20`。
2. 所有文件路径用 `path.join`/`path.resolve` 基于 `here` 或项目根推导；传给 Git、JSON 或知识切片的仓库相对路径统一用 `/`：`path.relative(root, file).split(path.sep).join('/')`（`tools/selfcheck.mjs` 的 `rel` 就是这样写的）。
3. 去掉 shell：测试里需要并发就用 Node 的 `spawn` 与 `process.execPath`，需要脚本就 `spawnSync(process.execPath, [script, ...args])`；不要把 `sh -c`、`bash`、`&&`、重定向或进程替换写进跨平台测试。只在确实依赖宿主能力时做探测并跳过，例如 `test/run.mjs` 先检查 `bash -c 'echo ok'`，没有 bash 时跳过钩子测试，而不是让整套测试假失败。
4. 探针与命令入口写成 Node 脚本：`roles/<role>.json` 的 `run`/`counterexample` 用 `["node", "src/.../verify.mjs"]`，或 `[process.execPath, ...]`；不要依赖 `sh -c`、Python、系统 `node` 在 PATH 中的名字。Windows 上 `.cmd` 入口要么换成 JS 入口，要么由包装脚本处理。
5. 统一换行：写入文本用 `\n`，读取外部文本先 `replace(/\r\n/g, '\n')`；确认 `.gitattributes` 的 `* text=auto eol=lf` 生效，必要时用 `git add --renormalize .` 与 `git ls-files --eol` 检查，不提交 CRLF。
6. 在 CI 矩阵固定行为：保留 `ubuntu-latest` 与 `windows-latest` 两个 runner 都跑测试、`doctor`、项目与标准检查；新增脚本不要在 CI 里写只有单系统可用的 shell 片段。本地至少运行 `node test/team.mjs`、`node test/run.mjs`、`npm test`。

<!-- slice: example -->
## 最小可运行例子

**速查**　仓库的 `test/team.mjs` 用 `fileURLToPath` 定位入口并用 Node 子进程并发认领（注释明确“不用 sh，Windows 也能跑”）；运行它即可验证。

```js
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const TEAM = path.join(here, '..', 'src', 'team.mjs');
```

`test/team.mjs` 的并发用例把 `spawn` 写在 `node --input-type=module -e` 里，避开 `sh` 与可执行位：

```js
const race = [
  "import { spawn } from 'node:child_process';",
  `const children = ['d1', 'd2'].map(by => spawn(process.execPath, [${JSON.stringify(TEAM)}, 'claim', 'task-1', '--by', by, '--rev', '1'], { stdio: 'ignore' }));`,
  'let n = 0;',
  "for (const c of children) c.on('close', code => { console.log(code); if (++n === children.length) process.exit(0); });",
].join('\n');
```

运行：

```sh
node test/team.mjs
```

期望输出含 `✓ 并发认领同一个任务，只有一个成功`，退出码 0。再核对 `.gitattributes` 的 `* text=auto eol=lf` 与 CI 的两个 runner：

```sh
git check-attr eol -- src/team.mjs
node tools/selfcheck.mjs
```

`git check-attr` 应显示 `eol: lf`；自检输出 `PASS` 且退出码 0。

<!-- slice: failures -->
## 常见失败

**速查**　Windows 上不要把 `.pathname` 当文件系统路径，统一 `fileURLToPath`；路径用 `path.join`，临时目录用 `os.tmpdir()`，测试去掉 shell，换行统一 LF。

- **`C:\C:\Users\...`、`D:\C:\...`、`EINVAL`、`ENOENT` 且文件实际存在**：把 `new URL(import.meta.url).pathname` 交给 `path.join` 或做了字符串拼接，盘符前多出斜杠与反斜杠。修法：改用 `fileURLToPath(import.meta.url)`，再做 `path.dirname`/`path.join`。
- **路径含空格时找不到文件，报错路径里是 `%20`**：`.pathname` 保留百分号编码。修法：`fileURLToPath(new URL(...))` 会解码；不要手工 `decodeURIComponent` 后再拼路径。
- **`spawnSync('sh', ...)` 或 `bash` 在 Windows 报 `ENOENT`**：Windows 默认没有 sh；Git for Windows 自带 bash 也只保证在 Git 环境可用。修法：换成 Node 脚本与 `spawnSync(process.execPath, ...)`；钩子测试像 `test/run.mjs` 那样先探测 `HAS_BASH`，没有就跳过。提交闸门用 `luna commit`（Node 内先跑 `luna check`），不要依赖钩子里的 shell。
- **`spawnSync('node')` 与 `process.execPath` 指向不同版本**：探针里的 `node` 被 `src/gates.mjs` 映射为当前进程的 `process.execPath`，但测试自己直接 `spawnSync('node')` 时按 PATH 查找。修法：子进程一律用 `process.execPath`；探针按仓库约定写 `node` 由闸门映射。
- **文件比较失败，差异只在行尾 `\r`**：Windows 上编辑器或 `core.autocrlf` 写入了 CRLF。修法：读取后 `replace(/\r\n/g, '\n')` 再比较；写入用 `\n`；确认 `.gitattributes` 为 `* text=auto eol=lf` 并重新规范化。
- **`git status` 的路径用 `/` 而本地路径用 `\`，字符串匹配失败**：修法：需要仓库相对路径时 `path.relative(...).split(path.sep).join('/')`；不要假设 `path.sep` 永远是 `/`。
- **测试硬编码 `/tmp` 或 `/dev/null`**：Windows 没有这些路径。修法：临时目录用 `fs.mkdtempSync(path.join(os.tmpdir(), '...'))`，不要依赖 `/dev/null`；清理用 `fs.rmSync(dir, { recursive: true, force: true })`。
- **`safePath` 报 `非法项目路径 C:\...`**：项目内 API 只接受项目相对路径，并拒绝盘符、冒号、`..` 与符号链接。修法：传相对项目根的 POSIX 风格路径，绝对路径只留在调用入口。
- **Windows 路径过长或 `doctor` 提示接近 260 上限**：`luna doctor` 在 win32 且根路径超过 180 字符时提示。修法：把项目放到较浅目录，或启用 `LongPathsEnabled=1` 并设置 `git config core.longpaths true`。
- **Windows 的 `.cmd`/`.bat` 作为探针第一项失败**：`gates` 的 `spawnSync` 使用 `shell: false`，不会解释 `.cmd`。修法：把入口改成 `.mjs` 并用 `node` 启动，或使用真实可执行文件。

<!-- slice: acceptance -->
## 验收

**速查**　`node test/team.mjs` 与 `node tools/selfcheck.mjs` 退出 0；无 `bash` 也能跑并发用例，CI 双平台全绿，仓库文本无 CRLF。

```sh
node test/team.mjs
node tools/selfcheck.mjs
```

- 两条命令退出码都为 0；`test/team.mjs` 输出含 `✓ 并发认领同一个任务，只有一个成功` 与 `✓ 命令失败后锁被释放`（后者由 Node 子进程完成，不调用 `sh`）；自检输出 `PASS`。
- 仓库没有把 `import.meta.url` 转成 `.pathname` 当路径用的代码：在 `src/`、`test/`、`tools/` 搜索 `import.meta.url).pathname` 应无匹配；实际文件定位使用 `fileURLToPath`，如 `src/core/check.mjs` 与 `test/team.mjs`。
- 换行验收：`git ls-files --eol` 中源代码与文档不得出现 `w/crlf`；`git check-attr eol -- src/team.mjs` 应包含 `lf`。
- CI 验收：`.github/workflows/ci.yml` 的矩阵同时包含 `ubuntu-latest` 与 `windows-latest`；在这两个 runner 上 `npm test`、`node bin/luna.mjs doctor`、`node bin/luna.mjs check .` 均退出 0。本地非 Windows 环境以 `node test/team.mjs` 证明不依赖 shell，真实 Windows 结果以该矩阵为准。
- 探针验收：`node test/gates.mjs` 退出 0，其中 `run`/`counterexample` 以 `node` 开头的探针在两个平台都由 `process.execPath` 执行，不依赖 PATH 中的 `node`；`node test/run.mjs` 在没有 `bash` 时跳过钩子用例并仍退出 0。

<!-- slice: sources -->

**速查**　`test/team.mjs` 是 Windows 兼容修复的真实用例；路径 API 参考 Node.js 文档，换行策略看 `.gitattributes` 与 CI 矩阵。

- [Node.js URL 文档：fileURLToPath](https://nodejs.org/api/url.html#urlfileurltopathurl)：URL 到本机文件路径的转换与百分号解码。
- [Git 文档：gitattributes](https://git-scm.com/docs/gitattributes)：`text=auto` 与 `eol=lf` 的换行规则。
- [GitHub Actions：使用矩阵运行作业](https://docs.github.com/en/actions/using-jobs/using-a-matrix-for-your-jobs)：ubuntu 与 windows 双 runner 配置。
- 仓库文件：`.gitattributes`、`.github/workflows/ci.yml`、`test/team.mjs`、`test/run.mjs`、`src/core/check.mjs`、`src/planning.mjs`、`src/gates.mjs`。
- [CLI.md](../../../CLI.md) 的「已知边界」：Windows 原生可用、自检为 Node 实现、长路径提示。
- 内部切片 `design/12_subsystems#acceptance`：同一份代码重复执行应得到一致结果，路径与换行也属于可复现的一部分。
