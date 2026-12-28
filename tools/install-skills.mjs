#!/usr/bin/env node
// install-skills.mjs —— 把 skills/using-luna 安装到 DSH 的用户技能目录。
// 安装后的目录自带一份 Luna 包副本（luna/），因此没有 MCP 也能直接用 CLI。
//
// 用法：
//   node tools/install-skills.mjs [--target <技能目录>] [--force] [--dry-run]
// 默认目标：~/.dsh/skills（可用 LUNA_SKILLS_DIR 环境变量覆盖）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'skills', 'using-luna');
const PACKAGE_ENTRIES = [
  'bin', 'src', 'tools', 'templates', 'examples', 'orchestration', 'design',
  'using-luna.md', 'README.md', 'AGENTS.md', 'CLI.md', 'MCP.md', 'WIKI.md', 'TUTORIAL.md',
  'LICENSE', 'package.json',
];
const SKIP_NAMES = new Set(['.git', '.DS_Store', '.luna', '.team', '.claude', 'node_modules']);

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function usage(code = 0) {
  console.log('用法：node tools/install-skills.mjs [--target <技能目录>] [--force] [--dry-run]');
  console.log('默认目标：' + path.join(os.homedir(), '.dsh', 'skills'));
  process.exit(code);
}

function parseArgs(argv) {
  const args = { target: process.env.LUNA_SKILLS_DIR || path.join(os.homedir(), '.dsh', 'skills'), force: false, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--target') { args.target = argv[++i]; if (!args.target) usage(2); }
    else if (a === '--force') args.force = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--help' || a === '-h') usage(0);
    else fail('未知参数 ' + a);
  }
  args.target = path.resolve(args.target);
  return args;
}

// 只复制白名单里的内容，保留相对路径；跳过运行产物与符号链接。
function copyEntry(src, dest, rel, stats) {
  const st = fs.lstatSync(src);
  if (st.isSymbolicLink()) fail('拒绝复制符号链接：' + rel);
  if (st.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const name of fs.readdirSync(src)) {
      if (SKIP_NAMES.has(name)) continue;
      copyEntry(path.join(src, name), path.join(dest, name), rel + '/' + name, stats);
    }
  } else if (st.isFile()) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    stats.bytes += st.size;
    stats.files += 1;
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(path.join(SOURCE, 'SKILL.md'))) fail('找不到 skills/using-luna/SKILL.md');
  if (!fs.existsSync(path.join(args.target))) {
    if (args.dryRun) console.log('[dry-run] 将创建 ' + args.target);
    else fs.mkdirSync(args.target, { recursive: true });
  }
  const dest = path.join(args.target, 'using-luna');
  if (fs.existsSync(dest) && !args.force) {
    fail(`已存在 ${dest}。确认要覆盖时加 --force（会先备份旧目录）。`);
  }
  if (args.dryRun) {
    console.log(`[dry-run] ${SOURCE} -> ${dest}`);
    console.log(`[dry-run] 并复制 Luna 包：${PACKAGE_ENTRIES.join(', ')} -> ${dest}/luna/`);
    return;
  }

  const staging = path.join(args.target, `.using-luna.tmp-${process.pid}`);
  const backup = path.join(args.target, `.using-luna.bak-${Date.now()}`);
  fs.rmSync(staging, { recursive: true, force: true });
  const stats = { bytes: 0, files: 0 };
  try {
    copyEntry(SOURCE, staging, 'using-luna', stats);
    fs.mkdirSync(path.join(staging, 'luna'), { recursive: true });
    for (const entry of PACKAGE_ENTRIES) {
      const src = path.join(ROOT, entry);
      if (!fs.existsSync(src)) fail('缺少包内容：' + entry);
      copyEntry(src, path.join(staging, 'luna', entry), 'luna/' + entry, stats);
    }
    if (fs.existsSync(dest)) {
      fs.renameSync(dest, backup);
      try { fs.renameSync(staging, dest); }
      catch (e) { fs.renameSync(backup, dest); throw e; }
      fs.rmSync(backup, { recursive: true, force: true });
    } else {
      fs.renameSync(staging, dest);
    }
  } catch (e) {
    fs.rmSync(staging, { recursive: true, force: true });
    fail(e.message);
  }
  console.log(`✓ 已安装 using-luna 到 ${dest}`);
  console.log(`  文件 ${stats.files} 个，约 ${(stats.bytes / 1024).toFixed(0)} KiB；自带 CLI：luna/bin/luna.mjs`);
  console.log('  新会话或重新加载技能列表后，DSH 会发现 using-luna。没有配置 Luna MCP 时可用 CLI。');
}

main();
