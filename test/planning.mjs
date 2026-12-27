import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inbox, loadProject, plan, schedule } from '../src/planning.mjs';
import { submit } from '../src/bus.mjs';

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'luna-planning-')));
const write = (rel, value) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
};
const role = m => write('roles/' + m.role + '.json', m);
const load = () => loadProject(root);
const spec = {
  type: 'interface', name: 'navmesh', version: 1, producer: 'D2', consumers: ['D4'],
  schema: { type: 'object', required: ['cells'], properties: { cells: { type: 'integer' } } },
};
const ref = { interface: spec.name, version: 1 };
const d2 = { role: 'D2', scope: ['src/level/'], produces: [ref] };
const d4 = {
  role: 'D4', scope: ['src/input/', 'src/player/', 'src/physics/', 'src/combat/'],
  readonly: ['src/core/', 'docs/CONTRACTS.md'], consumes: [ref], depends_on: ['D2'],
  slices: ['design/12_subsystems#input-pause', 'design/11_ai#pathing-budget', 'design/rules.md#only'],
  probes: [{
    id: 'lock-loss-pauses', run: ['node', 'locktest.mjs'], counterexample: ['node', 'locktest.mjs', '--broken'],
    assert: { path: 'state_after_lock_loss', equals: 'paused' },
  }],
};
const note = '<!-- slice: only -->\r\nONLY THIS\r\n<!-- slice: omitted -->\r\nSECRET';
try {
  role(d2);
  role(d4);
  role({ role: 'D3', scope: ['src/levelset'] });
  role({ role: 'D5', depends_on: ['D4'] });
  write('docs/contracts.json', { version: 2, blocks: [spec] });
  write('AGENTS.md', 'SECRET');
  write('design/rules.md', 'SECRET\r\n' + note);

  const project = load();
  const initial = schedule(project);
  assert.deepEqual(initial.batches, [['D2', 'D3'], ['D4'], ['D5']]);
  assert.deepEqual(initial.roles[2].depends_on, ['D2']);
  assert.deepEqual(initial.roles[3].confirm, ['D4']);
  assert.equal(initial.roles[2].ready, false);
  assert.deepEqual(initial.roles[2].missing, ['navmesh']);
  assert.throws(() => plan(project, 'D4'), /缺少上游/);
  assert.throws(() => plan(project, '../D2'), /未知角色/);
  assert.equal(fs.existsSync(path.join(root, '.luna')), false);
  const producer = plan(project, 'D2');
  assert.match(producer.content, /luna submit D2 navmesh file.json --rev 0/);
  assert.match(producer.content, /luna_submit /);
  submit(root, spec, 'D2', { cells: 100 }, 0);
  submit(root, spec, 'D2', { cells: 101 }, 1);
  assert.match(plan(project, 'D2').content, /--rev 2/);
  assert.deepEqual(inbox(project, 'D4'), [{ ...ref, producer: 'D2', rev: 2, ready: true }]);
  assert.equal(schedule(project).roles[2].ready, true);
  const pack = plan(project, 'D4');
  assert.equal(pack.pack, '.luna/packs/D4.md');
  assert.equal(fs.readFileSync(path.join(root, pack.pack), 'utf8'), pack.content);
  assert.equal(pack.tokens, Buffer.byteLength(pack.content));
  assert.ok(pack.tokens <= 6000 && pack.budget === 6000);
  assert.match(pack.content, /"cells":101.*输入失锁.*单次展开上限.*ONLY THIS.*lock-loss-pauses/s);
  assert.doesNotMatch(pack.content, /SECRET|src\/level|攻击令牌|AGENTS.md/);
  assert.deepEqual(plan(load(), 'D4'), pack);
  console.log(`✓ D4 pack ${pack.tokens}/${pack.budget} 字节，2 次提交后按最新 rev 重放一致`);

  role({ ...d4, budget: { context_tokens: pack.tokens - 1 } });
  assert.throws(() => plan(load(), 'D4'), /超出上下文预算.*pathing-budget/);
  assert.equal(fs.readFileSync(path.join(root, pack.pack), 'utf8'), pack.content);
  role({ ...d4, budget: { context_tokens: pack.tokens } });
  assert.equal(plan(load(), 'D4').tokens, pack.tokens);

  const invalid = [
    [{ slices: ['design/rules#bad'] }, /找不到切片/],
    [{ slices: ['design/..\/AGENTS#only'] }, /非法项目路径/],
    [{ scope: ['src/level/fx'] }, /scope 重叠/],
    [{ scope: ['src/LEVEL'] }, /scope 重叠/],
    [{ scope: ['../etc'] }, /非法项目路径/],
    [{ scope: ['.luna/bus'] }, /保留目录/],
    [{ scope: ['.team/'] }, /保留目录/],
    [{ readOnly: ['src/private'] }, /未知字段/],
    [{ consumes: [{ ...ref, extra: true }] }, /未知字段/],
    [{ readonly: '/tmp' }, /readonly 应为数组/],
    [{ depends_on: ['missing'] }, /未知角色/],
    [{ depends_on: ['D5'] }, /依赖环/],
    [{ consumes: [] }, /D4.consumes/],
    [{ consumes: [{ ...ref, version: 2 }] }, /版本应为/],
    [{ probes: [{ id: 'bad' }] }, /bad.run/],
    [{ budget: { context_tokens: -1 } }, /正整数/],
  ];
  for (const [patch, error] of invalid) {
    role({ ...d4, ...patch });
    assert.throws(load, error);
  }
  role(d4);
  write('design/rules.md', note + '\n' + note);
  assert.throws(load, /锚点重复/);
  write('design/rules.md', note);
  write('roles/D3.json', { role: 'different' });
  assert.throws(load, /文件名不一致/);
  role({ role: 'D3', scope: ['src/levelset'] });
  console.log('✓ 拒绝超预算、重复或缺失切片、路径越界、依赖环、接口单向与版本不符');

  // 无序落盘，仍按名称稳定分批。30 组并行角色，各后继仅等待本组前驱。
  for (let i = 29; i >= 0; i--) {
    role({ role: 'B' + i, scope: ['assets/b/' + i], depends_on: ['A' + i] });
    role({ role: 'A' + i, scope: ['assets/a/' + i] });
  }
  const large = schedule(load());
  assert.deepEqual(large.batches.map(batch => batch.length), [32, 31, 1]);
  assert.deepEqual(schedule(load()), large);
  console.log('✓ 64 角色 DAG，3 批次稳定重放');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
