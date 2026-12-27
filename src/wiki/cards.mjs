// 速查句随切片维护。面向助手的默认输出不携带整篇材料或长标签列表。
export const domains = ['gameplay', 'balance', 'economy', 'combat', 'level', 'psychology'];
export const fields = {
  question: '问题', recommendation: '建议', alternative: '备选',
  experiment: '验证', reconsiderIf: '改判', reference: '参考',
};
export const detailField = { type: 'string', enum: ['card', 'full'] };

export function cardText(body) {
  return body.match(/^\*\*速查\*\*　(.+)$/m)?.[1].trim();
}

export function decisionFields({ id, body }) {
  const parts = new Map([...body.matchAll(/^\*\*(.+?)\*\*　(.+)$/gm)].map(m => [m[1], m[2]]));
  const values = {};
  for (const [key, name] of Object.entries(fields)) {
    const value = parts.get(name);
    if (!value) throw new Error(id + ' 缺少策划字段 ' + name);
    values[key] = value;
  }
  return values;
}

export function shortText(text, max) {
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
}

export function readDetail(page, detail = 'card') {
  if (detail === 'full') return page;
  const { id, rev, title, body, backlinks } = page;
  const head = { id, rev, title: shortText(title, 40) };
  const card = page.kind === 'design' && cardText(body);
  if (page.summary && detail==='card') return {...head,body:page.summary.conclusion,summary:page.summary};
  if (page.summary && detail==='reconsiderIf') return {...head,reconsiderIf:page.summary.reconsiderIf};
  if (detail !== 'card') {
    if (!card || !Object.prototype.hasOwnProperty.call(fields, detail)) {
      throw new Error('此条目无该策划字段，可用 detail=full 读取单条原文');
    }
    return { ...head, [detail]: decisionFields(page)[detail] };
  }
  if (card) return { ...head, body: card };
  // 工程和审核页没有手写速查时只给预览，明确标示截断，不冒充完整规则。
  const preview = shortText(body, 120);
  return { ...head, body: preview, backlinks: backlinks.slice(0, 3),
    ...(preview !== body || backlinks.length > 3 ? { preview: true } : {}) };
}
