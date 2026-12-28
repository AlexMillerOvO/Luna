# 存档与读档

**主题**　html-runtime
**领域**　gameplay
**关键词**　存档 读档 save load localStorage JSON version 版本 迁移 损坏存档 默认值 持久化 roundtrip

> 用带 version 的 JSON、逐字段校验和默认值管理存档；损坏、无存储或未来版本都降级为新局并说明原因。

<!-- slice: when -->
## 何时读我

**速查**　原型需要跨刷新保留进度或设置、数据结构还会升级、或者读档失败不能拖垮启动时，读这篇。

- 关卡、种子、生命值、背包或设置要写入浏览器并在刷新后恢复。
- 存档结构会升级，旧版本要迁移，损坏或被手改的 JSON 不能导致启动崩溃。
- 需要把存档逻辑做成可注入存储的纯模块，在 Node 里用内存存储测试。

**不适用**：需要服务端裁决或云同步的进度、大体积二进制资源、有安全要求的令牌与账号数据；`localStorage` 不适合存这些，也不适合当成可靠数据库。`file://` 来源下存储行为因浏览器而异，离线原型应允许“不保存也能玩”。

<!-- slice: inputs -->
## 输入与前置条件

**速查**　准备一个可注入的存储端口、稳定的 key、当前版本号、默认存档、逐字段校验与旧版本迁移函数，再写读档优先级。

- 存储端口：`getItem(key)`、`setItem(key, value)`、`removeItem(key)`；浏览器里惰性取得 `window.localStorage`，测试里传内存实现。
- key 与版本：key 保持稳定（如样例的 `luna.reference.save`），版本写在 JSON 的 `version` 字段；设置类数据也可以把版本放进 key（参见 `design/10_ui#menu`）。
- 默认存档与字段约束：`seed` 是 32 位无符号整数，`level` 在 1 到 99 之间，`hp` 在 0 到 100 之间，`inventory` 只留字符串并限制数量，`settings.muted` 必须是布尔值。
- 迁移函数：只做前进迁移，`version` 每升一级都有明确函数；遇到高于当前版本的数据不读取、不覆盖主存档。
- 保存时机：检查点、通关、设置变更或页面隐藏时保存；不要每帧写，也不要把保存做成异步但从未 await 的竞态。
- 失败处理：读取失败、JSON 解析失败、字段非法、写入配额不足都必须返回结构化结果，不向主循环抛异常；降级原因写到 `__stats.save` 与可见提示里，不设 `__fatal`。

<!-- slice: steps -->
## 步骤

**速查**　读档按“读取 → 解析 → 校验版本 → 迁移 → 清洗字段”顺序处理；任何一步失败都回默认值并留原因；写入统一经清洗和 try/catch。

1. 定义当前版本与默认存档。样例里当前版本是 2，默认存档包含 `seed`、`level`、`hp`、`inventory`、`settings.muted`。
2. 惰性取得存储。不要在模块导入时就访问 `window.localStorage`，某些隐私模式或沙箱会在读取属性时直接抛错：

```js
function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}
```

3. 读档时按固定顺序处理，每一步都能独立失败：

```js
function loadSave(store) {
  const result = store.load();
  // result: { ok, status, save, issues, migratedFrom? }
  if (!result.ok && result.status !== 'empty') showSaveNotice(result.status); // corrupt-json / future-version / storage-unavailable
  return result.save;
}
```

4. 损坏 JSON 与未来版本的处理：

- JSON 解析失败：返回默认存档，把原始字符串备份到 `key + '.broken'`，状态为 `corrupt-json`。
- 缺少 `version` 或类型不对：返回默认存档，状态为 `invalid-shape`。
- `version` 高于当前版本：不加载也不覆盖原主存档，备份原文，状态为 `future-version`。
- 旧版本：按版本逐级迁移后清洗；无法映射的字段直接丢弃，不让未知字段进入运行态。
- 字段类型或范围错误：能修就逐项回退默认值，返回 `repaired` 和 `issues` 列表。

5. 写入前先清洗，再 `JSON.stringify`，最后只调用一次 `setItem`：

```js
function saveGame(store, state) {
  const result = store.save(state); // 内部会补 version、校验字段、捕获写异常
  if (!result.ok) showSaveNotice(result.status); // write-failed，例如配额不足
  return result.ok;
}
```

6. 保存只取可序列化的游戏状态：不要放类实例、Three.js 对象、函数、DOM 节点或音频缓冲。暂停状态、当前菜单这类瞬时 UI 状态通常不存，读档后重新构建。
7. 写测试：同一份存储换一个 store 实例读回应完全相等；损坏、未来版本、旧版本、字段非法、写入配额错误、读取被拒各写一条断言。仓库样例 `examples/reference/runtime/save-roundtrip.mjs` 已覆盖这些路径。

<!-- slice: example -->
## 最小可运行例子

**速查**　往返、迁移与降级断言在 `examples/reference/runtime/save-roundtrip.mjs`。

核心用法：

```js
import { createSaveStore, memoryStorage } from './examples/reference/runtime/save-roundtrip.mjs';

const store = createSaveStore({ storage: memoryStorage() });
const written = store.save({
  seed: 42,
  level: 3,
  hp: 77,
  inventory: ['key'],
  settings: { muted: true },
});
const loaded = store.load();
// written.status === 'saved'
// loaded.ok === true，loaded.save.version === 2
```

浏览器里把 `storage` 换成惰性取得的 `window.localStorage`，并把 `loaded.status` 显示给玩家即可。运行核对：

```sh
node examples/reference/runtime/save-roundtrip.mjs
```

退出码应为 0，输出包含 `ok save roundtrip v2`、`ok corrupt json falls back`、`ok future version rejected`、`ok v0 migrated`、`ok invalid fields repaired`、`ok quota error contained`、`ok blocked storage degraded`。

<!-- slice: failures -->
## 常见失败

**速查**　启动崩溃查是否直接 `JSON.parse` 或用未校验字段；读不回查 key/版本/来源；保存失败查是否吞掉异常或写得太频繁。

- **刷新后回到默认进度，没有任何提示**：key 不一致、存的是 `version` 在 key 里的旧格式，或读档分支静默回退了。修法：固定一个 key 与格式，记录 `status`，在界面与控制台给出原因。
- **旧存档导致新版本崩溃**：没有版本字段就直接使用，或新增字段为 undefined。修法：先判版本、逐级迁移，再逐字段补默认值；只接收白名单字段。
- **浏览器拒绝存储时游戏白屏**：在模块顶层读 `localStorage`，或写入配额/隐私错误未捕获。修法：惰性读取，读写都 try/catch，失败时用内存回退并显示“本次无法保存”。
- **损坏存档把后面的存档也覆盖了**：读取失败后立刻写入默认值。修法：损坏或未来版本先备份原文到 `.broken`，主 key 只在玩家确认或下一次主动保存时才覆盖。
- **每帧保存导致卡顿**：`localStorage` 是同步的，大对象频繁序列化会阻塞主线程。修法：只在检查点、设置变更和页面隐藏时保存，并限制数据体积。
- **多个标签页互相覆盖**：最近写入者覆盖另一个页签的进度。修法：原型至少读 `storage` 事件或保存前比对版本；正式项目改成显式槽位或服务器存档。
- **`file://` 打开后存档不可靠**：本地文件来源的 `localStorage` 行为未定义。修法：把文件打开当只读演示，存档验收在本地 HTTP 或正式域名下执行。
- **数值字段变成字符串后出现 NaN**：JSON 被手改或旧版本字段类型变化。修法：校验类型与范围，非法字段回默认值并在 `issues` 中记录。

<!-- slice: acceptance -->
## 验收

**速查**　样例退出 0；浏览器中存档刷新后恢复，损坏存档仍能以默认值启动，未来版本不被覆盖，写失败不抛异常。

```sh
node examples/reference/runtime/save-roundtrip.mjs
```

- 命令退出码 0，输出包含 `ok save roundtrip v2`、`ok corrupt json falls back`、`ok future version rejected`、`ok v0 migrated`、`ok invalid fields repaired`、`ok quota error contained`、`ok blocked storage degraded`。
- 样例断言：写入后换一个 store 实例读取，`loaded.save` 与写入值逐项相等且 `version === 2`；原始 JSON 中也能解析出 `version === 2`。
- 样例断言：`{"version":2,` 这类损坏 JSON 返回 `ok:false`、`status:'corrupt-json'`、默认存档，原文出现在 `.broken`；`version: 99` 返回 `future-version` 且主 key 原文不变。
- 样例断言：`version: 0` 的旧档迁移为当前版本并保留 `level/hp/muted`；字段类型与范围错误得到 `repaired`、默认值与问题列表；`setItem` 抛 `QuotaExceededError` 时返回 `write-failed`；`getItem` 抛 `SecurityError` 时返回 `storage-unavailable`。
- 浏览器验收：本地 HTTP 下保存 `hp=77`、刷新页面后读回 `hp=77`；把对应 key 改成非法 JSON 再刷新，游戏仍进入首帧（`window.__ready === true`、`window.__fatal === null`），`window.__stats.save.status === 'corrupt-json'` 且界面有提示。
- 浏览器验收：屏蔽存储（隐私模式或注入抛错的存储）时游戏仍可玩，保存返回失败提示，不出现未捕获异常；`examples/reference/runtime/fixed-step-loop.mjs` 作为主循环基线仍退出 0。

<!-- slice: sources -->
## 来源

**速查**　MDN 的 localStorage、JSON.parse 与 structuredClone 文档覆盖存储和序列化语义；仓库样例给出可运行的往返与降级测试。

- [MDN · Window.localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
- [MDN · JSON.parse()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse)
- [MDN · structuredClone()](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone)
- 本仓库可运行样例：`examples/reference/runtime/save-roundtrip.mjs`
- 相关参考与速查：`design/10_ui#menu`、`design/12_subsystems#contracts`
