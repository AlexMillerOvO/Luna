import { experimentTools } from '../experiments.mjs';
import { running } from './jobs.mjs';
import { artifactTools } from '../artifacts.mjs';
import { getPage } from '../wiki/query.mjs';
import { wikiPath } from '../wiki/context.mjs';
import { assertInputs } from '../lineage.mjs';
import { inbox, registry, loadProject, plan, schedule, soloPlan } from '../planning.mjs';
import { submit } from '../bus.mjs';
import { board, withRun } from '../team.mjs';
import { checked, wikiTools } from './wiki-tools.mjs';
import { checkData } from '../schema.mjs';

// 工具参数只传数据。项目根与执行项目代码的权限由服务启动者固定。
const name = { type: 'string', minLength: 1, maxLength: 96 };
const rev = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const role = { ...name, description: 'roles/<role>.json 中的角色名' };
const by = { ...name, description: '任务操作者的名字' };
function tool(description, properties, required, run, readOnly = false) {
  return {
    description, inputSchema: { type: 'object', properties, required, additionalProperties: false },
    annotations: { readOnlyHint: readOnly }, run,
  };
}

function deliver(ctx, args) {
  const project = registry(ctx.root,ctx.wikiRoot);
  const spec = project.interfaces.get(args.interface);
  if (!spec) throw new Error('未知接口 ' + args.interface);
  if (args.version !== undefined && args.version !== spec.version) {
    throw new Error(`接口版本已变，请重新获取 ${spec.producer} 的 pack`);
  }
  if (inbox(project, args.role).some(x => !x.ready)) throw new Error('提交前需先完成上游交接');
  // 按调用者实际采用的引用回查历史，不把提交时最新版本误记为派工时的依据。
  const knowledge = (args.knowledge || []).map(({ id, rev }) => {
    const page = getPage(wikiPath(ctx.root, ctx.wikiRoot), id, rev);
    return { id, rev, digest: page.digest || page.candidateId };
  });
  const { data, ...receipt } = withRun(project.root, args, run =>
    submit(project.root, spec, args.role, args.data, args.rev, {
      run, knowledge, inputs: args.inputs, validateInputs: () => assertInputs(project, args.role, args.inputs),
    }),ctx.wikiRoot);
  delete ctx.lastCheck;
  return receipt;
}

const operations = new Map(Object.entries({
  luna_run_plan: tool('按依赖列出角色、并行批次和输入就绪情况。confirm 项需宿主确认完成。', {}, [],
    ({ root, wikiRoot }) => schedule(loadProject(root, wikiRoot)), true),
  luna_solo_plan: tool('为单模型单人模式生成串行总览，保留角色契约并说明每一步的输入、产出和边界。', {
    actor: { ...name, description: '单人模式中的操作者名称，默认 solo' },
  }, [], ({ root, wikiRoot }, a) => soloPlan(loadProject(root, wikiRoot), a.actor || 'solo'), true),
  luna_plan: tool('为单个角色生成 .luna/packs/<role>.md，返回正文、预算和提交参数。', { role }, ['role'],
    ({ root, wikiRoot }, a) => plan(loadProject(root, wikiRoot, a.role), a.role)),
  luna_inbox: tool('只列出该角色所需产物的最新版本和就绪状态。', { role }, ['role'],
    ({ root, wikiRoot }, a) => ({ role: a.role, items: inbox(registry(root,wikiRoot), a.role) }), true),
  luna_submit: tool('校验并追加产物。原样传 pack 中的 taskId、runId、inputs、version 和 rev，首次 rev 为 0。', {
    role, taskId: name, runId: name, interface: name, version: { type: 'integer', minimum: 1 }, rev,
    knowledge: { type: 'array', maxItems: 64, description: '本次采用的知识版本，见 luna_plan.knowledge',
      items: { type: 'object', required: ['id', 'rev'], additionalProperties: false,
        properties: { id: { type: 'string', minLength: 1, maxLength: 128 }, rev: { type: 'integer', minimum: 1 } } } },
    inputs: { type: 'array', description: '有上游时原样传入 luna_plan.inputs', items: {
      type: 'object', required: ['interface', 'version', 'rev'], additionalProperties: false,
      properties: { interface: name, version: { type: 'integer', minimum: 1 }, rev },
    } },
    data: { description: '符合接口 schema 的 JSON 值，直接传值' },
  }, ['role', 'interface', 'rev', 'data'], deliver),
  luna_job_status: tool('列出当前 MCP 会话执行中的验收及 requestId。用 notifications/cancelled 取消全局检查。', {}, [], running, true),
  luna_check: tool('检查文档、契约、产物历史和 Git 写入范围。启动时允许后才执行项目探针。', { role }, [],
    checked),
  luna_tasks: tool('列出项目任务板上的任务、认领者、依赖和 rev。', {}, [],
    ({ root, wikiRoot }) => board(root, 'list', undefined, wikiRoot), true),
  luna_task_create: tool('使用角色的写入范围新建任务，blockedBy 为依赖的任务 ID。', {
    role, by, reviewer: { ...name, description: '指定后由另一署名复核' }, subject: { type: 'string', minLength: 1, maxLength: 1024 },
    description: { type: 'string', maxLength: 4096, description: '任务说明（可选）' },
    blockedBy: { type: 'array', items: name },
  }, ['role', 'by', 'subject'], ({ root, wikiRoot }, a) => {
    const m = registry(root,wikiRoot).roles.get(a.role);
    if (!m) throw new Error('未知角色 ' + a.role);
    if (a.blockedBy?.some(id => !/^task-[0-9]+$/.test(id))) throw new Error('无效任务 ID');
    return board(root, 'create', { ...a, scopes: m.scope }, wikiRoot);
  }),
  luna_task_update: tool('按 rev 认领、释放、完成或复核任务。完成会检查本次产物和已授权探针。', {
    action: { type: 'string', enum: ['claim', 'release', 'complete', 'approve'] }, id: name, by, rev,
  }, ['action', 'id', 'by', 'rev'], ({ root, wikiRoot, runProbes }, a) => board(root, a.action, a, wikiRoot, runProbes)),
  ...wikiTools(tool),
  ...artifactTools(tool),
  ...experimentTools(tool),
}));

export const tools = Array.from(operations, ([name, { run, ...definition }]) => ({ name, ...definition }));

export function invoke(context, name, args) {
  const op = operations.get(name);
  if (!op) throw new Error('未知工具 ' + name);
  checkData(op.inputSchema, args);
  return op.run(context, args);
}
