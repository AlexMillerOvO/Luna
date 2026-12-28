import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEntries, route } from '../tools/route-index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const text = fs.readFileSync(path.join(ROOT, 'using-luna.md'), 'utf8');
const entries = parseEntries(text);

assert.ok(entries.length >= 20, `入口条目应不少于 20，实际 ${entries.length}`);
const ids = new Set();
for (const e of entries) {
  assert.match(e.id, /^[a-z0-9][a-z0-9-]*$/, `id 不合规：${e.id}`);
  assert.ok(!ids.has(e.id), `重复 id：${e.id}`);
  ids.add(e.id);
  assert.ok(e.title.length >= 6, `${e.id} 缺一句话说明`);
  assert.ok(e.useWhen.length >= 12, `${e.id} 缺 Use when 触发条件`);
  assert.ok(e.notFor.length >= 6, `${e.id} 缺 Not for 排除条件`);
  assert.ok(e.anchor, `${e.id} 的 File 缺少小节锚点`);
  const file = path.join(ROOT, e.target);
  assert.ok(fs.existsSync(file), `${e.id} 指向的文件不存在：${e.target}`);
  const target = fs.readFileSync(file, 'utf8');
  const explicit = target.includes(`<a id="${e.anchor}"></a>`);
  const heading = target.split(/\r?\n/).some(line => line.startsWith('#') && line.includes(e.anchor));
  assert.ok(explicit || heading, `${e.id} 指向的锚点不存在：${e.file}`);
}

// 文档内相对链接必须落到真实文件。
const links = [...text.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]).filter(l => !/^[a-z]+:/i.test(l) && !l.startsWith('#'));
for (const link of links) {
  assert.ok(fs.existsSync(path.join(ROOT, link.split('#')[0])), `相对链接失效：${link}`);
}

// 真实任务描述 → 期望入口；中英文混合，覆盖所有入口组。
const questions = [
  ['这个玩法想法怎么快速做成单文件 HTML 原型？', 'scaffold'],
  ['我是新手，想十分钟从空目录跑到第一次 check 通过', 'tutorial'],
  ['Luna 是什么，适用范围和技术架构是什么', 'positioning'],
  ['多人协作时任务怎么派、回报包包含什么', 'dispatch'],
  ['要不要开子 agent，怎么分职责和并行度', 'agents'],
  ['新加一个事件和 ctx 字段要改哪些契约', 'contracts'],
  ['check 退出了但我不确定模块是否真的做完', 'gates'],
  ['收到修好了的回报，怎么判断不是遮住了问题', 'judgment'],
  ['提交、打 tag、回滚该怎么做', 'versioning'],
  ['SCOPE STATE TUNING 这些文档分别写什么', 'project-docs'],
  ['怎么把 Luna MCP 接到客户端', 'mcp-start'],
  ['Luna 有哪些 MCP 工具，参数是什么', 'mcp-tools'],
  ['开工前怎么做策划评审和设计简报', 'design-brief'],
  ['修改伤害数值对击杀时间和经济有什么影响，怎么做实验', 'simulation'],
  ['怎么建立验收基线、releaseReady 怎么判、能不能发布', 'release'],
  ['旧项目怎么迁移到带依赖版本的交付，第四轮升级怎么做', 'upgrade'],
  ['只想用一个模型跑单人模式', 'single-agent'],
  ['luna check --json 和 luna doctor 怎么用', 'cli'],
  ['怎么搜索设计知识、按 id 取一条切片', 'wiki-search'],
  ['How do I wire Luna MCP into my client?', 'mcp-start'],
  ['How to judge whether a module is really done?', 'gates'],
  ['How to define a positive and negative probe?', 'reference-verification'],
  ['How to compute opening hand draw probability?', 'reference-simulation'],
  ['我想用共享任务板认领和改派任务', 'team-board'],
  ['如何把 Luna 安装成 DSH skill', 'skill'],
  ['HTML 原型运行时单文件构建、主循环、暂停和存档的深入做法', 'reference-runtime'],
  ['探针红了、版本过期、锁残留和范围越界怎么排障', 'reference-troubleshooting'],
  ['RPG 和肉鸽早期 HTML 原型最小切片怎么设计', 'reference-genres'],
  ['Luna 的五阶段四闸门六个角色是什么', 'orchestration-overview'],
];
let hit = 0;
const misses = [];
for (const [question, expected] of questions) {
  const result = route(question, entries);
  if (result?.id === expected) hit++;
  else misses.push(`${question}：期望 ${expected}，得到 ${result?.id ?? '无'}`);
}
assert.ok(hit >= 24, `路由题应至少命中 24/${questions.length}，实际 ${hit}。未命中：\n${misses.join('\n')}`);
assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
console.log(`✓ 索引 ${entries.length} 条均有 id/Use when/Not for/File#锚点；${hit}/${questions.length} 条路由题命中`);
