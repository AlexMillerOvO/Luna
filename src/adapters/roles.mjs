import fs from 'node:fs';
import { loadProject } from '../planning.mjs';
import { safePath, writeAtomic } from '../core/paths.mjs';

// 入口只描述如何取得最新 pack。角色说明、接口和验收条件始终从项目加载。
export function writeRoleAdapters(root, force) {
  const project = loadProject(root);
  const written = [], skipped = [];
  function put(file, content) {
    if (!force && fs.existsSync(safePath(root, file))) skipped.push(file);
    else { writeAtomic(root, file, content); written.push(file); }
  }
  const agentName = role => 'luna-' + role.toLowerCase().replaceAll('_', '-');
  if (new Set([...project.roles.keys()].map(agentName)).size !== project.roles.size) {
    throw new Error('Claude 入口名称冲突，请区分下划线和连字符归一后的角色名');
  }
  for (const role of project.roles.keys()) {
    const name = agentName(role);
    const message = '调用 luna_plan 获取 ' + role + ' 的最新上下文包，成功后仅按包内范围工作。' +
      '也可运行 luna plan ' + role + '，成功后读取 .luna/packs/' + role + '.md。' +
      '查知识用 luna_knowledge_search，role 传 ' + role + '。按 id 用 luna_knowledge_get 单取 detail=experiment 等字段。' +
      '缺少输入时报告阻塞。用 luna_submit 提交产物。';
    put('.claude/agents/' + name + '.md', [
      '---', 'name: ' + name, 'description: Luna 项目角色 ' + role, '---', '', message, '',
    ].join('\n'));
    put('.luna/adapters/deepseek/' + role + '.json', JSON.stringify({
      role, system: message, plan: { name: 'luna_plan', arguments: { role } },
      submit: 'luna_submit', pack: '.luna/packs/' + role + '.md',
    }, null, 2) + '\n');
  }
  return { written, skipped };
}
