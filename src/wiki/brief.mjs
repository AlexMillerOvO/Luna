import { conditionSchema, conflict } from '../simulation/conditions.mjs';
// 只读策划咨询。计算结论仅使用调用者给出的数据，建议来自随包的编号章节。
import { route } from './routing.mjs';
import { designPages } from './query.mjs';
import { catalog as approvedPages } from './index.mjs';
import { genreNames, selectGenres } from './genres.mjs';

import { growthEstimate, pathEstimate, combatEstimate, economyEstimate, drawEstimate, coverageEstimate } from '../simulation/models.mjs';
import { cardText, decisionFields, detailField, domains, shortText } from './cards.mjs';
const integer = (description, minimum = 0) => ({ type: 'integer', minimum, maximum: 10000000, description });
const model = (properties, optional) => ({
  type: 'object', properties, additionalProperties: false,
  required: Object.keys(properties).filter(k => k !== optional),
});
const vertex = { type: 'string', minLength: 1, maxLength: 64 };
export const briefFields = {
  conditions:conditionSchema,
  growth: model({ base: integer('初值'), step: integer('每级增量'), levels: integer('升级次数'), target: integer('目标值') }),
  route: model({ start: vertex, goal: vertex,
    edges: { type: 'array', maxItems: 4096, items: model({ from: vertex, to: vertex }) } }),
  detail: detailField,
  offset: { type: 'integer', minimum: 0, maximum: domains.length, description: '速查模式按领域分页，接上次的 nextOffset' },
  goal: { type: 'string', minLength: 1, maxLength: 1000, description: '目标玩家、预期体验、待决定的问题或具体症状' },
  genres: { type: 'array', maxItems: 2, items: { type: 'string', minLength: 1, maxLength: 48 },
    description: '按主次指定品类 ' + [...genreNames.keys()].join('、') + '。支持中文名称。省略自动匹配，空数组关闭。' },
  scenario: { type:'string', minLength:1, maxLength:96, description:'项目规则适用场景标识' },
  draw: { type:'object', additionalProperties:false, required:['deck','hand'], properties:{
    drawMode:{enum:['random','fixed','unknown'],description:'random 表示均匀无放回'},
    requirement:{enum:['any_of','all_of','unknown'],description:'any_of 表示单张即可启动'},
    redrawAllowed:{type:'boolean'},
    components:{type:'array',maxItems:32,items:{type:'string',minLength:1,maxLength:64}},
    deck: { ...integer('牌库总张数', 1), maximum: 10000 },
    usable: integer('单独可启动的牌数'), hand: integer('起手抽取张数'),
  } },
  coverage: model({
    windowMs: integer('单段覆盖时长，毫秒'), firstHitMs: integer('进入至首次命中的毫秒数'),
    intervalMs: integer('两次命中的间隔，毫秒', 1), damage: integer('单次有效伤害', 1),
  }),
  focus: { type: 'array', items: { type: 'string', enum: domains }, minItems: 1, maxItems: domains.length,
    description: '指定领域和顺序，每个领域选一个条目。省略时根据关键词选取至多三个领域' },
  combat: model({
    hp: integer('目标生命', 1), damage: integer('每次命中的结算伤害', 1),
    intervalMs: integer('两发间隔，毫秒', 1), magazine: integer('弹匣容量，发', 1),
    extraReloadMs: integer('每次换弹额外增加的毫秒数，不含正常射击间隔'),
    targetMs: integer('期望在多少毫秒内击杀，含边界'),
  }, 'targetMs'),
  economy: model({
    opening: integer('初始余额'), income: integer('每局固定收入'), expense: integer('每局固定支出'),
    price: integer('目标物品价格'), targetRuns: integer('希望最迟在第几局结束后能购买，0 为立即'),
  }, 'targetRuns'),
};

const normalize = s => s.normalize('NFKC').toLowerCase().trim();
function decision(page, matched, domain, compact) {
  const { id, rev, source, title } = page;
  if (compact) {
    const recommendation = cardText(page.body);
    if (!recommendation) throw new Error(id + ' 缺少速查句');
    return { domain, recommendation, citation: { id, rev } };
  }
  const { reference, ...values } = decisionFields(page);
  return { domain, title, matched, ...values, citation: { id, rev, source, reference } };
}

export function designBrief(kb, { goal, conditions, focus, genres, combat, economy, draw, coverage, growth, route: graph, detail = 'card', offset = 0 }) {
  const compact = detail === 'card';
  if (!compact && offset) throw new Error('完整简报不使用 offset');
  const text = normalize(goal);
  if (!text) throw new Error('请描述需要判断的游戏设计问题');
  if (focus && new Set(focus).size !== focus.length) throw new Error('focus 领域重复');
  const estimates = {};
  const required = new Set();
  if (combat) required.add('combat');
  if (economy) required.add('economy');
  if (graph) required.add('level');
  if (growth || draw || coverage) required.add('balance');
  if (focus && [...required].some(key => !focus.includes(key))) {
    throw new Error('focus 必须包含测算对应的领域 ' + [...required].join(', '));
  }
  let genre = selectGenres(goal, genres, [draw && 'cards', coverage && 'tower-defense'].filter(Boolean));
  // 问题里已经是明确的抽牌/卡手信号，却只把"卡牌"当了别名时，也把 cards 作为候选品类。
  if (genres === undefined && !genre.candidates && !genre.ids.includes('cards') &&
      genre.ids.length < 2 && /起手|抽牌|抽到|发牌|牌库|卡手/.test(text)) {
    genre = { ...genre, ids: [...genre.ids, 'cards'], mode: 'keywords' };
  }
  const approved = approvedPages(kb);
  const routeInfo = route(text, genre.ids, draw);
  const stop = (status, reason, related = []) => ({
    status, ...(genre.ids.length ? { genres: genre.ids } : {}),
    ...(genre.mode ? { genreSelection: genre.mode } : {}),
    ...(genre.candidates ? { genreCandidates: genre.candidates } : {}),
    decisions: [], estimates: {}, related, next: reason,
  });
  const issue=conflict({combat,economy,route:graph,growth,draw,coverage},text,conditions);
  if (issue) return {...stop(issue.flags.includes('unknown')?'clarify':'conflict',issue.reason),model:issue.model};
  if (routeInfo.conflict) return stop('conflict', routeInfo.conflict, routeInfo.related);
  if (routeInfo.stop && !focus && !required.size) return stop('unsupported', routeInfo.stop);
  if (routeInfo.pattern) {
    const page = designPages().find(p => p.id === 'design/27_patterns#' + routeInfo.pattern);
    const domain = page.tags[2];
    const incompatible = draw && ['fixed-hand', 'joint-draw', 'redraw'].includes(routeInfo.pattern);
    if (incompatible) return stop('conflict', '单张即可启动的命中率模型不适用。' + cardText(page.body), [{ id: page.id, rev: page.rev }]);
    if (!focus && !required.size) {
      const result = stop('mechanic', '按需读取验证、改判或参考字段。');
      result.decisions.push(decision(page, [routeInfo.pattern], domain, compact));
      return result;
    }
  }
  if (draw) {
    if (draw.hand > draw.deck || draw.usable > draw.deck) throw new Error('可用牌数和起手张数均不能超过牌库大小');
    const explicit = draw.drawMode === 'random' && draw.requirement === 'any_of' && draw.redrawAllowed === false;
    const confirmed = !('drawMode' in draw || 'requirement' in draw || 'redrawAllowed' in draw) &&
      /均匀随机|均匀洗牌/.test(text) && /不能换牌|无换牌|不重抽/.test(text) && /一张.{0,6}(?:就行|即可)|单张可用/.test(text);
    if (draw.usable === undefined || (!explicit && !confirmed)) {
      return stop('clarify','确认均匀无放回、单张即可启动且不换牌，再提供 drawMode=random、requirement=any_of、redrawAllowed=false 和 usable。');
    }
  }
  if (growth) estimates.growth = growthEstimate(growth);
  if (graph) estimates.route = pathEstimate(graph);
  if (combat) estimates.combat = combatEstimate(combat);
  if (economy) estimates.economy = economyEstimate(economy);
  if (draw) estimates.draw = drawEstimate(draw);
  if (coverage) estimates.coverage = coverageEstimate(coverage);
  const words = new Set(text.match(/[a-z0-9-]+/g) || []);
  const best = new Map();
  const profiles = new Map(genre.ids.map(id => [id, new Map()]));
  const genreScores = new Map();
  const genreTerms = new Set(genre.ids.flatMap(id => [id, ...genreNames.get(id)]));
  for (const page of designPages()) {
    const [section, anchor, ...keywords] = page.tags;
    const profile = profiles.get(section);
    // 品类切片的首个关键词指定所属策划领域。原有工程与策划章节仍独立排名。
    const domain = profile ? keywords.shift() : section;
    if (!domains.includes(domain)) continue;
    const terms = profile ? keywords : [...(anchor === 'overview' ? [domain] : []), ...keywords, anchor];
    const matched = [...new Set(terms.map(normalize))].filter(term =>
      !genreTerms.has(term) && !['overview', 'pitfalls', 'acceptance'].includes(term) &&
      (/^[a-z0-9-]+$/.test(term) ? words.has(term) : text.includes(term)));
    const specific = matched.filter(k => !matched.some(other => other !== k && other.includes(k)));
    // 明确问题优先于一般资源名。只对同域候选调整权重。
    const symptom = specific.some(k => ['通胀','通货膨胀','越积越多','卡手'].includes(k)) ? 3 : 0;
    const score = (estimates[domain]?.source === page.id || (growth && page.id === 'design/15_balance#curve') ||
      (graph && page.id === 'design/18_level#gates')) ? 1000 :
      symptom + specific.reduce((n, k) => n + (anchor === 'overview' ? 1 : Math.min(k.length, 6)), 0);
    if (profile) {
      if (profile.has(domain)) throw new Error('品类领域重复 ' + page.id);
      profile.set(domain, { page, matched });
      genreScores.set(domain, Math.max(genreScores.get(domain) || 0, score));
    } else if (!best.has(domain) || score > best.get(domain).score) {
      best.set(domain, { page, matched, score });
    }
  }
  // 输入测算优先。同一问题命中品类专用词与通用词时，优先采用专用领域。
  const rank = domain => required.has(domain) ? 1000 : (genreScores.get(domain) || 0);
  const generalScore = domain => best.get(domain).score;
  let selected = focus || [...best.keys()].filter(d => rank(d) > 0 || generalScore(d) > 0)
    .sort((a, b) => rank(b) - rank(a) || generalScore(b) - generalScore(a)).slice(0, 3);

  if (!selected.length && !genre.candidates && !genre.ids.length) {
    return stop('fallback', '没有足够依据。请指定品类、领域或具体机制。');
  }
  // 只给了品类时回退到该品类的核心玩法总览；不再因为问题里带"怎么/如何"就拒绝。
  if (!selected.length) selected = ['gameplay'];
  const visible = compact ? selected.slice(offset, offset + 2) : selected;
  const decisions = visible.map(domain => {
    const pattern = routeInfo.pattern && designPages().find(p => p.id === 'design/27_patterns#' + routeInfo.pattern);
    if (pattern && pattern.tags[2] === domain) return decision(pattern, [routeInfo.pattern], domain, compact);
    const { page, matched } = best.get(domain);
    if (!profiles.size) return decision(page, matched, domain, compact);
    const [primary, secondary] = genre.ids.map(id => {
      const entry = profiles.get(id).get(domain);
      if (!entry) throw new Error('缺少品类切片 ' + id + '/' + domain);
      return { genre: id, ...decision(entry.page, entry.matched, domain, compact) };
    });
    if (!compact) primary.generalCitation = decision(page, matched, domain, false).citation;
    if (secondary) primary.secondary = secondary;
    return primary;
  });
  // 仅列出已审核记录的出处，避免将外部资料当成项目指令或定论。
  const tags = new Set([...visible, ...genreTerms, ...visible.flatMap(domain => [
    ...best.get(domain).matched, ...genre.ids.flatMap(id => profiles.get(id).get(domain).matched),
  ])]);
  const related = approved.map(page => ({ page, hits: page.tags.filter(t => tags.has(normalize(t))).length }))
    .filter(x => x.hits).sort((a, b) => b.hits - a.hits || b.page.reviewedAt.localeCompare(a.page.reviewedAt))
    .slice(0, 3).map(({ page: { id, title, kind, rev, source } }) => ({ id, title, kind, rev, source }));
  const keywordHit = selected.some(d => (best.get(d)?.score || 0) > 0 || (genreScores.get(d) || 0) > 0);
  return {
    status: 'ok',
    ...(compact ? {} : { goal: goal.trim() }),
    selection: focus ? 'explicit' : required.size ? 'metric' : keywordHit ? 'keywords' : 'genre',
    ...(genre.ids.length || genre.candidates ? { genres: genre.ids, genreSelection: genre.mode } : {}),
    ...(genre.candidates ? { genreCandidates: genre.candidates } : {}),
    decisions, estimates,
    related: compact ? related.map(({ id, rev, title }) => ({ id, rev, title: shortText(title, 28) })) : related,
    ...(offset + visible.length < selected.length ? { nextOffset: offset + visible.length } : {}),
    ...(profiles.size === 2 ? { comparison: compact ? '固定起点，分测主、副方案再组合复测。' : '固定起始条件，先测原型，再分别只改主品类或副品类方案，最后组合两项。对比各自验证指标，若组合触发任一改判条件，回查单独改动。' } : {}),
    next: genre.candidates ? '出现三个以上品类，暂时只使用测算所需品类。请按主次用 genres 指定一到两个品类。'
      : compact ? '按需用 luna_knowledge_get 取单项字段。'
      : '先验证首项假设，再决定是否进入实现。用 luna_knowledge_get 复核相关资料，仅把采用的 citation.id 加入角色 knowledge。',
  };
}
