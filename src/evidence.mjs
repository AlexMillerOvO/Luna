// 只对项目内容取摘要。排除运行日志、依赖和版本管理元数据，不跟随符号链接。
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { safePath } from './core/paths.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const skip = new Set(['.git','.luna','.team','node_modules','.DS_Store']);
export function proof(root, includeState = false, role, runtimeOnly = false) {
  const groups = { source: [], build: [], decisions: [], tests: [], artifacts: [] };
  function visit(rel) {
    // 指定切片的 Markdown 由 basis 按锚点核对，避免只读整章误伤其他任务。
    if (role && rel.endsWith('.md') && role.slices?.some(ref=>ref.split('#')[0].replace(/\.md$/,'')+'.md'===rel)) return;
    if (runtimeOnly && ['docs/acceptance.json','docs/quality.json'].includes(rel)) return;
    const file = safePath(root, rel);
    const st = fs.statSync(file, {throwIfNoEntry:false});
    if (!st) return;
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(file).sort()) {
        if (!skip.has(name) && !((rel === '.luna/bus' || rel === '.luna/experiments') && name.startsWith('.'))) visit(rel + '/' + name);
      }
    } else if (st.isFile()) {
      const key = /^(dist|build)\//.test(rel) ? 'build' : /^docs\/design-/.test(rel) ? 'decisions' :
        /^(roles|tools|tests?)\//.test(rel) ? 'tests' : rel.startsWith('.') && /^\.(luna|team)\//.test(rel) ? 'artifacts' : 'source';
      groups[key].push([rel,hash(fs.readFileSync(file))]);
    }
  }
  if (role) {
    // 其他角色可以并行开发。当前角色范围以外，仍锁定契约、决策、构建与测试入口。
    const paths = new Set([...role.scope,...role.readonly,'docs/contracts.json',
      'roles/'+role.role+'.json','package.json','package-lock.json']);
    if (role.probes.some(p=>p.browser)) for (const rel of ['dist','build','tools']) paths.add(rel);
    for (const probe of role.probes) {
      for (const arg of [...probe.run,...probe.counterexample]) {
        if (!arg.startsWith('-') && /^[\w./-]+\.(m?[jt]s|cjs|py|sh)$/.test(arg) &&
            !arg.startsWith('/') && !arg.split('/').includes('..')) paths.add(arg);
      }
    }
    for (const rel of [...paths].sort()) visit(rel);
  } else for (const rel of fs.readdirSync(root).sort()) if (!skip.has(rel)) visit(rel);
  if (includeState) { visit('.team/tasks.jsonl'); visit('.luna/bus'); visit('.luna/experiments'); visit('.luna/evidence'); }
  return Object.fromEntries(Object.entries(groups).map(([k,v]) => [k,hash(JSON.stringify(v))]));
}
export const artifactHash = record => hash(JSON.stringify(record));

// 协议先登记、再审批。只有审批文件与运行日志不属于受测构建。
export const buildId = root => artifactHash(proof(root,false,undefined,true));
