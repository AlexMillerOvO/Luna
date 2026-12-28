#!/usr/bin/env node
// route-index.mjs —— 从 using-luna.md 的入口条目里选最匹配的一条。
// 用法：node tools/route-index.mjs "任务描述" [--json]
// 这是索引质量的回归工具：条目描述越精确，20 条路由题越稳定命中。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = path.join(ROOT, 'using-luna.md');
const normalize = (s) => s.normalize('NFKC').toLowerCase().trim();
const STOP = new Set([
  '怎么', '什么', '如何', '这个', '那个', '需要', '可以', '一个', '我们', '我的', '时候',
  '哪些', '哪个', '是否', '一下', '知道', '如果', '的话', '以及', '或者', '怎样', '我要',
  '想问', '请问', '应该', '要把', '做成', '进行', '有没', '没有', '是不', '不是', '到底',
  '为什么', '哪里', '在哪', '能否', '是不是', '我现在', '现在', '应该怎么', '的话',
].map(w => normalize(w)));

export function parseEntries(text = fs.readFileSync(INDEX, 'utf8')) {
  const entries = [];
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const m = /^- \*\*([a-z0-9][a-z0-9-]*)\*\* — (.*?)。Use when：(.*?)。Not for：(.*?)。File：`([^`]+)`\s*$/.exec(line);
    if (!m) continue;
    const [, id, title, useWhen, notFor, file] = m;
    const [target, anchor = ''] = file.split('#');
    entries.push({ id, title, useWhen, notFor, file, target, anchor });
  }
  return entries;
}

export function tokens(query) {
  const text = normalize(query);
  const out = new Set();
  for (const m of text.matchAll(/[a-z0-9][a-z0-9._-]*/g)) out.add(m[0]);
  for (const run of text.match(/[\u4e00-\u9fff]+/g) || []) {
    if (run.length === 1) out.add(run);
    for (let i = 0; i < run.length - 1; i++) out.add(run.slice(i, i + 2));
  }
  return [...out].filter(t => t && !STOP.has(t) && !/^[a-z]$/.test(t));
}

function scoreEntry(entry, ts) {
  const head = normalize(entry.id.replaceAll('-', ' ') + ' ' + entry.title);
  const body = normalize(entry.useWhen);
  const negative = normalize(entry.notFor);
  let score = 0;
  const hits = [];
  for (const t of ts) {
    let s = 0;
    if (head.includes(t)) s += 1.6;
    if (body.includes(t)) s += 0.8;
    if (negative.includes(t)) s -= 1.1;
    // 整词在标题/触发条件里出现过一次即止，避免长词反复放大。
    if (s) { score += s; hits.push([t, +s.toFixed(2)]); }
  }
  // 触发条件里出现完整关键词比零散共现更可信；长度越长权重略高。
  for (const t of ts) if (t.length >= 3 && body.includes(t)) score += 0.4;
  return { score, hits };
}

export function route(question, entries = parseEntries()) {
  const ts = tokens(question);
  const ranked = entries.map((entry, order) => {
    const { score, hits } = scoreEntry(entry, ts);
    return { ...entry, score, hits, order };
  }).sort((a, b) => b.score - a.score || a.order - b.order);
  return ranked[0]?.score > 0 ? ranked[0] : null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (!args[0] || args[0] === '--help') {
    console.log('用法：node tools/route-index.mjs "任务描述" [--json]');
    process.exit(args[0] === '--help' ? 0 : 2);
  }
  const json = args.includes('--json');
  const question = args.filter(a => a !== '--json').join(' ');
  const hit = route(question);
  if (!hit) { console.log('没有匹配的入口。读 README.md 或本索引的路由规则。'); process.exit(1); }
  if (json) console.log(JSON.stringify(hit, null, 2));
  else {
    console.log(`${hit.id}  (score ${hit.score.toFixed(2)})`);
    console.log(`${hit.title}`);
    console.log(`File：${hit.file}`);
  }
}
