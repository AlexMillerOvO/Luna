// 独立基线只通过本地工具审批。每条记录保留上版摘要、必测行为、脚本与断言。
import fs from 'node:fs';
import { isDeepStrictEqual as equal } from 'node:util';
import { artifactHash } from './evidence.mjs';
import { safePath, writeAtomic } from './core/paths.mjs';
import { withFileLock } from './lock.mjs';

const file='docs/acceptance.json';
const releaseFile='docs/release-profile.json';
const qualityDimensions=['contracts','behavior','design','numbers','experience','regression'];
export function scriptPaths(probe) {
  return [...new Set([...probe.run,...probe.counterexample].filter(v=>
    !v.startsWith('-') && !v.startsWith('/') && !v.split('/').includes('..') && /^[\w./-]+\.(?:[cm]?[jt]s|py|sh)$/.test(v)))];
}
function requirements(project) {
  return [...project.roles.values()].flatMap(m=>m.probes.map(probe=>{
    const scripts=scriptPaths(probe).map(rel=>{
      const path=safePath(project.root,rel);
      return [rel,fs.existsSync(path)?artifactHash(fs.readFileSync(path,'utf8').replace(/\r\n/g,'\n')):null];
    });
    return {role:m.role,probe,scripts};
  }));
}
export function baseline(root) {
  const path=safePath(root,file);
  if (!fs.existsSync(path)) return [];
  const log=JSON.parse(fs.readFileSync(path,'utf8'));
  if (!Array.isArray(log) || !log.length) throw new Error('验收基线为空或格式错误');
  let prev=null;
  for (const [i,{digest:entryDigest,...body}] of log.entries()) {
    if (body.rev!==i+1 || body.previous!==prev || !body.by?.trim() || !body.reason?.trim() ||
        !Array.isArray(body.required) || !body.required.length || artifactHash(body)!==entryDigest) {
      throw new Error('验收基线历史损坏 rev '+(i+1));
    }
    if ((body.reviewer!==undefined && (!body.reviewer?.trim() || body.reviewer===body.by)) ||
        (body.changeType!==undefined && !/^[a-z][a-z0-9_-]{2,47}$/.test(body.changeType)) ||
        (body.source!==undefined && !/^[a-z][a-z0-9_-]{2,47}$/.test(body.source)) ||
        (body.releaseProfileDigest!==undefined && body.releaseProfileDigest!==null &&
          !(/^[a-f0-9]{64}$/.test(body.releaseProfileDigest)))) {
      throw new Error('验收基线审批字段无效 rev '+(i+1));
    }
    prev=entryDigest;
  }
  return log;
}
function qualityPolicy(root) {
  const path=safePath(root,'docs/quality.json');
  if (!fs.existsSync(path)) return {};
  const policy=JSON.parse(fs.readFileSync(path,'utf8'));
  if (!policy || Array.isArray(policy) || typeof policy!=='object' ||
      Object.keys(policy).some(k=>!['limits','experiments'].includes(k)) ||
      ('limits' in policy && (!Array.isArray(policy.limits) || policy.limits.some(c=>
        !c || Object.keys(c).some(k=>!['metric','operator','target','probe'].includes(k)) ||
        ('probe' in c && (typeof c.probe!=='string' || !/^[\w-]+\/[\w-]+$/.test(c.probe))) ||
        typeof c.metric!=='string' || !/^[a-zA-Z][\w-]{0,95}$/.test(c.metric) || !['lte','gte'].includes(c.operator) || !Number.isFinite(c.target)))) ||
      ('experiments' in policy && (!Array.isArray(policy.experiments) ||
        policy.experiments.some(id=>typeof id!=='string'||!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id))))) throw new Error('无效的质量策略');
  // 把预登记参数纳入审批。样本追加、冻结和提案不会影响已经审批的实验设计。
  if (policy.experiments?.length) {
    policy.protocols=policy.experiments.map(id=>{
      const file=safePath(root,'.luna/experiments/'+id+'.json');
      if (!fs.existsSync(file)) return null;
      const e=JSON.parse(fs.readFileSync(file,'utf8'));
      const {decisionId,decisionRev,hypothesis,metric,operator,target,minSamples,changes,modelHash,decisionHash}=e;
      return {id,decisionId,decisionRev,hypothesis,metric,operator,target,minSamples,changes,modelHash,decisionHash,
        ...(e.release ? {release:e.release} : {})};
    });
  }
  return policy;
}

// 发布档案独立于技术检查。没有档案时，项目只能得到技术结果，不能得到发布就绪状态。
export function releaseProfile(root) {
  const path=safePath(root,releaseFile);
  if (!fs.existsSync(path)) return null;
  const profile=JSON.parse(fs.readFileSync(path,'utf8'));
  if (!profile || Array.isArray(profile) || typeof profile!=='object' ||
      Object.keys(profile).some(k=>!['version','required','owner','reviewer'].includes(k)) ||
      !Number.isSafeInteger(profile.version) || profile.version<1 ||
      !Array.isArray(profile.required) || !profile.required.length ||
      profile.required.some(k=>typeof k!=='string'||!qualityDimensions.includes(k)) ||
      new Set(profile.required).size!==profile.required.length ||
      typeof profile.owner!=='string' || !profile.owner.trim() ||
      typeof profile.reviewer!=='string' || !profile.reviewer.trim()) {
    throw new Error('无效的 docs/release-profile.json');
  }
  if (profile.owner && profile.reviewer && profile.owner===profile.reviewer) {
    throw new Error('发布档案的 owner 与 reviewer 必须不同');
  }
  return profile;
}
export function compareBaseline(project) {
  const log=baseline(project.root), head=log[log.length-1], current=requirements(project);
  const required=head?.required || [];
  const key=r=>r.role+'/'+r.probe.id;
  const live=new Map(current.map(r=>[key(r),r]));
  const old=new Map(required.map(r=>[key(r),r]));
  const removed=required.filter(r=>!live.has(key(r))).map(key);
  const changed=required.filter(r=>live.has(key(r))&&!equal(live.get(key(r)),r)).map(key);
  const added=current.filter(r=>!old.has(key(r))).map(key);
  const previous=head?.digest??null;
  const policy=qualityPolicy(project.root);
  const profile=releaseProfile(project.root);
  const releaseProfileDigest=profile ? artifactHash(profile) : null;
  if (!equal(head?.policy??{},policy)) changed.push('docs/quality.json');
  if ((head?.releaseProfileDigest??null)!==releaseProfileDigest) changed.push('docs/release-profile.json');
  return {rev:log.length,previous,policy,releaseProfileDigest,expected:artifactHash({previous,current,policy,releaseProfileDigest}),removed,changed,added,
    count:required.length,ok:!!head && !removed.length && !changed.length && !added.length};
}
export function approveBaseline(project,{expected,by,reason,reviewer,changeType='baseline-update',source='workspace'}) {
  return withFileLock(safePath(project.root,'.luna/acceptance.lock'),()=>{
    const log=baseline(project.root);
    const previous=log[log.length-1]?.digest??null;
    const required=requirements(project);
    const profile=releaseProfile(project.root);
    if (!reviewer?.trim() || !by?.trim() || !reason?.trim() || reviewer===by ||
        (profile && reviewer!==profile.reviewer) ||
        !/^[a-z][a-z0-9_-]{2,47}$/.test(changeType) || !/^[a-z][a-z0-9_-]{2,47}$/.test(source) ||
        !required.length || required.some(r=>r.scripts.some(([,d])=>!d))) {
      throw new Error('需要署名、理由和完整的必测探针');
    }
    const policy=qualityPolicy(project.root);
    if (policy.protocols?.includes(null)) throw new Error('请先登记质量策略要求的实验');
    const releaseProfileDigest=profile ? artifactHash(profile) : null;
    if (expected!==artifactHash({previous,current:required,policy,releaseProfileDigest})) throw new Error('基线、发布档案或探针已变化，重新检查差异');
    const entry={rev:log.length+1,previous,by,reviewer,changeType,source,releaseProfileDigest,reason,at:new Date().toISOString(),required,policy};
    log.push({...entry,digest:artifactHash(entry)});
    writeAtomic(project.root,file,JSON.stringify(log,null,2)+'\n');
    return {rev:entry.rev,required:required.length};
  });
}
