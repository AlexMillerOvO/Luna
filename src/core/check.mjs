import { dependencies } from '../basis.mjs';
import { proof } from '../evidence.mjs';
import { compareBaseline, releaseProfile } from '../acceptance.mjs';
import { judge } from '../quality.mjs';
import { isDeepStrictEqual as equal } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { render, validate } from '../blocks.mjs';
import { auditBus, currentRev } from '../bus.mjs';
import { loadProject } from '../planning.mjs';
import { staleOutputs, resolver } from '../lineage.mjs';
import { gates } from '../gates.mjs';
import { safePath } from './paths.mjs';

// —————————————————————————————————— 契约生成物一致性
// docs/contracts.json 存在时，要求 docs/CONTRACTS.md 等于 gen(json) 的输出。
// 这样"手改 md"会被抓住，schema 才真的是唯一来源。
function checkGenerated(root) {
  const jsonPath = safePath(root, 'docs/contracts.json');
  const mdPath = safePath(root, 'docs/CONTRACTS.md');
  if (!fs.existsSync(jsonPath)) return { skipped: true };
  if (!fs.existsSync(mdPath)) return { ok: false, error: 'docs/contracts.json 存在但 CONTRACTS.md 缺失' };
  let model;
  try { model = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); }
  catch (e) { return { ok: false, error: `contracts.json 解析失败：${e.message}` }; }
  const v = validate(model);
  if (!v.ok) return { ok: false, error: `contracts.json 结构不合法：${v.errors[0]}`, errors: v.errors };
  const expected = render(model);
  const actual = fs.readFileSync(mdPath, 'utf8').replace(/\r\n/g, '\n');
  if (expected === actual) return { ok: true, hasInterfaces: model.blocks.some(b => b.type === 'interface') };
  const a = actual.split('\n');
  const b = expected.split('\n');
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  return { ok: false, error: `CONTRACTS.md 与 contracts.json 不一致（第 ${i + 1} 行）`, actual: a[i] ?? '(无)', expected: b[i] ?? '(无)' };
}

// CLI 与 MCP 共享判据。只运行随 Luna 分发的文档检查器。
export function checkProject(root, { role, runProbes = false, wikiRoot } = {}) {
  const isProject = fs.existsSync(safePath(root, 'docs/CONTRACTS.md'));
  const mode = isProject ? 'project' : 'standard';
  const displayRoot = path.relative(process.cwd(), root).split(path.sep).join('/') || '.';
  if (!isProject && !fs.existsSync(safePath(root, 'tools/selfcheck.mjs'))) {
    const message = '缺 docs/CONTRACTS.md 或 tools/selfcheck.mjs';
    return { report: { pass: false, code: 2, root: displayRoot, failures: [message] }, log: '' };
  }
  const gen = checkGenerated(root);
  const contracts = gen.skipped ? 'skipped' : (gen.ok ? 'ok' : gen.error);
  const heading = gen.skipped ? '! 契约生成未启用（无 docs/contracts.json）'
    : gen.ok ? '✓ 契约生成物一致' : '请核对 contracts.json 并重新 luna gen';
  const audit = isProject ? '../../tools/audit-docs.mjs' : '../../tools/selfcheck.mjs';
  const script = fileURLToPath(new URL(audit, import.meta.url));
  const r = spawnSync(process.execPath, [script, root], { encoding: 'utf8', timeout: 30000 });
  const text = (r.stdout || '') + (r.stderr || '');
  const failures = text.replace(/\x1b\[[0-9;]*m/g, '').split('\n')
    .map(l => l.trim()).filter(l => l.startsWith('✗')).slice(0, 10);
  if (r.status !== 0 && !failures.length) failures.push(r.error?.message || '文档检查失败');
  if (gen.ok === false) failures.unshift('✗ ' + gen.error);
  const report = { mode, root: displayRoot, contracts, failures };
  if (role || fs.existsSync(safePath(root, 'roles')) || gen.hasInterfaces) {
    try {
      const before = proof(root,true);
      const project = loadProject(root, wikiRoot, role);
      const baseline = compareBaseline(project);
      const refs=dependencies(project);
      const busErrors = auditBus(root, [...project.interfaces.values()]);
      if (!busErrors.length) {
        for (const item of staleOutputs(project)) busErrors.push(item.interface + ' 依赖过期，需重跑 ' + item.producer);
      }
      const snapshot = () => [...project.interfaces.values()].map(spec => ({
        interface: spec.name, version: spec.version, rev: currentRev(root, spec),
      }));
      const inputs = busErrors.length ? [] : snapshot();
      const result = gates(project, { role, runProbes });
      if (!busErrors.length && JSON.stringify(inputs) !== JSON.stringify(snapshot())) {
        busErrors.push('验收期间产物版本变化，请重新验收');
      }
      const graph = resolver(project);
      const quality = judge(project,{baseline,result,graph,busErrors,contracts,role});
      const releaseBlockers = Object.values(graph.tasks).filter(t=>!t.deleted && t.status!=='completed').map(t=>t.id);
      if (!busErrors.length) for (const name of project.interfaces.keys()) {
        if (!graph.resolve(name).ready) releaseBlockers.push(name);
      }
      for (const [key,value] of Object.entries(quality)) if (value.status==='failed') releaseBlockers.push(key);
      let profile=null;
      try { profile=releaseProfile(root); }
      catch (e) { releaseBlockers.push('release-profile'); failures.push(e.message); }
      if (!role) {
        if (!profile) releaseBlockers.push('release-profile');
        else for (const key of profile.required) {
          if (quality[key]?.status!=='passed') releaseBlockers.push('quality:'+key);
        }
      }
      const evidence = proof(root,true);
      if ((refs.knowledge.length || refs.slices.length) &&
          !equal(refs,dependencies(loadProject(root,wikiRoot,role)))) {
        busErrors.push('验收期间引用发生变化，请重新验收');
        quality.contracts.status='failed';
      }
      if (!equal(before,evidence)) {
        busErrors.push('验收期间工程内容发生变化');
        quality.contracts.status='failed';
      }
      if (baseline.rev) result.coverage.total=baseline.count;
      if (!role && baseline.rev && !baseline.ok) failures.push('验收基线不一致，请复核增删项与断言');
      failures.push(...busErrors, ...result.errors);
      const playable = result.playable && !failures.length;
      // playable=false 时必须说清谁在阻断，否则 releaseReady=false 配上空的 releaseBlockers 自相矛盾。
      const playableBlockers = [];
      if (!role && !playable) {
        if (failures.length) playableBlockers.push('checks-failed');
        if (!result.probes.length) playableBlockers.push('no-probes');
        if (result.probes.some(p => p.status !== 'passed')) playableBlockers.push('probes-not-passed');
        if (result.scope?.status !== 'passed') playableBlockers.push('scope:' + (result.scope?.status ?? 'missing'));
        if (result.errors.length) playableBlockers.push('gate-errors');
      }
      releaseBlockers.push(...playableBlockers);
      report.orchestration = { ...result, inputs, busErrors, evidence, dependencies:refs, releaseBlockers, playableBlockers, quality, releaseProfile:profile,
        technicalPassed: !failures.length, releaseReady: !role && playable && !releaseBlockers.length,
        playable, projectPlayable: role ? null : playable,
        rolePassed: role ? !failures.length : null };
    } catch (e) {
      failures.push(e.message);
    }
  }
  report.pass = !failures.length;
  report.code = report.pass ? 0 : 1;
  return { report, log: heading + '\n' + text.trimEnd() };
}
