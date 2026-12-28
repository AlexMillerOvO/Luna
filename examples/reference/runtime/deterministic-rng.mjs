// 确定性随机的最小可运行样例。零依赖，node 直接运行。
import assert from 'node:assert/strict';

// FNV-1a：把字符串种子稳定地映射为 uint32，不依赖 Math.random。
export function hashSeed(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// mulberry32：状态只有 32 位，周期 2^32，适合原型里的逻辑随机。
export function createRng(seed = 1) {
  let state = (typeof seed === 'string' ? hashSeed(seed) : Number(seed)) >>> 0;
  const rng = {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(min, max) {
      assert.ok(Number.isInteger(min) && Number.isInteger(max) && min <= max, 'int 需要整数区间');
      return min + Math.floor(rng.next() * (max - min + 1));
    },
    pick(list) {
      assert.ok(list.length > 0, 'pick 不能用于空数组');
      return list[Math.floor(rng.next() * list.length)];
    },
    shuffle(list) {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
    snapshot() { return state; },
    restore(saved) { state = saved >>> 0; },
  };
  return rng;
}

const take = (rng, count) => Array.from({ length: count }, () => rng.next());

// 同一数字种子必须产生同一序列，且每个值落在 [0, 1)。
const seqA = take(createRng(123), 10);
const seqB = take(createRng(123), 10);
assert.deepEqual(seqA, seqB);
// 固定向量：实现一旦改动，第一页结果就变，可当作算法版本的回归锚点。
assert.deepEqual(seqA.slice(0, 3), [
  0.7872516233474016,
  0.1785435655619949,
  0.49531551403924823,
]);
for (const value of seqA) assert.ok(value >= 0 && value < 1);
console.log('ok same seed repeats', seqA[0].toFixed(6));

// 不同种子必须产生不同序列；字符串种子也稳定。
assert.notDeepEqual(seqA, take(createRng(124), 10));
assert.deepEqual(take(createRng('level-1'), 5), take(createRng('level-1'), 5));
console.log('ok string seed stable');

// 快照恢复：存档里只需保存 32 位 state。
const rng = createRng(7);
take(rng, 6);
const saved = rng.snapshot();
const tail = take(rng, 4);
rng.restore(saved);
assert.deepEqual(take(rng, 4), tail);
console.log('ok state snapshot restores tail');

// 区间、洗牌与分布粗检。
const rolls = Array.from({ length: 6000 }, () => rng.int(1, 6));
assert.ok(rolls.every((n) => Number.isInteger(n) && n >= 1 && n <= 6));
assert.deepEqual([...new Set(rolls)].sort(), [1, 2, 3, 4, 5, 6]);
const deck = rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8]);
assert.deepEqual([...deck].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8]);
assert.notDeepEqual(deck, [1, 2, 3, 4, 5, 6, 7, 8]);
const sample = take(createRng('balance-check'), 20000);
const mean = sample.reduce((sum, value) => sum + value, 0) / sample.length;
assert.ok(mean > 0.48 && mean < 0.52, `均值偏离均匀分布：${mean}`);
console.log(`ok bounds and mean ${mean.toFixed(4)}`);
