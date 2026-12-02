#!/usr/bin/env node
// luna —— 标准查询与校验 CLI（零依赖，只用 node 内置模块）
//
// usage:
//   luna check [--json] [root]      run gates: project (docs/CONTRACTS.md) -> audit, else selfcheck
//   luna status [root]              module status table from docs/STATE.md
//   luna import <in.md> [out.json]  CONTRACTS.md -> 结构化 JSON
//   luna gen <in.json> [out.md]     JSON -> CONTRACTS.md（应与原文逐字节一致）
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
import { parse, render } from '../src/blocks.mjs';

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

  check [--json] [root]       run gates (--json for machine output)
  status [root]               module status from docs/STATE.md
  import <in.md> [out.json]   CONTRACTS.md -> JSON
  gen <in.json> [out.md]      JSON -> CONTRACTS.md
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

// —————————————————————————————————— 契约生成物一致性
// docs/contracts.json 存在时，要求 docs/CONTRACTS.md 等于 gen(json) 的输出。
// 这样"手改 md"会被抓住，schema 才真的是唯一来源。
function checkGenerated(root) {
  const jsonPath = path.join(root, 'docs', 'contracts.json');
  const mdPath = path.join(root, 'docs', 'CONTRACTS.md');
  if (!fs.existsSync(jsonPath)) return { skipped: true };
  if (!fs.existsSync(mdPath)) return { ok: false, error: 'docs/contracts.json 存在但 CONTRACTS.md 缺失' };
  let model;
  try { model = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); }
  catch (e) { return { ok: false, error: `contracts.json 解析失败：${e.message}` }; }
  const expected = render(model);
  const actual = fs.readFileSync(mdPath, 'utf8');
  if (expected === actual) return { ok: true };
  const a = actual.split('\n');
  const b = expected.split('\n');
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  return { ok: false, error: `CONTRACTS.md 与 contracts.json 不一致（第 ${i + 1} 行）`, actual: a[i] ?? '(无)', expected: b[i] ?? '(无)' };
}

// —————————————————————————————————— check
function cmdCheck(root, asJson) {
  const isProject = fs.existsSync(path.join(root, 'docs', 'CONTRACTS.md'));
  const isStandard = fs.existsSync(path.join(root, 'tools', 'selfcheck.sh'));
  if (!isProject && !isStandard) die('既不是项目（缺 docs/CONTRACTS.md），也不是标准目录（缺 tools/selfcheck.sh）', 2);
  const audit = path.join(STD, 'tools', 'audit-docs.mjs');
  const self = path.join(STD, 'tools', 'selfcheck.sh');
  const bin = isProject ? process.execPath : 'bash';
  const args = isProject ? [audit, root] : [self, root];

  const gen = checkGenerated(root);

  if (!asJson) {
    if (gen.skipped) console.log('! 契约生成未启用（无 docs/contracts.json）');
    else if (gen.ok) console.log('✓ 契约生成物一致');
    else {
      console.log(`✗ ${gen.error}`);
      if (gen.actual !== undefined) {
        console.log(`    文件：${gen.actual.slice(0, 80)}`);
        console.log(`    应为：${gen.expected.slice(0, 80)}`);
      }
      console.log('    修法：改 contracts.json 后重新 luna gen');
    }
    const r = spawnSync(bin, args, { stdio: 'inherit' });
    if (r.error) die(r.error.message);
    console.log('[END]');
    process.exit(gen.ok === false ? 1 : (r.status ?? 1));
  }

  const r = spawnSync(bin, args, { encoding: 'utf8' });
  if (r.error) die(r.error.message);
  const strip = (x) => (x || '').replace(/\x1b\[[0-9;]*m/g, '');
  const text = strip((r.stdout || '') + (r.stderr || ''));
  const failures = text.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('✗')).slice(0, 10);
  const contracts = gen.skipped ? 'skipped' : (gen.ok ? 'ok' : (gen.error || 'mismatch'));
  if (gen.ok === false) failures.unshift(`✗ ${gen.error}`);
  const pass = r.status === 0 && gen.ok !== false;
  console.log(JSON.stringify({
    pass,
    code: pass ? 0 : (r.status || 1),
    mode: isProject ? 'project' : 'standard',
    root: path.relative(ROOT, root) || '.',
    contracts,
    failures,
  }, null, 2));
  process.exit(pass ? 0 : 1);
}

// —————————————————————————————————— status
function cmdStatus(root) {
  const p = path.join(root, 'docs', 'STATE.md');
  if (!fs.existsSync(p)) die('找不到 docs/STATE.md（请在项目根执行）');
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  const hi = lines.findIndex((l) => /^\|\s*模块\s*\|/.test(l) && l.includes('状态'));
  if (hi < 0) die('STATE.md 里找不到「模块 | 状态 | ...」表');
  const rows = [];
  for (let i = hi + 2; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('|')) break;
    const cells = lines[i].split('|').slice(1, -1).map((x) => x.trim());
    if (cells.length >= 2 && cells[0]) rows.push(cells);
  }
  if (!rows.length) die('状态表没有数据行');

  const head = ['模块', '状态', '负责', '最近验收'];
  const w = head.map((h, i) => Math.min(30, Math.max(h.length * 2, ...rows.map((r) => (r[i] || '-').length))));
  const pad = (t, n) => t + ' '.repeat(Math.max(0, n - t.length));
  console.log(head.map((h, i) => pad(h, w[i])).join('  '));
  for (const r of rows.slice(0, 20)) {
    console.log([0, 1, 2, 3].map((i) => pad((r[i] || '-').slice(0, 30), w[i])).join('  '));
  }
  if (rows.length > 20) console.log(`... 另有 ${rows.length - 20} 行`);
  const count = {};
  for (const r of rows) count[r[1]] = (count[r[1]] || 0) + 1;
  console.log(`[END] ${rows.length} 个模块：` + Object.entries(count).map(([k, v]) => `${k} ${v}`).join(' / '));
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

// —————————————————————————————————— import / gen
function cmdImport(inFile, outFile) {
  if (!inFile) { usage(); process.exit(2); }
  const md = fs.readFileSync(inFile, 'utf8');
  const model = parse(md);
  const json = JSON.stringify(model, null, 1);
  if (outFile) { fs.writeFileSync(outFile, json + '\n'); console.log(`✓ ${outFile}`); }
  else process.stdout.write(json + '\n');
}

function cmdGen(inFile, outFile) {
  if (!inFile) { usage(); process.exit(2); }
  const model = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const md = render(model);
  if (outFile) { fs.writeFileSync(outFile, md); console.log(`✓ ${outFile}`); }
  else process.stdout.write(md);
}

// —————————————————————————————————— dispatch
const [cmd, ...rest] = process.argv.slice(2);
if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help') { usage(); process.exit(0); }

if (cmd === 'import' || cmd === 'gen') {
  const [a1, a2] = rest;
  cmd === 'import' ? cmdImport(a1, a2) : cmdGen(a1, a2);
  process.exit(0);
}

const flags = rest.filter((a) => a.startsWith('--'));
const positional = rest.filter((a) => !a.startsWith('--'));
const last = positional[positional.length - 1];
const rootArg = last && fs.existsSync(last) && fs.statSync(last).isDirectory()
  ? path.resolve(positional.pop()) : ROOT;

if (cmd === 'check') cmdCheck(rootArg, flags.includes('--json'));
else if (cmd === 'status') cmdStatus(rootArg);
else if (cmd === 'rules') cmdRules(rootArg);
else if (cmd === 'find') cmdFind(rest[0], rootArg);
else if (cmd === 'get') {
  const sel = rest[0] || '';
  const m = sel.match(/^(event|module):(.+)$/);
  if (!m) { usage(); process.exit(2); }
  m[1] === 'event' ? cmdGetEvent(m[2], rootArg) : cmdGetModule(m[2], rootArg);
} else { usage(); process.exit(2); }
