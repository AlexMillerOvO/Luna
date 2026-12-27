import {conditionSchema,conflict} from './conditions.mjs';
import {metricSchema,extend,affected} from './metrics.mjs';
// 项目指标只读。固定每轮一次战斗和一次结算，不执行外部公式或任意表达式。
import fs from 'node:fs';
import { checkData } from '../schema.mjs';
import { safePath } from '../core/paths.mjs';
import { briefFields } from '../wiki/brief.mjs';
import { guidance } from '../wiki/decisions.mjs';
import { wikiPath } from '../wiki/context.mjs';
import { combatEstimate, economyEstimate, drawEstimate, coverageEstimate, growthEstimate } from './models.mjs';
import { artifactHash } from '../evidence.mjs';

const fields={
  rev:{type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER},
  scenario:briefFields.scenario, assumptions:{type:'string',minLength:1,maxLength:400},
  combat:briefFields.combat, economy:briefFields.economy,
  downtimeMs:{type:'integer',minimum:1,maximum:10000000},
};
// 除战斗/经济外的测算块可选：有就一并进 baseline/candidate，供实验选作 metric。
const optional={draw:briefFields.draw,coverage:briefFields.coverage,growth:briefFields.growth};
const schema={type:'object',properties:{...fields,...optional,conditions:conditionSchema,metrics:metricSchema},additionalProperties:false,required:Object.keys(fields)};
const partial = block => ({...block,required:[]});
export const overrides={combat:partial(fields.combat),economy:partial(fields.economy),downtimeMs:fields.downtimeMs};
export function designModel(ctx) {
  const file=safePath(ctx.root,'docs/design-model.json');
  if (!fs.existsSync(file)) throw new Error('请先配置 docs/design-model.json');
  const model=JSON.parse(fs.readFileSync(file,'utf8'));
  checkData(schema,model);
  const issue=conflict(model,'',model.conditions);
  if (issue) throw new Error(issue.reason);
  const {blocked}=guidance(ctx.root,wikiPath(ctx.root,ctx.wikiRoot),{...model,goal:model.scenario});
  if (blocked) throw new Error('项目决策排除该场景的计算模型');
  return model;
}
function measure(m) {
  const combat=combatEstimate(m.combat);
  const economy=economyEstimate(m.economy);
  const {hits,ttkMs}=combat;
  const {net,runs}=economy;
  const cycleMs=ttkMs+m.downtimeMs;
  const purchaseMs=runs===null?null:cycleMs*runs;
  if (purchaseMs!==null && !Number.isSafeInteger(purchaseMs)) throw new Error('购买时间超出安全整数范围');
  const values={hits,ttkMs,cycleMs,netPerMinute:net*60000/cycleMs,runs,purchaseMs,balanceAtPurchase:economy.balanceAtPurchase};
  if (m.draw) { const d=drawEstimate(m.draw); values.drawProbability=d.probability; values.drawWithOneMore=d.withOneMore; }
  if (m.coverage) { const c=coverageEstimate(m.coverage); values.coverageHits=c.hits; values.coverageTotalDamage=c.totalDamage; values.coverageExtraMsForNextHit=c.extraMsForNextHit; }
  if (m.growth) { const g=growthEstimate(m.growth); values.growthFinal=g.final; values.growthFirstLevel=g.firstLevel; }
  // targetMs / targetRuns 是可选的验收目标：放进基线/候选与差值的同一层，不能只接收不计算。
  if (combat.withinTarget!==undefined) {
    values.combatWithinTarget=combat.withinTarget;
    values.minDamageForTarget=combat.minDamageForTarget;
  }
  if (economy.withinTarget!==undefined) {
    values.economyWithinTarget=economy.withinTarget;
    values.minNetForTarget=economy.minNetForTarget;
  }
  const extended=extend(m,values);
  if (combat.withinTarget!==undefined) {
    extended.deps.combatWithinTarget=['ttkMs','combat.targetMs'];
    extended.deps.minDamageForTarget=['hits','ttkMs','combat.hp','combat.damage','combat.intervalMs','combat.magazine','combat.extraReloadMs','combat.targetMs'];
  }
  if (economy.withinTarget!==undefined) {
    extended.deps.economyWithinTarget=['runs','economy.targetRuns'];
    extended.deps.minNetForTarget=['economy.price','economy.opening','economy.targetRuns'];
  }
  extended.deps.balanceAtPurchase=['runs','economy.opening','economy.income','economy.expense'];
  return extended;
}
export function impact(ctx,changes) {
  const model=designModel(ctx);
  const variant={...model,combat:{...model.combat,...changes.combat},economy:{...model.economy,...changes.economy},
    downtimeMs:changes.downtimeMs ?? model.downtimeMs};
  checkData(schema,variant);
  const {values:baseline,deps}=measure(model), {values:candidate}=measure(variant);
  const delta=Object.fromEntries(Object.keys(baseline).map(k=>{
    const a=baseline[k], b=candidate[k];
    if (typeof a==='number' && typeof b==='number') return [k,b-a];
    if (typeof a==='boolean' && typeof b==='boolean') return [k,a===b?0:(b?1:-1)];
    return [k,null];
  }));
  return {rev:model.rev,scenario:model.scenario,model,modelHash:artifactHash(model),changes,
    assumptions:model.assumptions+' 每轮全命中，战斗后计入固定间隔并结算一次，初始余额或整轮结束时购买。',
    dependencies:deps,affected:affected(deps,changes),
    baseline,candidate,delta};
}
