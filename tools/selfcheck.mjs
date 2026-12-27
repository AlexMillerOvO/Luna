#!/usr/bin/env node
// selfcheck.mjs —— 标准自检（Node 实现，跨平台；替代原 selfcheck.sh）
//
// 用法：node selfcheck.mjs [agents-luna 目录]      退出码 0=过 1=有问题
// 检查六项：编排编号 / 设计验收判据 / 引用可达 / 无裸编号 / 章节结构 / 索引一致

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2] || '.');
const SKIP = new Set(['.git', 'node_modules', 'dist', 'build', '.DS_Store', 'shots', '.luna', '.team']);
let fail = 0;
const bad = (s) => { console.log(`✗ ${s}`); fail = 1; };
const ok = (s) => console.log(`✓ ${s}`);

function walk(dir, out = [], depth = 0) {
  if (depth > 6) return out;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (e.isSymbolicLink() || SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out, depth + 1);
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}
const read = (f) => fs.readFileSync(f, 'utf8');
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const listDir = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((n) => n.endsWith('.md')).sort() : []);

// 1) 编排章标题编号 == 文件名编号
{
  let m = 0;
  const files = listDir(path.join(ROOT, 'orchestration')).filter((n) => /^\d{2}_/.test(n));
  for (const n of files) {
    const num = n.slice(0, 2);
    const first = read(path.join(ROOT, 'orchestration', n)).split('\n')[0] || '';
    if (!new RegExp(`^# ${num}[ ·:：]`).test(first)) {
      bad(`编号不一致：${n} 首行是「${first}」`); m = 1;
    }
  }
  if (!m) ok('编排章标题编号一致');
}

// 2) design 每篇必须有「验收判据」
{
  let m = 0;
  for (const n of listDir(path.join(ROOT, 'design')).filter((x) => /^\d{2}_/.test(x))) {
    if (!/^##+ *验收判据/m.test(read(path.join(ROOT, 'design', n)))) {
      bad(`缺验收判据：design/${n}`); m = 1;
    }
  }
  if (!m) ok('设计章都有验收判据');
}

// 3) 引用可达：跨目录路径 + 同目录章节名
{
  let m = 0;
  for (const f of walk(ROOT)) {
    const s = read(f);
    for (const mm of s.matchAll(/`((?:orchestration|design)\/[0-9]{2}_[a-z0-9-]+\.md)`/g)) {
      if (!fs.existsSync(path.join(ROOT, mm[1]))) { bad(`引用不存在：${mm[1]}（来自 ${rel(f)}）`); m = 1; }
    }
    for (const mm of s.matchAll(/`([0-9]{2}_[a-z0-9-]+\.md)`/g)) {
      const p = path.join(path.dirname(f), mm[1]);
      if (!fs.existsSync(p)) { bad(`同目录引用不存在：${rel(f)} -> ${mm[1]}`); m = 1; }
    }
  }
  if (!m) ok('章节引用全部可达');
}

// 4) 裸编号（反引号内两位数字），行内标 allow:bare-number 的豁免
{
  let m = 0;
  for (const f of walk(ROOT)) {
    const lines = read(f).split('\n');
    lines.forEach((line, i) => {
      if (!/`[0-9]{2}`/.test(line)) return;
      if (line.includes('allow:bare-number')) return;
      bad(`裸编号：${rel(f)}:${i + 1}`); m = 1;
    });
  }
  if (!m) ok('无裸编号引用');
}

// 5) 结构齐备：编排有「何时读我」，设计有「定位」与坑表
{
  let m = 0;
  for (const n of listDir(path.join(ROOT, 'orchestration')).filter((x) => /^\d{2}_/.test(x))) {
    if (!read(path.join(ROOT, 'orchestration', n)).includes('何时读我')) {
      bad(`编排章缺「何时读我」：${n}`); m = 1;
    }
  }
  for (const n of listDir(path.join(ROOT, 'design')).filter((x) => /^\d{2}_/.test(x))) {
    const s = read(path.join(ROOT, 'design', n));
    if (!/^##+ *定位/m.test(s)) { bad(`设计章缺「定位」：${n}`); m = 1; }
    if (!/^##+ .*(常见坑|必须避开的问题|最常坏|失败模式)/m.test(s)) { bad(`设计章缺坑表：${n}`); m = 1; }
  }
  if (!m) ok('章节结构齐备');
}

// 6) 索引覆盖：design/index.md 的章节集合 == design/ 实际文件集合（双向）
{
  let m = 0;
  const idxFile = path.join(ROOT, 'design', 'index.md');
  const idx = new Set(
    (fs.existsSync(idxFile) ? read(idxFile) : '').match(/[0-9]{2}_[a-z0-9-]+\.md/g) || [],
  );
  const files = new Set(listDir(path.join(ROOT, 'design')).filter((x) => /^\d{2}_/.test(x)));
  for (const f of files) if (!idx.has(f)) { bad(`索引缺：design/${f}`); m = 1; }
  for (const f of idx) if (!files.has(f)) { bad(`索引多余：design/${f}`); m = 1; }
  if (!m) ok('索引与文件一致');
}

console.log(fail ? 'FAIL' : 'PASS');
process.exit(fail ? 1 : 0);
