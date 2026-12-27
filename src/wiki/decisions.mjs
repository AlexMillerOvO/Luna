// 本地决策属于项目边界。共享库的经验永远不会自动成为另一个项目的强制规则。
import fs from 'node:fs';
import { safePath } from '../core/paths.mjs';
import { getPage } from './query.mjs';

const models = ['combat', 'draw', 'coverage', 'economy', 'growth', 'route'];
const line = x => typeof x === 'string' && x.trim() && [...x].length <= 240;

export function decisions(root, kb, includeDrafts = false) {
  if (!root) return [];
  const file = safePath(root, 'docs/design-decisions.json');
  if (!fs.existsSync(file)) return [];
  const items = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(items)) throw new Error('项目设计决策应为数组');
  const ids = new Set();
  for (const d of items) {
    if (!d || !['accepted', 'proposed', 'retired'].includes(d.status) ||
        !['id','when','rule','reason','alternative','verify','reconsiderIf'].every(k => line(d[k])) ||
        !Number.isSafeInteger(d.rev) || d.rev < 1 || ids.has(d.id) ||
        ![d.keywords, d.roles].every(x => Array.isArray(x) && x.length && x.every(line)) ||
        (d.scenarios !== undefined && (!Array.isArray(d.scenarios) || !d.scenarios.length || !d.scenarios.every(line))) ||
        !Array.isArray(d.exclude) || d.exclude.some(k => !models.includes(k)) ||
        !Array.isArray(d.sources) || !d.sources.length) throw new Error('无效或重复的项目设计决策 ' + d?.id);
    ids.add(d.id);
    for (const ref of d.sources) {
      if (!line(ref?.id) || !Number.isSafeInteger(ref.rev) || ref.rev < 1) throw new Error('决策应固定引用版本');
      getPage(kb, ref.id, ref.rev);
    }
  }
  return includeDrafts ? items : items.filter(d => d.status === 'accepted');
}

export const scenarioKey=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
export function guidance(root, kb, args) {
  const text = args.goal.normalize('NFKC').toLowerCase();
  // 项目目录就是隔离边界。旧规则没有结构化场景时，对排除的模型保守停算。
  const relevant = decisions(root, kb).filter(d =>
    (!d.scenarios || !args.scenario || d.scenarios.some(s=>scenarioKey(s)===scenarioKey(args.scenario))) &&
    (d.exclude.some(k => args[k] !== undefined) || d.keywords.some(k => text.includes(k.toLowerCase()))));
  const blocking = relevant.filter(d => d.exclude.some(k => args[k] !== undefined));
  const chosen = blocking.length ? blocking : relevant;
  const rules = chosen.slice(0, 2).map(({ id, rev, rule, when }) => ({ id, rev, rule, when }));
  return { rules, blocked: blocking.length > 0 };
}
