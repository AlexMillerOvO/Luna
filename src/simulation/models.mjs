// 所有输入不超过一千万，乘积及总时长在安全整数范围内。第一发在 t=0。
export function combatEstimate(input) {
  const { hp, damage, magazine, intervalMs, extraReloadMs, targetMs } = input;
  const hits = Math.ceil(hp / damage);
  const reloads = Math.floor((hits - 1) / magazine);
  const ttkMs = (hits - 1) * intervalMs + reloads * extraReloadMs;
  const result = {
    input, hits, reloads, ttkMs, overkill: hits * damage - hp,
    assumptions: '首发立即命中，满弹匣起手，恒定伤害，全命中，无回复或阶段切换。实际瞄准和移动耗时另测。',
    source: 'design/17_combat#ttk',
  };
  if (targetMs !== undefined) {
    result.withinTarget = ttkMs <= targetMs;
    // 单调搜索时间窗能容纳的最多命中数，含刚好压线的一发。
    let low = 1, high = 1 + Math.floor(targetMs / intervalMs);
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      const ms = (mid - 1) * intervalMs + Math.floor((mid - 1) / magazine) * extraReloadMs;
      if (ms <= targetMs) low = mid;
      else high = mid - 1;
    }
    result.minDamageForTarget = Math.ceil(hp / low);
    result.nextTest = result.withinTarget
      ? '理想耗时达标。用移动靶核对实际耗时，单独记录脱靶与换位。'
      : '保持射速与弹匣不变，对照测试单发伤害 ' + result.minDamageForTarget + '。同时检查低生命敌人是否失去反制窗口。';
  }
  return result;
}

export function economyEstimate(input) {
  const { opening, income, expense, price, targetRuns } = input;
  const net = income - expense;
  const gap = Math.max(0, price - opening);
  const runs = gap === 0 ? 0 : net > 0 ? Math.ceil(gap / net) : null;
  const result = {
    input, net, runs, reachable: runs !== null,
    balanceAtPurchase: runs === null ? null : opening + runs * net,
    assumptions: '开局和每局结算后可购买。先领固定收入，再付必要支出，无其他消费、借贷、上限或一次性奖励。金额用最小整数单位。余额指购买前。',
    source: 'design/16_economy#afford',
  };
  if (targetRuns !== undefined) {
    result.withinTarget = runs !== null && runs <= targetRuns;
    result.minNetForTarget = gap === 0 ? 0 : targetRuns ? Math.ceil(gap / targetRuns) : null;
  }
  if (gap && targetRuns === 0) result.nextTest = '要在开局购买，还差 ' + gap + '。对照测试降低首件价格与提高初始余额。';
  else if (result.withinTarget === false) result.nextTest =
    '固定售价和初始余额，每局至少净得 ' + result.minNetForTarget + ' 才能按期购买。另测低收益路径和长期结余。';
  else if (runs === null) result.nextTest = '当前路径无法攒够。先验证零余额恢复路线，再比较降低必需支出与提高收入。';
  else result.nextTest = '分开记录买得起与愿意购买的时点，核对失败路线。';
  return result;
}

// 未命中概率是连续抽中非目标牌的条件概率乘积。对数累加避免极小命中率相减失真。
function chance(deck, usable, hand) {
  if (hand > deck - usable) return 1;
  let logMiss = 0;
  for (let i = 0; i < hand; i++) logMiss += Math.log1p(-usable / (deck - i));
  return -Math.expm1(logMiss) || 0;
}

export function drawEstimate(input) {
  const { deck, usable, hand } = input;
  if (usable > deck || hand > deck) throw new Error('可用牌数和起手张数均不能超过牌库大小');
  const probability = chance(deck, usable, hand);
  const withOneMore = usable < deck ? chance(deck, usable + 1, hand) : null;
  return {
    input, probability, withOneMore, source: 'design/24_cards#tuning',
    assumptions: '均匀洗牌，无放回、无换牌。每张可用牌都能独立启动。结果为至少抽到一张的概率，范围 0 到 1。',
    nextTest: withOneMore === null ? '牌库已全部可用。另测费用和目标限制。'
      : '保持牌库大小，将一张非启动牌替换为启动牌，对比起手命中率及中后期抽牌质量。',
  };
}

export function coverageEstimate(input) {
  const { windowMs, firstHitMs, intervalMs, damage } = input;
  // 进入时刻计入，离开时刻不计。firstHitMs 已经包含锁定和首发飞行时间。
  const hits = windowMs <= firstHitMs ? 0 : Math.ceil((windowMs - firstHitMs) / intervalMs);
  const nextHitMs = firstHitMs + hits * intervalMs;
  return {
    input, hits, totalDamage: hits * damage, extraMsForNextHit: nextHitMs + 1 - windowMs,
    source: 'design/25_tower-defense#tuning',
    assumptions: '单个目标、单段覆盖、固定命中间隔，离开时刻不计命中。整毫秒结算，不切换目标，不考虑提前击杀。',
    nextTest: '对比覆盖 ' + nextHitMs + ' 与 ' + (nextHitMs + 1) + ' 毫秒两条路径，核对离开边界的命中顺序。',
  };
}

// 线性成长的首次跨档。只计算端点，避免逐级构造上下文。
export function growthEstimate({ base, step, levels, target }) {
  const first = base >= target ? 0 : step ? Math.ceil((target - base) / step) : Infinity;
  return { final: base + levels * step, firstLevel: first <= levels ? first : null,
    source: 'design/15_balance#curve',
    assumptions: '从 0 级起，每次固定增量。无乘区、封顶或重置。' };
}

// 有向图可达性，不把消耗钥匙、动态开门等状态依赖简化为静态可达结论。
export function pathEstimate({ start, goal, edges }) {
  const outgoing = new Map();
  for (const { from, to } of edges) {
    if (!outgoing.has(from)) outgoing.set(from, []);
    outgoing.get(from).push(to);
  }
  const queue = [start], distances = new Map([[start, 0]]);
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    if (node === goal) break;
    for (const next of outgoing.get(node) ?? []) if (!distances.has(next)) {
      distances.set(next, distances.get(node) + 1);
      queue.push(next);
    }
  }
  return { reachable: distances.has(goal), steps: distances.get(goal) ?? null,
    source: 'design/18_level#gates',
    assumptions: '仅检查给定静态有向边，不含消耗资源或动态机关。' };
}
