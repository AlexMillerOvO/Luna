// 每个接口一条连续、只追加的 revision 序列。保留提交时的 schema，允许升级后重放旧数据。
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { safePath } from './core/paths.mjs';
import { withFileLock } from './lock.mjs';
import { checkInterface, checkData } from './schema.mjs';

const base = '.luna/bus';
const folder = spec => `${base}/${spec.name}`;
const filename = (spec, rev) => `${folder(spec)}/${rev}.json`;

export {count as revisionCount};
function count(root, spec) {
  checkInterface(spec);
  const dir = safePath(root, folder(spec));
  if (!fs.existsSync(dir)) return 0;
  const names = new Set(fs.readdirSync(dir).filter(n => n !== '.DS_Store'));
  for (let i = 1; i <= names.size; i++) {
    if (!names.has(`${i}.json`)) throw new Error(`${spec.name} 历史不连续或有非法文件，缺 rev ${i}`);
  }
  return names.size;
}

function read(root, spec, rev) {
  const rel = filename(spec, rev);
  try {
    const file = safePath(root, rel);
    if (!fs.statSync(file).isFile()) throw new Error('需要普通文件');
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    const { contract, ...artifact } = record;
    checkInterface(contract);
    if (record.rev !== rev || record.interface !== spec.name || contract.name !== spec.name ||
        record.version !== contract.version || record.role !== contract.producer || !('data' in record)) {
      throw new Error('产物元信息不匹配');
    }
    if (record.version > spec.version || (record.version === spec.version &&
        (record.role !== spec.producer || !equal(contract.schema, spec.schema)))) {
      throw new Error('接口版本回退或同版本 schema / producer 变更，请升级 version 并迁移');
    }
    checkData(contract.schema, record.data);
    return { contract, artifact };
  } catch (e) { throw new Error(`${rel}: ${e.message}`); }
}

// 生产者升级接口时仍需知道上一个版本的 rev，下游则只能读取当前版本。
export function currentRev(root, spec) {
  const rev = count(root, spec);
  if (rev) read(root, spec, rev);
  return rev;
}

function requireCurrent(spec, artifact) {
  if (artifact.version !== spec.version) {
    throw new Error(`${spec.name} 版本不符 v${artifact.version} → v${spec.version}，请重新提交 --rev ${artifact.rev} 迁移`);
  }
  return artifact;
}

export function latest(root, spec) {
  const rev = count(root, spec);
  return rev ? requireCurrent(spec, read(root, spec, rev).artifact) : null;
}

export function withBusLock(root, fn) {
  return withFileLock(safePath(root, base + '/.lock'), fn);
}

export function submit(root, spec, role, data, rev, { inputs = [], knowledge = [], run = {}, validateInputs } = {}) {
  checkInterface(spec);
  if (role !== spec.producer) throw new Error(`${spec.name} 仅允许生产者 ${spec.producer} 提交`);
  if (!Number.isSafeInteger(rev) || rev < 0) throw new Error('rev 必须为非负整数，首次提交用 0');
  if (data === undefined) throw new Error('缺少 data');
  checkData(spec.schema, data);
  const artifact = { interface: spec.name, version: spec.version, role, rev: rev + 1, data, inputs, knowledge, ...run };
  const body = JSON.stringify({ ...artifact, contract: spec }, (key, value) => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('产物数值必须有限');
    return value;
  }) + '\n';

  return withBusLock(root, () => {
    validateInputs?.();
    const actual = currentRev(root, spec);
    if (actual !== rev) throw new Error(`${spec.name} 版本已变：期望 rev ${rev}，实际 rev ${actual}`);
    const file = safePath(root, filename(spec, artifact.rev));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // link 原子发布完整文件，目标已存在时会拒绝覆盖。
    const tmp = safePath(root, `${base}/.${randomBytes(12).toString('hex')}.tmp`);
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try {
      try {
        fs.writeFileSync(fd, body);
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
      fs.linkSync(tmp, file);
    } finally { fs.unlinkSync(tmp); }
    return artifact;
  });
}

export function auditBus(root, specs) {
  const errors = [];
  try {
    const dir = safePath(root, base);
    const known = new Set(specs.map(s => s.name));
    if (fs.existsSync(dir)) {
      for (const name of fs.readdirSync(dir)) {
        if (name === '.lock' || name === '.DS_Store' || /^\.[0-9a-f]{24}\.tmp$/.test(name)) continue;
        if (!known.has(name)) errors.push(`bus 存在未声明的接口或文件：${name}`);
      }
    }
  } catch (e) { return [e.message]; }

  for (const spec of specs) {
    try {
      const last = count(root, spec);
      if (!last) throw new Error(`${spec.name} 缺少 artifact`);
      let prev;
      for (let i = 1; i <= last; i++) {
        const { contract, artifact } = read(root, spec, i);
        if (prev && (contract.version < prev.version || (contract.version === prev.version &&
            (contract.producer !== prev.producer || !equal(contract.schema, prev.schema))))) {
          throw new Error(`${spec.name} rev ${i} 接口历史不一致`);
        }
        if (i === last) requireCurrent(spec, artifact);
        prev = contract;
      }
    } catch (e) { errors.push(e.message); }
  }
  return errors;
}

export function atRevision(root, spec, rev) {
  if (!Number.isSafeInteger(rev) || rev < 1 || rev > count(root, spec)) throw new Error('产物版本不存在');
  return read(root, spec, rev);
}
