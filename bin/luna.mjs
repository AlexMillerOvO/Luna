#!/usr/bin/env node
// luna —— 标准查询与校验 CLI（零依赖，只用 node 内置模块）
//
// usage:
//   luna check [--json] [root]      run gates: project (docs/CONTRACTS.md) -> audit, else selfcheck
//   luna status [root]              module status table from docs/STATE.md
//   luna plan <module> [root]       生成 8 段派活包骨架
//   luna log add "<title>" [root]    追加一条决策（#L0001 编号）
//   luna log find <keyword> [root]  检索决策
//   luna hook [root]                安装 pre-commit 钩子（提交前跑 check）
//   luna init [dir] [--git]         初始化新项目：AGENTS.md + docs 骨架 + contracts.json
//   luna adapters [root] [--force]  写入各 agent 工具的入口文件（都指向 AGENTS.md）
//   luna doctor [root]              检查环境（node / git / 仓库 / 钩子），缺什么给装法
//   luna commit [git-commit 参数]   先过闸门再提交；失败即中止，无需钩子
//   luna migrate <contracts.json>   把旧版 schema 升到当前版本
//   luna add event|module ...        向 contracts.json 追加条目并自动重新生成 md
//   luna set event <名> [--status|--payload|--from|--to]  修改现有条目
//   luna import <in.md> [out.json]  CONTRACTS.md -> 结构化 JSON
//   luna gen <in.json> [out.md]     JSON -> CONTRACTS.md（应与原文逐字节一致）
//   luna find <keyword> [root]      search markdown, print path:line + first line
//   luna get event:<name> [root]    one event contract (payload/sender/consumers)
//   luna get module:<name> [root]   one module contract (signature/stub/gate)
//   luna rules [root]               hard rules from AGENTS.md
//
// 退出码：0 正常，1 未找到 / 闸门未过，2 用法错误
// 每个输出以 [END] 结尾，看到即止，不必再翻原文。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse, render, eventIndex, validate, SCHEMA_VERSION, rowRaw, ENUM_TO_EMOJI } from '../src/blocks.mjs';
import { migrate, migrateInterface } from '../src/migrations.mjs';
import { writeAtomic } from '../src/core/paths.mjs';
import { orchestrationCommand } from '../src/core/cli.mjs';
import { writeRoleAdapters } from '../src/adapters/roles.mjs';
import { checkProject } from '../src/core/check.mjs';
import { nativeTeam } from '../src/adapters/dsh.mjs';
import { main as teamMain } from '../src/team.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STD = path.resolve(HERE, '..');
const ROOT = process.cwd();
const posix = (p) => p.split(path.sep).join('/');
const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.json', '.yml', '.yaml', '.css', '.html', '.sh', '.py']);
const MAX_FILE = 512 * 1024;

const SKIP = new Set(['.git', '.luna', '.team', 'node_modules', 'dist', 'build', '.DS_Store', 'shots',
  '.next', 'out', 'target', 'coverage', 'vendor', '.venv', 'tmp', 'logs']);

function die(msg, code = 1) {
  console.error(`✗ ${msg}`);
  process.exit(code);
}
function usage() {
  console.log(`luna <命令> [参数] [根目录]

  mcp [--role 助手] [--root 目录] [--wiki-root 共享目录] [--allow-probes]  启动本地 stdio MCP
  wiki <命令>                   策划决策、知识检索、摄入、复盘和审核（wiki help）
  run --plan [根目录]           查看角色批次和就绪状态
  solo [根目录] [--actor 名字]   单模型单人模式的串行总览
  plan <角色> [根目录] [--json] 生成预算内上下文包
  inbox <角色> [根目录]         查看输入版本
  submit <角色> <接口> <文件> --rev N [--version V] [--inputs JSON] [--knowledge JSON] [--taskId ID --runId ID] [根目录]
  check [--json] [--role 名] [根目录]  跑闸门，仅做技术检查（会执行项目探针）
  release-check --baseline 版本:摘要 [--json] [根目录]  按外部基线检查发布条件
  status [根目录]               模块状态（读 docs/STATE.md）
  plan <模块> [根目录]          无 roles/ 时生成 8 段派活包骨架
  log add "<标题>" [根目录]     追加一条决策
  log find <关键词> [根目录]    检索决策
  hook [根目录]                 安装 pre-commit 钩子
  init [目录] [--git] [--bare]  初始化新项目
  adapters [根目录] [--force]   写各 agent 的入口文件
  doctor [根目录] [--fix-team]  环境检查；--fix-team 建项目级任务板
  team <命令>                   共享任务板（init/create/claim/complete/list…）
  commit [git 参数]             先过闸门再提交
  migrate <contracts.json> [--interface 名 --schema 文件]  契约或接口升级
  resolve <contracts.json>      契约冲突合并
  add event <名> --payload ...  追加事件
  set event <名> --status ok    修改现有事件
  add module <名> [--group]     追加模块
  import <md> [json]            契约转 JSON
  gen <json> [md]               JSON 转契约
  find <关键词> [根目录]        检索文档（--all 全仓，--max=N）
  get event:<名> [根目录]       事件契约
  get module:<名> [根目录]      模块契约
  rules [根目录]                硬规则`);
}

function walk(dir, out = [], depth = 0, all = false) {
  if (depth > 6) return out;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p, out, depth + 1, all); continue; }
    const isMd = e.name.endsWith('.md');
    const isText = all && TEXT_EXT.has(path.extname(e.name).toLowerCase());
    if (!isMd && !isText) continue;
    try { if (isText && !isMd && fs.statSync(p).size > MAX_FILE) continue; } catch { continue; }
    out.push(p);
  }
  return out;
}

function cmdCheck(root, asJson, role, pin) {
  const { report, log } = checkProject(fs.realpathSync(root), { role, runProbes: true });
  const result=report.orchestration;
  if (pin) {
    const regression=result?.quality.regression;
    const actual=regression?.rev ? regression.rev+':'+regression.previous : null;
    const blockers=[...new Set([...(result?.releaseBlockers||[]),...report.failures])];
    if (pin!==actual) blockers.push('外部验收基线不匹配');
    if (!result?.releaseReady && !blockers.length) blockers.push('缺少全局可玩验收');
    const unconfigured=Object.entries(result?.quality||{}).filter(([,v])=>v.status==='unconfigured').map(([k])=>k);
    const ready=!blockers.length;
    report.release={ready,expected:pin,actual,blockers,unconfigured};
    if (result) result.releaseReady=ready;
    report.pass=ready;
    report.code=ready?0:1;
  }
  if (asJson) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(log);
    for (const warning of report.orchestration?.warnings || []) console.log('! ' + warning);
    for (const probe of report.orchestration?.probes || []) console.log(probe.id, probe.status);
    for (const failure of report.failures) console.log(failure);
    if (pin) {
      const {actual,blockers,unconfigured}=report.release;
      console.log('基线',actual,'预期',pin);
      console.log('阻断项',blockers.join(', ')||'无','未配置',unconfigured.join(', ')||'无');
      console.log(report.pass?'[END] RELEASE PASS':'[END] RELEASE BLOCKED');
    } else {
      if (result) console.log('技术检查仅判断技术结果，发布请用 release-check。当前工程 releaseReady='+result.releaseReady);
      console.log(report.pass ? '[END] PASS' : '[END] FAIL');
    }
  }
  process.exitCode = report.code;
}

// —————————————————————————————————— status
// status --check：只做两件能自动判断的事
// 1) STATE 的模块行是否都有实现；2) 欠账里提到的事件是否已两端接通
function statusCheck(root) {
  const st = path.join(root, 'docs', 'STATE.md');
  if (!fs.existsSync(st)) die('没有 docs/STATE.md', 2);
  const text = fs.readFileSync(st, 'utf8');
  const warns = [];

  const model = loadModel(root);
  const blocks = model ? model.blocks.filter((b) => b.type === 'module') : [];
  for (const b of blocks) {
    const name = b.title.split('（')[0].trim();
    const dir = findModuleDir(root, name, b);
    if (dir.startsWith('<')) warns.push(`模块 ${name} 找不到实现目录`);
  }

  const emits = new Set();
  const ons = new Set();
  for (const f of walk(path.join(root, 'src'), [], 0, true)) {
    const code = fs.readFileSync(f, 'utf8');
    for (const m of code.matchAll(/events\.emit\(\s*['"]([\w:-]+)['"]/g)) emits.add(m[1]);
    for (const m of code.matchAll(/events\.on\(\s*['"]([\w:-]+)['"]/g)) ons.add(m[1]);
  }
  const md = fs.readFileSync(path.join(root, 'docs', 'CONTRACTS.md'), 'utf8');
  const docEvents = new Set([...md.matchAll(/^\|\s*`([a-zA-Z][\w:-]*)`\s*\|/gm)].map((m) => m[1]));

  const debts = text.split('\n').filter((l) => l.startsWith('|') && /未接|未实现|无发送|无监听/.test(l));
  for (const line of debts) {
    for (const m of line.matchAll(/`([a-zA-Z][\w:-]*)`/g)) {
      const id = m[1];
      if (docEvents.has(id) && emits.has(id) && ons.has(id)) {
        warns.push(`欠账可能过时：${id} 代码已两端接通`);
      }
    }
  }

  if (!warns.length) console.log('✓ STATE 无自相矛盾');
  for (const w of [...new Set(warns)]) console.log(`! ${w}`);
  console.log(`[END] 模块 ${blocks.length} 个，欠账 ${debts.length} 条`);
}

function cmdStatus(root) {
  const p = path.join(root, 'docs', 'STATE.md');
  if (!fs.existsSync(p)) die('找不到 docs/STATE.md（请在项目根执行）');
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  const hi = lines.findIndex((l) => /^\|\s*模块\s*\|/.test(l) && l.includes('状态'));
  if (hi < 0) die('STATE.md 里找不到「模块 | 状态 | ...」表');
  const rows = [];
  for (let i = hi + 2; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('|')) break;
    const cells = lines[i].split('|').slice(1, -1).map((x) => x.trim());
    if (cells.length >= 2 && cells[0]) rows.push(cells);
  }
  if (!rows.length) die('状态表没有数据行');

  const head = ['模块', '状态', '负责', '最近验收'];
  const w = head.map((h, i) => Math.min(30, Math.max(h.length * 2, ...rows.map((r) => (r[i] || '-').length))));
  const pad = (t, n) => t + ' '.repeat(Math.max(0, n - t.length));
  console.log(head.map((h, i) => pad(h, w[i])).join('  '));
  for (const r of rows.slice(0, 20)) {
    console.log([0, 1, 2, 3].map((i) => pad((r[i] || '-').slice(0, 30), w[i])).join('  '));
  }
  if (rows.length > 20) console.log(`... 另有 ${rows.length - 20} 行`);
  const count = {};
  for (const r of rows) count[r[1]] = (count[r[1]] || 0) + 1;
  console.log(`[END] ${rows.length} 个模块：` + Object.entries(count).map(([k, v]) => `${k} ${v}`).join(' / '));
}

// —————————————————————————————————— find
// 默认只扫"文档区"：根目录 *.md + docs/ + orchestration/ + design/。
// 加 --all 才扫全仓；--max 控制命中上限。
function cmdFind(kw, root, opts) {
  if (!kw) { usage(); process.exit(2); }
  const max = opts.max || 15;
  let files;
  if (opts.all) {
    files = walk(root, [], 0, true);
  } else {
    files = [];
    for (const name of fs.readdirSync(root)) {
      const p = path.join(root, name);
      const st = fs.statSync(p);
      if (st.isFile() && name.endsWith('.md')) files.push(p);
      else if (st.isDirectory() && ['docs', 'orchestration', 'design'].includes(name)) walk(p, files);
    }
  }
  const hits = [];
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(kw)) {
        hits.push(`${posix(path.relative(root, f))}:${i + 1}  ${lines[i].trim().slice(0, 70)}`);
        if (hits.length >= max) break;
      }
    }
    if (hits.length >= max) break;
  }
  if (!hits.length) {
    console.log(`无命中：${kw}${opts.all ? '' : '（默认只查文档区，加 --all 扫全仓）'}`);
    console.log('[END]');
    process.exit(1);
  }
  hits.forEach((h) => console.log(h));
  console.log(`[END] ${hits.length} 条${hits.length >= max ? `（已达上限 ${max}）` : ''}`);
}

// —————————————————————————————————— get
function loadModel(root) {
  const p = path.join(root, 'docs', 'contracts.json');
  if (!fs.existsSync(p)) return null;
  try {
    const m = JSON.parse(fs.readFileSync(p, 'utf8'));
    const v = validate(m);
    if (!v.ok) { console.error(`! contracts.json 结构不合法，回退 md：${v.errors[0]}`); return null; }
    return m;
  } catch { return null; }
}

function readContracts(root) {
  const p = path.join(root, 'docs', 'CONTRACTS.md');
  if (!fs.existsSync(p)) die(`找不到 ${posix(path.relative(ROOT, p))}（请在项目根执行，或用项目根作为参数）`);
  return { file: p, lines: fs.readFileSync(p, 'utf8').split('\n') };
}

function cmdGetEvent(name, root) {
  const model = loadModel(root);
  if (model) {
    const e = eventIndex(model).get(name);
    if (!e) die(`contracts.json 里没有事件 ${name}（用 luna find ${name} 找最近的名字）`);
    console.log(`event     ${e.name}`);
    console.log(`payload   ${e.payload}`);
    console.log(`flow      ${e.flow}`);
    console.log(`status    ${e.status}（${ENUM_TO_EMOJI[e.status] || e.status}）`);
    console.log(`source    docs/contracts.json`);
    console.log('[END]');
    return;
  }
  const { file, lines } = readContracts(root);
  const re = new RegExp('^\\|\\s*`' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '`\\s*\\|');
  const idx = lines.findIndex((l) => re.test(l));
  if (idx < 0) die(`契约里没有事件 ${name}（用 luna find ${name} 找最近的名字）`);
  const cells = lines[idx].split('|').slice(1, -1).map((s) => s.trim());
  console.log(`event     ${name}`);
  console.log(`payload   ${cells[1] || '-'}`);
  console.log(`flow      ${cells[2] || '-'}`);
  console.log(`status    ${cells[3] || '-'}`);
  console.log(`source    ${posix(path.relative(root, file))}:${idx + 1}`);
  console.log('[END]');
}

function cmdGetModule(name, root) {
  const model = loadModel(root);
  if (model) {
    const blk = model.blocks.find((b) => b.type === 'module' && new RegExp('^' + name + '($|[（(\\s])').test(b.title));
    if (!blk) die(`contracts.json 里没有模块 ${name}`);
    console.log(`module    ${blk.title}`);
    blk.lines.filter((l) => l.trim()).slice(0, 10).forEach((l) => console.log(l.trim().slice(0, 110)));
    const docs = designRefs(name, findModuleDir(root, name, blk));
    if (docs) console.log(`wiki      ${docs}`);
    console.log(`source    docs/contracts.json`);
    console.log('[END]');
    return;
  }
  const { file, lines } = readContracts(root);
  const start = lines.findIndex((l) => new RegExp('^###\\s+' + name + '\\b').test(l));
  if (start < 0) die(`契约里没有模块 ${name}`);
  console.log(`module    ${name}`);
  let n = 0;
  for (let i = start + 1; i < lines.length && n < 12; i++) {
    if (/^#{2,3}\s/.test(lines[i])) break;
    if (lines[i].trim()) { console.log(lines[i].trim().slice(0, 110)); n++; }
  }
  const docs2 = designRefs(name, null);
  if (docs2) console.log(`wiki      ${docs2}`);
  console.log(`source    ${posix(path.relative(root, file))}:${start + 1}`);
  console.log('[END]');
}

// —————————————————————————————————— rules
function cmdRules(root) {
  // 从当前目录向上找最近的 AGENTS.md（规则文件通常在仓库根，不在子项目里）
  let p = path.join(root, 'AGENTS.md');
  let d = root;
  for (let i = 0; i < 5 && !fs.existsSync(p); i++) {
    d = path.dirname(d);
    if (d === path.dirname(d)) break;
    p = path.join(d, 'AGENTS.md');
  }
  if (!fs.existsSync(p)) die('向上 5 层仍找不到 AGENTS.md');
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  const TITLES = { 3: '硬规则', 6: '完成定义', 7: '契约红线' };
  let inSec = 0, n = 0;
  const out = [];
  for (const l of lines) {
    const h = l.match(/^##\s*(\d+)\./);
    if (h) { inSec = TITLES[h[1]] ? Number(h[1]) : 0; if (inSec) out.push(`\n## ${TITLES[inSec]}`); continue; }
    if (inSec && /^[-*\d]/.test(l.trim()) && l.trim() && n < 20) { out.push(l.trim()); n++; }
  }
  if (!out.length) die('AGENTS.md 的 §3/§6/§7 没解析到条目');
  out.forEach((l) => console.log(l));
  console.log('[END] 硬规则与完成定义，违反任一条按未完成处理');
}

// —————————————————————————————————— plan
function stateRow(root, name) {
  const p = path.join(root, 'docs', 'STATE.md');
  if (!fs.existsSync(p)) return null;
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  const hi = lines.findIndex((l) => /^\|\s*模块\s*\|/.test(l) && l.includes('状态'));
  if (hi < 0) return null;
  for (let i = hi + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const c = lines[i].split('|').slice(1, -1).map((x) => x.trim());
    if (c[0] === name) return { status: c[1] || '-', owner: c[2] || '-', gate: c[3] || '-', note: c[4] || '-' };
  }
  return null;
}

function moduleBlock(root, name) {
  const model = loadModel(root);
  if (model) {
    const b = model.blocks.find((x) => x.type === 'module' && new RegExp('^' + name + '($|[（(\\s])').test(x.title));
    return b ? { title: b.title, lines: b.lines } : null;
  }
  const { lines } = readContracts(root);
  const i = lines.findIndex((l) => new RegExp('^###\\s+' + name + '\\b').test(l));
  if (i < 0) return null;
  const body = [];
  for (let j = i + 1; j < lines.length && !/^#{2,3}\s/.test(lines[j]); j++) body.push(lines[j]);
  return { title: lines[i].replace(/^###\s+/, '').trim(), lines: body };
}

// 模块 → design/ 下该先读的篇目（按模块名与目录名双向匹配；没有对应篇就不输出）
const DOC_MAP = {
  render: ['01_textures', '02_materials', '13_post-processing'],
  mats: ['02_materials', '01_textures'],
  geo: ['03_geometry'],
  world: ['04_level-props', '13_post-processing'],
  props: ['04_level-props'],
  level: ['04_level-props'],
  weapon: ['05_weapons'],
  enemies: ['06_enemies'],
  fx: ['07_fx'],
  audio: ['08_audio'],
  sky: ['09_sky'],
  hud: ['10_ui'],
  ui: ['10_ui'],
  ai: ['11_ai'],
  game: ['12_subsystems'],
};

const DOC_TITLE = {
  '00_pipeline': '资产全貌',
  '01_textures': '程序化贴图',
  '02_materials': 'PBR 材质',
  '03_geometry': '几何与合批',
  '04_level-props': '关卡与道具',
  '05_weapons': '第一人称武器',
  '06_enemies': '敌人外形与动画',
  '07_fx': '命中/爆炸/贴花',
  '08_audio': '音效与音乐',
  '09_sky': '天空与天气',
  '10_ui': 'HUD 与菜单',
  '11_ai': '敌人行为',
  '12_subsystems': '多子系统并行',
  '13_post-processing': '后处理与光照',
};

// 旧式模块派工也只提供短条检索入口和可追溯的出处。
function designRefs(name, dir) {
  const mod = dir && !dir.startsWith('<') ? path.basename(dir) : '';
  const docs = [];
  for (const k of [name.toLowerCase(), mod]) {
    if (k && DOC_MAP[k]) for (const d of DOC_MAP[k]) if (!docs.includes(d)) docs.push(d);
  }
  if (!docs.length) return null;
  const tags = docs.map(d => d.slice(3));
  const sources = docs.map(d => `agents-luna/design/${d}.md（${DOC_TITLE[d] || d}）`);
  return `luna wiki search --tag ${tags[0]}，按需换标签 [${tags.join(', ')}]。只取命中切片。出处 ${sources.join('、')}`;
}

// 模块名与目录名不一定相同（level → src/world/），用工厂名反查
function findModuleDir(root, name, blk) {
  if (fs.existsSync(path.join(root, 'src', name))) return `src/${name}/`;
  const sig = (blk.lines || []).join('\n');
  const m = sig.match(/create([A-Z]\w*)\s*\(/);
  if (m) {
    const factory = 'create' + m[1];
    const srcDir = path.join(root, 'src');
    if (fs.existsSync(srcDir)) {
      for (const d of fs.readdirSync(srcDir)) {
        const dir = path.join(srcDir, d);
        let files = [];
        try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')); } catch { continue; }
        for (const f of files) {
          try {
            if (fs.readFileSync(path.join(dir, f), 'utf8').includes(factory)) return `src/${d}/`;
          } catch { /* 不可读，跳过 */ }
        }
      }
    }
  }
  return '<待填：模块目录>';
}

function cmdPlan(name, root) {
  if (!name) { usage(); process.exit(2); }
  const blk = moduleBlock(root, name);
  if (!blk) die(`契约里没有模块 ${name}（用 luna find ${name} 找）`);
  const st = stateRow(root, name);
  const group = (blk.title.match(/D\d/) || ['<组>'])[0];
  const dir = findModuleDir(root, name, blk);
  const gate = st ? st.gate : '<待填>';
  const status = st ? st.status : '<未知>';

  const docs = designRefs(name, dir);

  console.log(`# 派活包 · ${name}

1. 任务 ID：${group}-${name}-${today().slice(5).replace('-', '')}
2. 目标：<待填：一句话说清行为，不写"优化一下">
3. 现状与根因：<待填：文件 + 行号；写不出位置就说明还没定位，不要发>
4. 改动范围
   - 可改：${dir}
   - 只读：src/core/、其他分支目录${docs ? `\n   - 速查  ${docs}` : ''}
5. 契约影响：<待填：无 / 新增事件 X，载荷 {...}>
6. 验收
   - 命令：npm run verify -- --show=${name}
   - 判据：<待填：数字或布尔，不写"看着正常">
   - 截图：docs/shots/${name}-<主题>.png（机位：<待填>）
   - 当前状态：${status}（最近验收：${gate}）
7. 禁止项
   - 不执行 git 写命令；不改 src/core/；不新增依赖；不改别人的数值表
8. 回报要求
   - 6 段：状态 / 改动清单 / 实测数据（命令原文+退出码）/ 契约变更 / 未解决 / 截图
   - 动工前先复述：验收命令、判据、改哪几个文件
[END] 骨架已生成，尖括号处必须填完再发`);
}

// —————————————————————————————————— add
const STATUS_ENUM = new Set(['ok', 'one-way', 'pending']);

function parseFlags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
      out[k] = v;
    }
  }
  return out;
}

function saveModel(root, model) {
  const cj = path.join(root, 'docs', 'contracts.json');
  fs.writeFileSync(cj, JSON.stringify(model, null, 1) + '\n');
  const md = render(model);
  fs.writeFileSync(path.join(root, 'docs', 'CONTRACTS.md'), md);
}

function cmdAdd(sub, name, flags, root) {
  if (!sub || !name) { usage(); process.exit(2); }
  const model = loadModel(root);
  if (!model) die('没有可用的 docs/contracts.json；先 luna init 或 luna import', 2);

  if (sub === 'event') {
    const tbl = model.blocks.find((b) => b.type === 'table' && b.kind === 'events');
    if (!tbl) die('contracts.json 里没有事件表');
    if (eventIndex(model).has(name)) die(`事件已存在：${name}`);
    const given = flags.payload ? String(flags.payload) : '{}';
    const payload = given.startsWith('`') ? given : '`' + given + '`';
    const from = flags.from || '<发送方>';
    const to = String(flags.to || '<消费方>');
    const status = flags.status || 'ok';
    if (!STATUS_ENUM.has(status)) die(`未知状态 ${flags.status}（可选 ok / one-way / pending）`, 2);
    const cells = ['`' + name + '`', payload, `${from} → ${to}`, status];
    tbl.rows.push({ cells, raw: rowRaw(cells) });
    saveModel(root, model);
    console.log(`✓ 事件 ${name} 已加入，CONTRACTS.md 已重新生成`);
    console.log(`  记得在代码里 emit / on，否则 check 会把它算作幽灵事件`);
    console.log('[END]');
    return;
  }

  if (sub === 'module') {
    if (model.blocks.some((b) => b.type === 'module' && b.title.split('（')[0].trim() === name)) die(`模块已存在：${name}`);
    const group = flags.group ? String(flags.group) : 'D1';
    const sig = flags.signature ? String(flags.signature) : `create${name[0].toUpperCase() + name.slice(1)}(ctx) → { update }`;
    model.blocks.push({ type: 'module', title: `${name}（${group}）`, lines: ['', '`' + sig + '`', ''] });
    saveModel(root, model);
    console.log(`✓ 模块 ${name}（${group}）已加入，CONTRACTS.md 已重新生成`);
    console.log(`  记得建 src/${name}/index.js 并导出工厂，否则 check 会红`);
    console.log('[END]');
    return;
  }

  die(`未知子命令 ${sub}（可选 event / module）`, 2);
}

// —————————————————————————————————— resolve
// 只处理 JSON 层面的冲突：还原我方/对方两份，按稳定键合并。
function splitConflict(text) {
  const ours = [];
  const theirs = [];
  let mode = 0; // 0 外部 1 我方 2 对方
  for (const line of text.split('\n')) {
    if (line.startsWith('<<<<<<<')) { mode = 1; continue; }
    if (line.startsWith('=======')) { mode = 2; continue; }
    if (line.startsWith('>>>>>>>')) { mode = 0; continue; }
    if (mode === 0) { ours.push(line); theirs.push(line); }
    else if (mode === 1) ours.push(line);
    else theirs.push(line);
  }
  return { ours: ours.join('\n'), theirs: theirs.join('\n') };
}

function blockKey(b) {
  if (b.type === 'interface') return 'interface:' + b.name;
  if (b.type === 'module') return 'module:' + b.title;
  if (b.type === 'table') return 'table:' + b.kind;
  return 'raw:' + (b.lines || []).join('\n');
}

function rowKey(b, r) {
  return (b.kind || '') + ':' + (r.cells?.[0] || '');
}

function cmdResolve(file) {
  if (!file) { usage(); process.exit(2); }
  if (!fs.existsSync(file)) die(`找不到 ${file}`, 2);
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes('<<<<<<<')) die('没有冲突标记，无需合并', 1);

  const { ours, theirs } = splitConflict(text);
  let A, B;
  try { A = JSON.parse(ours); B = JSON.parse(theirs); }
  catch (e) { die(`冲突区解析失败，需要手工处理：${e.message}`, 1); }

  const auto = [];
  const conflicts = [];
  const usedTheirs = new Set();

  for (const a of A.blocks || []) {
    const k = blockKey(a);
    const b = (B.blocks || []).find((x) => blockKey(x) === k);
    if (!b) { auto.push(k); continue; }
    usedTheirs.add(k);
    if (a.type === 'table') {
      const merged = [...(a.rows || [])];
      for (const ra of merged) auto.push(rowKey(a, ra));
      for (const rb of b.rows || []) {
        const ra = merged.find((x) => rowKey(a, x) === rowKey(a, rb));
        if (!ra) { merged.push(rb); auto.push(rowKey(a, rb)); }
        else if (ra.raw !== rb.raw) conflicts.push(`${rowKey(a, rb)}（内容不同）`);
      }
      a.rows = merged;
    } else if (a.type === 'interface') {
      if (JSON.stringify(a) !== JSON.stringify(b)) conflicts.push(k);
      else auto.push(k);
    } else if (a.type === 'module') {
      if ((a.lines || []).join('\n') !== (b.lines || []).join('\n')) conflicts.push(k);
      else auto.push(k);
    } else auto.push(k);
  }
  for (const b of B.blocks || []) {
    const k = blockKey(b);
    if (!usedTheirs.has(k)) { A.blocks.push(b); auto.push(k); }
  }
  A.version = SCHEMA_VERSION;

  fs.copyFileSync(file, file + '.conflict.bak');
  fs.writeFileSync(file, JSON.stringify(A, null, 1) + '\n');
  console.log(`✓ 自动合并 ${auto.length} 项`);
  if (conflicts.length) {
    console.log(`✗ 需要人工处理 ${conflicts.length} 项：`);
    conflicts.forEach((c) => console.log(`    ${c}`));
    console.log('  保留了我方版本；改完再跑 luna gen');
    console.log('[END]');
    process.exit(1);
  }
  console.log('  下一步：luna gen 重新生成 CONTRACTS.md');
  console.log('[END]');
}

// —————————————————————————————————— set
// 修改现有条目：只动目标行，保持文件原有缩进，避免整份 JSON 重排。
function detectIndent(text) {
  const m = text.match(/\n( +)"/);
  return m ? m[1].length : 1;
}

function cmdSet(sub, name, flags, root) {
  if (sub !== 'event' || !name) { usage(); process.exit(2); }
  const cj = path.join(root, 'docs', 'contracts.json');
  if (!fs.existsSync(cj)) die('没有 docs/contracts.json', 2);
  const rawText = fs.readFileSync(cj, 'utf8');
  const model = JSON.parse(rawText);
  const tbl = (model.blocks || []).find((b) => b.type === 'table' && b.kind === 'events');
  if (!tbl) die('contracts.json 里没有事件表');
  const row = (tbl.rows || []).find((r) => (r.cells?.[0] || '').replace(/`/g, '').trim() === name);
  if (!row) die(`没有事件 ${name}（用 luna find ${name} 找）`);

  const before = row.raw;
  if (flags.status) {
    if (!STATUS_ENUM.has(String(flags.status))) die(`未知状态 ${flags.status}（ok / one-way / pending）`, 2);
    row.cells[3] = String(flags.status);
  }
  if (flags.payload) {
    const given = String(flags.payload);
    row.cells[1] = given.startsWith('`') ? given : '`' + given + '`';
  }
  if (flags.from || flags.to) {
    const flow = row.cells[2].split('→');
    const from = flags.from ? String(flags.from) : flow[0].trim();
    const to = flags.to ? String(flags.to) : (flow[1] || '').trim();
    row.cells[2] = `${from} → ${to}`;
  }
  const after = rowRaw(row.cells);
  if (after === before) die('没有可改的字段（用 --status / --payload / --from / --to）', 2);
  row.raw = after;

  const indent = detectIndent(rawText);
  fs.writeFileSync(cj, JSON.stringify(model, null, indent) + '\n');
  fs.writeFileSync(path.join(root, 'docs', 'CONTRACTS.md'), render(model));
  console.log(`✓ 事件 ${name} 已更新：${before.trim()} → ${row.raw.trim()}`);
  console.log('[END]');
}

// —————————————————————————————————— migrate
function cmdMigrate(file, flags) {
  if (!file) { usage(); process.exit(2); }
  if (!fs.existsSync(file)) die(`找不到 ${file}`, 2);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const v = raw.version;
  if (flags.interface || flags.schema) {
    if (typeof flags.interface !== 'string' || typeof flags.schema !== 'string') {
      die('用法 luna migrate docs/contracts.json --interface <接口> --schema <新 schema 文件>', 2);
    }
    const schema = JSON.parse(fs.readFileSync(flags.schema, 'utf8'));
    const next = migrateInterface(raw, flags.interface, schema);
    const result = validate(next);
    if (!result.ok) die(result.errors.join('\n'));
    const spec = next.blocks.find(b => b.type === 'interface' && b.name === flags.interface);
    const backup = file + '.' + spec.name + '.v' + (spec.version - 1) + '.bak';
    fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
    writeAtomic(fs.realpathSync(path.dirname(file)), path.basename(file), JSON.stringify(next, null, 2) + '\n');
    console.log('✓ ' + spec.name + ' 升至 v' + spec.version + '，原文件备份 ' + backup);
    console.log('更新角色引用 ' + [spec.producer, ...spec.consumers].join(', ') +
      '，运行 luna gen 后按原 rev 提交新版产物。');
    return;
  }
  if (v > SCHEMA_VERSION) die(`文件是 v${v}，本工具只支持到 v${SCHEMA_VERSION}；请升级 luna`, 1);
  if (v === SCHEMA_VERSION) { console.log(`✓ 已是最新（v${v}）`); console.log('[END]'); return; }
  let res;
  try { res = migrate(raw); }
  catch (e) { die(e.message, 1); }
  fs.copyFileSync(file, file + '.bak');
  fs.writeFileSync(file, JSON.stringify(res.model, null, 1) + '\n');
  res.steps.forEach((x) => console.log(`✓ ${x}`));
  console.log(`  原文件备份为 ${path.basename(file)}.bak`);
  console.log('[END]');
}

// —————————————————————————————————— commit
// 把"闸门"放进"提交"这个动作里，而不是 git 的回调里：
// 不依赖 shell、不依赖可执行位、不依赖用户记不记得装钩子。
function cmdCommit(args, root) {
  if (!fs.existsSync(path.join(root, '.git'))) die(`${root} 不是 git 仓库`, 2);
  const addAll = args.includes('--all');
  const rest = args.filter((x) => x !== '--all');
  if (addAll) {
    const a = spawnSync('git', ['add', '-A'], { cwd: root, stdio: 'inherit' });
    if (a.status !== 0) die('git add -A 失败');
  }
  const r = spawnSync(process.execPath, [path.join(STD, 'bin', 'luna.mjs'), 'check', root], { stdio: 'inherit' });
  if (r.status !== 0) {
    console.log('');
    console.log('✗ 闸门未过，已中止提交。修好后重试；确要跳过用 `git commit --no-verify`（后果自负）。');
    process.exit(1);
  }
  const g = spawnSync('git', ['commit', ...rest], { cwd: root, stdio: 'inherit', env: { ...process.env, LUNA_CHECKED: '1' } });
  if (g.error) die(`git commit 失败：${g.error.message}`);
  process.exit(g.status ?? 1);
}

// —————————————————————————————————— doctor
// 优先使用项目级任务板，设置 LUNA_ADAPTER=dsh 时额外探测宿主。
function detectTeam(root) {
  const dir = path.resolve(root, process.env.TEAM_DIR || '.team');
  if (fs.existsSync(path.join(dir, 'tasks.jsonl'))) return { kind: 'file', dir };
  if (process.env.LUNA_ADAPTER === 'dsh' && nativeTeam()) return { kind: 'native' };
  return { kind: 'none' };
}

// 项目级配置：建 .team/，登记 lead，把约定写进 AGENTS.md §10 自定义区
function setupTeam(root, who) {
  const dir = path.resolve(root, process.env.TEAM_DIR || '.team');
  if (!fs.existsSync(path.join(dir, 'tasks.jsonl'))) {
    teamMain(['init', '--by', who], { baseDir: root });
  } else {
    console.log(`✓ 任务板已存在：${path.relative(root, dir) || '.team'}/`);
  }

  const agents = path.join(root, 'AGENTS.md');
  const block = `
### 团队协作（luna team）

- 开工前：\`luna team list --ready\`，只接 ready 的任务
- 接活：\`luna team claim task-N --by <你的名字> --rev <当前 rev>\`
- 做完：\`luna team complete task-N --by <你的名字> --rev <当前 rev>\`
- 卡住：\`luna team release task-N --by <你的名字> --rev <当前 rev>\`，并在任务描述里写清卡点
- 不改别人的任务；要换人找 lead
`;
  if (fs.existsSync(agents)) {
    const text = fs.readFileSync(agents, 'utf8');
    if (text.includes('团队协作（luna team）')) {
      console.log('✓ AGENTS.md 已有团队协作约定，未重复写入');
    } else if (text.includes('BEGIN CUSTOM') && text.includes('END CUSTOM')) {
      fs.copyFileSync(agents, agents + '.bak');
      let replaced;
      if (/<!-- BEGIN CUSTOM -->\s*#空白\s*<!-- END CUSTOM -->/.test(text)) {
        // 自定义区还是默认占位，直接替换掉，别把「#空白」留在正文里
        replaced = text.replace(
          /<!-- BEGIN CUSTOM -->\s*#空白\s*<!-- END CUSTOM -->/,
          '<!-- BEGIN CUSTOM -->\n' + block.trim() + '\n<!-- END CUSTOM -->');
      } else {
        replaced = text.replace(/(<!-- END CUSTOM -->)/, block.trim() + '\n\n$1');
      }
      fs.writeFileSync(agents, replaced);
      console.log('✓ 已把团队协作约定写进 AGENTS.md §10 自定义区（原文件备份 .bak）');
    } else {
      // 没有标准标记的老项目：追加到文末，同样先备份
      fs.copyFileSync(agents, agents + '.bak');
      fs.writeFileSync(agents, text.replace(/\n*$/, '\n') + '\n' + block.trim().replace(/^###/, '##') + '\n');
      console.log('✓ 已把团队协作约定追加到 AGENTS.md 末尾（原文件备份 .bak）');
    }
  } else {
    console.log('! 没有 AGENTS.md；先 luna init，或手工写团队协作约定');
  }
}

function cmdDoctor(root) {
  const out = [];
  let bad = 0;

  const major = Number(process.versions.node.split('.')[0]);
  if (major >= 16) out.push(`✓ node ${process.versions.node}`);
  else { bad++; out.push(`✗ node ${process.versions.node} 过低（需 ≥16）→ 装 Node LTS：https://nodejs.org`); }

  const g = spawnSync('git', ['--version'], { encoding: 'utf8' });
  if (g.status === 0) out.push(`✓ ${g.stdout.trim()}`);
  else {
    bad++;
    out.push('✗ 未检测到 git → macOS: xcode-select --install 或 brew install git');
    out.push('                  Windows: https://git-scm.com/downloads');
    out.push('                  Linux: apt install git / dnf install git');
    out.push('  git 只用于版本控制与提交钩子；没有它能用 luna，但提交前闸门装不上。');
  }

  const isProject = fs.existsSync(path.join(root, 'docs', 'CONTRACTS.md'));
  const isStandard = fs.existsSync(path.join(root, 'tools', 'selfcheck.mjs'));
  if (isProject) out.push('✓ 项目模式（docs/CONTRACTS.md）');
  else if (isStandard) out.push('✓ 标准模式（tools/selfcheck.mjs）');
  else { bad++; out.push('✗ 既不是项目也不是标准目录 → 先 luna init'); }

  if (fs.existsSync(path.join(root, 'docs', 'contracts.json'))) out.push('✓ docs/contracts.json 存在');
  else if (isProject) out.push('! 没有 docs/contracts.json → luna import docs/CONTRACTS.md docs/contracts.json');

  if (process.platform === 'win32' && root.length > 180) {
    out.push(`! 当前路径 ${root.length} 字符，接近 Windows 260 上限`);
    out.push('  → 移到 C:\\dev\\ 下，或开启长路径：注册表 LongPathsEnabled=1 且 git config core.longpaths true');
  }

  if (fs.existsSync(path.join(root, '.git'))) {
    const hook = path.join(root, '.git', 'hooks', 'pre-commit');
    if (fs.existsSync(hook)) out.push('✓ pre-commit 已安装（luna commit 时会自动跳过，不重复跑）');
    else out.push('! 未安装 pre-commit（可选；luna commit 已经会先跑闸门，装钩子只防裸跑 git commit）');
  } else {
    out.push('! 不是 git 仓库 → git init（可选，但装了钩子才有提交前闸门）');
  }

  // ── 团队能力 ──────────────────────────────────────
  const teamStatus = detectTeam(root);
  if (teamStatus.kind === 'native') {
    out.push('✓ 团队能力：原生（DSH agent-team 已挂载）');
    out.push('  → 本会话在「模型与推理等级」菜单打开「使用智能体团队」；CLI 无法替你切换会话设置');
    if (!fs.existsSync(path.join(root, '.team'))) {
      out.push('! 没有 .team/：原生团队用会话日志存任务板，不再需要；跨环境协作时才建');
    }
  } else if (teamStatus.kind === 'file') {
    out.push(`✓ 团队能力：项目级任务板（${path.relative(root, teamStatus.dir) || '.team'}/）`);
  } else {
    out.push('! 团队能力：未启用');
    out.push('  → 自动配置项目级任务板：luna doctor --fix-team');
    out.push('  → 只想看命令：luna team init --by <你的名字>');
  }

  out.forEach((l) => console.log(l));
  const hard = out.filter((l) => l.startsWith('✗')).length;
  console.log(`[END] ${hard ? `${hard} 项阻塞，先补齐再让 agent 动手` : '环境可用'}`);
  process.exit(hard ? 1 : 0);
}

// —————————————————————————————————— adapters
// 单一来源：规则只写在 AGENTS.md。其余文件只是"入口"，每个工具认不同文件名。
const ADAPTERS = {
  'CLAUDE.md': '@AGENTS.md\n',
  '.cursor/rules/luna.mdc': `---
description: Luna 项目规则入口
alwaysApply: true
---

本仓库的唯一规则来源是根目录 \`AGENTS.md\`。开始任何工作前先完整读取它，并按其中的目录边界、完成定义、契约红线执行。本文件只是入口，不含规则。
`,
  '.github/copilot-instructions.md': `# 项目规则

本仓库的唯一规则来源是根目录 \`AGENTS.md\`。开始任何工作前先完整读取它，并按其中的目录边界、完成定义、契约红线执行。本文件只是入口，不含规则。
`,
  '.windsurfrules': `本仓库的唯一规则来源是根目录 AGENTS.md。开始任何工作前先完整读取它，并按其中的目录边界、完成定义、契约红线执行。本文件只是入口，不含规则。
`,
  '.clinerules': `本仓库的唯一规则来源是根目录 AGENTS.md。开始任何工作前先完整读取它，并按其中的目录边界、完成定义、契约红线执行。本文件只是入口，不含规则。
`,
};

function writeAdapters(root, force) {
  let n = 0, skipped = 0;
  for (const [rel, content] of Object.entries(ADAPTERS)) {
    const f = path.join(root, rel);
    if (fs.existsSync(f) && !force) { skipped++; continue; }
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
    n++;
  }
  return { n, skipped };
}

function cmdAdapters(root, force) {
  if (fs.existsSync(path.join(root, 'roles'))) {
    const { written, skipped } = writeRoleAdapters(fs.realpathSync(root), force);
    console.log('✓ Claude Code / DeepSeek 角色入口，写入 ' + written.length + ' 个，跳过 ' + skipped.length + ' 个');
    return;
  }
  if (!fs.existsSync(path.join(root, 'AGENTS.md'))) die(`${root} 下没有 AGENTS.md；先 luna init 或手放一份`, 2);
  const { n, skipped } = writeAdapters(root, force);
  console.log(`✓ 写入 ${n} 个适配文件，跳过 ${skipped} 个已存在的（加 --force 覆盖）`);
  console.log('[END]');
}

// —————————————————————————————————— init
const MIN_CONTRACTS = (name) => `# CONTRACTS · ${name}

> 接口契约。事件表与模块表是主体；改契约先改 \`docs/contracts.json\` 再跑 \`luna gen\`，不要手改本文件。

## 3. 事件表

| 事件 | 载荷 | 发送方 → 消费方 | 状态 |
| --- | --- | --- | --- |

## 4. 模块表

> 还没有模块。新增模块时在这里加一节：\`### <name>（D1）\` + 一行工厂签名。
`;

const MIN_STATE = `# STATE

> 更新者：C0。更新时机：每次集成后。分支只读。

| 模块 | 状态 | 负责 | 最近验收 | 说明 |
| --- | --- | --- | --- | --- |
`;

const MIN_TUNING = `# TUNING

> 数值权威表。代码只读 \`tune.js\` / \`specs.js\`，两边同步。
`;

function cmdInit(dir, opts) {
  const target = path.resolve(dir || '.');
  const name = path.basename(target) || 'project';
  fs.mkdirSync(target, { recursive: true });

  const agents = path.join(target, 'AGENTS.md');
  const base = fs.readFileSync(path.join(STD, 'AGENTS.md'), 'utf8');

  // 已有 AGENTS.md / CLAUDE.md 时，把原文并进 §10 的自定义区，不丢用户规则。
  const parts = [];
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    const f = path.join(target, name);
    if (!fs.existsSync(f)) continue;
    if (!opts.force) parts.push(fs.readFileSync(f, 'utf8').trim());
    fs.copyFileSync(f, f + '.bak');
  }
  const CUSTOM_RE = /<!-- BEGIN CUSTOM -->[\s\S]*?<!-- END CUSTOM -->/;
  const merged = parts.filter(Boolean).length && !opts.force
    ? base.replace(CUSTOM_RE, `<!-- BEGIN CUSTOM -->\n${parts.filter(Boolean).join('\n\n')}\n<!-- END CUSTOM -->`)
    : base;
  fs.writeFileSync(agents, merged);

  const docs = path.join(target, 'docs');
  fs.mkdirSync(docs, { recursive: true });

  // 已存在的文档不覆盖（除非 --force）；覆盖前先备份。
  const kept = [];
  function put(file, content) {
    if (fs.existsSync(file)) {
      if (!opts.force) { kept.push(posix(path.relative(target, file))); return; }
      fs.copyFileSync(file, file + '.bak');
    }
    fs.writeFileSync(file, content);
  }
  const cm = path.join(docs, 'CONTRACTS.md');
  put(cm, MIN_CONTRACTS(name));
  put(path.join(docs, 'STATE.md'), MIN_STATE);
  put(path.join(docs, 'TUNING.md'), MIN_TUNING);

  // json 缺失时从现有 md 反推，保证从第一天起两者一致
  const cj = path.join(docs, 'contracts.json');
  if (!fs.existsSync(cj) || opts.force) {
    const depsFile = path.join(target, '.audit-deps.json');
  if (!fs.existsSync(depsFile) || opts.force) {
    fs.writeFileSync(depsFile, JSON.stringify({
      groups: {
        D1: ['render', 'mats'],
        D2: ['geo', 'world', 'props', 'level'],
        D3: ['weapon', 'enemies', 'fx'],
        D4: ['physics', 'player', 'combat', 'input'],
        D5: ['audio', 'hud', 'game'],
      },
      entry: ['core', 'showcase'],
    }, null, 2) + '\n');
  }

  const model = parse(fs.readFileSync(cm, 'utf8'));
    fs.writeFileSync(cj, JSON.stringify(model, null, 1) + '\n');
  } else {
    kept.push(posix(path.relative(target, cj)));
  }

  console.log(`✓ 已初始化 ${target}`);
  if (kept.length) console.log(`  保留已有文件（未覆盖）：${kept.join(', ')}`);
  if (parts.length) console.log(`  已将已有的 ${parts.length} 份规则并入 §10 自定义区（原文件备份为 .bak）`);
  console.log('  AGENTS.md            ← 改三处：工程路径 / 分支目录 / 命令入口');
  console.log('  docs/contracts.json  ← 契约唯一来源');
  console.log('  docs/CONTRACTS.md    ← 由它生成，不手改');
  console.log('  docs/STATE.md        ← 模块状态表');
  console.log('  docs/TUNING.md       ← 数值权威表');

  if (!opts.bare) {
    const { n } = writeAdapters(target, true);
    console.log(`  ${n} 个 agent 入口文件（CLAUDE.md / .cursor / copilot / windsurf / cline）`);
  }

  if (opts.git) {
    const probe = spawnSync('git', ['--version']);
    if (probe.status !== 0) {
      console.log('! 未检测到 git，跳过仓库初始化与钩子（装好 git 后再跑 luna hook）');
    } else {
      const g = spawnSync('git', ['init', '-q'], { cwd: target });
      if (g.status !== 0) console.log('! git init 失败，跳过钩子');
      else { cmdHook(target); console.log('  .git/hooks/pre-commit ← 提交前跑 luna check'); }
    }
  }
  console.log('[END] 下一步：填 AGENTS.md 三处 → git init → 建 src/ 与第一个模块');
}

// —————————————————————————————————— hook
function cmdHook(root) {
  const gitDir = path.join(root, '.git');
  if (!fs.existsSync(gitDir)) die(`${root} 不是 git 仓库（找不到 .git）`, 2);
  const hooks = path.join(gitDir, 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  const f = path.join(hooks, 'pre-commit');
  if (fs.existsSync(f)) {
    const bak = f + '.pre-luna';
    if (!fs.existsSync(bak)) fs.copyFileSync(f, bak);
    console.log(`! 已有 pre-commit，已备份到 .git/hooks/pre-commit.pre-luna`);
  }
  const script = `#!/bin/sh\n# 由 luna hook 安装：提交前跑闸门，红了不许提交\n# luna commit 自己已经跑过，避免重复：看到 LUNA_CHECKED 就跳过\n[ -n "$LUNA_CHECKED" ] && exit 0\nROOT=$(git rev-parse --show-toplevel)\nexec node "${path.join(STD, 'bin', 'luna.mjs')}" check "$ROOT"\n`;
  fs.writeFileSync(f, script);
  fs.chmodSync(f, 0o755);
  console.log(`✓ 已安装 .git/hooks/pre-commit → luna check`);
  console.log('[END]');
}

// —————————————————————————————————— log
function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function logFiles(root) {
  const dir = path.join(root, 'docs', 'log');
  if (!fs.existsSync(dir)) return { dir, files: [] };
  return { dir, files: fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}\.md$/.test(f)).sort() };
}

function nextId(root) {
  let max = 0;
  const { dir, files } = logFiles(root);
  const all = [...files.map((f) => path.join(dir, f))];
  const idx = path.join(root, 'docs', 'LOG.md');
  if (fs.existsSync(idx)) all.push(idx);
  for (const f of all) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/#L(\d{4,})/g)) max = Math.max(max, Number(m[1]));
  }
  return 'L' + String(max + 1).padStart(4, '0');
}

function cmdLogAdd(title, root, flags = {}) {
  if (!title) die('缺少标题：luna log add "一句话决策"', 2);
  const date = today();
  const id = nextId(root);
  const month = date.slice(0, 7);
  const { dir } = logFiles(root);
  fs.mkdirSync(dir, { recursive: true });
  const shard = path.join(dir, `${month}.md`);
  const entry = `## #${id} · ${date} · ${title}

- 决策：${flags.decision || '<待填>'}
- 否决：${flags.rejected || '<待填>'}
- 影响：${flags.impact || '<待填>'}
- commit：${flags.commit || '<待填>'}

`;
  const beforeLines = fs.existsSync(shard) ? fs.readFileSync(shard, 'utf8').split('\n').length - 1 : 0;
  fs.appendFileSync(shard, entry);

  const idx = path.join(root, 'docs', 'LOG.md');
  const header = '| 编号 | 日期 | 一句话 | 位置 | commit |\n| --- | --- | --- | --- | --- |\n';
  if (!fs.existsSync(idx)) fs.writeFileSync(idx, `# LOG · 决策索引\n\n${header}`);
  const text = fs.readFileSync(idx, 'utf8');
  if (text.includes('| 编号 | 日期 |')) {
    fs.appendFileSync(idx, `| #${id} | ${date} | ${title} | log/${month}.md:${beforeLines + 1} | <commit> |\n`);
    console.log(`✓ #${id} 已写入 docs/log/${month}.md，索引已更新`);
  } else {
    console.log(`✓ #${id} 已写入 docs/log/${month}.md（LOG.md 不是索引格式，未自动追加）`);
  }
  console.log('[END]');
}

function cmdLogFind(kw, root) {
  if (!kw) die('缺少关键词', 2);
  const { dir, files } = logFiles(root);
  const targets = files.map((f) => path.join(dir, f));
  const idx = path.join(root, 'docs', 'LOG.md');
  if (fs.existsSync(idx)) targets.unshift(idx);
  const hits = [];
  for (const f of targets) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(kw)) {
        hits.push(`${posix(path.relative(root, f))}:${i + 1}  ${lines[i].trim().slice(0, 80)}`);
        if (hits.length >= 10) break;
      }
    }
    if (hits.length >= 10) break;
  }
  if (!hits.length) { console.log(`无命中：${kw}`); console.log('[END]'); process.exit(1); }
  hits.forEach((h) => console.log(h));
  console.log(`[END] ${hits.length} 条`);
}

// —————————————————————————————————— import / gen
function cmdImport(inFile, outFile) {
  if (!inFile) { usage(); process.exit(2); }
  const md = fs.readFileSync(inFile, 'utf8');
  const model = parse(md);
  const json = JSON.stringify(model, null, 1);
  if (outFile) { fs.writeFileSync(outFile, json + '\n'); console.log(`✓ ${outFile}`); }
  else process.stdout.write(json + '\n');
}

function cmdGen(inFile, outFile) {
  if (!inFile) { usage(); process.exit(2); }
  const model = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const v = validate(model);
  if (!v.ok) {
    v.errors.forEach((e) => console.error(`✗ ${e}`));
    die(`${inFile} 结构不合法，未生成`);
  }
  const md = render(model);
  if (outFile) { fs.writeFileSync(outFile, md); console.log(`✓ ${outFile}`); }
  else process.stdout.write(md);
}

// —————————————————————————————————— dispatch
const [cmd, ...rest] = process.argv.slice(2);
try {
  if (cmd === 'mcp') {
    const { serve } = await import('../src/core/server.mjs');
    await serve(rest);
  } else if (cmd === 'wiki') {
    const { wikiCommand } = await import('../src/core/wiki-cli.mjs');
    wikiCommand(rest);
  } else {
    const handled = ['plan', 'run', 'solo', 'submit', 'inbox'].includes(cmd) && orchestrationCommand(cmd, rest);
    if (!handled) main();
  }
} catch (e) {
  console.error('✗ ' + e.message);
  process.exitCode = 1;
}

function main() {
  if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help') { usage(); process.exit(0); }

  // 位置参数里最后一个如果是已存在目录，就当作根目录。
  // 但紧跟在 --选项 之后的目录是选项的值（例如 --scopes src/input/），不能吞成根目录。
  function takeRoot(args) {
    const last = args[args.length - 1];
    if (!(last && fs.existsSync(last) && fs.statSync(last).isDirectory())) return ROOT;
    if (args.length > 1 && args[args.length - 2].startsWith('--')) return ROOT;
    return path.resolve(args.pop());
  }

  if (cmd === 'plan') { const [name, root = ROOT] = rest; cmdPlan(name, path.resolve(root)); return; }
  if (cmd === 'check' || cmd === 'release-check') {
    const release=cmd==='release-check';
    let role, root, pin;
    for (let i = 0; i < rest.length; i++) {
      const x = rest[i];
      if (x === '--json') continue;
      if (release && x==='--baseline' && pin===undefined) {
        pin=rest[++i] || '';
      } else if (!release && (x === '--role' || x.startsWith('--role='))) {
        role = x === '--role' ? rest[++i] : x.slice(7);
        if (!role || role.startsWith('--')) die('需要 --role <角色>', 2);
      } else if (!root && !x.startsWith('--')) root = x;
      else die('未知参数 ' + x, 2);
    }
    if (release) {
      pin ??= process.env.LUNA_RELEASE_BASELINE;
      if (!/^[1-9]\d*:[0-9a-f]{64}$/.test(pin||'')) die('请由目标分支或 CI 提供 --baseline 版本:摘要 或 LUNA_RELEASE_BASELINE',2);
    }
    return cmdCheck(root || ROOT, rest.includes('--json'), role, pin);
  }

  if (cmd === 'init') {
    const a = rest.filter((x) => !x.startsWith('--'));
    const opts = { git: rest.includes('--git'), force: rest.includes('--force'), bare: rest.includes('--bare') };
    cmdInit(a[0], opts);
    process.exit(0);
  }

  if (cmd === 'set') {
    const a = rest.slice();
    const root = takeRoot(a);
    const sub = a[0];
    const name = a[1];
    const flags = parseFlags(a.slice(2));
    cmdSet(sub, name, flags, root);
    process.exit(0);
  }

  if (cmd === 'add') {
    const a = rest.slice();
    const root = takeRoot(a);
    const sub = a[0];
    const name = a[1];
    const flags = parseFlags(a.slice(2));
    cmdAdd(sub, name, flags, root);
    process.exit(0);
  }

  if (cmd === 'resolve') {
    cmdResolve(rest.find((x) => !x.startsWith('--')));
    process.exit(0);
  }

  if (cmd === 'migrate') {
    cmdMigrate(rest[0], parseFlags(rest.slice(1)));
    process.exit(0);
  }

  if (cmd === 'commit') {
    const a = rest.slice();
    cmdCommit(a, ROOT);
    process.exit(0);
  }

  if (cmd === 'team') {
    const a = rest.slice();
    const root = takeRoot(a);
    teamMain(a, { baseDir: root });
    process.exit(0);
  }

  if (cmd === 'doctor') {
    const a = rest.filter((x) => !x.startsWith('--'));
    const root = a.length ? path.resolve(a[0]) : ROOT;
    if (rest.includes('--fix-team')) {
      const who = (rest.find((x) => x.startsWith('--by=')) || '').split('=')[1] || process.env.USER || 'lead';
      setupTeam(root, who);
      console.log('');
    }
    cmdDoctor(root);
    process.exit(0);
  }

  if (cmd === 'adapters') {
    const a = rest.filter((x) => !x.startsWith('--'));
    cmdAdapters(a.length ? path.resolve(a[0]) : ROOT, rest.includes('--force'));
    process.exit(0);
  }

  if (cmd === 'hook') { const a = rest.slice(); const root = takeRoot(a); cmdHook(root); process.exit(0); }

  if (cmd === 'log') {
    const sub = rest[0];
    const a = rest.slice(1);
    const root = takeRoot(a);
    if (sub === 'add') { cmdLogAdd(a[0], root, parseFlags(a.slice(1))); process.exit(0); }
    if (sub === 'find') { cmdLogFind(a[0], root); process.exit(0); }
    usage(); process.exit(2);
  }

  if (cmd === 'import' || cmd === 'gen') {
    const [a1, a2] = rest;
    cmd === 'import' ? cmdImport(a1, a2) : cmdGen(a1, a2);
    process.exit(0);
  }

  const flags = rest.filter((a) => a.startsWith('--'));
  const positional = rest.filter((a) => !a.startsWith('--'));
  const last = positional[positional.length - 1];
  const rootArg = last && fs.existsSync(last) && fs.statSync(last).isDirectory()
    ? path.resolve(positional.pop()) : ROOT;

  if (cmd === 'status') { if (rest.includes('--check')) statusCheck(rootArg); else cmdStatus(rootArg); }
  else if (cmd === 'rules') cmdRules(rootArg);
  else if (cmd === 'find') {
    const flags = rest.filter((x) => x.startsWith('--'));
    const maxArg = flags.find((x) => x.startsWith('--max='));
    cmdFind(rest.find((x) => !x.startsWith('--')), rootArg, {
      all: flags.includes('--all'),
      max: maxArg ? Number(maxArg.split('=')[1]) || 15 : 15,
    });
  }
  else if (cmd === 'get') {
    const sel = rest[0] || '';
    const m = sel.match(/^(event|module):(.+)$/);
    if (!m) { usage(); process.exit(2); }
    m[1] === 'event' ? cmdGetEvent(m[2], rootArg) : cmdGetModule(m[2], rootArg);
  } else { usage(); process.exit(2); }
}
