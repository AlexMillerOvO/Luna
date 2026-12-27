// 规则只在有明确机制信号时覆盖品类默认条目。未命中时允许宿主继续澄清。
const patterns = [
  ['fixed-hand', /固定(?:发牌|起手|手牌)|指定(?:起手|发牌)|起手固定|开局固定发|(?:手牌|起手|发牌|张牌).{0,16}(?:指定|预设|写死)|不(?:会)?洗牌|牌序固定/],
  ['redraw', /换牌|重抽|洗回|mulligan/],
  ['joint-draw', /联合抽取|多组件|双组件|组合件|两[类种张]不同|同时(?:抽到|持有|拿到|集齐|拥有|在手|到手)|缺一不可|凑齐|[a-z]卡?和[a-z]卡?.{0,6}(?:都|才)|两张牌.{0,6}(?:同时|一起)|各抽一张/],
  ['skill-tree', /技能树|天赋树|技能分支|前置节点/],
  ['tracking', /(?:炮塔|塔防|防御塔).*(?:转向|瞄准|转身|转速|跟踪|追踪|高速敌人)|炮塔跟踪/],
  ['trigger-loop', /无限循环|无限连锁|循环触发|反复触发|无限触发/],
];
export const applicableGenres = {
  'fixed-hand': ['cards'], 'joint-draw': ['cards'], redraw: ['cards'],
  'skill-tree': ['rpg','roguelike'], tracking: ['tower-defense'],
  'trigger-loop': ['cards','match3','roguelike','rpg'],
};
export const mechanismIds = patterns.map(([id]) => id);

// 否定词直接放在机制词前面时（“没有固定起手”“不能换牌”“无保底”），不要把机制当成已采用。
const NEGATED = /(?:没有|没|无|并非|不是|不存在|不设|未设|不会|不能|不可|不允许|不支持|无需|不需要|禁止|取消|移除|去掉|排除|不含|不考虑|不采用|无法|不|未|without|not|no)(?:\s|[^\s，。；,.;!?]){0,4}$/i;
function negatedAt(text, index) {
  return NEGATED.test(text.slice(Math.max(0, index - 12), index));
}
function liveMatch(pattern, text) {
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
  for (const m of text.matchAll(re)) {
    if (m[0] && !negatedAt(text, m.index)) return true;
  }
  return false;
}
export function route(text, genres, draw) {
  const isDraw = draw || genres.includes('cards') || /起手|抽牌|抽到|发牌|牌库|卡手/.test(text);
  const positive = text.replace(/(?:不能|不允许|不可|无需|禁止|不支持|没有|无|不)(?:进行|再次)?(?:换牌|重抽|洗回|mulligan)/g, '');
  const selected = patterns.find(([, re], i) => (i >= 3 || isDraw) && liveMatch(re, positive))?.[0];
  if (draw) {
    if (draw.drawMode === 'fixed') return {pattern:'fixed-hand'};
    if (draw.requirement === 'all_of' || draw.components?.length > 1) return {pattern:'joint-draw'};
    if (draw.redrawAllowed) return {pattern:'redraw'};
    if (liveMatch(/有放回|放回后|加权|保底|指定牌序/, positive)) return { conflict:'非均匀或有放回抽样需要其他模型。' };
  }
  if (selected) return { pattern: selected };
  if (/云存档|服务器部署|网络同步|编译器|数据库脚本/.test(text)) return { stop: '当前策划库不覆盖该工程任务。' };
  if (/音效|拟音|配乐|声音设计|混音/.test(text)) {
    return { stop: '请用 luna_knowledge_search 查 audio 标签，核对声音提示与混音规则。', tag: 'audio' };
  }
  return {};
}
