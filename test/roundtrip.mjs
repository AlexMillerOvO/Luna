#!/usr/bin/env node
// 契约往返：import -> gen -> 与原文逐字节比较。跨平台，供 CI 与本地用。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'luna.mjs');
const SRC = path.join(HERE, 'fixtures', 'contracts', 'sample.md');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-rt-'));
const json = path.join(dir, 'c.json');
const md = path.join(dir, 'c.md');

const run = (args) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8' });
const a = run(['import', SRC, json]);
const b = run(['gen', json, md]);
if (a.status !== 0 || b.status !== 0) {
  console.error('import/gen 失败');
  process.exit(1);
}
const ok = fs.readFileSync(SRC).equals(fs.readFileSync(md));
fs.rmSync(dir, { recursive: true, force: true });
console.log(ok ? '✓ round-trip 逐字节一致' : '✗ round-trip 不一致');
process.exit(ok ? 0 : 1);
