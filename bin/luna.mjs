#!/usr/bin/env node
// luna —— 标准查询与校验 CLI（零依赖，只用 node 内置模块）
//
// usage:
//   luna check [root]               run gates: project (docs/CONTRACTS.md) -> audit, else selfcheck
//   luna find <keyword> [root]      search markdown, print path:line + first line
//   luna get event:<name> [root]    one event contract (payload/sender/consumers)
//   luna get module:<name> [root]   one module contract (signature/stub/gate)
//   luna rules [root]               hard rules from AGENTS.md
//
// 退出码：0 正常，1 未找到 / 闸门未过，2 用法错误
// 每个输出以 [END] 结尾，看到即止，不必再翻原文。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STD = path.resolve(HERE, '..');
const ROOT = process.cwd();

const SKIP = new Set(['.git', 'node_modules', 'dist', 'build', '.DS_Store', 'shots']);

function die(msg, code = 1) {
  console.error(`✗ ${msg}`);
  process.exit(code);
}
function usage() {
  console.log(`luna <command> [args] [root]

  check [root]                run gates
  find <keyword> [root]       search markdown
  get event:<name> [root]     event contract
  get module:<name> [root]    module contract
  rules [root]                hard rules`);
}

function walk(dir, out = [], depth = 0) {
  if (depth > 6) return out;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out, depth + 1);
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

// —————————————————————————————————— check
function cmdCheck(root) {
  const isProject = fs.existsSync(path.join(root, 'docs', 'CONTRACTS.md'));
  const audit = path.join(STD, 'tools', 'audit-docs.mjs');
  const self = path.join(STD, 'tools', 'selfcheck.sh');
  const r = isProject
    ? spawnSync(process.execPath, [audit, root], { stdio: 'inherit' })
    : spawnSync('bash', [self, root], { stdio: 'inherit' });
  if (r.error) die(r.error.message);
  console.log('[END]');
  process.exit(r.status ?? 1);
}

// —————————————————————————————————— find
function cmdFind(kw, root) {
  if (!kw) { usage(); process.exit(2); }
  const hits = [];
  for (const f of walk(root)) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(kw)) {
        hits.push({ f: path.relative(root, f), n: i + 1, t: lines[i].trim().slice(0, 70) });
        if (hits.length >= 15) break;
      }
    }
    if (hits.length >= 15) break;
  }
  if (!hits.length) { console.log(`无命中：${kw}`); console.log('[END]'); process.exit(1); }
  for (const h of hits) console.log(`${h.f}:${h.n}  ${h.t}`);
  console.log(`[END] ${hits.length} 条（最多 15）`);
}

// —————————————————————————————————— get
function readContracts(root) {
  const p = path.join(root, 'docs', 'CONTRACTS.md');
  if (!fs.existsSync(p)) die(`找不到 ${path.relative(ROOT, p)}（请在项目根执行，或用项目根作为参数）`);
  return { file: p, lines: fs.readFileSync(p, 'utf8').split('\n') };
}

function cmdGetEvent(name, root) {
  const { file, lines } = readContracts(root);
  const re = new RegExp('^\\|\\s*`' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '`\\s*\\|');
  const idx = lines.findIndex((l) => re.test(l));
  if (idx < 0) die(`契约里没有事件 ${name}（用 luna find ${name} 找最近的名字）`);
  const cells = lines[idx].split('|').slice(1, -1).map((s) => s.trim());
  console.log(`event     ${name}`);
  console.log(`payload   ${cells[1] || '-'}`);
  console.log(`flow      ${cells[2] || '-'}`);
  console.log(`status    ${cells[3] || '-'}`);
  console.log(`source    ${path.relative(root, file)}:${idx + 1}`);
  console.log('[END]');
}

function cmdGetModule(name, root) {
  const { file, lines } = readContracts(root);
  const start = lines.findIndex((l) => new RegExp('^###\\s+' + name + '\\b').test(l));
  if (start < 0) die(`契约里没有模块 ${name}`);
  console.log(`module    ${name}`);
  let n = 0;
  for (let i = start + 1; i < lines.length && n < 12; i++) {
    if (/^#{2,3}\s/.test(lines[i])) break;
    if (lines[i].trim()) { console.log(lines[i].trim().slice(0, 110)); n++; }
  }
  console.log(`source    ${path.relative(root, file)}:${start + 1}`);
  console.log('[END]');
}

// —————————————————————————————————— rules
function cmdRules(root) {
  // 从当前目录向上找最近的 AGENTS.md（规则文件通常在仓库根，不在子项目里）
  let p = path.join(root, 'AGENTS.md');
  let d = root;
  for (let i = 0; i < 5 && !fs.existsSync(p); i++) {
    d = path.dirname(d);
    if (d === path.dirname(d)) break;
    p = path.join(d, 'AGENTS.md');
  }
  if (!fs.existsSync(p)) die('向上 5 层仍找不到 AGENTS.md');
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  const TITLES = { 3: '硬规则', 6: '完成定义', 7: '契约红线' };
  let inSec = 0, n = 0;
  const out = [];
  for (const l of lines) {
    const h = l.match(/^##\s*(\d+)\./);
    if (h) { inSec = TITLES[h[1]] ? Number(h[1]) : 0; if (inSec) out.push(`\n## ${TITLES[inSec]}`); continue; }
    if (inSec && /^[-*\d]/.test(l.trim()) && l.trim() && n < 20) { out.push(l.trim()); n++; }
  }
  if (!out.length) die('AGENTS.md 的 §3/§6/§7 没解析到条目');
  out.forEach((l) => console.log(l));
  console.log('[END] 硬规则与完成定义，违反任一条按未完成处理');
}

// —————————————————————————————————— dispatch
const [cmd, ...rest] = process.argv.slice(2);
if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help') { usage(); process.exit(0); }

const rootArg = rest.length && fs.existsSync(rest[rest.length - 1]) && fs.statSync(rest[rest.length - 1]).isDirectory()
  ? path.resolve(rest.pop()) : ROOT;

if (cmd === 'check') cmdCheck(rootArg);
else if (cmd === 'rules') cmdRules(rootArg);
else if (cmd === 'find') cmdFind(rest[0], rootArg);
else if (cmd === 'get') {
  const sel = rest[0] || '';
  const m = sel.match(/^(event|module):(.+)$/);
  if (!m) { usage(); process.exit(2); }
  m[1] === 'event' ? cmdGetEvent(m[2], rootArg) : cmdGetModule(m[2], rootArg);
} else { usage(); process.exit(2); }
