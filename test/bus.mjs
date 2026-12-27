import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { render, parse, validate } from '../src/blocks.mjs';
import { auditBus, currentRev, latest, submit } from '../src/bus.mjs';

const schema = {
  type: 'object', required: ['hp', 'state'], additionalProperties: false,
  properties: {
    hp: { type: 'integer', minimum: 0 },
    state: { enum: ['playing', 'paused'] },
    tags: { type: 'array', items: { type: 'string', minLength: 1 }, maxItems: 2 },
  },
};
const spec = { type: 'interface', name: 'player-state', version: 1, producer: 'D4', consumers: ['D5'], schema };
const data = { hp: 100, state: 'paused', tags: ['test'] };

if (process.argv[2] === 'concurrent') {
  try { submit(process.argv[3], spec, 'D4', data, 0); }
  catch (e) {
    if (!/实际 rev 1/.test(e.message)) throw e;
    process.exitCode = 23;
  }
} else {
  const model = {
    version: 2,
    blocks: [
      { type: 'raw', lines: ['## 4. 模块表'] },
      { type: 'module', title: 'player', lines: [''] }, spec,
    ],
  };
  assert.ok(validate(model).ok);
  assert.deepEqual(parse(render(model)), model);
  const valid = (...blocks) => validate({ version: 2, blocks }).ok;
  assert.equal(valid(spec, { ...spec, name: 'PLAYER-STATE' }), false);
  for (const invalid of [
    { producer: 'D5' }, { consumers: [] }, { name: '../test' }, { version: 0 },
    { schema: { properties: { optional: { typo: true } } } }, { schema: { type: 'x' } },
    { schema: { enum: [] } }, { schema: { type: 'array', items: { minLength: -1 } } },
  ]) assert.equal(valid({ ...spec, ...invalid }), false);
  console.log('✓ interface 逐块往返，非法接口与未支持的 schema 拒绝');

  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'luna-bus-')));
  try {
    assert.equal(latest(root, spec), null);
    assert.equal(currentRev(root, spec), 0);
    assert.equal(auditBus(root, [spec]).length, 1);
    assert.throws(() => submit(root, spec, 'D5', data, 0), /生产者/);
    assert.throws(() => submit(root, spec, 'D4', data), /rev/);
    for (const bad of [null, {}, { ...data, x: 2 }, { ...data, state: 'lost' }, { ...data, hp: -1 },
      { ...data, hp: 0.5 }, { ...data, tags: [''] }, { ...data, tags: ['a', 'b', 'c'] },
      JSON.parse('{"hp":1,"state":"paused","__proto__":true}')]) {
      assert.throws(() => submit(root, spec, 'D4', bad, 0), /\$/);
    }
    assert.equal(fs.existsSync(path.join(root, '.luna')), false);
    console.log('✓ 越权、缺少 rev 和不合规数据均不落盘');

    function writer() {
      return new Promise((resolve, reject) => {
        const cp = spawn(process.execPath, [fileURLToPath(import.meta.url), 'concurrent', root], { stdio: 'inherit' });
        cp.once('error', reject);
        cp.once('exit', resolve);
      });
    }
    assert.deepEqual((await Promise.all([writer(), writer()])).sort(), [0, 23]);
    assert.equal(currentRev(root, spec), 1);
    assert.deepEqual(latest(root, spec).data, data);
    assert.throws(() => submit(root, spec, 'D4', data, 0), /实际 rev 1/);
    const lock = path.join(root, '.luna/bus/.lock');
    assert.equal(fs.existsSync(lock), false);
    fs.writeFileSync(lock, ''); // 模拟持锁进程在初始化期间退出
    fs.utimesSync(lock, new Date(0), new Date(0));
    const rec = submit(root, spec, 'D4', { hp: 50, state: 'playing' }, 1);
    assert.deepEqual(latest(root, spec), rec);
    assert.equal(rec.rev, 2);
    assert.deepEqual(auditBus(root, [spec]), []);
    assert.equal(auditBus(root, []).length, 1);
    console.log('✓ 两个真实进程同 rev 竞争只成功一次，失败释放锁，孤儿接口可检测');

    const changed = { ...spec, schema: { type: 'boolean' } };
    assert.throws(() => submit(root, changed, 'D4', true, 2), /版本/);
    const next = { ...changed, version: 2 };
    assert.equal(currentRev(root, next), 2);
    assert.throws(() => latest(root, next), /迁移/);
    assert.equal(auditBus(root, [next]).length, 1);
    submit(root, next, 'D4', false, 2);
    assert.equal(latest(root, next).data, false);
    assert.deepEqual(auditBus(root, [next]), []);
    assert.throws(() => submit(root, spec, 'D4', data, 3), /回退/);
    const first = path.join(root, '.luna/bus/player-state/1.json');
    const record = JSON.parse(fs.readFileSync(first, 'utf8'));
    assert.deepEqual(record.data, data);
    record.data.hp = 'x';
    fs.writeFileSync(first, JSON.stringify(record));
    assert.match(auditBus(root, [next])[0], /1\.json.*hp/);
    fs.unlinkSync(first);
    assert.throws(() => latest(root, next), /不连续/);
    console.log('✓ 版本迁移保留历史，审计捕获旧产物损坏和 rev 断档');

    if (process.platform !== 'win32') {
      const target = path.join(root, '.luna/bus/unsafe');
      fs.symlinkSync(root, target, 'dir');
      assert.throws(() => submit(root, { ...spec, name: 'unsafe' }, 'D4', data, 0), /符号链接/);
      assert.equal(fs.existsSync(path.join(root, '1.json')), false);
      console.log('✓ 产物目录拒绝符号链接');
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
