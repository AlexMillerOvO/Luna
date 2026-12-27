import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { propose, pending, inspect, review, pages, audit } from '../src/wiki/store.mjs';

const approve = { decision: 'approve', by: 'C0' };
const reject = { decision: 'reject', by: 'C0', reason: '缺少复现条件' };
function race(root, id) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'worker', root, id], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', resolve);
  });
}

if (process.argv[2] === 'worker') {
  try { review(process.argv[3], process.argv[4], approve); }
  catch (e) {
    if (!e.message.includes('版本冲突')) throw e;
    process.exitCode = 7;
  }
} else {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'luna wiki '));
  const kb = path.join(root, '知识库');
  const file = name => path.join(kb, name);
  const input = {
    id: 'pause', rev: 0, title: '失锁暂停', kind: 'reference', tags: ['input'],
    raw: '模拟失去指针锁', body: '游戏应转为暂停状态。', source: '项目 1',
  };
  try {
    assert.deepEqual([pages(kb), pending(kb), audit(kb)], [[], [], []]);
    assert.equal(fs.existsSync(kb), false);
    for (const patch of [
      { id: '../id' }, { rev: -1 }, { title: 'x\ny' }, { title: 'X'.repeat(129) }, { source: '' },
      { raw: '文'.repeat(90000) }, { body: '文'.repeat(6000) }, { tags: ['a', 'a'] },
      { links: ['pause'] }, { links: ['/etc'] }, { links: ['x'] }, { evidence: {} },
      { kind: 'success', evidence: { pass: false } }, { kind: 'failure' },
    ]) assert.throws(() => propose(kb, { ...input, ...patch }));
    fs.mkdirSync(kb, { recursive: true });
    for (const name of ['AGENTS.md', 'index.md', 'log.md', 'reviews.json']) {
      fs.writeFileSync(file(name), '已存在');
      assert.throws(() => propose(kb, input), /已存在/);
      assert.equal(fs.readFileSync(file(name), 'utf8'), '已存在');
      fs.unlinkSync(file(name));
    }
    if (process.platform !== 'win32') {
      fs.symlinkSync(root, file('raw'), 'dir');
      assert.throws(() => propose(kb, input), /符号链接/);
      fs.unlinkSync(file('raw'));
    }
    console.log('✓ 只读空查询、输入限制、同名文件保护和路径越界');

    const a = propose(kb, input);
    assert.equal(a.status, 'pending');
    assert.deepEqual(pending(kb), [a]);
    assert.deepEqual(pages(kb), []);
    assert.ok(fs.existsSync(file('AGENTS.md')));
    assert.equal(inspect(kb, a.candidateId).raw, input.raw);
    assert.throws(() => inspect(kb, '../index.md'), /candidateId/);
    assert.throws(() => review(kb, a.candidateId, { by: 'agent', decision: 'write' }));
    assert.equal(review(kb, a.candidateId, reject).status, 'rejected');
    assert.throws(() => review(kb, a.candidateId, approve), /已审核/);
    assert.deepEqual([pending(kb), pages(kb), audit(kb)], [[], [], []]);
    const b = propose(kb, { ...input, body: '追加条件' });
    const c = propose(kb, { ...input, body: '另一个方案' });
    assert.equal(fs.readdirSync(file('raw')).length, 1);
    const results = await Promise.all([race(kb, b.candidateId), race(kb, c.candidateId)]);
    assert.deepEqual(results.slice().sort(), [0, 7]);
    const stale = pending(kb)[0];
    assert.throws(() => review(kb, stale.candidateId, approve), /版本冲突/);
    review(kb, stale.candidateId, reject);
    assert.throws(() => propose(kb, input), /版本冲突/);
    const [first] = pages(kb);
    assert.ok(!('raw' in first));
    assert.equal(first.rev, 1);
    console.log('✓ 审核隔离、原稿去重、两进程争抢同一 rev 仅批准一条');

    for (const kind of ['success', 'failure']) {
      const p = propose(kb, { ...input, id: kind, kind, evidence: { pass: kind === 'success' }, links: ['pause'] });
      review(kb, p.candidateId, approve);
    }
    const rev2 = propose(kb, { ...input, rev: 1, raw: '第二个来源' });
    assert.equal(review(kb, rev2.candidateId, approve).rev, 2);
    const [second, success, failure] = pages(kb);
    assert.equal(second.rev, 2);
    assert.equal(success.linkRevs.pause, 1);
    assert.equal(failure.evidence.pass, false);
    assert.match(fs.readFileSync(file('index.md'), 'utf8'), /wiki\/pause\/2.md/);
    assert.match(fs.readFileSync(file('log.md'), 'utf8'), /rejected/);
    assert.deepEqual(audit(kb), []);
    for (const name of [`raw/${second.rawHash}.txt`, `candidates/${second.candidateId}.json`,
      'wiki/pause/2.md', 'wiki/pause/1.md', 'index.md', 'log.md']) {
      const saved = fs.readFileSync(file(name));
      fs.appendFileSync(file(name), '修改');
      assert.ok(audit(kb).length, name);
      if (!['index.md', 'log.md', 'wiki/pause/1.md'].includes(name)) assert.throws(() => pages(kb));
      fs.writeFileSync(file(name), saved);
    }
    assert.deepEqual(audit(kb), []);
    console.log('✓ 成败经验、关联页版本、原稿/候选/当前及历史页/索引和日志篡改检测');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
