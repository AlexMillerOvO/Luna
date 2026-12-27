#!/usr/bin/env node
// audit-docs.mjs —— 文档 / 契约漂移审计
//
// 用法：node audit-docs.mjs [项目根目录]     （默认当前目录）
// 退出码：0 = 无新漂移（已知欠账不算），1 = 有新漂移，2 = 找不到契约文档
//
// 检查五件事：
//   1. 幽灵事件   CONTRACTS 里写了，代码既没 emit 也没 on
//   2. 未记录事件 代码 emit 了，CONTRACTS 里没有
//   3. 空监听    有人 on，没人 emit（功能挂着不工作）
//   4. 模块表    文档列了模块，但 src/<mod>/index.js 不存在或没导出工厂
//   5. 越界依赖  跨组 import（需项目根 .audit-deps.json，缺省跳过）
//
// 设计取舍：只做集合比对，不做语义判断。宁可漏报，不要误报到没人愿意用。

import fs from 'node:fs';
import path from 'node:path';
import { safePath } from '../src/core/paths.mjs';

const ROOT = fs.realpathSync(process.argv[2] || '.');
const CONTRACTS = safePath(ROOT, 'docs/CONTRACTS.md');
const SRC = safePath(ROOT, 'src');

// —— 已知欠账：从项目根目录的 .audit-known.json 读取（没有就当空）。
// 标准本身保持零容忍；每个项目把自己的历史欠账登记在自己的仓库里，修一条删一条。
// 格式：{ "ghost": [], "undocumented": [], "deadListener": [], "deps": [] }
const KNOWN_FILE = safePath(ROOT, '.audit-known.json');
const KNOWN_DRIFT = (() => {
  const empty = { ghost: [], undocumented: [], deadListener: [], status: [], deps: [] };
  if (!fs.existsSync(KNOWN_FILE)) return empty;
  try {
    const raw = JSON.parse(fs.readFileSync(KNOWN_FILE, 'utf8'));
    return { ...empty, ...raw };
  } catch (e) {
    console.log(`! .audit-known.json 解析失败，按空欠账处理：${e.message}`);
    return empty;
  }
})();

const C = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', dim: '\x1b[2m', off: '\x1b[0m' };
const say = (s = '') => console.log(s);
const ok = (s) => console.log(`${C.green}✓${C.off} ${s}`);
const bad = (s) => console.log(`${C.red}✗${C.off} ${s}`);
const warn = (s) => console.log(`${C.yellow}!${C.off} ${s}`);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink() || (!st.isFile() && !st.isDirectory())) continue;
    if (st.isDirectory()) walk(p, out);
    else if (p.endsWith('.js') || p.endsWith('.mjs')) out.push(p);
  }
  return out;
}

function section(md, n) {
  const start = md.search(new RegExp(`^##\\s*${n}\\b`, 'm'));
  if (start < 0) return '';
  const rest = md.slice(start);
  const next = rest.slice(1).search(/^##\s*\d+\b/m);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

const diff = (actual, documented) => actual.filter((x) => !documented.has(x));
const sorted = (a) => [...a].sort();

// ————————————————————————————————————————————— 主流程
say(`${C.dim}[audit] 项目 ${ROOT}${C.off}`);
if (fs.existsSync(KNOWN_FILE)) say(`${C.dim}[audit] 欠账登记 ${path.relative(ROOT, KNOWN_FILE)}${C.off}`);

if (!fs.existsSync(CONTRACTS)) {
  warn(`找不到 ${path.relative(ROOT, CONTRACTS)}，跳过事件/模块审计`);
  process.exit(2);
}

const md = fs.readFileSync(CONTRACTS, 'utf8');

// 1) 文档侧：事件表（§3 里第一格是反引号事件名的行）
const docEvents = new Set();
const docStatus = new Map();
for (const line of section(md, 3).split('\n')) {
  const m = line.match(/^\|\s*`([a-zA-Z][\w:-]*)`\s*\|/);
  if (!m) continue;
  docEvents.add(m[1]);
  const cells = line.split('|').map((x) => x.trim());
  docStatus.set(m[1], cells[cells.length - 2] || '');
}

// 2) 代码侧：emit / on
const emits = new Set();
const ons = new Set();
for (const file of walk(SRC)) {
  const s = fs.readFileSync(file, 'utf8');
  for (const m of s.matchAll(/events\.emit\(\s*['"]([\w:-]+)['"]/g)) emits.add(m[1]);
  for (const m of s.matchAll(/events\.on\(\s*['"]([\w:-]+)['"]/g)) ons.add(m[1]);
}

const ghost = sorted([...docEvents].filter((e) => !emits.has(e) && !ons.has(e)));
const undocumented = sorted([...emits].filter((e) => !docEvents.has(e)));
const deadListener = sorted([...ons].filter((e) => !emits.has(e)));

// 状态与接线是否一致：ok=双向，one-way=单边，pending=还没接
const statusMismatch = [];
for (const e of sorted([...docEvents])) {
  const st = docStatus.get(e) || '';
  const both = emits.has(e) && ons.has(e);
  const one = (emits.has(e) || ons.has(e)) && !both;
  if (st === '✅' && one) statusMismatch.push(`${e}：标 ok 但只接了一端`);
  else if (st === '⚠️' && both) statusMismatch.push(`${e}：标 one-way 但两端都接了，应改 ok`);
  else if (st === '🔧' && (both || one)) statusMismatch.push(`${e}：标 pending 但代码已接线，应改 ok/one-way`);
}

say('');
say(`[audit] 事件：文档 ${docEvents.size} / emit ${emits.size} / on ${ons.size}`);

const isKnown = (kind, x) => (KNOWN_DRIFT[kind] || []).includes(x);
let newDrift = 0;

for (const [kind, list, label] of [
  ['ghost', ghost, '幽灵事件（文档有，代码无）'],
  ['undocumented', undocumented, '未记录事件（代码有，文档无）'],
  ['deadListener', deadListener, '空监听（有人 on，没人 emit）'],
  ['status', statusMismatch, '状态与接线不符（契约状态过时）'],
]) {
  if (!list.length) { ok(`${label}：无`); continue; }
  const fresh = list.filter((x) => !isKnown(kind, x));
  const known = list.filter((x) => isKnown(kind, x));
  const head = fresh.length ? bad : warn;
  head(`${label}：${list.length} 条`);
  if (fresh.length) { say(`    新引入：${fresh.join(', ')}`); newDrift += fresh.length; }
  if (known.length) say(`    已知欠账：${known.join(', ')}`);
}

// 3) 模块表：§4 的 ### 标题
const docModules = new Set();
for (const line of section(md, 4).split('\n')) {
  const m = line.match(/^###\s+([a-zA-Z][\w-]*)/);
  if (m) docModules.add(m[1]);
}

// 模块名 → 实现文件：先找 src/<name>/index.js，再找任意目录下的同名文件。
// 这样逻辑模块名（props / level / backdrop / ground）与物理目录（world/）解耦。
function resolveModule(name) {
  const direct = safePath(ROOT, 'src/' + name + '/index.js');
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  if (!fs.existsSync(SRC)) return null;
  for (const dir of fs.readdirSync(SRC)) {
    if (!fs.lstatSync(path.join(SRC, dir)).isDirectory()) continue;
    const p = safePath(ROOT, 'src/' + dir + '/' + name + '.js');
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}

const missing = [];
for (const name of docModules) {
  const entry = resolveModule(name);
  if (!entry) { missing.push(`${name}（找不到实现文件）`); continue; }
  const s = fs.readFileSync(entry, 'utf8');
  if (!/export\s+(async\s+)?function\s+create[A-Z]/.test(s)) {
    missing.push(`${name}（${path.relative(ROOT, entry)} 未导出 create<Module>(ctx)）`);
  }
}

say('');
say(`[audit] 模块表：文档 ${docModules.size} 个`);
if (!docModules.size) warn('§4 没解析到模块标题（格式应为 "### name（分支）"）');
else if (!missing.length) ok('全部有对应实现');
else { bad(`缺失 ${missing.length} 个`); missing.forEach((m) => say(`    ${m}`)); newDrift += missing.length; }

// 5) 跨组依赖：项目根 .audit-deps.json 声明分组（可选，缺省跳过并提示）
const DEPS_FILE = safePath(ROOT, '.audit-deps.json');
say('');
if (!fs.existsSync(DEPS_FILE)) {
  warn('未配置 .audit-deps.json，跳过跨组依赖检查');
} else {
  let cfg = null;
  try { cfg = JSON.parse(fs.readFileSync(DEPS_FILE, 'utf8')); }
  catch (e) { bad(`.audit-deps.json 解析失败：${e.message}`); newDrift++; }
  if (cfg) {
    const entry = new Set(cfg.entry || []);
    const owner = new Map();
    for (const [g, mods] of Object.entries(cfg.groups || {})) for (const m of mods) owner.set(m, g);
    const violated = [];
    if (fs.existsSync(SRC)) {
      for (const file of walk(SRC).filter((f) => f.endsWith('.js'))) {
        const rel = path.relative(SRC, file);
        const srcMod = rel.split(path.sep)[0];
        if (entry.has(srcMod)) continue;
        const text = fs.readFileSync(file, 'utf8');
        for (const m of text.matchAll(/from\s+['"]\.\.\/([A-Za-z][\w-]*)\//g)) {
          const dst = m[1];
          if (dst === srcMod || entry.has(dst)) continue;
          if (owner.get(srcMod) && owner.get(srcMod) === owner.get(dst)) continue;
          violated.push(`${rel} -> ${dst}`);
        }
      }
    }
    const uniq = [...new Set(violated)];
    if (!uniq.length) ok('越界依赖：无');
    else {
      const fresh = uniq.filter((x) => !isKnown('deps', x));
      const known = uniq.filter((x) => isKnown('deps', x));
      (fresh.length ? bad : warn)(`越界依赖：${uniq.length} 条`);
      if (fresh.length) { say(`    新引入：${fresh.join(', ')}`); newDrift += fresh.length; }
      if (known.length) say(`    已知欠账：${known.join(', ')}`);
    }
  }
}

// 4) 模板占位符是否漏替换（只看 docs/）
const leftover = [];
for (const file of walk(path.join(ROOT, 'docs')).filter((f) => f.endsWith('.md'))) {
  const s = fs.readFileSync(file, 'utf8');
  if (s.includes('{{')) leftover.push(path.relative(ROOT, file));
}
say('');
if (!leftover.length) ok('docs/ 无未替换占位符');
else { bad(`docs/ 有未替换占位符：${leftover.join(', ')}`); newDrift += leftover.length; }

// ————————————————————————————————————————————— 结论
say('');
if (newDrift === 0) {
  console.log(`${C.green}PASS${C.off} 无新漂移（已知欠账 ${Object.values(KNOWN_DRIFT).flat().length} 条，登记在 .audit-known.json，修完请从里面删除）`);
  process.exit(0);
}
console.log(`${C.red}FAIL${C.off} 新引入 ${newDrift} 处漂移`);
process.exit(1);
