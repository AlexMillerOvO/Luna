// 维护命令。先保存当前版本再编辑，锁定时拒绝直接覆盖未归档的内容。
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { designPages } from '../src/wiki/query.mjs';
import { writeAtomic } from '../src/core/paths.mjs';

const root = fileURLToPath(new URL('../design/', import.meta.url));
const load = (name, fallback) => fs.existsSync(root + name) ? JSON.parse(fs.readFileSync(root + name, 'utf8')) : fallback;
const old = load('catalog.lock.json', {});
const history = load('history.json', []);
const pages = designPages();
const [action, ...ids] = process.argv.slice(2);
if (action === '--archive' && ids.length) {
  for (const id of new Set(ids)) {
    const page = pages.find(p => p.id === id);
    if (!page || old[id] !== page.rev + '-' + page.digest) throw new Error('应先保存未编辑的当前条目 ' + id);
    history.push(page);
  }
  writeAtomic(root, 'history.json', JSON.stringify(history, null, 2) + '\n');
} else if (action === '--lock') {
  const lock = Object.fromEntries(pages.map(p => [p.id, p.rev + '-' + p.digest]));
  for (const [id, value] of Object.entries(old)) {
    if (!lock[id] || (lock[id] !== value && !history.some(p => p.id === id && p.rev + '-' + p.digest === value))) {
      throw new Error(id + ' 未保留原版本，请恢复后先 --archive 再修改');
    }
  }
  writeAtomic(root, 'catalog.lock.json', JSON.stringify(lock, null, 2) + '\n');
} else throw new Error('用法 node tools/knowledge-version.mjs --archive ID... 或 --lock');
