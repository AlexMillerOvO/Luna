import {summarize} from './simulation/statistics.mjs';
// 实验与 Wiki 审核独立。每次记录绑定同一决策版本与项目模型，候选只能由冻结后的结果生成。
import fs from 'node:fs';
import { safePath, writeAtomic } from './core/paths.mjs';
import { withFileLock } from './lock.mjs';
import { artifactHash, buildId } from './evidence.mjs';
import { wikiPath } from './wiki/context.mjs';
import { decisions,scenarioKey } from './wiki/decisions.mjs';
import { propose } from './wiki/store.mjs';
import { impact, overrides } from './simulation/project.mjs';

const short={type:'string',minLength:1,maxLength:96};
const line={...short,maxLength:240};
const count={type:'integer',minimum:1,maximum:10000};
const parameters={
  id:{...short,maxLength:48}, action:{enum:['start','observe','get','propose']},
  decisionId:short,decisionRev:count,hypothesis:line,metric:short,
  operator:{enum:['lte','gte']},target:{type:'number'},minSamples:{...count,minimum:30},
  mode:{enum:['trial','release']}, probe:{...short,maxLength:193},buildId:{...short,maxLength:64},
  requiredGroups:{type:'array',maxItems:16,items:{...short,maxLength:32}},
  changes:{type:'object',additionalProperties:false,properties:overrides},
  group:{type:'string',minLength:1,maxLength:32},offset:{type:'integer',minimum:0,maximum:10000},sampleId:short,value:{type:'number'},source:line,
};
// 在 Wiki 写入前持久化固定的提案时间、目标库和证据摘要。重试使用完全相同的候选内容。
function publish(root,kb,rel,e) {
  const {evidence,candidateId,publication,...source}=e;
  const digest=artifactHash(source);
  const evidenceFile='.luna/evidence/'+digest+'.json';
  const file=safePath(root,evidenceFile);
  if (evidence && (evidence.digest!==digest || publication?.vault!==artifactHash(kb))) {
    throw new Error('实验冻结内容或目标知识库发生变化');
  }
  if (!fs.existsSync(file)) writeAtomic(root,evidenceFile,JSON.stringify(source)+'\n');
  if (artifactHash(JSON.parse(fs.readFileSync(file,'utf8')))!==digest) throw new Error('实验原始证据不符');
  if (!evidence) {
    e.evidence={digest,file:evidenceFile};
    e.publication={at:new Date().toISOString(),vault:artifactHash(kb)};
    writeAtomic(root,rel,JSON.stringify(e,null,2)+'\n');
  }
  const report=summarize(e);
  if (candidateId) return report;
  const draft=propose(kb,{id:'exp-'+e.id+'-'+digest.slice(-10),rev:0,kind:'reference',title:'设计实验 '+e.id,
    tags:['experiment',e.metric],source:'experiment/'+digest,raw:JSON.stringify(report),
    body:[e.hypothesis,'决策 '+e.decisionId+' rev '+e.decisionRev,'场景 '+e.decision.when,
      e.metric+' '+e.operator+' '+e.target,'样本数 '+report.samples+'，平均值 '+report.mean+'，结果 '+report.outcome,
      '仅为宿主提交的观察。原始证据保留在项目，需人工复核。重测条件 '+e.decision.reconsiderIf].join('\n')},e.publication.at);
  e.candidateId=draft.candidateId;
  writeAtomic(root,rel,JSON.stringify(e,null,2)+'\n');
  return summarize(e);
}
function operate(ctx,a) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(a.id)) throw new Error('实验 id 仅限小写字母、数字、连字符');
  const dir='.luna/experiments/', rel=dir+a.id+'.json';
  const file=safePath(ctx.root,rel);
  const load=()=> {
    if (!fs.existsSync(file)) throw new Error('实验不存在');
    const e=JSON.parse(fs.readFileSync(file,'utf8'));
    if (!e.evidence) replaySamples(ctx.root,e,a.action!=='get');
    return e;
  };
  if (a.action==='get') {
    const e=withFileLock(safePath(ctx.root,dir+'.lock'),load), report=summarize(e);
    if (a.offset!==undefined) {
      report.observations=e.observations.slice(a.offset,a.offset+3);
      if (a.offset+3<report.samples) report.nextOffset=a.offset+3;
    }
    return report;
  }
  const kb=wikiPath(ctx.root,ctx.wikiRoot);
  return withFileLock(safePath(ctx.root,dir+'.lock'),()=>{
    let e;
    if (a.action==='start') {
      if (fs.existsSync(file) || fs.existsSync(journalPath(ctx.root,a))) throw new Error('实验已存在或有遗留日志');
      const {id,decisionId,decisionRev,hypothesis,metric,operator,target,minSamples,changes={}}=a;
      if ([decisionId,decisionRev,hypothesis,metric,operator,target,minSamples].some(v=>v===undefined)) {
        throw new Error('需指定决策及版本、假设、指标、比较符、目标和最少样本数');
      }
      if (!hypothesis.trim()) throw new Error('需要可验证的假设');
      const forecast=impact(ctx,changes);
      if (!Number.isFinite(forecast.candidate[metric])) {
        const usable=Object.keys(forecast.candidate).filter(k=>Number.isFinite(forecast.candidate[k]));
        throw new Error('项目模型没有可验证的数值指标 '+metric+'。可用：'+usable.join(', '));
      }
      e={id,decisionId,decisionRev,hypothesis,metric,operator,target,minSamples,changes,
        model:forecast.model,modelHash:forecast.modelHash,predicted:forecast.candidate[metric],observations:[],startedAt:new Date().toISOString()};
      if (a.mode==='release') {
        const requiredGroups=a.requiredGroups||[];
        if (Object.keys(changes).length || !/^[\w-]+\/[\w-]+$/.test(a.probe||'') ||
            new Set(requiredGroups).size!==requiredGroups.length || requiredGroups.some(g=>!g.trim())) {
          throw new Error('发布实验需指定角色/探针和有效分组，不允许候选改动');
        }
        e.release={probe:a.probe,requiredGroups,buildId:buildId(ctx.root)};
      } else if (a.probe || a.requiredGroups) throw new Error('实测探针和必测组需要 release 模式');
    } else e=load();
    if (e.evidence) {
      if (a.action!=='propose') throw new Error('实验已冻结');
      return publish(ctx.root,kb,rel,e);
    }
    const decision=decisions(ctx.root,kb,true).find(d=>d.id===e.decisionId && d.rev===e.decisionRev && d.status!=='retired');
    if (!decision || (decision.scenarios && !decision.scenarios.some(s=>scenarioKey(s)===scenarioKey(e.model.scenario))) ||
      (e.decisionHash && e.decisionHash!==artifactHash(decision)) ||
      impact(ctx,e.changes).modelHash!==e.modelHash) throw new Error('项目模型或决策版本不匹配，请另开实验');
    if (e.release) {
      if (decision.status!=='accepted') throw new Error('发布实验要求已采纳决策');
      if ((a.action!=='start' && buildId(ctx.root)!==e.release.buildId) ||
          (a.action==='observe' && a.buildId!==e.release.buildId)) throw new Error('需要同一构建 buildId，请核对或重开实验');
    }
    e.decision=decision;
    e.decisionHash=artifactHash(decision);
    if (a.action==='observe') {
      if (e.candidateId || !a.sampleId?.trim() || !a.source?.trim() || !Number.isFinite(a.value) ||
          (e.metric!=='netPerMinute' && a.value<0) || e.observations.length>=10000 ||
          e.observations.some(o=>o.sampleId===a.sampleId)) throw new Error('样本缺失、重复、非法或实验已冻结');
      if (e.release?.requiredGroups.length && !e.release.requiredGroups.includes(a.group)) throw new Error('发布实验的分组必须是 requiredGroups 之一：'+e.release.requiredGroups.join(', '));
      e.observations.push({group:a.group||'default',sampleId:a.sampleId,value:a.value,source:a.source,...(e.release?{buildId:a.buildId}:{}),at:new Date().toISOString()});
    }
    const report=summarize(e);
    if (a.action==='observe') {
      appendSample(ctx.root,rel,e);
      return report;
    }
    if (a.action==='propose') {
      if (report.outcome==='insufficient') throw new Error('样本不足，不能提出知识候选');
      return publish(ctx.root,kb,rel,e);
    }
    writeAtomic(ctx.root,rel,JSON.stringify(e,null,2)+'\n');
    return summarize(e);
  });
}
export function experimentTools(tool) {
  return {
    luna_design_impact:tool('按项目模型试算战斗、时间、经济变化。可只传 combat.hp 等候选改动。',overrides,[],impact,true),
    luna_experiment:tool('start 需 decisionId、decisionRev、hypothesis、metric、operator、target、minSamples(≥30)；metric 可用项目模型的任一数值字段（含自定义 metrics 与 drawProbability 等）。observe 需 sampleId、value、source，release 实验还要返回的 buildId；get/propose 只需 id。start 默认试算，mode=release 另需 probe=角色/探针，可指定 requiredGroups。propose 只送摘要与证据引用待审。',parameters,['action','id'],operate),
  };
}

// 日志以换行提交。快照原子替换后才清日志，重放时校验并跳过快照内已有的序号。
const journalPath=(root,e)=>safePath(root,'.luna/experiments/'+e.id+'.jsonl');
function replaySamples(root,e,repair) {
  const file=journalPath(root,e);
  if (!fs.existsSync(file)) return;
  const buf=fs.readFileSync(file);
  const end=buf.lastIndexOf(10)+1;
  if (repair && end<buf.length) fs.truncateSync(file,end);
  const seen=new Set(e.observations.map(o=>o.sampleId));
  for (const line of buf.toString('utf8',0,end).split('\n')) {
    if (!line) continue;
    const {seq,sample}=JSON.parse(line);
    if (seq<=e.observations.length && JSON.stringify(e.observations[seq-1])===JSON.stringify(sample)) continue;
    if (seq!==e.observations.length+1 || seen.has(sample.sampleId)) throw new Error('实验日志重复或序号不连续');
    seen.add(sample.sampleId);
    e.observations.push(sample);
  }
}
function appendSample(root,rel,e) {
  const seq=e.observations.length;
  const file=journalPath(root,e);
  fs.appendFileSync(file,JSON.stringify({seq,sample:e.observations[seq-1]})+'\n',{mode:0o600});
  // 数量翻倍时压实，快照累计写量与样本数成正比。
  if (seq>=64 && (seq & (seq-1))===0) {
    writeAtomic(root,rel,JSON.stringify(e)+'\n');
    fs.truncateSync(file,0);
  }
}
