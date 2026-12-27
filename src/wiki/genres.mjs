// 章节名是稳定 id。只匹配明确品类名称，避免将“角色”“经营压力”“抽牌”误当品类。
export const genreNames = new Map([
  ['rpg', ['角色扮演', 'arpg', 'jrpg', 'crpg', 'role-playing game']],
  ['roguelike', ['roguelite', 'rogue-like', 'rogue-lite', '肉鸽', '类rogue']],
  ['slg', ['战略游戏', '策略战争', '战争策略', '4x']],
  ['management', ['模拟经营', '经营模拟', 'management sim', 'tycoon']],
  ['match3', ['三消', '消消乐', 'match-3', 'match three']],
  ['cards', ['卡牌', '牌组构筑', 'card game', 'card', 'deckbuilding', 'deckbuilder', 'deck-building', 'ccg', 'tcg']],
  ['tower-defense', ['塔防', 'tower defense', 'tower defence', 'tower-defence', 'td']],
]);

const aliases = new Map();
for (const [id, names] of genreNames) {
  for (const name of [id, ...names]) aliases.set(name, id);
}
const normalize = s => s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');

export function selectGenres(goal, explicit, required) {
  if (explicit) {
    const ids = explicit.map(name => {
      const id = aliases.get(normalize(name));
      if (!id) throw new Error('不支持的品类 ' + name + '，可用 ' + [...genreNames.keys()].join(', '));
      return id;
    });
    if (new Set(ids).size !== ids.length) throw new Error('品类重复，请检查别名');
    if (required.some(id => !ids.includes(id))) throw new Error('genres 必须包含测算对应的品类 ' + required.join(', '));
    return { ids, mode: 'explicit' };
  }

  const text = normalize(goal);
  const hits = [];
  for (const [term, id] of aliases) {
    // 词库中的英文别名只包含字母数字、空格和连字符，中文与英文相邻时仍可命中。
    const at = /^[a-z0-9 -]+$/.test(term)
      ? text.search(new RegExp('(?<![a-z0-9])' + term + '(?![a-z0-9])'))
      : text.indexOf(term);
    if (at !== -1 && !/(?:不要|不是|不做|去掉|排除|不含|不考虑|不需要|不采用|without |not )\s*$/.test(text.slice(0, at))) {
      hits.push({ id, at });
    }
  }
  const ids = [...new Set(hits.sort((a, b) => a.at - b.at).map(x => x.id).concat(required))];
  // 多品类比较不替用户选择主品类。仅保留数值输入必须使用的模型。
  if (ids.length > 2) return { ids: required, mode: 'ambiguous', candidates: ids };
  return { ids, mode: hits.length ? 'keywords' : 'metrics' };
}

