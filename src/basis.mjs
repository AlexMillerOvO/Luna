import { slice } from './slices.mjs';
import fs from 'node:fs';
import { isDeepStrictEqual as equal } from 'node:util';
import { artifactHash } from './evidence.mjs';
import { baseline } from './acceptance.mjs';
import { safePath } from './core/paths.mjs';
import { roleKnowledge, wikiPath } from './wiki/context.mjs';
import { decisions } from './wiki/decisions.mjs';

export function basis(project,role) {
  const {root,wikiRoot}=project;
  const m=project.roles.get(role);
  if (!m) throw new Error('角色不存在 '+role);
  const modelFile=safePath(root,'docs/design-model.json');
  const model=fs.existsSync(modelFile)?JSON.parse(fs.readFileSync(modelFile,'utf8')):null;
  const log=baseline(root), head=log[log.length-1];
  const rules=decisions(root,wikiPath(root,wikiRoot)).filter(d=>d.roles.includes(role));
  const cache=new Map();
  const knowledge=project.knowledge?.get(role)?.required || roleKnowledge(root,new Map([[role,{...m,knowledge_tags:[]}]]),wikiRoot).get(role)?.required || [];
  return {
    decisions:rules.map(d=>({id:d.id,rev:d.rev,digest:artifactHash(d)})),
    model:model?{rev:model.rev,digest:artifactHash(model)}:null,
    policy:fs.existsSync(safePath(root,'docs/quality.json')) ? artifactHash(fs.readFileSync(safePath(root,'docs/quality.json'),'utf8')) : null,
    acceptance:head?{rev:head.rev,digest:head.digest}:null,
    slices:m.slices.map(ref=>(project.slices?.get(ref) || slice(root,ref,cache)).citation),
    knowledge:knowledge.map(cite),
    role:artifactHash(m),contracts:artifactHash([...project.interfaces.values()]),
  };
}
export function verifyBasis(project,t) {
  if (!equal(t.basis,basis(project,t.role))) throw new Error(t.id+' 认领依据已变化，请释放后重新认领');
}

function cite(p) {
  return {id:p.id,rev:p.rev,source:p.source,digest:p.digest||p.candidateId};
}
export function dependencies(project) {
  const refs=new Map();
  for (const selection of project.knowledge.values()) {
    for (const page of selection.required) refs.set(page.id,cite(page));
  }
  return {knowledge:[...refs.values()],slices:[...project.slices.values()].map(s=>s.citation)};
}
