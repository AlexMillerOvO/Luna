// 角色的行为验收只在宿主授权后执行。探针输出一个 JSON，正反例使用同一判据。
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { safePath } from './core/paths.mjs';

const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (v, k) => Object.prototype.hasOwnProperty.call(v, k);

function checkKeys(value, allowed, label) {
  if (!record(value)) throw new Error(`${label} 必须是对象`);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`${label} 未知字段 ${key}`);
  }
}

export function validateProbe(probe) {
  checkKeys(probe, ['id', 'run', 'pass', 'assert', 'counterexample', 'timeout_ms', 'browser'], 'probe');
  if (typeof probe.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(probe.id)) {
    throw new Error('probe.id 无效');
  }
  for (const key of ['run', 'counterexample']) {
    const argv = probe[key];
    if (!Array.isArray(argv) || !argv.length ||
        argv.some((arg) => typeof arg !== 'string' || arg.includes('\0')) || !argv[0].trim()) {
      throw new Error(`${probe.id}.${key} 需要非空命令参数数组`);
    }
  }
  if (JSON.stringify(probe.run) === JSON.stringify(probe.counterexample)) {
    throw new Error(`${probe.id}.counterexample 必须与 run 不同`);
  }
  if (probe.pass !== undefined) {
    checkKeys(probe.pass, ['exit'], 'pass');
    const exit = probe.pass.exit;
    if (!Number.isInteger(exit) || exit < 0 || exit > 255) throw new Error('pass.exit 应为 0–255 间的整数');
  }
  checkKeys(probe.assert, ['path', 'equals'], 'assert');
  const { path, equals } = probe.assert;
  if (typeof path !== 'string' || !/^[\w-]+(?:\.[\w-]+)*$/.test(path)) {
    throw new Error('assert.path 应为点分隔的 JSON 字段路径');
  }
  if (!Number.isFinite(equals) && typeof equals !== 'boolean' && typeof equals !== 'string') {
    throw new Error('assert.equals 应为数字、布尔或字符串');
  }
  if (probe.browser !== undefined && typeof probe.browser !== 'boolean') throw new Error('browser 应为布尔值');
  const maximum = probe.browser ? 90000 : 30000;
  const timeout = probe.timeout_ms;
  if (timeout !== undefined && (!Number.isInteger(timeout) || timeout < 1 || timeout > maximum)) {
    throw new Error(`timeout_ms 应为 1–${maximum} 间的整数`);
  }
}

function measure(root, probe, key) {
  const [cmd, ...args] = probe[key];
  const result = spawnSync(cmd === 'node' ? process.execPath : cmd, args, {
    cwd: root, encoding: 'utf8', shell: false, stdio: ['ignore', 'pipe', 'pipe'],
    timeout: probe.timeout_ms ?? 10000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024,
    windowsHide: true,
  });
  if (result.error) throw new Error(`${key} 执行失败 ${result.error.code}`);
  const expected = probe.pass?.exit ?? 0;
  if (result.status !== expected) throw new Error(`${key} 退出 ${result.status ?? result.signal}，期望 ${expected}`);
  let value;
  try { value = JSON.parse(result.stdout); }
  catch { throw new Error(`${key} stdout 应只包含一个 JSON`); }
  const { path, equals } = probe.assert;
  const proof = value?.proof;
  const measurements = {};
  if (key==='run') {
    for (const name of ['metrics','parameters']) {
      if (!own(value || {},name)) continue;
      const data=value[name];
      if (!record(data) || Buffer.byteLength(JSON.stringify(data))>4096 ||
          (name==='metrics' && !Object.values(data).every(Number.isFinite))) {
        throw new Error('探针实测字段无效 '+name);
      }
      measurements[name]=data;
    }
  }
  for (const part of path.split('.')) {
    if (value === null || typeof value !== 'object' || !own(value, part)) {
      throw new Error(`${key} 输出缺少字段 ${path}`);
    }
    value = value[part];
  }
  if (typeof value !== typeof equals || (typeof value === 'number' && !Number.isFinite(value))) {
    throw new Error(`${key} 字段 ${path} 类型不符`);
  }
  if (key === 'run' && value !== equals) {
    const show = (v) => JSON.stringify(v).slice(0, 160);
    throw new Error(`run 断言失败，${path} 应为 ${show(equals)}，实际为 ${show(value)}`);
  }
  if (key === 'counterexample' && value === equals) throw new Error('counterexample 也满足断言，反例无效');
  if (probe.browser && (!proof || ![proof.html, proof.source].every(s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s)))) {
    throw new Error('浏览器探针缺少源码或构建凭据');
  }
  return { exit: result.status, value, ...measurements, ...(probe.browser ? { proof: { source: proof.source, html: proof.html } } : {}) };
}

function git(root, args) {
  return spawnSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
    cwd: root, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' },
    timeout: 10000, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
  });
}

function checkScope(root, roles) {
  // porcelain v1 路径相对仓库根。关闭重命名检测，移出白名单的源和目标都要验。
  const prefix = git(root, ['rev-parse', '--show-prefix']);
  if (prefix.error?.code === 'ENOENT' || /not a git repository/.test(prefix.stderr || '')) {
    return { status: 'unavailable', reason: '缺少 Git 或项目未建仓，无法验证写入范围' };
  }
  if (prefix.status !== 0) throw new Error('无法定位 Git 项目目录');
  const base = prefix.stdout.replace(/\r?\n$/, '');
  const changes = git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all',
    '--no-renames', '--ignore-submodules=none', '--', '.']);
  if (changes.status !== 0) throw new Error('无法读取 Git 工作区变更');
  const under = (file, dir) => file === dir || file.startsWith(dir + '/');
  const violations = [];
  let checked = 0;
  for (const line of changes.stdout.split('\0')) {
    if (!line) continue;
    const name = line.slice(3);
    if (!name.startsWith(base)) throw new Error('Git 返回项目外路径');
    const file = name.slice(base.length);
    if (line.startsWith('?? ') && /^(?:\.luna|\.team)\//.test(file)) continue;
    checked++;
    const allowed = roles.some((r) => r.scope.some((dir) => under(file, dir)) &&
      !(r.readonly || []).some((dir) => under(file, dir)));
    if (!allowed) violations.push(file);
  }
  return { status: violations.length ? 'failed' : 'passed', checked, violations };
}

function checkState(root, errors) {
  const file = safePath(root, 'docs/STATE.md');
  if (!fs.existsSync(file)) return;
  // 只检查状态列和独立的状态键，保留正文里对状态的说明。
  let index = 1;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const text = line.replace(/[`*_]/g, '').trim();
    let status;
    if (text.includes('|')) {
      const cells = text.replace(/^\|/, '').split('|').map((s) => s.trim());
      if (/^\s*\|?\s*:?-+:?\s*\|/.test(lines[i + 1] || '')) {
        const header = cells.findIndex((cell) => /(?:状态|\bstatus\b)/i.test(cell));
        index = header < 0 ? 1 : header;
        return;
      }
      status = cells[index];
    } else {
      index = 1;
      status = text.match(/^(?:-\s*)?(?:状态|status)\s*[:：=]\s*(playable)\b/i)?.[1];
    }
    if (/\bplayable\b/i.test(status || '')) {
      errors.push(`docs/STATE.md:${i + 1} 禁止手写 playable，状态由探针推导`);
    }
  });
}

export function probeReport(project, { role, runProbes = false } = {}) {
  const { root, roles } = project;
  if (role !== undefined && !roles.has(role)) throw new Error(`未知角色 ${role}`);
  const selected = role === undefined ? [...roles.values()] : [roles.get(role)];
  const errors = [], warnings = [], probes = [];
  for (const r of selected) {
    const ids = new Set();
    for (const probe of r.probes || []) {
      const report = { role: r.role, id: probe?.id, status: 'skipped' };
      probes.push(report);
      try {
        validateProbe(probe);
        if (ids.has(probe.id)) throw new Error('probe.id 重复');
        ids.add(probe.id);
        if (runProbes !== true) continue;
        report.run = measure(root, probe, 'run');
        report.counterexample = measure(root, probe, 'counterexample');
        report.status = 'passed';
      } catch (e) {
        report.status = 'failed';
        report.error = e.message;
        errors.push(`${r.role}/${report.id} ${e.message}`);
      }
    }
  }
  const builds = new Set(probes.flatMap(p => [p.run, p.counterexample])
    .filter(v => v?.proof).map(v => JSON.stringify(v.proof)));
  if (builds.size > 1) errors.push('探针未验证同一构建');
  if (!probes.length) warnings.push('未配置行为探针，无法判定 playable');
  if (probes.some((p) => p.status === 'skipped')) errors.push('未授权执行行为探针');
  return { selected, errors, warnings, probes };
}

export function gates(project, { role, runProbes = false } = {}) {
  const { root, roles } = project;
  const { selected, errors, warnings, probes } = probeReport(project, { role, runProbes });
  // 在探针之后检查，防止脚本生成的额外文件漏检。
  try { checkState(root, errors); } catch (e) { errors.push(e.message); }
  let scope;
  try {
    scope = checkScope(root, selected);
    if (scope.status === 'unavailable') warnings.push(scope.reason);
    if (scope.status === 'failed') errors.push(`scope 写入越界 ${scope.violations.join('、')}`);
  } catch (e) {
    scope = { status: 'failed', reason: e.message };
    errors.push(e.message);
  }
  const playable = role === undefined && !errors.length && scope.status === 'passed' && probes.length > 0;
  const coverage = { executed: probes.filter(p => p.status !== 'skipped').length,
    total: [...roles.values()].reduce((n, r) => n + (r.probes?.length ?? 0), 0) };
  return { errors, warnings, probes, scope, playable, coverage, checkedRole: role ?? null,
    projectPlayable: role === undefined ? playable : null };
}
