#!/usr/bin/env node
// luna CLI 的最小测试：fixture 驱动，断言退出码与输出关键字。
// 用法：npm test   或   node test/run.mjs

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrate, MIGRATIONS } from '../src/migrations.mjs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'luna.mjs');
const FIX = (n) => path.join(HERE, 'fixtures', n);

let pass = 0;
const fails = [];

function run(args, cwd) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });
}
function test(name, fn) {
  try { fn(); console.log(`✓ ${name}`); pass++; }
  catch (e) { console.log(`✗ ${name}\n    ${e.message}`); fails.push(name); }
}
function eq(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label}: 期望 ${expected}，实际 ${actual}`);
}
function has(text, sub) {
  if (!text.includes(sub)) throw new Error(`输出里没有「${sub}」\n---\n${text.slice(0, 400)}`);
}

test('ok 项目 check 通过（exit 0）', () => {
  const r = run(['check'], FIX('ok'));
  eq(r.status, 0, '退出码');
  has(r.stdout, 'PASS');
});

test('drift 项目 check 拦截（exit 1）', () => {
  const r = run(['check'], FIX('drift'));
  eq(r.status, 1, '退出码');
  has(r.stdout + r.stderr, '幽灵事件');
});

test('check --json 输出可解析且 pass=true', () => {
  const r = run(['check', '--json'], FIX('ok'));
  const j = JSON.parse(r.stdout);
  eq(j.pass, true, 'pass');
  eq(j.mode, 'project', 'mode');
});

test('check --json 在漂移项目上 pass=false', () => {
  const r = run(['check', '--json'], FIX('drift'));
  const j = JSON.parse(r.stdout);
  eq(j.pass, false, 'pass');
  if (!j.failures.length) throw new Error('failures 为空');
});

test('非项目目录 check 报用法错误（exit 2）', () => {
  const r = run(['check'], path.join(HERE, 'fixtures'));
  eq(r.status, 2, '退出码');
});

test('status 输出模块行与统计', () => {
  const r = run(['status'], FIX('ok'));
  eq(r.status, 0, '退出码');
  has(r.stdout, 'done');
  has(r.stdout, '[END]');
});

test('get event 返回载荷与出处', () => {
  const r = run(['get', 'event:ping'], FIX('ok'));
  eq(r.status, 0, '退出码');
  has(r.stdout, 'payload');
  has(r.stdout, '[END]');
});

test('get event 找不到时 exit 1', () => {
  const r = run(['get', 'event:nope'], FIX('ok'));
  eq(r.status, 1, '退出码');
});

test('rules 输出硬规则', () => {
  const r = run(['rules'], FIX('ok'));
  eq(r.status, 0, '退出码');
  has(r.stdout, '硬规则');
});

test('import 解析出事件表与模块', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-'));
  const out = path.join(dir, 'c.json');
  const r = run(['import', path.join(HERE, 'fixtures', 'contracts', 'sample.md'), out]);
  eq(r.status, 0, '退出码');
  const model = JSON.parse(fs.readFileSync(out, 'utf8'));
  const kinds = model.blocks.map((x) => (x.type === 'table' ? x.kind : x.type));
  if (!kinds.includes('events')) throw new Error('没有事件表');
  if (!kinds.includes('module')) throw new Error('没有模块块');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('gen 还原 fixture 逐字节一致', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-'));
  const json = path.join(dir, 'c.json');
  const md = path.join(dir, 'c.md');
  const src = path.join(HERE, 'fixtures', 'contracts', 'sample.md');
  eq(run(['import', src, json]).status, 0, 'import');
  eq(run(['gen', json, md]).status, 0, 'gen');
  if (!fs.readFileSync(src).equals(fs.readFileSync(md))) throw new Error('round-trip 不一致');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('contracts.json 与 md 一致时 check 通过', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-gen-'));
  fs.cpSync(path.join(HERE, 'fixtures', 'ok'), dir, { recursive: true });
  const md = path.join(dir, 'docs', 'CONTRACTS.md');
  const json = path.join(dir, 'docs', 'contracts.json');
  eq(run(['import', md, json]).status, 0, 'import');
  const r = run(['check'], dir);
  eq(r.status, 0, '退出码');
  has(r.stdout, '契约生成物一致');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('md 被手改后 check 报红', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-stale-'));
  fs.cpSync(path.join(HERE, 'fixtures', 'ok'), dir, { recursive: true });
  const md = path.join(dir, 'docs', 'CONTRACTS.md');
  eq(run(['import', md, path.join(dir, 'docs', 'contracts.json')]).status, 0, 'import');
  fs.appendFileSync(md, '\n手改一行\n');
  const r = run(['check'], dir);
  eq(r.status, 1, '退出码');
  has(r.stdout, '不一致');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('有 contracts.json 时 get 走 schema 路径', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-get-'));
  fs.cpSync(path.join(HERE, 'fixtures', 'ok'), dir, { recursive: true });
  eq(run(['import', path.join(dir, 'docs', 'CONTRACTS.md'), path.join(dir, 'docs', 'contracts.json')]).status, 0, 'import');
  const r = run(['get', 'event:ping'], dir);
  eq(r.status, 0, '退出码');
  has(r.stdout, 'contracts.json');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('json 与 md 不一致时以 json 为准', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-src-'));
  fs.cpSync(path.join(HERE, 'fixtures', 'ok'), dir, { recursive: true });
  const jp = path.join(dir, 'docs', 'contracts.json');
  eq(run(['import', path.join(dir, 'docs', 'CONTRACTS.md'), jp]).status, 0, 'import');
  const model = JSON.parse(fs.readFileSync(jp, 'utf8'));
  const ev = model.blocks.find((b) => b.kind === 'events');
  ev.rows[0].raw = ev.rows[0].raw.replace('`{}`', '`{ x }`');
  ev.rows[0].cells[1] = '`{ x }`';
  fs.writeFileSync(jp, JSON.stringify(model));
  const r = run(['get', 'event:ping'], dir);
  has(r.stdout, '{ x }');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('plan 生成 8 段骨架并带上模块状态', () => {
  const r = run(['plan', 'a', FIX('ok')]);
  eq(r.status, 0, '退出码');
  has(r.stdout, '1. 任务 ID');
  has(r.stdout, '8. 回报要求');
  has(r.stdout, 'done');
});

test('log add 递增编号并可检索', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-log-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['log', 'add', '第一条决策', dir]).status, 0, 'add1');
  eq(run(['log', 'add', '第二条决策', dir]).status, 0, 'add2');
  has(fs.readFileSync(path.join(dir, 'docs', 'LOG.md'), 'utf8'), '#L0002');
  const r = run(['log', 'find', '第一条', dir]);
  eq(r.status, 0, 'find');
  has(r.stdout, '#L0001');
  fs.rmSync(dir, { recursive: true, force: true });
});

const HAS_BASH = spawnSync('bash', ['-c', 'echo ok'], { encoding: 'utf8' }).status === 0;

test('hook 安装后可运行，且能拦下不一致', () => {
  if (!HAS_BASH) { console.log('  (跳过：本机没有 bash，Git for Windows 自带)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-hook-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  const g = spawnSync('git', ['init', '-q'], { cwd: dir });
  if (g.status !== 0) throw new Error('git init 失败');
  eq(run(['hook', '.', ], dir).status, 0, 'hook install');
  const hook = path.join(dir, '.git', 'hooks', 'pre-commit');
  if (!fs.existsSync(hook)) throw new Error('钩子未生成');
  const okRun = spawnSync('bash', [hook], { cwd: dir, encoding: 'utf8' });
  eq(okRun.status, 0, '钩子首次运行');
  eq(run(['import', path.join(dir, 'docs', 'CONTRACTS.md'), path.join(dir, 'docs', 'contracts.json')], dir).status, 0, 'import');
  fs.appendFileSync(path.join(dir, 'docs', 'CONTRACTS.md'), '\n手改\n');
  const bad = spawnSync('bash', [hook], { cwd: dir, encoding: 'utf8' });
  eq(bad.status, 1, '钩子拦截');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('init 生成可立即通过 check 的项目', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-init-'));
  fs.rmSync(dir, { recursive: true, force: true });
  const r = run(['init', dir], path.dirname(dir));
  eq(r.status, 0, 'init');
  if (!fs.existsSync(path.join(dir, 'docs', 'contracts.json'))) throw new Error('缺 contracts.json');
  has(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), '#空白');
  const c = run(['check'], dir);
  eq(c.status, 0, 'check');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('init 生成五类 agent 入口文件', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-ad-'));
  fs.rmSync(dir, { recursive: true, force: true });
  eq(run(['init', dir], path.dirname(dir)).status, 0, 'init');
  for (const f of ['CLAUDE.md', '.cursor/rules/luna.mdc', '.github/copilot-instructions.md', '.windsurfrules', '.clinerules']) {
    if (!fs.existsSync(path.join(dir, f))) throw new Error(`缺 ${f}`);
  }
  has(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8'), '@AGENTS.md');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('adapters 默认不覆盖已存在文件', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-ad2-'));
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# x\n');
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# 用户自己写的\n');
  const r = run(['adapters', dir], dir);
  eq(r.status, 0, '退出码');
  has(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8'), '用户自己写的');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('init 不覆盖已有 docs，并从现有契约生成 json', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-keep-'));
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  const cm = path.join(dir, 'docs', 'CONTRACTS.md');
  fs.writeFileSync(cm, '# 我的契约\n\n重要内容\n');
  const r = run(['init', dir], path.dirname(dir));
  eq(r.status, 0, '退出码');
  has(fs.readFileSync(cm, 'utf8'), '重要内容');
  if (!fs.existsSync(path.join(dir, 'docs', 'contracts.json'))) throw new Error('未生成 contracts.json');
  eq(run(['check'], dir).status, 0, 'check');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('init 把已有的 AGENTS.md / CLAUDE.md 并入自定义区', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-init2-'));
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# 我的规则\n');
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# Claude 规则\n');
  const r = run(['init', dir], path.dirname(dir));
  eq(r.status, 0, '退出码');
  const md = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
  has(md, '我的规则');
  has(md, 'Claude 规则');
  const i = md.indexOf('BEGIN CUSTOM');
  if (md.indexOf('我的规则') < i) throw new Error('规则没落在自定义区内');
  if (!fs.existsSync(path.join(dir, 'AGENTS.md.bak'))) throw new Error('缺备份');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('find --max 限制命中条数', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-find-'));
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'a.md'), 'ping\nping\nping\n');
  const r = run(['find', 'ping', dir, '--max=2'], dir);
  eq(r.status, 0, '退出码');
  const lines = r.stdout.trim().split('\n').filter((l) => l.includes(':'));
  if (lines.length > 2) throw new Error(`命中 ${lines.length} 条，超过 --max=2`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('contracts.json 结构不合法时 check 报红', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-bad-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'contracts.json'), '{"version":2,"blocks":"坏"}');
  const r = run(['check'], dir);
  eq(r.status, 1, '退出码');
  has(r.stdout, '结构不合法');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('gen 拒绝结构不合法的 json', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-bad2-'));
  const j = path.join(dir, 'bad.json');
  fs.writeFileSync(j, '{"version":1,"blocks":{}}');
  const r = run(['gen', j, path.join(dir, 'out.md')]);
  eq(r.status, 1, '退出码');
  if (fs.existsSync(path.join(dir, 'out.md'))) throw new Error('不应生成文件');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('doctor 在可用项目上通过', () => {
  const r = run(['doctor'], FIX('ok'));
  eq(r.status, 0, '退出码');
  has(r.stdout, 'node');
});

test('doctor 在无关目录上报阻塞', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-doc-'));
  const r = run(['doctor', dir], dir);
  eq(r.status, 1, '退出码');
  has(r.stdout, 'luna init');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('commit 通过时生成提交', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-cm-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: dir });
  spawnSync('git', ['config', 'user.email', 't@t'], { cwd: dir });
  spawnSync('git', ['config', 'user.name', 't'], { cwd: dir });
  const r = run(['commit', '--all', '-m', 'first'], dir);
  eq(r.status, 0, '退出码');
  const log = spawnSync('git', ['log', '--oneline'], { cwd: dir, encoding: 'utf8' });
  has(log.stdout, 'first');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('commit 在闸门不过时中止', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-cm2-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: dir });
  spawnSync('git', ['config', 'user.email', 't@t'], { cwd: dir });
  spawnSync('git', ['config', 'user.name', 't'], { cwd: dir });
  eq(run(['commit', '--all', '-m', 'first'], dir).status, 0, '第一次提交');
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  fs.appendFileSync(path.join(dir, 'docs', 'CONTRACTS.md'), '\n手改\n');
  const r = run(['commit', '--all', '-m', 'second'], dir);
  eq(r.status, 1, '退出码');
  const log = spawnSync('git', ['log', '--oneline'], { cwd: dir, encoding: 'utf8' });
  if (log.stdout.includes('second')) throw new Error('不该产生第二次提交');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('migrate 对当前版本返回已最新', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-mg-'));
  const f = path.join(dir, 'c.json');
  fs.writeFileSync(f, '{"version":2,"blocks":[]}');
  const r = run(['migrate', f]);
  eq(r.status, 0, '退出码');
  has(r.stdout, '已是最新');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('migrate 拒绝更新版本的文件', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-mg2-'));
  const f = path.join(dir, 'c.json');
  fs.writeFileSync(f, '{"version":3,"blocks":[]}');
  const r = run(['migrate', f]);
  eq(r.status, 1, '退出码');
  has(r.stdout + r.stderr, '升级 luna');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('migrate 对未知旧版本报错', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-mg3-'));
  const f = path.join(dir, 'c.json');
  fs.writeFileSync(f, '{"version":0,"blocks":[]}');
  const r = run(['migrate', f]);
  eq(r.status, 1, '退出码');
  has(r.stdout + r.stderr, '缺少 v0');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('迁移链能真正执行一级（v1 → v2）', () => {
  MIGRATIONS[1] = (m) => ({ ...m, version: 2, migrated: true });
  try {
    const { model, steps } = migrate({ version: 1, blocks: [] }, 2);
    eq(model.version, 2, 'version');
    eq(model.migrated, true, 'migrated');
    eq(steps.length, 1, 'steps');
  } finally { delete MIGRATIONS[1]; }
});

test('add event 追加后可从 json 查到', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-add-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  const r = run(['add', 'event', 'boom', '--payload', '{ x }', '--from', 'a', '--to', 'b'], dir);
  eq(r.status, 0, 'add');
  const g = run(['get', 'event:boom'], dir);
  eq(g.status, 0, 'get');
  has(g.stdout, 'boom');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('add module 写入后 md 里出现小节', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-add2-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  eq(run(['add', 'module', 'zx', '--group', 'D9'], dir).status, 0, 'add');
  has(fs.readFileSync(path.join(dir, 'docs', 'CONTRACTS.md'), 'utf8'), 'zx（D9）');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('add 拒绝重名', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-add3-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  const r = run(['add', 'module', 'a'], dir);
  eq(r.status, 1, '退出码');
  has(r.stdout + r.stderr, '模块已存在');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('v1 → v2 迁移后 md 逐字节不变', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-v2-'));
  const md = path.join(dir, 'a.md');
  fs.writeFileSync(md, '# C\n\n## 3. 事件表\n\n| 事件 | 载荷 | 发送方 → 消费方 | 状态 |\n| --- | --- | --- | --- |\n| `e` | `{}` | a → b | ✅ |\n');
  const j = path.join(dir, 'a.json');
  eq(run(['import', md, j]).status, 0, 'import');
  const m = JSON.parse(fs.readFileSync(j, 'utf8'));
  const ev = m.blocks.find((x) => x.kind === 'events');
  ev.rows[0].cells[3] = '✅';
  ev.rows[0].raw = '| `e` | `{}` | a → b | ✅ |';
  m.version = 1;
  fs.writeFileSync(j, JSON.stringify(m));
  eq(run(['migrate', j]).status, 0, 'migrate');
  const out = path.join(dir, 'b.md');
  eq(run(['gen', j, out]).status, 0, 'gen');
  if (!fs.readFileSync(out).equals(fs.readFileSync(md))) throw new Error('md 变了');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('v2 校验拒绝 emoji 状态', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-v2b-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  const j = path.join(dir, 'docs', 'contracts.json');
  const m = JSON.parse(fs.readFileSync(j, 'utf8'));
  const ev = m.blocks.find((x) => x.kind === 'events');
  ev.rows[0].cells[3] = '✅';
  fs.writeFileSync(j, JSON.stringify(m));
  const r = run(['check'], dir);
  eq(r.status, 1, '退出码');
  has(r.stdout, 'status');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('add event 写入枚举状态', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-v2c-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  eq(run(['add', 'event', 'q', '--from', 'a', '--to', 'b'], dir).status, 0, 'add');
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'docs', 'contracts.json'), 'utf8'));
  const ev = m.blocks.find((x) => x.kind === 'events');
  const row = ev.rows.find((r) => r.cells[0].includes('q'));
  eq(row.cells[3], 'ok', 'status');
  has(fs.readFileSync(path.join(dir, 'docs', 'CONTRACTS.md'), 'utf8'), '✅');
  fs.rmSync(dir, { recursive: true, force: true });
});

const CONFLICT_HEAD = `{
 "version": 2,
 "blocks": [
  {
   "type": "table",
   "kind": "events",
   "head": ["| 事件 | 载荷 | 发送方 → 消费方 | 状态 |", "| --- | --- | --- | --- |"],
   "rows": [
`;

test('resolve 自动合并两侧新增的行', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-rs-'));
  const f = path.join(dir, 'c.json');
  fs.writeFileSync(f, CONFLICT_HEAD + `<<<<<<< HEAD
    {"cells":["\`a\`","\`{}\`","x → y","ok"],"raw":"| \`a\` | \`{}\` | x → y | ✅ |"}
=======
    {"cells":["\`b\`","\`{}\`","x → y","ok"],"raw":"| \`b\` | \`{}\` | x → y | ✅ |"}
>>>>>>> theirs
   ]
  }
 ]
}
`);
  const r = run(['resolve', f]);
  eq(r.status, 0, '退出码');
  has(r.stdout, '自动合并 2 项');
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  const names = m.blocks[0].rows.map((x) => x.cells[0]);
  if (!names.some((n) => n.includes('a')) || !names.some((n) => n.includes('b'))) throw new Error('没有两侧都保留');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('resolve 同名不同内容判人工冲突', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-rs2-'));
  const f = path.join(dir, 'c.json');
  fs.writeFileSync(f, CONFLICT_HEAD + `<<<<<<< HEAD
    {"cells":["\`e\`","\`{x}\`","a → b","ok"],"raw":"| \`e\` | \`{x}\` | a → b | ✅ |"}
=======
    {"cells":["\`e\`","\`{y}\`","a → b","ok"],"raw":"| \`e\` | \`{y}\` | a → b | ✅ |"}
>>>>>>> theirs
   ]
  }
 ]
}
`);
  const r = run(['resolve', f]);
  eq(r.status, 1, '退出码');
  has(r.stdout, '需要人工处理');
  has(fs.readFileSync(f, 'utf8'), '{x}');
  if (!fs.existsSync(f + '.conflict.bak')) throw new Error('缺备份');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('examples/demo 通过闸门', () => {
  const r = run(['check', path.join(HERE, '..', 'examples', 'demo')]);
  eq(r.status, 0, '退出码');
  has(r.stdout, 'PASS');
});

test('help 输出为中文说明', () => {
  const r = run(['help']);
  eq(r.status, 0, '退出码');
  has(r.stdout, '跑闸门');
  if (/\b(run gates|search docs|scaffold a new project)\b/.test(r.stdout)) throw new Error('残留英文说明');
});

test('find --all 能搜到源码里的符号', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-src-'));
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'a.md'), 'docs only\n');
  fs.writeFileSync(path.join(dir, 'src', 'x.js'), 'export const NEEDLE = 1;\n');
  const plain = run(['find', 'NEEDLE'], dir);
  eq(plain.status, 1, '默认不该命中源码');
  const all = run(['find', 'NEEDLE', '--all'], dir);
  eq(all.status, 0, '--all 应命中');
  has(all.stdout, 'src/x.js');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('set 修改状态且保持缩进', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-set-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  const j = path.join(dir, 'docs', 'contracts.json');
  const before = fs.readFileSync(j, 'utf8');
  const r = run(['set', 'event', 'ping', '--status', 'one-way'], dir);
  eq(r.status, 0, '退出码');
  const after = fs.readFileSync(j, 'utf8');
  eq(after.split('\n').length, before.split('\n').length, '行数');
  if (!/^ "version"/m.test(after)) throw new Error('缩进被改');
  has(after, 'one-way');
  if (fs.existsSync(j + '.bak')) throw new Error('不该留 .bak');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('set 对不存在的事件报错', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-set2-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  const r = run(['set', 'event', 'nope', '--status', 'ok'], dir);
  eq(r.status, 1, '退出码');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('状态与接线不符时 check 报红', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-st-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  eq(run(['set', 'event', 'ping', '--status', 'pending'], dir).status, 0, 'set');
  const r = run(['check'], dir);
  eq(r.status, 1, '退出码');
  has(r.stdout, 'pending');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('log add 支持填写正文', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-log-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  const r = run(['log', 'add', '换方案', '--decision', '走 A', '--impact', '省一天'], dir);
  eq(r.status, 0, '退出码');
  const f = fs.readdirSync(path.join(dir, 'docs', 'log')).find((x) => x.endsWith('.md'));
  const body = fs.readFileSync(path.join(dir, 'docs', 'log', f), 'utf8');
  has(body, '- 决策：走 A');
  has(body, '- 影响：省一天');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('plan 用工厂名反查模块目录', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-dir-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'world'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'world', 'level.js'), 'export function createLevel(ctx) { return {}; }\n');
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  eq(run(['add', 'module', 'level', '--group', 'D2', '--signature', 'createLevel(ctx) → { root }'], dir).status, 0, 'add');
  const r = run(['plan', 'level'], dir);
  eq(r.status, 0, '退出码');
  has(r.stdout, 'src/world/');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('add payload 自动包反引号', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-pay-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  eq(run(['add', 'event', 'k', '--payload', '{ a }', '--from', 'x', '--to', 'y'], dir).status, 0, 'add');
  has(fs.readFileSync(path.join(dir, 'docs', 'CONTRACTS.md'), 'utf8'), '`{ a }`');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('status --check 报出过时欠账', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-sc-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'docs', 'STATE.md'), '\n| 事件 `ping` | 有监听无发送 |\n');
  const r = run(['status', '--check'], dir);
  eq(r.status, 0, '退出码');
  has(r.stdout, '欠账可能过时');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('plan 带上该模块的设计篇目', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-doc-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'world'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'world', 'level.js'), 'export function createLevel(ctx) { return {}; }\n');
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  eq(run(['add', 'module', 'level', '--group', 'D2', '--signature', 'createLevel(ctx) → {}'], dir).status, 0, 'add');
  const r = run(['plan', 'level'], dir);
  eq(r.status, 0, '退出码');
  has(r.stdout, 'luna wiki search --tag level-props');
  has(r.stdout, '出处 agents-luna/design/04_level-props.md');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('plan 对没有设计篇的模块不输出先读行', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-doc2-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  const r = run(['plan', 'a'], dir);
  eq(r.status, 0, '退出码');
  if (r.stdout.includes('先读：')) throw new Error('不该有先读行');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('get module 带上该模块的设计篇目', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-doc3-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'hud'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'hud', 'index.js'), 'export function createHud(ctx) { return {}; }\n');
  eq(run(['import', 'docs/CONTRACTS.md', 'docs/contracts.json'], dir).status, 0, 'import');
  eq(run(['add', 'module', 'hud', '--group', 'D5', '--signature', 'createHud(ctx) → {}'], dir).status, 0, 'add');
  const g = run(['get', 'module:hud'], dir);
  eq(g.status, 0, '退出码');
  has(g.stdout, 'agents-luna/design/10_ui.md');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('doctor 报告团队能力未启用', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-team-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  const r = spawnSync(process.execPath, [BIN, 'doctor', dir], {
    encoding: 'utf8',
    env: { ...process.env, DSH_INSTALL_DIR: '', DSH_HOME: '', TEAM_DIR: '.team' },
  });
  has((r.stdout || '') + (r.stderr || ''), '团队能力');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('doctor --fix-team 建任务板并写约定', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-team2-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  const r = spawnSync(process.execPath, [BIN, 'doctor', dir, '--fix-team', '--by=alex'], {
    encoding: 'utf8',
    env: { ...process.env, DSH_INSTALL_DIR: '', DSH_HOME: '', TEAM_DIR: '.team' },
  });
  eq(r.status, 0, '退出码');
  if (!fs.existsSync(path.join(dir, '.team', 'tasks.jsonl'))) throw new Error('没建任务板');
  const agents = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
  has(agents, '团队协作（luna team）');
  if (agents.includes('#空白')) throw new Error('占位符没被替换');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('luna team 能建任务并列出', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-team3-'));
  fs.cpSync(FIX('ok'), dir, { recursive: true });
  eq(run(['team', 'init', '--by', 'lead'], dir).status, 0, 'init');
  eq(run(['team', 'create', '写第一章', '--by', 'lead'], dir).status, 0, 'create');
  const r = run(['team', 'list'], dir);
  eq(r.status, 0, 'list');
  has(r.stdout, 'task-1');
  has(r.stdout, '写第一章');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('find 命中并带行号', () => {
  const r = run(['find', 'ping'], FIX('ok'));
  eq(r.status, 0, '退出码');
  has(r.stdout, ':');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
