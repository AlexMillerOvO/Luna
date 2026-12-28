// 截图/构建证据绑定样例：SHA-256、篡改检测、清单校验、临时目录清理。
// 零依赖，node 直接运行。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const HEX64 = /^[0-9a-f]{64}$/;

// 清单记录文件相对路径、摘要和截图对应的构建摘要；校验时全部重算。
function seal(root, files, shotForHtml) {
  const entries = {};
  for (const [key, rel] of Object.entries(files)) {
    const bytes = fs.readFileSync(path.join(root, rel));
    entries[key] = { file: rel, bytes: bytes.length, sha256: sha256(bytes) };
  }
  return { version: 1, entries, shotForHtml };
}

function verifyManifest(root, manifest) {
  const problems = [];
  for (const [key, entry] of Object.entries(manifest.entries)) {
    const file = path.join(root, entry.file);
    if (!fs.existsSync(file)) {
      problems.push(`${key}: missing`);
      continue;
    }
    const bytes = fs.readFileSync(file);
    if (bytes.length !== entry.bytes) problems.push(`${key}: bytes ${bytes.length} != ${entry.bytes}`);
    if (sha256(bytes) !== entry.sha256) problems.push(`${key}: digest mismatch`);
  }
  if (manifest.entries.html && manifest.shotForHtml !== manifest.entries.html.sha256) {
    problems.push('shot: stale for build');
  }
  return { ok: problems.length === 0, problems };
}

// 1. 同内容摘要稳定；一个字符变化摘要即变。
const original = 'luna: evidence\n';
const digest1 = sha256(original);
const digest2 = sha256(Buffer.from(original, 'utf8'));
assert.match(digest1, HEX64);
assert.equal(digest1, digest2, '同字节内容摘要必须一致');
const tampered = sha256('luna: evidence!\n');
assert.notEqual(digest1, tampered, '内容变化摘要必须变化');
assert.match(tampered, HEX64);
console.log(`ok 同内容摘要稳定 ${digest1.slice(0, 12)}…，篡改一字符后摘要变化`);

// 2. 临时目录里演示文件级证据绑定与清单校验。
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-evidence-'));
try {
  fs.mkdirSync(path.join(root, 'src'));
  fs.mkdirSync(path.join(root, 'docs', 'shots'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'main.js'), 'export const state = "paused";\n');
  fs.writeFileSync(path.join(root, 'dist.html'), '<html><canvas></canvas></html>\n');
  // 用可区分的伪 PNG 字节模拟截图；真实项目里是浏览器写出的 PNG。
  fs.writeFileSync(path.join(root, 'docs', 'shots', 'input.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]));

  const files = {
    source: 'src/main.js',
    html: 'dist.html',
    shot: 'docs/shots/input.png',
  };
  const manifest = seal(root, files, undefined);
  manifest.shotForHtml = manifest.entries.html.sha256; // 截图针对这份构建
  assert.deepEqual(verifyManifest(root, manifest), { ok: true, problems: [] });
  assert.match(manifest.entries.shot.sha256, HEX64);
  console.log('ok 证据清单绑定 source/html/shot 三个摘要，校验通过');

  // 3. 截图被改动一个字节：摘要不匹配，旧清单立即失效。
  const shotPath = path.join(root, 'docs', 'shots', 'input.png');
  const shotBytes = fs.readFileSync(shotPath);
  const changed = Buffer.from(shotBytes);
  changed[changed.length - 1] ^= 0xff;
  fs.writeFileSync(shotPath, changed);
  const tamperedCheck = verifyManifest(root, manifest);
  assert.equal(tamperedCheck.ok, false);
  assert.ok(tamperedCheck.problems.includes('shot: digest mismatch'));
  fs.writeFileSync(shotPath, shotBytes);
  assert.equal(verifyManifest(root, manifest).ok, true);
  console.log('ok 截图字节被篡改后摘要不匹配，恢复后校验通过');

  // 4. 新构建沿用旧截图：构建摘要变了但清单里截图仍绑旧构建，判定 stale。
  const newHtml = '<html><canvas></canvas><script>changed()</script></html>\n';
  fs.writeFileSync(path.join(root, 'dist.html'), newHtml);
  const stale = seal(root, files, undefined);
  stale.shotForHtml = manifest.entries.html.sha256; // 截图没有针对新构建重拍
  const staleCheck = verifyManifest(root, stale);
  assert.equal(staleCheck.ok, false);
  assert.ok(staleCheck.problems.includes('shot: stale for build'));
  console.log('ok 新构建沿用旧截图被清单拒绝（shot: stale for build）');

  // 5. 新构建重新截图并重新封装清单后才通过。
  fs.writeFileSync(path.join(root, 'docs', 'shots', 'input.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9, 9]));
  const fresh = seal(root, files, undefined);
  fresh.shotForHtml = fresh.entries.html.sha256;
  assert.deepEqual(verifyManifest(root, fresh), { ok: true, problems: [] });
  assert.notEqual(fresh.entries.shot.sha256, manifest.entries.shot.sha256);
  console.log('ok 新构建重拍后重新封装清单，校验通过且截图摘要变化');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
assert.equal(fs.existsSync(root), false, '临时目录必须清理');
console.log('ok 临时证据目录已清理');
