#!/usr/bin/env node
// validate-skills.mjs —— 校验仓库里的 using-luna Skill 包。
// 退出码：0 通过；1 有问题。使用：node tools/validate-skills.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = path.join(ROOT, 'skills', 'using-luna');
const problems = [];
const bad = (s) => problems.push(s);
const ok = (s) => console.log(`✓ ${s}`);

function read(file) { return fs.readFileSync(file, 'utf8'); }
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}
function headingAnchor(text, anchor) {
  if (text.includes(`<a id="${anchor}"></a>`)) return true;
  if (text.includes(`<!-- slice: ${anchor} -->`)) return true;
  return text.split(/\r?\n/).some(l => /^#+\s/.test(l) && l.includes(anchor));
}

const mainFile = path.join(SKILL, 'SKILL.md');
if (!fs.existsSync(mainFile)) { console.error('✗ 缺少 skills/using-luna/SKILL.md'); process.exit(1); }
const main = read(mainFile);
const fm = /^---\n([\s\S]*?)\n---\n/.exec(main);
if (!fm) bad('SKILL.md 缺少 YAML frontmatter');
else {
  const front = fm[1];
  if (!/^name:\s*using-luna\s*$/m.test(front)) bad('frontmatter 必须有 name: using-luna');
  const desc = /^description:\s*"?([\s\S]*?)"?\s*$/m.exec(front)?.[1]?.trim() || '';
  if (desc.length < 60) bad('frontmatter description 过短，应写清触发场景');
  if (!/use when/i.test(desc)) bad('frontmatter description 应包含 Use when 触发说明');
  if (!/not for|prefer|before/i.test(desc)) bad('frontmatter description 应包含排除或使用时机');
}
if (!headingAnchor(main, 'using-luna-skill')) bad('SKILL.md 缺少 using-luna-skill 锚点');

const expected = ['luna-bootstrap', 'luna-contract', 'luna-gate', 'luna-design', 'luna-craft', 'luna-simulate', 'luna-release', 'luna-recover'];
const dirs = fs.existsSync(path.join(SKILL, 'references'))
  ? fs.readdirSync(path.join(SKILL, 'references'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()
  : [];
if (JSON.stringify(dirs) !== JSON.stringify([...expected].sort())) {
  bad('子技能目录应与期望一致：' + expected.join(', ') + '；实际：' + dirs.join(', '));
}
for (const name of expected) {
  const rel = `references/${name}/${name}.md`;
  const file = path.join(SKILL, rel);
  if (!fs.existsSync(file)) { bad('缺少子技能文件 ' + rel); continue; }
  if (!main.includes(rel)) bad(`SKILL.md 没有索引子技能 ${rel}`);
  const text = read(file);
  if (!text.includes('**Use when**')) bad(rel + ' 缺少 **Use when**');
  if (!text.includes('**Not for**')) bad(rel + ' 缺少 **Not for**');
  if (!/^## .*完成条件/m.test(text)) bad(rel + ' 缺少「完成条件」小节');
  if (text.length < 600) bad(rel + ' 内容过短，需要可执行步骤');
}

// 所有 Markdown 中提到的 luna/… 与相对 Markdown 链接必须可达。
const files = walk(SKILL);
for (const file of files) {
  const rel = path.relative(ROOT, file);
  const text = read(file);
  for (const m of text.matchAll(/(?:^|[^\w./-])(luna\/[A-Za-z0-9_./-]+)(?:#([A-Za-z0-9_-]+))?/g)) {
    const [, target, anchor] = m;
    const real = path.join(ROOT, target.slice('luna/'.length));
    if (!fs.existsSync(real)) { bad(`${rel} 引用的包内文件不存在：${target}`); continue; }
    if (anchor && fs.statSync(real).isFile() && !headingAnchor(read(real), anchor)) bad(`${rel} 引用的锚点不存在：${target}#${anchor}`);
  }
  for (const m of text.matchAll(/\]\(([^)]+)\)/g)) {
    const link = m[1];
    if (/^[a-z]+:/i.test(link) || link.startsWith('#')) continue;
    const real = path.resolve(path.dirname(file), link.split('#')[0]);
    if (!fs.existsSync(real)) bad(`${rel} 的相对链接不存在：${link}`);
  }
  if (rel.match(/\.md$/) && /\/Users\/|\/home\/|[A-Za-z]:\\\\/.test(text)) bad(rel + ' 含绝对本机路径，应使用 SKILL_DIR 相对约定');
}
if (!main.includes('MCP') || !main.includes('CLI')) bad('SKILL.md 需要同时说明 MCP 与 CLI 回退');
if (!main.includes('操作边界')) bad('SKILL.md 缺少操作边界');
if (!main.includes('假设清单')) bad('SKILL.md 缺少 bootstrap 的默认路径/假设清单约定');
if (!read(path.join(SKILL, 'references/luna-bootstrap/luna-bootstrap.md')).includes('假设清单')) bad('luna-bootstrap 缺少假设清单');
if (!read(path.join(SKILL, 'references/luna-gate/luna-gate.md')).includes('三层完成门槛')) bad('luna-gate 缺少三层完成门槛');
if (!read(path.join(SKILL, 'references/luna-recover/luna-recover.md')).includes('状态路由')) bad('luna-recover 缺少状态路由');
const craft = read(path.join(SKILL, 'references/luna-craft/luna-craft.md'));
if (!craft.includes('六轴') || !craft.includes('100ms')) bad('luna-craft 需要覆盖六轴评分与 100ms 反馈');

if (problems.length) {
  for (const p of problems) console.error('✗ ' + p);
  process.exit(1);
}
ok(`using-luna Skill：frontmatter、${expected.length} 个子技能、包内路径与锚点全部可达`);
