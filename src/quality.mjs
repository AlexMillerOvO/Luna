import { summarize } from './simulation/statistics.mjs';
// 各维度独立出具结果。未要求体验样本时明确标明未配置，不能当作已经试玩。
import fs from 'node:fs';
import { safePath } from './core/paths.mjs';
import { isDeepStrictEqual as equal } from 'node:util';
import { artifactHash, buildId } from './evidence.mjs';
import { impact } from './simulation/project.mjs';
import { decisions } from './wiki/decisions.mjs';
import { wikiPath } from './wiki/context.mjs';
import { candidateStatus } from './wiki/store.mjs';

const grade=(ok,details={})=>({status:ok?'passed':'failed',...details});
export function judge(project,{baseline,result,graph,busErrors,contracts,role}) {
  const {root,wikiRoot}=project;
  const outdated=[...graph.heads.values()].filter(t=>!graph.current(t)).map(t=>t.id);
  const rules=project.rules.map(({id,rev})=>({id,rev}));
  const report={
    contracts:grade(contracts==='ok' && !busErrors.length,{errors:busErrors}),
    behavior:grade(!result.errors.length && result.probes.length>0 && result.probes.every(p=>p.status==='passed'),
      {executed:result.coverage.executed,scope:role||'global'}),
    design:graph.heads.size?grade(!outdated.length,{outdated,decisions:rules}):{status:'unconfigured',decisions:rules},
    numbers:{status:'unconfigured'}, experience:{status:'unconfigured'},
    regression:grade(baseline.ok,baseline),
  };
  const policy=baseline.policy || {};
  const measured=key=>result.probes.find(p=>p.role+'/'+p.id===key && p.status==='passed')?.run;
  let model,modelError;
  if (fs.existsSync(safePath(root,'docs/design-model.json')) || policy.experiments?.length) {
    try { model=impact({root,wikiRoot},{}); }
    catch (err) { modelError=err.message; }
  }
  const checks=(policy.limits||[]).map(({metric,operator,target,probe})=>{
    const value=measured(probe)?.metrics?.[metric];
    const valid=Number.isFinite(value);
    return {metric,probe,operator,target,prediction:model?.baseline[metric],value:valid?value:null,
      pass:valid && (operator==='lte'?value<=target:value>=target),
      ...(!valid?{reason:'缺少通过验收的指定探针实测值'}:{})};
  });
  const details={checks,modelRev:model?.rev,predictionError:modelError};
  report.numbers=checks.length ? grade(checks.every(c=>c.pass),details) :
    modelError?grade(false,details):{status:'unconfigured',...details};
  if (policy.experiments?.length) {
    try {
      if (!model) throw new Error(modelError);
      const all=decisions(root,wikiPath(root,wikiRoot),true);
      const build=buildId(root);
      const tests=policy.experiments.map(id=>{
        const fail=reason=>({id,pass:false,reason});
        const f=safePath(root,'.luna/experiments/'+id+'.json');
        if (!fs.existsSync(f)) return fail('缺少实验');
        const e=JSON.parse(fs.readFileSync(f,'utf8'));
        const d=all.find(d=>d.id===e.decisionId && d.status==='accepted');
        const candidate=e.candidateId ? candidateStatus(wikiPath(root,wikiRoot),e.candidateId) : null;
        if (!e.release || Object.keys(e.changes).length || !d || d.rev!==e.decisionRev ||
            e.id!==id || e.modelHash!==model.modelHash || e.decisionHash!==artifactHash(d) ||
            !e.evidence || !candidate || candidate.status==='rejected' ||
            candidate.candidate.id!==`exp-${e.id}-${e.evidence.digest.slice(-10)}` ||
            candidate.candidate.source!==`experiment/${e.evidence.digest}`) {
          return fail('需已采纳决策、存在且未拒绝的实验候选及冻结发布实测');
        }
        const {probe,requiredGroups}=e.release;
        if (e.release.buildId!==build) return fail('实验构建已变化');
        const {combat,economy,downtimeMs}=model.model;
        if (!equal(measured(probe)?.parameters,{combat,economy,downtimeMs})) return fail('探针实装参数缺失或与模型不符');
        const evidencePath=safePath(root,'.luna/evidence/'+e.evidence.digest+'.json');
        if (!fs.existsSync(evidencePath)) return fail('原始证据缺失');
        const frozen=JSON.parse(fs.readFileSync(evidencePath,'utf8'));
        const {evidence,candidateId,publication,...source}=e;
        if (artifactHash(frozen)!==evidence.digest || artifactHash(source)!==evidence.digest ||
            frozen.observations.some(o=>o.buildId!==build || !o.source?.trim())) return fail('原始证据不符');
        const {samples,mean,outcome,groups}=summarize(frozen);
        const failedGroups=requiredGroups.filter(name=>groups[name]?.outcome!=='supported');
        return {id,probe,buildId:build,samples,mean,outcome,groups,failedGroups,pass:outcome==='supported' && !failedGroups.length};
      });
      report.experience=grade(tests.every(t=>t.pass),{tests});
    } catch (err) { report.experience=grade(false,{error:err.message}); }
  }
  return report;
}
