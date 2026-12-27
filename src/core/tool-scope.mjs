import fs from 'node:fs';
import {safePath} from './paths.mjs';
import {profiles} from '../capabilities.mjs';
import {registry} from '../planning.mjs';
import {taskState} from '../runs.mjs';

const read=['knowledge_search','knowledge_get','knowledge_status'];
const design=[...read,'design_brief','design_impact','experiment'];
const qa=[...read,'check','job_status','run_plan','knowledge_lint'];
const engineering=['plan','inbox','submit','artifact_get','artifact_query','artifact_diff','task_update','knowledge_search','knowledge_get'];
export function visibleTools(session,tools) {
  const role=session.role;
  if(!role) return session.singleAgent ? tools : tools.filter(t => t.name !== 'luna_solo_plan');
  const builtin=Object.prototype.hasOwnProperty.call(profiles,role) && !fs.existsSync(safePath(session.root,'roles/'+role+'.json'));
  if(!builtin && !registry(session.root,session.wikiRoot).roles.has(role)) {
    throw new Error('未知助手 '+role);
  }
  const scope=builtin
    ? role.startsWith('P')?design:role==='Q3'?[...qa,'design_impact','design_brief']:qa
    :engineering;
  return tools.filter(t=>scope.includes(t.name.slice(5)));
}
export function scopedArguments(session,name,args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return args;
  if (session.singleAgent && name === 'luna_solo_plan' && !args.actor) {
    args = { ...args, actor: session.actor || 'solo' };
  }
  if (session.singleAgent && ['luna_task_create', 'luna_task_update'].includes(name) && !args.by) {
    args = { ...args, by: session.actor || 'solo' };
  }
  if(!session.role) return args;
  const role=session.role;
  if (name==='luna_task_update') {
    const task=taskState(session.root)[args.id];
    if (task?.role!==role || args.action==='approve') throw new Error('该助手不能操作此任务或复核自己的交付');
  }
  if (['luna_plan','luna_submit','luna_inbox','luna_knowledge_search'].includes(name) || name.startsWith('luna_artifact_')) {
    if (args.role!==undefined && args.role!==role) throw new Error('助手角色不匹配');
    return {...args,role};
  }
  return args;
}
