// 调色板与 WCAG 对比度自检。只用 Node 内置模块，零依赖。
// 在仓库根运行：node examples/reference/visual-craft/contrast-palette.mjs
import assert from 'node:assert/strict';

// WCAG 2.x 对正文与大字的相对亮度对比阈值（大字指约 24px 常规或 18.66px 粗体及以上）。
export const THRESHOLDS = Object.freeze({ body: 4.5, large: 3 });

export function parseHex(hex) {
  assert.match(hex, /^#[0-9a-fA-F]{6}$/, `颜色必须是六位十六进制：${hex}`);
  return [0, 2, 4].map((offset) => parseInt(hex.slice(1 + offset, 3 + offset), 16) / 255);
}

function toLinear(channel) {
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex) {
  const [r, g, b] = parseHex(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground, background) {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsContrast(foreground, background, kind = 'body') {
  assert.ok(Object.hasOwn(THRESHOLDS, kind), `未知文字档位：${kind}`);
  return contrastRatio(foreground, background) >= THRESHOLDS[kind];
}

// 一份按角色命名、可整篇复用的调色板。页面 CSS 只引用这些 token，不散落原始色值。
export const PALETTE = Object.freeze({
  bgDeep: '#0B1020',
  bgPanel: '#151D31',
  bgRaised: '#1F2A44',
  textPrimary: '#F4F7FB',
  textSecondary: '#C3CEE0',
  textMuted: '#91A1BA',
  accent: '#FFD34D',
  accentInk: '#1A1400',
  danger: '#FF6B6B',
  success: '#5FE3A1',
});

// 每个前景角色说明它会被放在哪些表面上；检查覆盖真实用法，而不是任意两两排列。
export const TEXT_USAGE = Object.freeze([
  { fg: 'textPrimary', bg: 'bgDeep', kind: 'body', usage: '页面标题与正文' },
  { fg: 'textPrimary', bg: 'bgPanel', kind: 'body', usage: '面板正文' },
  { fg: 'textSecondary', bg: 'bgPanel', kind: 'body', usage: '次级说明' },
  { fg: 'textMuted', bg: 'bgPanel', kind: 'body', usage: '禁用与补充文字' },
  { fg: 'textPrimary', bg: 'bgRaised', kind: 'body', usage: '浮起卡片上的文字' },
  { fg: 'danger', bg: 'bgPanel', kind: 'body', usage: '错误提示' },
  { fg: 'success', bg: 'bgPanel', kind: 'body', usage: '成功提示' },
  { fg: 'accent', bg: 'bgDeep', kind: 'large', usage: '大号强调文字' },
  { fg: 'accentInk', bg: 'accent', kind: 'body', usage: '强调色按钮上的标签' },
]);

export const SHAPE_LANGUAGE = Object.freeze({
  cornerRadii: Object.freeze([4, 8, 12]),
  strokeWidths: Object.freeze([1, 2]),
  iconGrid: Object.freeze([16, 24, 32, 48]),
});

export const ICONS = Object.freeze([
  { id: 'xp', geometry: 'four-point star', grid: 24, color: 'accent', filled: true },
  { id: 'health', geometry: 'rounded cross', grid: 24, color: 'danger', filled: true },
  { id: 'signal', geometry: 'three arcs and a dot', grid: 24, color: 'success', filled: true },
]);

// 默认外观清单：拒绝默认字体、默认灰与没有状态的控件。返回逐项可判定结果。
export function appearanceReport(css) {
  const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
  const used = new Set([...css.matchAll(/var\((--[\w-]+)\)/g)].map((match) => match[1]));
  const missingTokens = [...used].filter((name) => !defined.has(name));
  const stateSelectors = [':hover', ':focus-visible', ':active', '[disabled]'];
  return [
    {
      id: 'stock-font',
      pass: !/\b(?:Arial|Helvetica|Times New Roman|system-ui)\b/i.test(css),
      detail: '字体栈不能回退到未选择的默认字体',
    },
    {
      id: 'default-gray',
      pass: !/#808080\b|\bgr[ae]y\b|rgba?\(\s*128\s*,\s*128\s*,\s*128\s*\)/i.test(css),
      detail: '默认中灰不能出现在任何受控界面里',
    },
    {
      id: 'token-coverage',
      pass: missingTokens.length === 0 && used.size >= 3,
      detail: missingTokens.length ? `未定义的 token：${missingTokens.join(', ')}` : '组件只引用已定义 token',
    },
    {
      id: 'shape-language',
      pass: [...css.matchAll(/--radius-[\w-]+\s*:\s*(\d+)px/g)].every((match) =>
        SHAPE_LANGUAGE.cornerRadii.includes(Number(match[1]))),
      detail: '圆角 token 属于同一套形状语言',
    },
    {
      id: 'control-states',
      pass: stateSelectors.every((state) => css.includes(`.button${state}`)),
      detail: '每个交互控件都要有悬停、焦点、按下与禁用状态',
    },
    {
      id: 'control-hit-area',
      pass: /\.button\s*\{[^}]*min-height\s*:\s*44px/s.test(css) && /\.button\s*\{[^}]*min-width\s*:\s*44px/s.test(css),
      detail: '按钮至少有 44×44 CSS 像素的可点击区',
    },
  ];
}

function buildCss() {
  return `:root {
  --bg-deep: ${PALETTE.bgDeep};
  --bg-panel: ${PALETTE.bgPanel};
  --bg-raised: ${PALETTE.bgRaised};
  --text-primary: ${PALETTE.textPrimary};
  --text-secondary: ${PALETTE.textSecondary};
  --text-muted: ${PALETTE.textMuted};
  --accent: ${PALETTE.accent};
  --accent-ink: ${PALETTE.accentInk};
  --danger: ${PALETTE.danger};
  --success: ${PALETTE.success};
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
}
.title {
  font-family: "Space Grotesk", "Noto Sans SC", sans-serif;
  color: var(--text-primary);
  background: var(--bg-deep);
  border-radius: var(--radius-lg);
}
.button {
  min-height: 44px;
  min-width: 44px;
  padding: 8px 16px;
  border: 1px solid var(--text-secondary);
  border-radius: var(--radius-md);
  color: var(--accent-ink);
  background: var(--accent);
  appearance: none;
  transition: background-color 160ms ease, transform 100ms ease;
}
.button:hover, .button:focus-visible, .button:active, .button[disabled] {
  outline: 2px solid var(--text-primary);
}
.button:hover { background: var(--bg-raised); color: var(--text-primary); }
.button:focus-visible { outline-offset: 2px; }
.button:active { transform: translateY(1px); }
.button[disabled] { background: var(--bg-panel); color: var(--text-muted); }
`;
}

// ---- 断言：通过/不通过两侧都要覆盖 ----
const roles = [...new Set([...TEXT_USAGE.map((item) => item.fg), ...TEXT_USAGE.map((item) => item.bg)])];
for (const role of roles) {
  assert.ok(Object.hasOwn(PALETTE, role), `调色板缺少角色 ${role}`);
}
assert.equal(new Set(Object.values(PALETTE)).size, Object.keys(PALETTE).length, '每个角色应有独立色值');
console.log(`ok palette exposes ${Object.keys(PALETTE).length} named tokens covering background, text, accent and semantic roles`);

const bodyRows = TEXT_USAGE.filter((row) => row.kind === 'body').map((row) => ({
  ...row,
  ratio: contrastRatio(PALETTE[row.fg], PALETTE[row.bg]),
}));
const largeRows = TEXT_USAGE.filter((row) => row.kind === 'large').map((row) => ({
  ...row,
  ratio: contrastRatio(PALETTE[row.fg], PALETTE[row.bg]),
}));
for (const row of bodyRows) {
  assert.ok(meetsContrast(PALETTE[row.fg], PALETTE[row.bg], 'body'),
    `${row.usage}：${row.fg}/${row.bg} 对比度 ${row.ratio.toFixed(2)}:1，低于 4.5:1`);
}
for (const row of largeRows) {
  assert.ok(meetsContrast(PALETTE[row.fg], PALETTE[row.bg], 'large'),
    `${row.usage}：${row.fg}/${row.bg} 对比度 ${row.ratio.toFixed(2)}:1，低于 3:1`);
}
const worstBody = Math.min(...bodyRows.map((row) => row.ratio));
const worstLarge = Math.min(...largeRows.map((row) => row.ratio));
console.log(`ok body text meets 4.5:1 on all intended surfaces (worst ${worstBody.toFixed(2)}:1)`);
console.log(`ok large text meets 3:1 (worst ${worstLarge.toFixed(2)}:1)`);

// 反例一：白字压在亮黄强调色上，正文与大字都不通过。
assert.equal(meetsContrast('#FFFFFF', PALETTE.accent, 'body'), false);
assert.equal(meetsContrast('#FFFFFF', PALETTE.accent, 'large'), false);
// 反例二：#808080 在白底上是 3.95:1，只配得上大字阈值，不能冒充正文。
assert.equal(meetsContrast('#808080', '#FFFFFF', 'body'), false);
assert.equal(meetsContrast('#808080', '#FFFFFF', 'large'), true);
assert.ok(THRESHOLDS.body > THRESHOLDS.large);
console.log('ok contrast checks reject failing pairs and honor the body-4.5 / large-3 boundary');

// 默认外观与形状语言：正确稿通过，混入 Arial、默认灰、删掉 hover 都失败。
const goodCss = buildCss();
assert.deepEqual(appearanceReport(goodCss).filter((item) => !item.pass), []);
const badCss = goodCss
  .replace('"Space Grotesk", "Noto Sans SC", sans-serif', 'Arial, sans-serif')
  .replace('background: var(--bg-deep)', 'background: #808080')
  .replaceAll('.button:hover', '.button:not-a-state');
const failed = appearanceReport(badCss).filter((item) => !item.pass).map((item) => item.id).sort();
assert.deepEqual(failed, ['control-states', 'default-gray', 'stock-font']);
console.log('ok default-appearance checklist rejects stock font, default gray and missing control states');

for (const icon of ICONS) {
  assert.ok(SHAPE_LANGUAGE.iconGrid.includes(icon.grid), `图标网格不在形状语言里：${icon.id}`);
  assert.ok(Object.hasOwn(PALETTE, icon.color), `图标颜色不是调色板角色：${icon.id}`);
  assert.equal(icon.filled, ICONS[0].filled, '图标必须统一为填充或描边');
}
assert.equal(new Set(ICONS.map((icon) => icon.grid)).size, 1, '图标只使用一个网格');
assert.equal(new Set(ICONS.map((icon) => icon.id)).size, ICONS.length, '图标 id 不重复');
for (const radius of [4, 8, 12]) assert.ok(SHAPE_LANGUAGE.cornerRadii.includes(radius));
console.log(`ok shape language keeps one ${ICONS[0].grid}px icon grid, one fill style and radii ${SHAPE_LANGUAGE.cornerRadii.join('/')}`);
