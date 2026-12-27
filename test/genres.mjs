import assert from 'node:assert/strict';
import { designPages } from '../src/wiki/query.mjs';

// design/index.md 约定：7 个品类 × 6 个锚点，各条第一个关键词依次对应六个策划领域。
const pages = designPages();
const anchors = ['overview', 'tuning', 'resources', 'encounters', 'pitfalls', 'acceptance'];
const domains = ['gameplay', 'balance', 'economy', 'combat', 'level', 'psychology'];
const genres = ['rpg', 'roguelike', 'slg', 'management', 'match3', 'cards', 'tower-defense'];
for (const genre of genres) {
  const rows = pages.filter(p => p.tags[0] === genre);
  assert.equal(rows.length, 6, `${genre} 应有 6 个切片`);
  for (const [i, anchor] of anchors.entries()) {
    const page = rows.find(p => p.id.endsWith('#' + anchor));
    assert.ok(page, `${genre}/${anchor} 缺失`);
    assert.equal(page.tags[1], anchor);
    assert.equal(page.tags[2], domains[i], `${page.id} 的领域应为 ${domains[i]}`);
  }
}
console.log(`✓ ${genres.length} 个品类 × 6 个锚点的领域映射一致`);
