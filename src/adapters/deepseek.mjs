import { loadProject, plan } from '../planning.mjs';
import { currentRev } from '../bus.mjs';
import { checkData } from '../schema.mjs';
import { invoke } from '../core/operations.mjs';

// 由宿主注入模型请求。只对 JSON 解析和 schema 失败重试一次，不重试网络和 CAS 失败。
export async function runJsonRole(root, role, interfaceName, complete) {
  const project = loadProject(root);
  const spec = project.interfaces.get(interfaceName);
  if (spec?.producer !== role) throw new Error('角色与产出接口不匹配');
  const rev = currentRev(project.root, spec);
  const pack = plan(project, role);
  const messages = [
    { role: 'system', content: pack.content },
    { role: 'user', content: '只返回 ' + interfaceName + ' 对应的 JSON 数据。' },
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await complete(messages.slice());
    let data;
    try {
      data = JSON.parse(text);
      checkData(spec.schema, data);
    } catch (e) {
      if (attempt) throw e;
      messages.push({ role: 'assistant', content: text },
        { role: 'user', content: '校验失败，请修正后只返回 JSON。' + e.message });
      continue;
    }
    return invoke({ root: project.root }, 'luna_submit', {
      ...(pack.taskId ? {taskId:pack.taskId,runId:pack.runId} : {}), role, interface: interfaceName, version: spec.version, rev, inputs: pack.inputs, knowledge: pack.knowledge, data,
    });
  }
}
