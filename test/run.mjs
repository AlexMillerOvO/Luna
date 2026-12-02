#!/usr/bin/env node
// luna CLI 的最小测试：fixture 驱动，断言退出码与输出关键字。
// 用法：npm test   或   node test/run.mjs

import { spawnSync } from 'node:child_process';
import path from 'node:path';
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

test('find 命中并带行号', () => {
  const r = run(['find', 'ping'], FIX('ok'));
  eq(r.status, 0, '退出码');
  has(r.stdout, ':');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
