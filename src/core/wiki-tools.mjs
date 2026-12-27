import fs from 'node:fs';
import {safePath} from './paths.mjs';
import {conditionSchema,conflict} from '../simulation/conditions.mjs';
import {checkData} from '../schema.mjs';
import { proof } from '../evidence.mjs';
import { isDeepStrictEqual as equal } from 'node:util';
// MCP 与 CLI 共用的宿主接口。摘要由宿主模型撰写，验收凭据由本地验收流程产生。
import { createHash } from 'node:crypto';
import path from 'node:path';
import { guidance, scenarioKey } from '../wiki/decisions.mjs';
import { mechanismIds } from '../wiki/routing.mjs';
import { detailField, domains, fields, readDetail } from '../wiki/cards.mjs';
import { dependencies } from '../basis.mjs';
import { resolver } from '../lineage.mjs';
import { roleSearchScope, loadProject } from '../planning.mjs';
import { briefFields, designBrief } from '../wiki/brief.mjs';
import { wikiPath } from '../wiki/context.mjs';
import { search, getPage, lint, status } from '../wiki/query.mjs';
import { propose } from '../wiki/store.mjs';
import { checkProject } from './check.mjs';

const vault = ctx => wikiPath(ctx.root, ctx.wikiRoot);
const string = maxLength => ({ type: 'string', minLength: 1, maxLength });
const article = {
  id: { ...string(64), description: '页面标识，使用小写英文字母、数字、连字符，首位不能是连字符' },
  title: string(128),
  summary:{type:'object',additionalProperties:false,required:['conclusion','when','reconsiderIf'],
    properties:{conclusion:string(120),when:string(120),reconsiderIf:string(120)}},
  body: { ...string(16384), description: '宿主整理的 Markdown，说明结论、适用条件和局限，最多 16 KiB' },
  tags: { type: 'array', items: string(48), maxItems: 16 },
  links: { type: 'array', items: string(64), maxItems: 32, description: '关联的已发布 Wiki 页 id' },
  rev: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: '当前已批准版本，首次填 0' },
};
const required = ['id', 'title', 'body', 'rev'];

// 仅允许用同一服务进程最近一次全项目验收提案。局部、跳过、无探针和未验证范围均不产生成功凭据。
export function checked(ctx, { role }) {
  delete ctx.lastCheck;
  const { report } = checkProject(ctx.root, { role, runProbes: ctx.runProbes, wikiRoot: ctx.wikiRoot });
  const result = report.orchestration;
  if (role || !ctx.runProbes || !result?.probes.length || result.probes.some(p => p.status === 'skipped')) return report;
  if (!result.playable && !result.probes.some(p => p.status === 'failed')) return report;
  if (report.pass && !result.releaseReady) return report;
  const evidence = {
    dependencies:result.dependencies, snapshot: result.evidence, releaseReady: result.releaseReady,
    project: path.basename(ctx.root), checkedAt: new Date().toISOString(), pass: report.pass,
    scope: result.scope.status, inputs: result.inputs, probes: result.probes, failures: report.failures,
  };
  const raw = JSON.stringify(evidence, null, 2);
  const checkId = createHash('sha256').update(raw).digest('hex');
  ctx.lastCheck = { checkId, raw };
  return { ...report, checkId };
}

function experience(ctx, { checkId, ...draft }) {
  if (!ctx.lastCheck || ctx.lastCheck.checkId !== checkId) {
    throw new Error('验收凭据不可用，请在本会话开启 --allow-probes 后调用全项目 luna_check');
  }
  const { raw } = ctx.lastCheck;
  const evidence = JSON.parse(raw);
  if (!equal(evidence.snapshot, proof(ctx.root,true))) throw new Error('验收后工程发生变化，请重新验收');
  const kind = evidence.pass ? 'success' : 'failure';
  const source = 'luna-check/' + encodeURIComponent(evidence.project) + '/' + checkId;
  const result = propose(vault(ctx), { ...draft, source, kind, raw, evidence }, undefined, ()=>{
    if (!evidence.pass) return;
    const project=loadProject(ctx.root,ctx.wikiRoot);
    const current=dependencies(project);
    if (!equal(current,evidence.dependencies)) {
      const changed=evidence.dependencies.knowledge.filter(ref=>!current.knowledge.some(now=>equal(now,ref)));
      throw new Error('验收引用已变化 '+changed.map(r=>r.id+' rev '+r.rev).join(', ')+'，请重新验收');
    }
    const graph=resolver(project);
    if ([...graph.heads.values()].some(t=>!graph.current(t)) || !equal(evidence.snapshot,proof(ctx.root,true))) {
      throw new Error('工程发生变化或任务已过期，请重新验收');
    }
  });
  delete ctx.lastCheck;
  return result;
}

export function wikiTools(tool) {
  return {
    luna_design_brief: tool('按品类给策划速查句，每页至多两个领域。可测算击杀、购买、抽牌、塔防、成长和路线；detail=full 返回完整简报。', briefFields, ['goal'],
      (ctx, args) => {
        const kb = vault(ctx);
        const unknown={status:'clarify',rules:[],decisions:[],estimates:{},related:[],next:'请确认项目场景标识，当前场景未登记。'};
        if (args.scenario!==undefined && !scenarioKey(args.scenario)) return unknown;
        const { rules, blocked } = guidance(ctx.root, kb, args);
        if (blocked) return { status: 'conflict', rules, decisions: [], estimates: {}, related: [],
          next: '已采纳的项目规则排除此测算，请先明确是否更改规则。' };
        const file=safePath(ctx.root,'docs/design-model.json');
        if(fs.existsSync(file)) {
          const model=JSON.parse(fs.readFileSync(file,'utf8'));
          if (args.scenario && scenarioKey(args.scenario)!==scenarioKey(model.scenario)) return unknown;
          if (model.conditions) {
            checkData(conditionSchema,model.conditions);
            const issue=conflict(args,'',model.conditions);
            if(issue) return {status:issue.flags.includes('unknown')?'clarify':'conflict',rules,decisions:[],estimates:{},related:[],next:issue.reason};
          }
        }
        const brief = designBrief(kb, args);
        if (rules.length && !brief.decisions.length && brief.status === 'fallback') {
          return { ...brief, status: 'ok', selection: 'project', rules, next: '优先核对项目适用条件与重测要求。' };
        }
        return rules.length ? { ...brief, rules } : brief;
      }, true),
    luna_knowledge_status: tool('列出内置设计切片数、正式页数与待审数。', {}, [],
      ctx => status(vault(ctx)), true),
    luna_knowledge_search: tool('默认最多三条速查，按角色、品类和领域交叉筛选。空格分词全匹配，nextOffset 翻页。detail=full 返回旧版摘要。', {
      role: { ...string(96), description: '项目角色或 P0–P6 策划、Q1–Q4 验收助手' },
      domain: { type: 'string', enum: domains }, genre: string(48), mechanic: { type: 'string', enum: mechanismIds }, detail: detailField,
      query: string(256), tag: string(48), kind: { type: 'string', enum: ['design', 'reference', 'success', 'failure'] },
      limit: { type: 'integer', minimum: 1, maximum: 50 }, offset: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
    }, [], (ctx, { role, ...args }) => search(vault(ctx), { detail: 'card', ...args },
      role ? roleSearchScope(ctx.root, role) : undefined), true),
    luna_knowledge_get: tool('按 id 默认取短条目。策划条目可单取 experiment 验证或 reconsiderIf 改判。full 仅展开一条。', {
      detail: { type: 'string', enum: ['card', ...Object.keys(fields), 'full'] },
      id: string(128), rev: { type: 'integer', minimum: 1, description: '指定已批准的历史版本，省略取最新' },
    }, ['id'], (ctx, { id, rev, detail }) => readDetail(getPage(vault(ctx), id, rev), detail), true),
    luna_knowledge_ingest: tool('提交参考资料和整理后的页面草稿。保留原文，需本机审核后才发布。', {
      ...article, source: { ...string(512), description: '资料出处，例如原始 URL。不会自动抓取' },
      raw: { ...string(262144), description: '有权存储的原始文本，最多 256 KiB' },
    }, [...required, 'source', 'raw'], (ctx, args) => propose(vault(ctx), { ...args, kind: 'reference' })),
    luna_knowledge_lint: tool('核验知识库历史、出处、断链、重复内容与孤页。', {}, [],
      ctx => lint(vault(ctx)), true),
    luna_experience_propose: tool('用最近一次全局 luna_check 的 checkId 提交项目经验。自动附加实测结果，等待人工审核。', {
      ...article, checkId: string(64),
    }, [...required, 'checkId'], experience),
  };
}
