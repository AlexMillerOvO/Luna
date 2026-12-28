// 查询始终读取已批准的当前版本；设计切片只从安装包的编号章节建立目录。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { candidates, catalog, catalogCounts, normalize, clearIndex, indexInfo } from './index.mjs';
import { fileURLToPath } from 'node:url';
import { safePath } from '../core/paths.mjs';
import { cardText, shortText, domains, decisionFields } from './cards.mjs';
import { applicableGenres } from './routing.mjs';
import { genreNames, selectGenres } from './genres.mjs';
import { audit, pages, revision } from './store.mjs';

const standard = fileURLToPath(new URL('../../', import.meta.url));
let builtin;
const history = JSON.parse(fs.readFileSync(safePath(standard, 'design/history.json'), 'utf8'));

export function designPages() {
  return builtin ??= parseDesign();
}

export function rebuild(kb) {
  clearIndex(kb);
  builtin = parseDesign();
  return { design: indexInfo(builtin), approved: indexInfo(catalog(kb)) };
}

function referenceFiles(dir, rel, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const abs = path.join(dir, name.name);
    const next = rel + '/' + name.name;
    if (fs.lstatSync(abs).isSymbolicLink()) throw new Error('参考层不能使用符号链接 ' + next);
    if (name.isDirectory()) referenceFiles(abs, next, out);
    else if (name.isFile() && name.name.endsWith('.md')) out.push({ abs, rel: next });
  }
  return out;
}

function parseDesign() {
  const result = [];
  const files = fs.readdirSync(safePath(standard, 'design')).sort();
  for (const file of files) {
    const match = /^(\d\d_([\w-]+))\.md$/.exec(file);
    if (!match) continue;
    const abs = safePath(standard, 'design/' + file);
    if (!fs.statSync(abs).isFile()) throw new Error('异常设计文件 ' + file);
    const text = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
    const chapter = text.split('\n', 1)[0].replace(/^#\s*\d+\s*·\s*/, '');
    const marks = [...text.matchAll(/^[ \t]*<!--[ \t]*slice:[ \t]*([\w-]+)[ \t]*-->[ \t]*$/gm)];
    const seen = new Set();
    marks.forEach((mark, i) => {
      const key = mark[1];
      const id = 'design/' + match[1] + '#' + key;
      const body = text.slice(mark.index + mark[0].length, marks[i + 1]?.index).trim();
      if (seen.has(key) || !body) throw new Error('设计切片重复或为空 ' + id);
      seen.add(key);
      const heading = body.split('\n', 1)[0].replace(/^#+\s*/, '');
      const keys = body.match(/^\*\*关键词\*\*[^\S\n]+(.+)$/m)?.[1].toLowerCase().split(/\s+/) || [];
      result.push({
        id, kind: 'design', rev: 1 + history.filter(p => p.id === id).length, digest: createHash('sha256').update(body).digest('hex'), title: chapter + ' · ' + heading,
        body, tags: [...new Set([match[2], key, ...keys, ...(genreNames.get(match[2]) || [])])],
        links: [], source: 'design/' + file + '#' + key,
      });
    });
  }
  for (const { abs, rel } of referenceFiles(safePath(standard, 'design/reference'), 'design/reference')) {
    const parts = rel.split('/');
    if (parts.length !== 4) throw new Error('参考页应为 design/reference/<主题>/<页面>.md：' + rel);
    const topic = parts[2];
    if (!/^[a-z0-9][a-z0-9-]*$/.test(topic) || !/^[a-z0-9][a-z0-9-]*$/.test(path.basename(rel, '.md'))) {
      throw new Error('参考页路径只使用小写英文、数字和连字符：' + rel);
    }
    const text = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
    const heading = text.split('\n').find(line => /^#\s+/.test(line))?.replace(/^#\s+/, '').trim();
    if (!heading) throw new Error('参考页缺少一级标题：' + rel);
    const meta = /^\*\*领域\*\*[^\S\n]+(.+)$/m.exec(text)?.[1].trim().toLowerCase().split(/\s+/).filter(Boolean) || [];
    const fileKeys = /^\*\*关键词\*\*[^\S\n]+(.+)$/m.exec(text)?.[1].toLowerCase().split(/\s+/).filter(Boolean) || [];
    const marks = [...text.matchAll(/^[ \t]*<!--[ \t]*slice:[ \t]*([\w-]+)[ \t]*-->[ \t]*$/gm)];
    const seen = new Set();
    marks.forEach((mark, i) => {
      const key = mark[1];
      const id = 'design/reference/' + topic + '/' + path.basename(rel, '.md') + '#' + key;
      const body = text.slice(mark.index + mark[0].length, marks[i + 1]?.index).trim();
      if (seen.has(key) || !body) throw new Error('参考页切片重复或为空 ' + id);
      seen.add(key);
      const sliceHeading = body.split('\n', 1)[0].replace(/^#+\s*/, '');
      const keys = body.match(/^\*\*关键词\*\*[^\S\n]+(.+)$/m)?.[1].toLowerCase().split(/\s+/).filter(Boolean) || [];
      result.push({
        id, kind: 'design', rev: 1 + history.filter(p => p.id === id).length,
        digest: createHash('sha256').update(body).digest('hex'),
        title: heading + ' · ' + sliceHeading,
        body, tags: [...new Set(['reference', topic, key, ...meta, ...fileKeys, ...keys, ...(genreNames.get(topic) || [])])],
        links: [], source: rel + '#' + key,
      });
    });
  }
  return result;
}

function snippet(body, terms, compact = false) {
  if (compact) body = body.replace(/^#+[^\n]*\n+/, '');
  const text = body.replace(/\s+/g, ' ');
  const normalized = normalize(text);
  const hits = terms.map(term => normalized.indexOf(term)).filter(offset => offset >= 0);
  const start = hits.length ? Math.max(0, Math.min(...hits) - (compact ? 16 : 36)) : 0;
  const end = start + 160;
  return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

export function search(kb, { query = '', tag, kind, domain, genre, mechanic, detail = 'full', limit, offset = 0 } = {}, role) {
  const compact = detail === 'card';
  const category = genre ? selectGenres('', [genre], []).ids[0] : null;
  limit ??= compact ? 3 : 10;
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('offset 应为非负整数');
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('limit 范围为 1–50');
  if (kind !== undefined && !['design', 'reference', 'success', 'failure'].includes(kind)) {
    throw new Error('未知知识类型 ' + kind);
  }
  const terms = [...new Set(normalize(query).split(' ').filter(Boolean))];
  const results = [];
  const entries = kind === 'design' ? [] : [...candidates(catalog(kb), terms, tag)];
  if (!kind || kind === 'design') entries.push(...candidates(designPages(), terms, tag || mechanic || category || domain));
  for (const page of entries) {
    if (kind && page.kind !== kind) continue;
    if (mechanic && !(page.id === 'design/27_patterns#' + mechanic || page.tags.includes(mechanic))) continue;
    const tags = page.tags.map(normalize);
    if (tag !== undefined && !tags.includes(normalize(tag))) continue;
    const builtin = page.kind === 'design';
    const specialized = mechanic && page.tags[0] === 'patterns' && applicableGenres[mechanic]?.includes(category);
    if (category && !specialized && !(builtin ? (page.tags[0] === 'reference'
        ? [category, ...(genreNames.get(category) || [])].some(alias => tags.includes(normalize(alias)))
        : page.tags[0] === category) :
        [category, ...genreNames.get(category)].some(alias => tags.includes(alias)))) continue;
    if (domain && !(builtin ? (page.tags[0] === 'reference' ? tags.includes(domain) :
        (genreNames.has(tags[0]) || tags[0] === 'patterns' ? tags[2] : tags[0]) === domain) : tags.includes(domain))) continue;
    const pinned = role?.ids.has(page.id);
    if (role && !pinned && !tags.some(t => role.tags.has(t))) continue;
    const title = normalize(page.title);
    const body = normalize(page.body);
    const other = normalize(page.id + ' ' + page.source);
    // 所有词都要命中。标题优先于标签，其次为正文、来源。
    let score = 0;
    for (const term of terms) {
      if (title.includes(term)) score += 8;
      else if (tags.some(t => t.includes(term))) score += 5;
      else if (body.includes(term)) score += 2;
      else if (other.includes(term)) score++;
      else { score = -1; break; }
    }
    if (score >= 0) results.push({ page, score, pinned: !!pinned });
  }
  results.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.score - a.score ||
    Number(a.page.kind === 'design') - Number(b.page.kind === 'design') ||
    (a.page.id < b.page.id ? -1 : a.page.id > b.page.id ? 1 : 0));
  if (compact) {
    const items = results.slice(offset, offset + limit).map(({ page }) => ({
      id: page.id, rev: page.rev, title: shortText(page.title, 40),
      snippet: page.summary?.conclusion || (page.kind === 'design' && cardText(page.body)) || shortText(snippet(page.body, terms, true), 64),
    }));
    const end = offset + items.length;
    return { total: results.length, items, ...(end < results.length ? { nextOffset: end } : {}) };
  }
  const items = results.slice(offset, offset + limit).map(({ page }) => {
    const { id, rev, kind, title, tags, source } = page;
    return { id, rev, kind, title, tags, source, snippet: snippet(page.body, terms) };
  });
  const end = offset + items.length;
  return { total: results.length, items, ...(end < results.length ? { nextOffset: end } : {}) };
}

function backlinks(entries) {
  const inbound = new Map(entries.map(p => [p.id, []]));
  for (const page of entries) {
    for (const id of page.links) inbound.get(id)?.push(page.id);
  }
  return inbound;
}

export function getPages(kb, ids) {
  if (!ids.length) return [];
  // 两类 id 空间互斥。仅取内置切片时，不重读或依赖用户库。
  const builtins = ids.filter(id => typeof id === 'string' && id.startsWith('design/'));
  const entries = builtins.length === ids.length ? [] : [...catalog(kb)];
  if (builtins.length) entries.push(...designPages());
  const byId = new Map(entries.map(p => [p.id, p]));
  const inbound = backlinks(entries);
  return ids.map(id => {
    const page = byId.get(id);
    if (!page) throw new Error('找不到已批准的知识页或内置切片 ' + id);
    return { ...page, backlinks: inbound.get(id).sort() };
  });
}

export function getPage(kb, id, rev) {
  const current = getPages(kb, [id])[0];
  if (current.kind !== 'design' && (!rev || rev === current.rev)) revision(kb, id, current.rev);
  if (rev === undefined || rev === current.rev) return current;
  if (current.kind === 'design') {
    const archived = history.find(p => p.id === id && p.rev === rev);
    if (!archived) throw new Error('内置切片版本不存在');
    return { ...archived, backlinks: [] };
  }
  const old = revision(kb, id, rev);
  const backlinks = catalog(kb).filter(p => p.linkRevs[id] === rev).map(p => p.id).sort();
  return { ...old, backlinks };
}

export function status(kb) {
  return { builtin: designPages().length, ...catalogCounts(kb) };
}

export function lint(kb) {
  const errors = new Set();
  const warnings = [];
  try {
    for (const error of audit(kb)) errors.add(error);
    const entries = pages(kb);
    const design = parseDesign();
    const catalog = [...entries, ...design];
    const lock = JSON.parse(fs.readFileSync(safePath(standard, 'design/catalog.lock.json'), 'utf8'));
    const revs = new Map();
    for (const p of history) {
      if (createHash('sha256').update(p.body).digest('hex') !== p.digest || p.rev !== (revs.get(p.id) || 0) + 1) {
        errors.add(p.id + ' 内置历史内容或顺序错误');
      }
      revs.set(p.id, p.rev);
    }
    if (Object.keys(lock).length !== design.length) errors.add('内置知识条目数量与版本锁不符');
    for (const p of design) {
      if (lock[p.id] !== p.rev + '-' + p.digest) errors.add(p.id + ' 未登记版本，先归档再更新版本锁');
    }
    for (const page of catalog) {
      if (page.kind !== 'design' || !(domains.includes(page.tags[0]) || genreNames.has(page.tags[0]) || page.tags[0] === 'patterns')) continue;
      const line = cardText(page.body);
      if (!line || [...line].length > 60 || page.body.split('**速查**').length !== 2) {
        errors.add(page.id + ' 需要唯一一条不超过 60 字符的速查句');
      }
      decisionFields(page);
    }
    const inbound = backlinks(catalog);
    const revisions = new Map(catalog.map(p => [p.id, p.rev]));
    const titles = new Map(), bodies = new Map();
    for (const page of entries) {
      for (const id of page.links) {
        if (!revisions.has(id)) errors.add(`断链 ${page.id} → ${id}`);
        else if (page.linkRevs[id] !== revisions.get(id)) {
          warnings.push(`关联页已更新 ${page.id} → ${id} (rev ${page.linkRevs[id]} → ${revisions.get(id)})`);
        }
      }
      if (!inbound.get(page.id).length) warnings.push('孤页（没有入链） ' + page.id);
      for (const [seen, field, label] of [[titles, page.title, '标题'], [bodies, page.body, '正文']]) {
        const value = normalize(field);
        if (seen.has(value)) warnings.push(`${label}重复 ${seen.get(value)} / ${page.id}`);
        else seen.set(value, page.id);
      }
    }
  } catch (e) { errors.add(e.message); }
  return { pass: errors.size === 0, errors: [...errors], warnings };
}
