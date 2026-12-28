import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { designPages, getPage, getPages, lint, search, status } from '../src/wiki/query.mjs';
import { propose, review } from '../src/wiki/store.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-query-'));
const kb = path.join(tmp, '测试知识库');
const seed = (id, opts = {}) => propose(kb, {
  id, title: '关卡 ' + id, raw: '未公开原始材料', body: '限时挑战', source: 'notes/' + id,
  kind: 'reference', rev: 0, ...opts,
});
const approve = ({ candidateId }) => review(kb, candidateId, { decision: 'approve', by: 'C0' });
try {
  const builtinId = 'design/12_subsystems#input-pause';
  const { builtin } = status(kb);
  assert.ok(builtin >= 108);
  assert.deepEqual(status(kb), { builtin, approved: 0, pending: 0 });
  assert.equal(search(kb).total, builtin);
  assert.equal(search(kb).items.length, 10);
  assert.equal(search(kb, { offset: 5, limit: 1 }).items[0].id, search(kb).items[5].id);
  assert.throws(() => search(kb, { offset: -1 }), /offset/);
  const acceptance = designPages().filter(p => p.tags.includes('acceptance')).length;
  assert.ok(acceptance >= 27);
  assert.equal(search(kb, { tag: 'acceptance', limit: 1 }).total, acceptance);
  const hit = search(kb, { query: '失锁  PAUSED', kind: 'design' }).items[0];
  assert.equal(hit.id, builtinId);
  assert.equal(hit.source, 'design/12_subsystems.md#input-pause');
  assert.ok(hit.snippet.includes('生命值'));
  assert.equal(getPage(kb, hit.id).rev, 1);
  assert.doesNotMatch(getPage(kb, hit.id).body, /五条全过/);
  assert.throws(() => getPage(kb, '../../package.json'), /找不到/);
  for (const limit of [0, -1, 1.5, 51]) assert.throws(() => search(kb, { limit }), /limit/);
  assert.equal(lint(kb).pass, true);
  assert.equal(fs.existsSync(kb), false);
  console.log(`✓ ${builtin} 个内置切片可引用，中英多词匹配，无库时只读不建目录`);

  const draft = seed('a', { title: 'Zen 失锁', tags: ['FPS'] });
  assert.equal(status(kb).pending, 1);
  assert.equal(search(kb, { query: 'Zen', kind: 'reference' }).total, 0);
  assert.throws(() => getPage(kb, 'a'), /找不到/);
  review(kb, seed('reject', { title: 'Zen' }).candidateId, { decision: 'reject', by: 'C0' });
  approve(draft);
  approve(seed('b', { tags: ['ZEN'], links: ['a'] }));
  approve(seed('c', { title: '关卡 b', body: '验证'.repeat(130) + 'ZeN', links: ['a'] }));
  assert.deepEqual(status(kb), { builtin, approved: 3, pending: 0 });
  const found = search(kb, { query: 'zen', kind: 'reference' });
  assert.deepEqual(found.items.map(item => item.id), ['a', 'b', 'c']);
  assert.match(found.items[2].snippet, /ZeN/);
  assert.equal(search(kb, { query: 'zen', tag: 'fps' }).total, 1);
  assert.equal(search(kb, { query: '未公开原始材料' }).total, 0);
  assert.equal(search(kb, { query: '限时挑战', kind: 'reference', limit: 1 }).total, 2);
  assert.deepEqual(getPage(kb, 'a').backlinks, ['b', 'c']);
  assert.deepEqual(getPages(kb, ['a', builtinId]).map(p => p.id), ['a', builtinId]);
  assert.equal(getPage(kb, 'a').raw, undefined);
  console.log('✓ 审核隔离、标签筛选、权重排序、摘要定位和批量读取');

  assert.equal(lint(kb).pass, true);
  for (const warning of ['孤页', '标题重复', '正文重复']) {
    assert.ok(lint(kb).warnings.some(message => message.includes(warning)));
  }
  approve(seed('a', { rev: 1, title: '审核修订' }));
  assert.equal(getPage(kb, 'a').rev, 2);
  assert.equal(getPage(kb, 'a', 1).title, 'Zen 失锁');
  assert.deepEqual(getPage(kb, 'a', 1).backlinks, ['b', 'c']);
  assert.throws(() => getPage(kb, 'a', 3), /已发布版本/);
  assert.equal(search(kb, { query: 'zen', kind: 'reference' }).total, 2);
  assert.match(lint(kb).warnings.join(), /关联页已更新 b → a/);
  fs.appendFileSync(path.join(kb, 'wiki/a/2.md'), '手工修改');
  assert.equal(lint(kb).pass, false);
  assert.match(lint(kb).errors.join(), /2\.md/);
  assert.equal(getPage(kb, builtinId).id, builtinId);
  assert.equal(search(kb, { kind: 'design' }).total, builtin);
  console.log('✓ 修订覆盖搜索视图，可检测重复、孤页、陈旧关联与篡改');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
