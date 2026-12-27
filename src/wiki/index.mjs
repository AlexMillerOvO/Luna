// 单机索引只占进程内存。CLI 短进程及不支持 node:sqlite 的环境共享同一排序器。
import fs from 'node:fs';
import { safePath } from '../core/paths.mjs';
import { readCatalog, counts } from './store.mjs';
import { DatabaseSync as SqliteDatabase } from '../sqlite.mjs';

// fullText 在发现没有 FTS5 时会把 DatabaseSync 置为 undefined；导入绑定不可写，故取本地别名。
let DatabaseSync = SqliteDatabase;

export const normalize = s => s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const byRoot = new Map();
const compiled = new WeakMap();
const stamp = file => {
  const s = fs.lstatSync(file, { throwIfNoEntry: false, bigint: true });
  if (s?.isSymbolicLink()) throw new Error('索引源不能为符号链接');
  return s ? [s.dev, s.ino, s.size, s.ctimeNs].join('/') : '';
};

const version=kb=>[stamp(kb),stamp(safePath(kb,'.luna-wiki')),stamp(safePath(kb,'reviews.json'))].join(':');

export function catalogCounts(kb) {
  const cached=byRoot.get(kb);
  return counts(kb,cached && cached.stamp===version(kb) ? cached : undefined);
}

// 发布者原子替换 reviews.json，其他进程下次查询时增量加载。审计直接读源。
export function catalog(kb) {
  const key = () => version(kb);
  const before = key();
  const last = byRoot.get(kb);
  if (last?.stamp === before) return last.rows;
  const next = readCatalog(kb,last);
  if (before !== key()) throw new Error('知识库正在发布，请重试');
  if (byRoot.size >= 4 && !last) byRoot.delete(byRoot.keys().next().value);
  if (last) updateIndex(last.rows,next.rows);
  byRoot.set(kb, { ...next, stamp: before });
  return next.rows;
}

export function clearIndex(kb) {
  byRoot.delete(kb);
}

// 双字切分支持没有空格的中文。查询仅用索引缩小候选，最终仍精确验证所有词。
function grams(text) {
  const chars = [...text];
  const keys = new Set();
  for (let i = 1; i < chars.length; i++) {
    const pair = chars[i - 1] + chars[i];
    if (/^[\p{L}\p{N}]{2}$/u.test(pair)) keys.add(pair);
  }
  return [...keys];
}
function compile(rows) {
  const tags = new Map();
  for (const row of rows) for (const k of new Set(row.tags.map(normalize))) {
    if (!tags.has(k)) tags.set(k, []);
    tags.get(k).push(row);
  }
  const index = { tags };
  compiled.set(rows, index);
  return index;
}

function words(p) {
  return grams(normalize([p.id,p.title,...p.tags,p.source,p.body].join(' '))).join(' ');
}

// SQLite 行号与当前目录位置一一对应。回退或调序同样按位置替换。
function updateIndex(before,after) {
  const old=compiled.get(before);
  const db=old?.db;
  if (!db) return;
  const remove=db.prepare('DELETE FROM terms WHERE rowid=?');
  const insert=db.prepare('INSERT INTO terms(rowid,words) VALUES(?,?)');
  db.exec('BEGIN');
  try {
    for (let i=0;i<Math.max(before.length,after.length);i++) {
      if (before[i]===after[i]) continue;
      if (before[i]) remove.run(i+1);
      if (after[i]) insert.run(i+1,words(after[i]));
    }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  old.db=undefined;
  compile(after).db=db;
}
function fullText(index, rows) {
  if (index.db || !DatabaseSync || !rows.length) return index.db;
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE VIRTUAL TABLE terms USING fts5(words, detail=none, columnsize=0)');
    const insert = db.prepare('INSERT INTO terms(rowid,words) VALUES(?,?)');
    db.exec('BEGIN');
    rows.forEach((p, i) => insert.run(i + 1, words(p)));
    db.exec('COMMIT');
    index.db = db;
    return db;
  } catch (e) {
    db.close();
    if (!/no such module: fts5/i.test(e.message)) throw e;
    DatabaseSync = undefined;
  }
}
export function candidates(rows, terms, tag) {
  const index = compiled.get(rows) || compile(rows);
  if (tag) return index.tags.get(normalize(tag)) || [];
  const keys = terms.flatMap(grams).slice(0, 24);
  if (!keys.length) return rows;
  const db = fullText(index, rows);
  if (!db) return rows;
  const query = keys.map(k => '"' + k + '"').join(' AND ');
  return db.prepare('SELECT rowid FROM terms WHERE terms MATCH ?').all(query).map(x => rows[x.rowid - 1]);
}

export function indexInfo(rows) {
  const index = compiled.get(rows) || compile(rows);
  return { rows: rows.length, tags: index.tags.size, engine: fullText(index, rows) ? 'sqlite-fts5' : 'memory' };
}
