import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (args, opts = {}) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', timeout: 60000, ...opts });

const validate = run(['tools/validate-skills.mjs']);
assert.equal(validate.status, 0, validate.stdout + validate.stderr);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-skill-install-'));
try {
  const target = path.join(tmp, 'skills');
  const dry = run(['tools/install-skills.mjs', '--target', target, '--dry-run']);
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  assert.equal(fs.existsSync(target), false, '--dry-run 不应写目录');

  const install = run(['tools/install-skills.mjs', '--target', target]);
  assert.equal(install.status, 0, install.stdout + install.stderr);
  const installed = path.join(target, 'using-luna');
  for (const rel of ['SKILL.md', 'references/luna-bootstrap/luna-bootstrap.md', 'references/luna-craft/luna-craft.md', 'luna/bin/luna.mjs', 'luna/using-luna.md', 'luna/design/reference/html-runtime/fixed-step-loop.md', 'luna/design/reference/visual-craft/visual-scorecard.md', 'luna/examples/reference/visual-craft/loop-shell.mjs']) {
    assert.ok(fs.existsSync(path.join(installed, rel)), '安装后缺少 ' + rel);
  }
  // 已存在时拒绝覆盖；--force 才替换。
  const again = run(['tools/install-skills.mjs', '--target', target]);
  assert.notEqual(again.status, 0, '重复安装应要求 --force');
  const force = run(['tools/install-skills.mjs', '--target', target, '--force']);
  assert.equal(force.status, 0, force.stdout + force.stderr);

  // 自带 CLI 不依赖仓库路径：换工作目录运行已安装副本。
  const cli = path.join(installed, 'luna/bin/luna.mjs');
  const search = run([cli, 'wiki', 'search', '失锁', '--limit', '1'], { cwd: installed });
  assert.equal(search.status, 0, search.stdout + search.stderr);
  assert.match(search.stdout, /design\/12_subsystems#input-pause/);
  const check = run([cli, 'check', '.'], { cwd: path.join(installed, 'luna') });
  assert.equal(check.status, 0, check.stdout + check.stderr);

  // SKILL.md 的 frontmatter 足够被 DSH 目录读取。
  const main = fs.readFileSync(path.join(installed, 'SKILL.md'), 'utf8');
  assert.match(main, /^---\nname: using-luna\ndescription: "[\s\S]+"\n---\n/);
  assert.match(main, /luna-craft/, 'SKILL.md 应能发现 luna-craft');
  console.log('✓ using-luna Skill 可安装到独立目录，自带 CLI 可运行，重复安装与 --force 行为正确');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
