import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { designPages, getPages, lint, search } from '../src/wiki/query.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF = path.join(ROOT, 'design/reference');
const SAMPLES = path.join(ROOT, 'examples/reference');
const TOPICS = ['html-runtime', 'verification', 'simulation', 'genres', 'troubleshooting', 'visual-craft'];
const SLICES = ['when', 'inputs', 'steps', 'example', 'failures', 'acceptance', 'sources'];
const DOMAINS = ['gameplay', 'balance', 'economy', 'combat', 'level', 'psychology'];

function walk(dir, suffix, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, suffix, out);
    else if (e.name.endsWith(suffix)) out.push(p);
  }
  return out;
}

const pages = walk(REF, '.md');
const samples = walk(SAMPLES, '.mjs');
assert.ok(pages.length >= 42 && pages.length <= 48, `参考页应为 42–48 篇，实际 ${pages.length}`);
assert.ok(samples.length >= 18 && samples.length <= 24, `样例应为 18–24 个，实际 ${samples.length}`);

const seenIds = new Set();
for (const file of pages) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const parts = rel.split('/');
  assert.equal(parts.length, 4, `参考页路径应为 design/reference/<主题>/<页面>.md：${rel}`);
  assert.ok(TOPICS.includes(parts[2]), `未知主题 ${parts[2]}：${rel}`);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text.split('\n')[0], /^# \S/, `参考页应以一级标题开头：${rel}`);
  for (const label of ['主题', '领域', '关键词']) {
    assert.match(text, new RegExp(`^\\*\\*${label}\\*\\*[ \\u3000]+\\S`, 'm'), `${rel} 缺少 ${label} 元数据行`);
  }
  const topic = /\*\*主题\*\*[ \u3000]+([^\n]+)/.exec(text)[1].trim();
  assert.equal(topic, parts[2], `${rel} 的主题元数据与路径不一致`);
  const domains = /\*\*领域\*\*[ \u3000]+([^\n]+)/.exec(text)[1].trim().split(/\s+/);
  assert.ok(domains.length && domains.every(d => DOMAINS.includes(d)), `${rel} 的领域应为 ${DOMAINS.join('/')}`);
  const keywords = /\*\*关键词\*\*[ \u3000]+([^\n]+)/.exec(text)[1].trim().split(/\s+/).filter(Boolean);
  assert.ok(keywords.length >= 6, `${rel} 的关键词至少 6 个`);

  const marks = [...text.matchAll(/^[ \t]*<!--[ \t]*slice:[ \t]*([\w-]+)[ \t]*-->[ \t]*$/gm)];
  assert.deepEqual(marks.map(m => m[1]), SLICES, `${rel} 的切片锚点必须依次为 ${SLICES.join(', ')}`);
  marks.forEach((mark, i) => {
    const body = text.slice(mark.index + mark[0].length, marks[i + 1]?.index).trim();
    const lines = body.split('\n').map(l => l.trim()).filter(Boolean);
    const first = lines.find(l => !l.startsWith('#'));
    const summary = /^\*\*速查\*\*[ \u3000]+(.+)$/.exec(first || '')?.[1]?.trim();
    assert.ok(summary, `${rel}#${mark[1]} 的标题后应紧跟 **速查**　…`);
    assert.ok([...summary].length <= 120, `${rel}#${mark[1]} 的速查句过长`);
    assert.ok(body.replace(/\s+/g, '').length >= 100, `${rel}#${mark[1]} 内容过短`);
    if (mark[1] === 'example') {
      assert.ok(/```/.test(body) || /examples\/reference\/[\w./-]+\.mjs/.test(body), `${rel} 的 example 需要代码块或可运行样例路径`);
    }
    if (mark[1] === 'acceptance') {
      assert.ok(/`[^`]*(?:node|npm|npx|luna|assert|make |bash)[^`]*`|```/.test(body), `${rel} 的 acceptance 需要可执行命令`);
      assert.ok(/退出码|exit\s*(?:0|code)|断言|assert|通过|阈值|false|true/i.test(body), `${rel} 的 acceptance 需要可判定断言`);
    }
    if (mark[1] === 'sources') {
      assert.ok(/\]\(https?:\/\//.test(body) || /design\/[\w./-]+#[\w-]+/.test(body), `${rel} 的 sources 需要外部链接或内部切片引用`);
    }
  });

  // 页面里提到的样例与相对链接必须存在。
  for (const m of text.matchAll(/examples\/reference\/[\w./-]+\.mjs/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, m[0])), `${rel} 引用了不存在的样例：${m[0]}`);
  }
  for (const m of text.matchAll(/\]\(([^)]+)\)/g)) {
    const link = m[1];
    if (/^[a-z]+:/i.test(link) || link.startsWith('#') || link.startsWith('design/')) continue;
    assert.ok(fs.existsSync(path.resolve(path.dirname(file), link.split('#')[0])), `${rel} 的相对链接不存在：${link}`);
  }
  const prefix = `design/reference/${parts[2]}/${path.basename(file, '.md')}`;
  assert.ok(!seenIds.has(prefix), `参考页 id 重复：${prefix}`);
  seenIds.add(prefix);
}

// 样例必须真实可运行（Node 内置模块，零依赖）。
for (const file of samples) {
  const r = spawnSync(process.execPath, [file], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, `样例失败：${path.relative(ROOT, file)}\n${r.stdout}${r.stderr}`);
}

// 知识层：全部参考切片进入检索，id/版本可读，原有 192 个切片不变。
const kb = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'luna-ref-')), '不存在的库');
const all = designPages();
const base = all.filter(p => !p.id.startsWith('design/reference/'));
assert.equal(base.length, 192, '原有 192 个设计切片必须保持不变');
const refSlices = all.filter(p => p.id.startsWith('design/reference/'));
assert.equal(refSlices.length, pages.length * SLICES.length, '每篇参考页应有 7 个可检索切片');
assert.equal(search(kb, { tag: 'reference', limit: 50 }).total, refSlices.length, '参考切片应可按 reference 标签检索');
for (const file of pages) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const prefix = rel.replace(/\.md$/, '').replace(/^design\//, 'design/');
  const pageId = prefix + '#when';
  assert.ok(getPages(kb, [pageId])[0].body.length > 0, `${pageId} 应可按 id 读取`);
  const title = fs.readFileSync(file, 'utf8').split('\n')[0].replace(/^#\s+/, '').trim();
  const found = search(kb, { query: title, limit: 10 });
  assert.ok(found.items.some(i => i.id.startsWith(prefix + '#')), `${rel} 应能被标题检索到（前 10 条）`);
}
const report = lint(kb);
assert.equal(report.pass, true, `内置知识 lint 失败：\n${report.errors.join('\n')}`);

// 20+ 个真实设计问题：前三条至少一半命中对应参考页。
const questions = [
  ['单文件 构建 内联', 'html-runtime/single-file-build'],
  ['主循环 固定步长 累加器', 'html-runtime/fixed-step-loop'],
  ['键盘 鼠标 输入 失焦', 'html-runtime/keyboard-mouse-input'],
  ['指针锁 失锁 暂停', 'html-runtime/pointer-lock-pause'],
  ['暂停 状态机', 'html-runtime/pause-state-machine'],
  ['存档 读档 校验', 'html-runtime/save-and-load'],
  ['WebAudio 音效 AudioContext', 'html-runtime/webaudio-sfx'],
  ['响应式 画布 devicePixelRatio', 'html-runtime/responsive-canvas'],
  ['确定性 随机 种子', 'html-runtime/deterministic-random'],
  ['资源加载 __ready 就绪', 'html-runtime/asset-loading'],
  ['探针 counterexample 反例', 'verification/probe-contract'],
  ['ready __errors __stats', 'verification/ready-errors-stats'],
  ['无头浏览器 Playwright', 'verification/headless-browser'],
  ['截图 摘要 SHA-256', 'verification/screenshot-evidence'],
  ['帧时间 p99 worstFrame', 'verification/frame-time-budget'],
  ['探针 反模式 假阳性', 'verification/probe-anti-patterns'],
  ['TTK 击杀时间 换弹', 'simulation/ttk'],
  ['经济 首次购买 可达', 'simulation/economy-affordability'],
  ['起手 概率 超几何', 'simulation/draw-probability'],
  ['覆盖 窗口 命中', 'simulation/coverage-window'],
  ['成长 曲线 跨档', 'simulation/growth-curve'],
  ['路径 最短路 预算', 'simulation/route-budget'],
  ['RPG 原型', 'genres/rpg'],
  ['Roguelike 种子', 'genres/roguelike'],
  ['SLG 首矿', 'genres/slg'],
  ['模拟经营 订单', 'genres/management'],
  ['卡牌 起手', 'genres/cards'],
  ['塔防 路线 覆盖', 'genres/tower-defense'],
  ['三消 棋盘', 'genres/match3'],
  ['探针 失败 定位', 'troubleshooting/failing-probe'],
  ['版本 过期 重取', 'troubleshooting/stale-revision'],
  ['任务板 重建 锁', 'troubleshooting/lock-and-log-recovery'],
  ['写入范围 越界', 'troubleshooting/scope-and-ownership'],
  ['跨平台 路径 换行', 'troubleshooting/cross-platform-paths'],
];
assert.equal(questions.length, 34);
let hitTop3 = 0;
const misses = [];
for (const [query, expected] of questions) {
  const prefix = `design/reference/${expected}`;
  const res = search(kb, { query, kind: 'design', limit: 3 });
  if (res.items.some(i => i.id.startsWith(prefix + '#'))) hitTop3++;
  else misses.push(`${query} → ${res.items.map(i => i.id).join(', ')}`);
}
assert.ok(hitTop3 >= Math.ceil(questions.length / 2), `前三条命中参考页应超过一半，实际 ${hitTop3}/${questions.length}\n${misses.join('\n')}`);

// 视觉、反馈、UI 与完成度：20 条真实问题，前三条至少命中一半。
const visualQuestions = [
  ['三行美术基调 调色板 对比度', 'visual-craft/art-bible-palette'],
  ['调色板 token 对比度 4.5:1', 'visual-craft/art-bible-palette'],
  ['占位素材 程序化 合成音', 'visual-craft/placeholder-art-audio'],
  ['程序化 合成音 blip', 'visual-craft/placeholder-art-audio'],
  ['100ms 反馈 可见 可听', 'visual-craft/game-feel-feedback'],
  ['顿帧 震屏 数值缓动', 'visual-craft/game-feel-feedback'],
  ['UI 视觉系统 字号 间距 状态', 'visual-craft/ui-visual-system'],
  ['字号 间距 层级 过渡 100 250', 'visual-craft/ui-visual-system'],
  ['UI 状态 测试 深色 浅色', 'visual-craft/ui-state-testing'],
  ['状态 截图 重置 过渡', 'visual-craft/ui-state-testing'],
  ['外壳 状态机 Title Paused Settings Ended', 'visual-craft/shell-and-flow'],
  ['重开 清理 计数 状态', 'visual-craft/shell-and-flow'],
  ['镜头 跟随 边界 阻尼 死区', 'visual-craft/camera-and-motion'],
  ['震屏 上限 idle 落地 动作', 'visual-craft/camera-and-motion'],
  ['视觉评分卡 六轴 1-5', 'visual-craft/visual-scorecard'],
  ['首次截图 草稿 底线 3', 'visual-craft/visual-scorecard'],
  ['可玩循环 端到端 重开', 'verification/playable-loop-proof'],
  ['试玩埋点 事件 配对 注册表', 'verification/playtest-instrumentation'],
  ['事件注册表 稳定 id 个人信息', 'verification/playtest-instrumentation'],
  ['视觉评分 六轴 构建产物', 'visual-craft/visual-scorecard'],
];
assert.equal(visualQuestions.length, 20);
let visualHits = 0;
const visualMisses = [];
for (const [query, expected] of visualQuestions) {
  const prefix = `design/reference/${expected}#`;
  const res = search(kb, { query, kind: 'design', limit: 3 });
  if (res.items.some(i => i.id.startsWith(prefix))) visualHits++;
  else visualMisses.push(`${query} → ${res.items.map(i => i.id).join(', ')}`);
}
assert.ok(visualHits >= Math.ceil(visualQuestions.length / 2), `视觉/反馈/UI/完成度问题前三条至少命中一半，实际 ${visualHits}/${visualQuestions.length}\n${visualMisses.join('\n')}`);

// 证据纪律必须进入验证类参考页与模板，而不是只写在某一篇正文里。
for (const rel of [
  'design/reference/verification/playable-loop-proof.md',
  'design/reference/verification/playtest-instrumentation.md',
  'design/reference/verification/screenshot-evidence.md',
  'design/reference/verification/frame-time-budget.md',
]) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert.match(text, /未验证|跳过/, `${rel} 必须列出未验证/跳过项`);
  assert.match(text, /晚于|最新源码|当前构建摘要|当前源码/, `${rel} 必须说明证据新鲜度`);
}
const template = fs.readFileSync(path.join(ROOT, 'templates/reference-page.template.md'), 'utf8');
assert.match(template, /\*\*未验证\/跳过\*\*/, '参考页模板必须留出未验证/跳过项');
assert.match(template, /晚于.*源码/, '参考页模板必须要求证据晚于最新源码');

console.log(`✓ 参考层 ${pages.length} 篇 × ${SLICES.length} 切片，${samples.length} 个样例可运行；${hitTop3}/${questions.length} 个设计问题与 ${visualHits}/${visualQuestions.length} 个视觉/完成度问题前三条命中`);
