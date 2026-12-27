// blocks.mjs —— CONTRACTS.md 的结构化模型（零依赖）
//
// 模型：文档 = 有序的 block 列表。
//   { type: 'raw',    lines: [...] }                     散文，原样存原样出
//   { type: 'table',  kind, head: [..], rows: [..] }     表格，head 原样、rows 存单元格
//   { type: 'module', title, lines: [...] }              §4 的 ### 小节
//   { type: 'interface', name, version, producer, consumers, schema } 数据交接契约
//
// 设计原则：**能原样保留的就不解析**。解析只用来查询（事件名/发送方/消费方），
// 渲染只用原始字符串，所以 round-trip 是逐字节相等的。

import { checkInterface } from './schema.mjs';

export const SCHEMA_VERSION = 2;
const INTERFACE_START = '```luna-interface';

// v2 起 status 存枚举，渲染回 emoji，md 外观不变。
export const EMOJI_TO_ENUM = { '✅': 'ok', '⚠️': 'one-way', '🔧': 'pending' };
export const ENUM_TO_EMOJI = { ok: '✅', 'one-way': '⚠️', pending: '🔧' };

const isTableLine = (l) => l.trimStart().startsWith('|');

// 行渲染：status 列存枚举，输出时换回 emoji；其余列原样
export function rowRaw(cells) {
  const c = cells.slice();
  if (ENUM_TO_EMOJI[c[3]]) c[3] = ENUM_TO_EMOJI[c[3]];
  return '| ' + c.join(' | ') + ' |';
}
const isH3 = (l) => /^###\s+/.test(l);
const isH2 = (l) => /^##\s+\d+\./.test(l);

function cells(line) {
  // '| a | b |' -> ['a','b']，保留内部空白
  const s = line.trim();
  return s.slice(1, s.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim());
}

function classify(headLine) {
  const h = headLine;
  if (h.includes('事件')) return 'events';
  if (h.includes('桩字段')) return 'stubs';
  if (h.includes('字段') && h.includes('来源')) return 'ctx';
  if (/key|参数/i.test(h)) return 'url';
  return 'table';
}

/** 解析 markdown → { version, blocks } */
export function parse(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let raw = [];

  const flushRaw = () => {
    if (raw.length) { blocks.push({ type: 'raw', lines: raw }); raw = []; }
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];

    if (l === INTERFACE_START) {
      flushRaw();
      const end = lines.indexOf('```', i + 1);
      if (end < 0) throw new Error(`第 ${i + 1} 行的 luna-interface 未闭合`);
      const spec = JSON.parse(lines.slice(i + 1, end).join('\n'));
      checkInterface(spec);
      blocks.push(spec);
      i = end;
      continue;
    }

    if (isH3(l) && inModules(lines, i)) {
      flushRaw();
      const title = l.replace(/^###\s+/, '').trim();
      const body = [];
      let j = i + 1;
      while (j < lines.length && !isH3(lines[j]) && !isH2(lines[j]) && lines[j] !== INTERFACE_START) body.push(lines[j++]);
      blocks.push({ type: 'module', title, lines: body });
      i = j - 1;
      continue;
    }

    if (isTableLine(l)) {
      flushRaw();
      const tbl = [];
      let j = i;
      while (j < lines.length && isTableLine(lines[j])) tbl.push(lines[j++]);
      const head = tbl[0];
      const rows = tbl.slice(2).map((row) => {
        const c = cells(row);
        return { cells: c, raw: row };
      });
      const kind = classify(head);
      if (kind === 'events') {
        for (const r of rows) {
          const e = EMOJI_TO_ENUM[r.cells[3]];
          if (e) { r.cells[3] = e; r.raw = rowRaw(r.cells); }
        }
      }
      blocks.push({ type: 'table', kind, head: tbl.slice(0, 2), rows });
      i = j - 1;
      continue;
    }

    raw.push(l);
  }
  flushRaw();
  return { version: SCHEMA_VERSION, blocks };
}

// §4 的位置判定：### 小节只出现在「## 4. 模块表」下面。
function inModules(lines, idx) {
  for (let k = idx; k >= 0; k--) {
    if (isH2(lines[k])) return /^##\s+4\./.test(lines[k]);
  }
  return false;
}

/** render({blocks}) → markdown，逐字节还原 */
export function render(model) {
  const out = [];
  for (const b of model.blocks) {
    if (b.type === 'raw') out.push(...b.lines);
    else if (b.type === 'interface') out.push(INTERFACE_START, JSON.stringify(b, null, 2), '```');
    else if (b.type === 'module') {
      out.push(`### ${b.title}`);
      out.push(...b.lines);
    } else if (b.type === 'table') {
      out.push(...b.head);
      for (const r of b.rows) out.push(r.raw);
    }
  }
  return out.join('\n');
}

/** 把事件表转成便于查询的索引 */
export function eventIndex(model) {
  const out = new Map();
  for (const b of model.blocks) {
    if (b.type !== 'table' || b.kind !== 'events') continue;
    for (const r of b.rows) {
      const name = (r.cells[0] || '').replace(/`/g, '').trim();
      if (!name) continue;
      const flow = r.cells[2] || '';
      const [senderRaw, consumersRaw = ''] = flow.split('→');
      out.set(name, {
        name,
        payload: r.cells[1] || '',
        flow,
        sender: (senderRaw || '').trim(),
        consumers: consumersRaw.split('·').map((s) => s.trim()).filter(Boolean),
        status: r.cells[3] || '',
      });
    }
  }
  return out;
}

/** 校验模型形状；返回 { ok, errors[] }。不依赖任何 schema 库。 */
export function validate(model) {
  const errs = [];
  if (!model || typeof model !== 'object') return { ok: false, errors: ['根不是对象'] };
  if (model.version !== SCHEMA_VERSION) {
    errs.push(model.version > SCHEMA_VERSION
      ? `version ${model.version} 比本工具支持的 ${SCHEMA_VERSION} 更新，请升级 luna`
      : `version ${JSON.stringify(model.version)} 过旧，运行 luna migrate 升级`);
  }
  if (!Array.isArray(model.blocks)) return { ok: false, errors: ['blocks 不是数组'] };

  const eventNames = new Set();
  const moduleNames = new Set();
  const interfaces = new Set();
  const KINDS = new Set(['ctx', 'url', 'events', 'stubs', 'table']);

  model.blocks.forEach((b, i) => {
    const at = `块 ${i}`;
    if (!b || typeof b !== 'object') { errs.push(`${at} 不是对象`); return; }
    if (b.type === 'interface') {
      try {
        checkInterface(b);
        const key = b.name.toLowerCase();
        if (interfaces.has(key)) errs.push(`${at} 接口重名：${b.name}`);
        interfaces.add(key);
      } catch (e) { errs.push(`${at} ${e.message}`); }
      return;
    }
    if (b.type === 'raw') {
      if (!Array.isArray(b.lines)) errs.push(`${at} raw.lines 不是数组`);
      return;
    }
    if (b.type === 'module') {
      if (typeof b.title !== 'string' || !b.title.trim()) errs.push(`${at} module 缺 title`);
      if (!Array.isArray(b.lines)) errs.push(`${at} module.lines 不是数组`);
      if (b.title) {
        const name = b.title.split('（')[0].trim();
        if (moduleNames.has(name)) errs.push(`${at} 模块重名：${name}`);
        moduleNames.add(name);
      }
      return;
    }
    if (b.type === 'table') {
      if (!KINDS.has(b.kind)) errs.push(`${at} 未知 kind：${b.kind}`);
      if (!Array.isArray(b.head) || b.head.length !== 2) errs.push(`${at} table.head 必须是「表头 + 分隔行」两行`);
      if (!Array.isArray(b.rows)) { errs.push(`${at} table.rows 不是数组`); return; }
      b.rows.forEach((r, j) => {
        if (!r || !Array.isArray(r.cells)) errs.push(`${at} 第 ${j} 行缺 cells`);
        if (!r || typeof r.raw !== 'string') errs.push(`${at} 第 ${j} 行缺 raw`);
        if (b.kind === 'events' && r && Array.isArray(r.cells) && r.cells.length >= 4 && !ENUM_TO_EMOJI[r.cells[3]]) {
          errs.push(`${at} 事件行 ${j} 的 status「${r.cells[3]}」不合法（应为 ok / one-way / pending）`);
        }
        if (b.kind === 'events' && r && Array.isArray(r.cells) && r.cells.length < 4) {
          errs.push(`${at} 事件行 ${j} 只有 ${r.cells.length} 列（应为 4）`);
        }
        if (b.kind === 'stubs' && r && Array.isArray(r.cells) && r.cells.length < 2) {
          errs.push(`${at} 桩行 ${j} 只有 ${r.cells.length} 列（应为 2）`);
        }
      });
      if (b.kind === 'events') {
        for (const r of b.rows) {
          const name = (r.cells?.[0] || '').replace(/`/g, '').trim();
          if (!name) continue;
          if (eventNames.has(name)) errs.push(`${at} 事件重名：${name}`);
          eventNames.add(name);
        }
      }
      return;
    }
    errs.push(`${at} 未知 type：${b.type}`);
  });

  return { ok: errs.length === 0, errors: errs.slice(0, 10) };
}
