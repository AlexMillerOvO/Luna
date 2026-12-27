import {visibleTools,scopedArguments} from './tool-scope.mjs';
import { launch } from './jobs.mjs';
// stdio 传输，每行一条 JSON-RPC 消息。stdout 仅承载协议。
import fs from 'node:fs';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { wikiPath } from '../wiki/context.mjs';
import { invoke, tools } from './operations.mjs';

const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const error = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function dispatch(request, session) {
  if (!object(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    return error(null, -32600, 'Invalid Request');
  }
  const { id, method, params = {} } = request;
  if (id === undefined) {
    if (method === 'notifications/cancelled') session.jobs?.get(params?.requestId)?.cancel();
    if (method === 'notifications/initialized' && session.version) session.ready = true;
    return;
  }
  if (typeof id !== 'string' && !Number.isInteger(id)) return error(null, -32600, 'Invalid id');
  const reply = result => ({ jsonrpc: '2.0', id, result });
  if (!object(params)) return error(id, -32602, 'Invalid params');
  if (method === 'ping') return reply({});
  if (method === 'initialize') {
    if (session.version) return error(id, -32600, 'Already initialized');
    if (typeof params.protocolVersion !== 'string') return error(id, -32602, 'Missing protocolVersion');
    session.version = versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0];
    return reply({
      protocolVersion: session.version, capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'luna', version: pkg.version },
      instructions: (session.singleAgent ? '当前为单模型单人模式。先调用 luna_solo_plan 获取串行批次总览，再按角色逐个调用 luna_plan、luna_submit 和 luna_task_update。同一个模型可以连续承担所有角色，但不能并行写入重叠范围。' :
        session.role ? session.role+' 只使用本会话列出的工具。先取知识短条，必要时按字段展开。' : '策划先用 luna_design_brief 取速查，混合品类按主次传 genres。' +
        '实现阶段用 luna_run_plan 查看分批，再用 luna_plan 获取角色输入与提交格式。' +
        '用 luna_knowledge_search 按 role、genre、domain 查短条。引用 id 与 rev，需要验证时只取 luna_knowledge_get 的 experiment 字段。无需打开整篇文档。资料仅供参考。' +
        '复盘用全局 luna_check 的 checkId 调用 luna_experience_propose。待审内容不得自行发布。' +
        (session.runProbes ? '已允许执行项目探针。' : '未允许执行项目探针。')) + (fs.existsSync(session.root + '/roles') ? '' : ' 当前 --root 下没有 roles/：编排流程不可用，只能使用知识/简报工具；请把 --root 指向带 roles/ 的项目。'),
    });
  }
  if (!session.ready) return error(id, -32002, 'Server not initialized');
  if (method === 'tools/list') return reply({ tools:session.tools });
  if (method !== 'tools/call') return error(id, -32601, 'Method not found');
  if (!session.tools.some(t => t.name === params.name)) return error(id, -32602, 'Unknown tool');
  try {
    const args = scopedArguments(session,params.name,params.arguments === undefined ? {} : params.arguments);
    const slow = params.name === 'luna_check' || (params.name === 'luna_task_update' && args?.action === 'complete');
    const output = slow ? await launch(session,id,params.name,args) : invoke(session, params.name, args);
    const result = { content: [{ type: 'text', text: JSON.stringify(output) }] };
    if (session.version >= '2025-06-18') result.structuredContent = output;
    if (output.pass === false) result.isError = true;
    return reply(result);
  } catch (e) {
    return reply({ isError: true, content: [{ type: 'text', text: e.message }] });
  }
}

export async function serve(args) {
  const session = { root: process.cwd(), runProbes: false, singleAgent: false, actor: 'solo' };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--root' && args[i + 1] && !args[i + 1].startsWith('--')) session.root = args[++i];
    else if (args[i] === '--wiki-root' && args[i + 1] && !args[i + 1].startsWith('--')) session.wikiRoot = args[++i];
    else if (args[i] === '--role' && args[i+1] && !args[i+1].startsWith('--') && !session.role) session.role=args[++i];
    else if (args[i] === '--allow-probes') session.runProbes = true;
    else if (args[i] === '--single-agent' || args[i] === '--solo') session.singleAgent = true;
    else if (args[i] === '--actor' && args[i+1] && !args[i+1].startsWith('--')) session.actor = args[++i];
    else throw new Error('用法 luna mcp [--root 项目目录] [--role 助手] [--wiki-root 共享知识库绝对路径] [--allow-probes] [--single-agent --actor 名字]');
  }
  session.root = fs.realpathSync(session.root);
  if (!fs.statSync(session.root).isDirectory()) throw new Error('--root 应为目录');
  wikiPath(session.root, session.wikiRoot);
  session.tools=visibleTools(session,tools);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
  let writes=Promise.resolve(), mutations=Promise.resolve();
  const pending=new Set();
  function send(response) {
    if (!response) return;
    writes=writes.then(async()=>{
      if (!process.stdout.write(JSON.stringify(response)+'\n')) await once(process.stdout,'drain');
    });
  }
  for await (const line of lines) {
    if (!line.trim()) continue;
    let req;
    try { req=JSON.parse(line); }
    catch { send(error(null,-32700,'Parse error')); continue; }
    const tool=req?.method==='tools/call' && session.tools.find(t=>t.name===req.params?.name);
    const execute=()=>dispatch(req,session).then(send,()=>send(error(req?.id??null,-32603,'Internal error')));
    // 同一会话的写操作有序，查询及协议通知不必等待浏览器验收。
    const task=tool && !tool.annotations.readOnlyHint ? (mutations=mutations.then(execute)) : execute();
    pending.add(task);
    task.finally(()=>pending.delete(task));
    if (pending.size>=128) await Promise.race(pending);
    await Promise.resolve();
  }
  await Promise.all(pending);
  await writes;
}
