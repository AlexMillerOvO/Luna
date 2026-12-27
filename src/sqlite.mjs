// node:sqlite 在 Node 22.x 首次加载时会向 stderr 发 ExperimentalWarning。
// CLI 的 JSON 输出与 stdio 客户端都不该被这条与业务无关的噪声污染。
import { createRequire } from 'node:module';

let DatabaseSync;
if (!process.env.LUNA_NO_SQLITE) {
  const emitWarning = process.emitWarning;
  process.emitWarning = function (warning, ...args) {
    if (typeof warning === 'string' && warning.includes('SQLite is an experimental feature')) return;
    return emitWarning.call(this, warning, ...args);
  };
  try {
    ({ DatabaseSync } = createRequire(import.meta.url)('node:sqlite'));
  } catch { /* 低版本 Node 走内存路径 */ }
  finally { process.emitWarning = emitWarning; }
}

export { DatabaseSync };
