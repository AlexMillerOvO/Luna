// UI 视觉 token、状态矩阵与静态 HTML 审查片段。零依赖；只写系统临时目录并清理。
// 在仓库根运行：node examples/reference/visual-craft/ui-states.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const STATES = Object.freeze(['normal', 'hover', 'focus', 'pressed', 'disabled']);
export const TYPE_SCALE = Object.freeze([14, 18, 24, 32, 48]); // caption/body/label/heading/display
export const TYPE_ROLES = Object.freeze(['caption', 'body', 'label', 'heading', 'display']);
export const SPACING_SCALE = Object.freeze([4, 8, 12, 16, 24, 32]);
export const TRANSITION_MS = Object.freeze({ hover: 140, focus: 120, pressed: 100, disabled: 180 });
export const REDUCED_MOTION_MS = 0;
export const SAFE_MARGIN = 24; // 1920×1080 参考分辨率下的屏幕安全边距
export const MIN_HIT = 44; // 可点击区最小边长，CSS 像素

const FONT_STACK = '"Space Grotesk", "Noto Sans SC", sans-serif';

// 状态只改变色彩、描边、阴影与位移；层级由字号和间距承担。disabled 不参与悬停/按下。
export const THEMES = Object.freeze({
  dark: Object.freeze({
    id: 'dark',
    pageBg: '#0B1020',
    surface: '#141C2E',
    text: '#F3F6FB',
    muted: '#B7C2D6',
    focusRing: '#FFD34D',
    states: Object.freeze({
      normal: Object.freeze({ bg: '#141C2E', fg: '#F3F6FB', border: '#3A4A64', ring: null, shadow: 'none' }),
      hover: Object.freeze({ bg: '#1C2740', fg: '#F3F6FB', border: '#FFD34D', ring: null, shadow: '0 6px 18px rgba(0,0,0,0.35)' }),
      focus: Object.freeze({ bg: '#141C2E', fg: '#F3F6FB', border: '#3A4A64', ring: '#FFD34D', shadow: 'none' }),
      pressed: Object.freeze({ bg: '#0F1626', fg: '#F3F6FB', border: '#FFD34D', ring: null, shadow: 'inset 0 2px 0 rgba(0,0,0,0.5)' }),
      disabled: Object.freeze({ bg: '#111827', fg: '#9AA7BA', border: '#3A4354', ring: null, shadow: 'none' }),
    }),
  }),
  light: Object.freeze({
    id: 'light',
    pageBg: '#F4F1EA',
    surface: '#FFFDF8',
    text: '#1B2430',
    muted: '#4A5562',
    focusRing: '#1D4ED8',
    states: Object.freeze({
      normal: Object.freeze({ bg: '#FFFDF8', fg: '#1B2430', border: '#C9C0AF', ring: null, shadow: 'none' }),
      hover: Object.freeze({ bg: '#F1EBDD', fg: '#1B2430', border: '#1D4ED8', ring: null, shadow: '0 6px 18px rgba(27,36,48,0.15)' }),
      focus: Object.freeze({ bg: '#FFFDF8', fg: '#1B2430', border: '#C9C0AF', ring: '#1D4ED8', shadow: 'none' }),
      pressed: Object.freeze({ bg: '#E4DBC8', fg: '#1B2430', border: '#1D4ED8', ring: null, shadow: 'inset 0 2px 0 rgba(27,36,48,0.25)' }),
      disabled: Object.freeze({ bg: '#ECE7DC', fg: '#5F6B7A', border: '#B7AE9E', ring: null, shadow: 'none' }),
    }),
  }),
});

export function parseHex(hex) {
  assert.match(hex, /^#[0-9a-fA-F]{6}$/, `颜色必须是六位十六进制：${hex}`);
  return [0, 2, 4].map((offset) => parseInt(hex.slice(1 + offset, 3 + offset), 16) / 255);
}

function linear(channel) {
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex) {
  const [r, g, b] = parseHex(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground, background) {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

// 5 状态 × 2 背景，共 10 个可判定单元。disabled 文字仍要求至少 3:1。
export function stateMatrix() {
  const rows = [];
  for (const theme of Object.values(THEMES)) {
    for (const state of STATES) {
      const style = theme.states[state];
      const threshold = state === 'disabled' ? 3 : 4.5;
      rows.push({
        theme: theme.id,
        state,
        fg: style.fg,
        bg: style.bg,
        contrast: contrastRatio(style.fg, style.bg),
        threshold,
        pass: contrastRatio(style.fg, style.bg) >= threshold,
        ring: style.ring,
      });
    }
  }
  return rows;
}

export function stateCssClass(theme, state) {
  assert.ok(Object.hasOwn(THEMES, theme), `未知主题：${theme}`);
  assert.ok(STATES.includes(state), `未知状态：${state}`);
  return `ui-${theme}-${state}`;
}

// ---- 断言：字号、间距、过渡、安全边距、点击区 ----
assert.ok(TYPE_SCALE.length >= 4 && TYPE_SCALE.length <= 5, '字号必须是 4–5 档');
assert.equal(TYPE_SCALE.length, TYPE_ROLES.length);
for (let index = 1; index < TYPE_SCALE.length; index += 1) {
  assert.ok(TYPE_SCALE[index] > TYPE_SCALE[index - 1], '字号必须严格递增');
}
assert.ok(TYPE_SCALE[0] >= 14, '正文字号不得低于 14px 参考尺寸');
assert.deepEqual(SPACING_SCALE, [4, 8, 12, 16, 24, 32]);
const layoutSpacing = { panelPadding: 16, sectionGap: 24, rowGap: 12, labelGap: 8, safeMargin: SAFE_MARGIN };
for (const [name, value] of Object.entries(layoutSpacing)) {
  assert.ok(SPACING_SCALE.includes(value), `布局间距 ${name}=${value} 不在间距刻度上`);
}
console.log('ok type scale has 5 steps (14/18/24/32/48px) and spacing uses 4/8/12/16/24/32 in real layout roles');

assert.ok(SAFE_MARGIN >= 24 && SAFE_MARGIN <= 40, '1080p 安全边距应在 24–40px');
assert.ok(MIN_HIT >= 44, '最小点击区不得小于 44px');
for (const [name, ms] of Object.entries(TRANSITION_MS)) {
  assert.ok(ms >= 100 && ms <= 250, `${name} 过渡 ${ms}ms 不在 100–250ms`);
}
assert.equal(REDUCED_MOTION_MS, 0);
console.log('ok transitions stay within 100-250 ms; reduced-motion override is 0 ms; safe margin is 24px');

// ---- 断言：10 个状态单元全部可判定 ----
const matrix = stateMatrix();
assert.equal(matrix.length, 10, '需要 5 状态 × 2 背景共 10 个单元');
assert.equal(new Set(matrix.map((row) => `${row.theme}/${row.state}`)).size, 10, '每个状态与背景组合只能出现一次');
for (const row of matrix) {
  assert.ok(row.pass, `${row.theme}/${row.state} 对比度 ${row.contrast.toFixed(2)}:1 低于 ${row.threshold}:1`);
  assert.equal(row.contrast >= row.threshold, true);
}
const worstEnabled = Math.min(...matrix.filter((row) => row.state !== 'disabled').map((row) => row.contrast));
const worstDisabled = Math.min(...matrix.filter((row) => row.state === 'disabled').map((row) => row.contrast));
console.log(`ok 5 states x 2 backgrounds pass: enabled text worst ${worstEnabled.toFixed(2)}:1, disabled worst ${worstDisabled.toFixed(2)}:1`);

for (const theme of Object.values(THEMES)) {
  const signatures = STATES.map((state) => JSON.stringify(theme.states[state]));
  assert.equal(new Set(signatures).size, STATES.length, `${theme.id} 的 5 个状态必须彼此可区分`);
  const focus = theme.states.focus;
  assert.ok(focus.ring, `${theme.id} 的 focus 必须有可见描边`);
  assert.ok(contrastRatio(focus.ring, focus.bg) >= 3, `${theme.id} 的焦点环对表面至少 3:1`);
  assert.ok(contrastRatio(focus.ring, theme.pageBg) >= 3, `${theme.id} 的焦点环对页面背景至少 3:1`);
  assert.notDeepEqual(theme.states.hover, theme.states.normal, 'hover 不能与 normal 相同');
  assert.notDeepEqual(theme.states.pressed, theme.states.normal, 'pressed 不能与 normal 相同');
  assert.notDeepEqual(theme.states.disabled, theme.states.normal, 'disabled 不能与 normal 相同');
}
console.log('ok each theme has five distinct states, focus rings >= 3:1 against surface and page, disabled stays readable');

// ---- 生成并校验静态 HTML 审查片段（临时文件必须清理） ----
function buildCss() {
  const lines = [
    ':root {',
    ...TYPE_SCALE.map((px, index) => `  --font-${TYPE_ROLES[index]}: ${px}px;`),
    ...SPACING_SCALE.map((px, index) => `  --space-${index + 1}: ${px}px;`),
    `  --safe-margin: ${SAFE_MARGIN}px;`,
    `  --hit-min: ${MIN_HIT}px;`,
    ...Object.entries(TRANSITION_MS).map(([name, ms]) => `  --duration-${name}: ${ms}ms;`),
    '  --radius-md: 8px;',
    `  --font-ui: ${FONT_STACK};`,
    '}',
    '* { box-sizing: border-box; }',
    'body { margin: 0; background: #0B1020; color: #F3F6FB; font-family: var(--font-ui); }',
    'main { display: grid; gap: var(--space-6); padding: var(--safe-margin); }',
    'section { padding: var(--safe-margin); background: var(--page-bg); color: var(--text); }',
    'h2 { margin: 0 0 var(--space-4); font-size: var(--font-heading); }',
    '.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: var(--space-3); }',
    'figure { margin: 0; display: grid; gap: var(--space-2); padding: var(--space-4); background: var(--surface); border-radius: var(--radius-md); }',
    'figcaption { font-size: var(--font-caption); color: var(--muted); letter-spacing: 0.08em; text-transform: uppercase; }',
    '.button {',
    '  display: inline-flex; align-items: center; justify-content: center;',
    '  min-width: var(--hit-min); min-height: var(--hit-min);',
    '  padding: var(--space-2) var(--space-4);',
    '  font: 600 var(--font-body)/1.2 var(--font-ui);',
    '  background: var(--btn-bg); color: var(--btn-fg);',
    '  border: 1px solid var(--btn-border); border-radius: var(--radius-md);',
    '  box-shadow: var(--btn-shadow); appearance: none; cursor: pointer;',
    '  transition: background-color var(--duration-hover), border-color var(--duration-hover), box-shadow var(--duration-focus), transform var(--duration-pressed);',
    '}',
    '.button[data-state="focus"], .button.live:focus-visible { box-shadow: 0 0 0 3px var(--btn-ring); outline: none; }',
    '.button[aria-disabled="true"], .button.live:disabled { cursor: not-allowed; }',
  ];

  for (const theme of Object.values(THEMES)) {
    lines.push(
      `[data-theme="${theme.id}"] { --page-bg: ${theme.pageBg}; --surface: ${theme.surface}; --text: ${theme.text}; --muted: ${theme.muted}; }`,
    );
    for (const state of STATES) {
      const style = theme.states[state];
      lines.push(
        `[data-theme="${theme.id}"] .button[data-state="${state}"] { --btn-bg: ${style.bg}; --btn-fg: ${style.fg}; --btn-border: ${style.border}; --btn-ring: ${style.ring ?? 'transparent'}; --btn-shadow: ${style.shadow}; }`,
      );
    }
    const normal = theme.states.normal;
    const hover = theme.states.hover;
    const pressed = theme.states.pressed;
    const disabled = theme.states.disabled;
    lines.push(
      `[data-theme="${theme.id}"] .button.live { --btn-bg: ${normal.bg}; --btn-fg: ${normal.fg}; --btn-border: ${normal.border}; --btn-ring: transparent; --btn-shadow: none; }`,
      `[data-theme="${theme.id}"] .button.live:hover { --btn-bg: ${hover.bg}; --btn-border: ${hover.border}; --btn-shadow: ${hover.shadow}; }`,
      `[data-theme="${theme.id}"] .button.live:focus-visible { --btn-ring: ${theme.focusRing}; }`,
      `[data-theme="${theme.id}"] .button.live:active { --btn-bg: ${pressed.bg}; --btn-border: ${pressed.border}; --btn-shadow: ${pressed.shadow}; transform: translateY(1px); }`,
      `[data-theme="${theme.id}"] .button.live:disabled { --btn-bg: ${disabled.bg}; --btn-fg: ${disabled.fg}; --btn-border: ${disabled.border}; }`,
    );
  }
  lines.push(
    '@media (prefers-reduced-motion: reduce) {',
    '  :root { --duration-hover: 0ms; --duration-focus: 0ms; --duration-pressed: 0ms; --duration-disabled: 0ms; }',
    '}',
  );
  return lines.join('\n');
}

function buildHtml() {
  const cells = [];
  for (const theme of Object.values(THEMES)) {
    const previews = STATES.map((state) => [
      '<figure>',
      `<figcaption>${theme.id} · ${state}</figcaption>`,
      `<button type="button" class="button" data-state="${state}"${state === 'disabled' ? ' aria-disabled="true" tabindex="-1"' : ''}>Continue</button>`,
      '</figure>',
    ].join(''));
    const live = [
      '<figure>',
      `<figcaption>${theme.id} · live interaction</figcaption>`,
      '<button type="button" class="button live">Continue</button>',
      '<button type="button" class="button live" disabled tabindex="-1">Disabled</button>',
      '</figure>',
    ].join('');
    cells.push([
      `<section data-theme="${theme.id}">`,
      `<h2>${theme.id === 'dark' ? '深色背景' : '浅色背景'} · 5 个状态</h2>`,
      `<div class="grid">${previews.join('')}${live}</div>`,
      '</section>',
    ].join('\n'));
  }
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>UI state review</title>',
    `<style>\n${buildCss()}\n</style>`,
    '</head>',
    '<body>',
    '<main>',
    ...cells,
    '</main>',
    '</body>',
    '</html>',
  ].join('\n');
}

export function reviewChecklist() {
  return [
    '层级：眯眼看时，最重要的信息是否最先跳出',
    '可读：所有文字是否在所处背景上达到阈值，且不小于 caption 字号',
    '对齐：边距与基线是否共用 4/8/12/16/24/32 刻度',
    '缺陷：是否出现裁切、重叠、拉伸、空白或出屏',
    '方向：是否贯穿既定的视觉方向与题材',
    '行为：hover、focus、pressed、disabled 是否可见且可区分',
    '颜色：每个颜色是否服务于该元素在调色板中的角色',
  ];
}

function validateReview(html) {
  const statesFound = STATES.filter((state) => html.includes(`data-state="${state}"`));
  const themesFound = Object.values(THEMES).filter((theme) => html.includes(`data-theme="${theme.id}"`));
  const previewButtons = (html.match(/class="button" data-state="/g) ?? []).length;
  return {
    doctype: /^<!doctype html>/i.test(html),
    tenPreviews: previewButtons === 10,
    fiveStates: statesFound.length === STATES.length,
    twoThemes: themesFound.length === Object.keys(THEMES).length,
    allPairs: Object.values(THEMES).every((theme) =>
      STATES.every((state) => html.includes(`data-theme="${theme.id}"`) && html.includes(`data-state="${state}"`))),
    disabledAria: (html.match(/aria-disabled="true"/g) ?? []).length >= 2,
    tokens: html.includes('--font-display: 48px') && html.includes('--space-6: 32px'),
    hitArea: html.includes('--hit-min: 44px') && html.includes('min-height: var(--hit-min)'),
    safeMargin: html.includes('--safe-margin: 24px'),
    transitions: Object.entries(TRANSITION_MS).every(([name, ms]) => html.includes(`--duration-${name}: ${ms}ms`)),
    reducedMotion: html.includes('@media (prefers-reduced-motion: reduce)') && html.includes('--duration-hover: 0ms'),
    liveStates: html.includes('.button.live:hover') && html.includes('.button.live:focus-visible')
      && html.includes('.button.live:active') && html.includes('.button.live:disabled'),
    selfContained: !/<script\b/i.test(html) && !/(?:src|href)\s*=\s*["']https?:/i.test(html),
  };
}

const html = buildHtml();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-ui-states-'));
let tempExistsAfterCleanup = true;
try {
  const file = path.join(tempDir, 'review.html');
  fs.writeFileSync(file, html, 'utf8');
  assert.ok(fs.statSync(file).size > 2000, '静态 HTML 审查片段应非空');
  const checks = validateReview(fs.readFileSync(file, 'utf8'));
  const failedChecks = Object.entries(checks).filter(([, pass]) => !pass).map(([name]) => name);
  assert.deepEqual(failedChecks, [], `静态 HTML 缺少：${failedChecks.join(', ')}`);
  assert.equal(reviewChecklist().length, 7, '截图审查清单固定七项');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
  tempExistsAfterCleanup = fs.existsSync(tempDir);
}
assert.equal(tempExistsAfterCleanup, false, '系统临时目录必须在结束后清理');
assert.equal(html.includes('#808080'), false, '静态片段不能带默认中灰');
console.log('ok static HTML review has 10 forced-state cells + live states, tokenized type/spacing/transitions, 44px hit areas and is cleaned from temp');
console.log('ok screenshot review checklist covers hierarchy, readability, alignment, defects, direction, behavior and color');
