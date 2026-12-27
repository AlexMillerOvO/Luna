import { proof, artifactHash } from './evidence.mjs';
import { verifyBasis } from './basis.mjs';
import { accepted, taskState } from './runs.mjs';
// 用契约中的消费关系验证最新产物。旧记录仅在没有输入时可视作空依赖。
import { isDeepStrictEqual as equal } from 'node:util';
import { latest, currentRev } from './bus.mjs';

export function resolver(project, records = new Map(), tasks = taskState(project.root)) {
  const cache = new Map(), live = new Map(), heads = new Map();
  for (const t of Object.values(tasks)) {
    if (!t.deleted && t.role && t.status==='completed' && t.completedOrder>(heads.get(t.role)?.completedOrder||0)) heads.set(t.role,t);
  }
  function recordOf(name) {
    if (!records.has(name)) records.set(name,latest(project.root,project.interfaces.get(name)));
    return records.get(name);
  }
  // 只核对该角色最近完成的任务。旧的执行记录仍供历史回查。
  function current(t) {
    if (heads.get(t.role)?.id!==t.id) return true;
    if (live.has(t.id)) return live.get(t.id);
    let valid=false;
    try {
      const m=project.roles.get(t.role);
      verifyBasis(project,t);
      const src=inputs(t.role);
      valid=!!t.evidence && equal(t.evidence.basis,t.basis) &&
        equal(t.evidence.scopeProof,proof(project.root,false,m)) &&
        src.every(i=>i.ready) && equal(snapshot(src),t.inputs) &&
        t.evidence.inputsHash===artifactHash(t.inputs.map(i=>recordOf(i.interface))) &&
        t.evidence.outputs.every(o=>{
          const rec=recordOf(o.interface);
          return rec?.rev===o.rev && rec.runId===t.runId && accepted(rec,tasks);
        });
    } catch { valid=false; }
    live.set(t.id,valid);
    return valid;
  }
  function resolve(name) {
    if (cache.has(name)) return cache.get(name);
    const spec = project.interfaces.get(name);
    const record = recordOf(name);
    const result = { interface: name, version: spec.version, producer: spec.producer,
      rev: record?.rev ?? 0, ready: !!record };
    if (record) {
      if (!accepted(record, tasks)) {
        result.ready = false;
        result.unapproved = true;
      }
      const sources = inputs(spec.producer);
      const task=record.taskId && tasks[record.taskId];
      if ((!result.unapproved && task && (task.status!=='completed' || task.runId!==record.runId || !current(task))) || sources.some(s => !s.ready) || !equal(record.inputs ?? [], snapshot(sources))) {
        result.ready = false;
        result.stale = true;
      }
    }
    cache.set(name, result);
    return result;
  }
  function inputs(role) {
    const m = project.roles.get(role);
    if (!m) throw new Error('未知角色 ' + role);
    return m.consumes.map(ref => resolve(ref.interface));
  }
  return { resolve, inputs, heads, current, tasks };
}

export function snapshot(sources) {
  return sources.map(({ interface: name, version, rev }) => ({ interface: name, version, rev }))
    .sort((a,b) => a.interface < b.interface ? -1 : a.interface > b.interface ? 1 : 0);
}

export function assertInputs(project, role, given = []) {
  const sources = resolver(project).inputs(role);
  if (sources.some(s => !s.ready) || !equal(snapshot(sources), given)) {
    throw new Error(role + ' 上游缺失、过期或 inputs 与当前版本不符，请重新获取 luna_plan');
  }
}

export function outputRevs(project, role) {
  return project.roles.get(role).produces.map(({ interface: name, version }) => ({
    interface: name, version, rev: currentRev(project.root, project.interfaces.get(name)),
  }));
}

export function staleOutputs(project, graph = resolver(project)) {
  const { resolve } = graph;
  return [...project.interfaces.keys()].map(resolve).filter(s => s.stale);
}

export function runIssue(project,t,graph=resolver(project)) {
  if (!t) return '认领记录已变化，请重新认领';
  try {
    verifyBasis(project,t);
    const current=graph.inputs(t.role);
    if (current.every(s=>s.ready) && equal(snapshot(current),t.inputs)) return;
    const changed=current.filter(s=>!s.ready || !t.inputs.some(i=>i.interface===s.interface && i.rev===s.rev && i.version===s.version));
    return t.id+' 输入已过期 '+changed.map(s=>s.interface+' rev '+s.rev).join(', ')+'，请释放后重新认领';
  } catch (e) { return e.message; }
}
