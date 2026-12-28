// 路线样例：pathEstimate 只按输入的有向边做 BFS，不推断反向边。
import assert from 'node:assert/strict';
import { pathEstimate } from '../../../src/simulation/models.mjs';

const edges = [
  { from: 'A', to: 'B' },
  { from: 'A', to: 'C' },
  { from: 'B', to: 'D' },
  { from: 'C', to: 'D' },
  { from: 'C', to: 'E' },
];
const shortest = pathEstimate({ start: 'A', goal: 'D', edges });
assert.equal(shortest.reachable, true);
assert.equal(shortest.steps, 2, 'A->B->D 或 A->C->D');
assert.equal(shortest.source, 'design/18_level#gates');
assert.match(shortest.assumptions, /静态有向边/);
console.log('ok shortest directed path A to D is 2 steps');

// 有向边不能反向走：只有 A->B 时 B 到 A 不可达。
const oneWay = [{ from: 'A', to: 'B' }];
const oneWayReverse = pathEstimate({ start: 'B', goal: 'A', edges: oneWay });
assert.equal(oneWayReverse.reachable, false);
assert.equal(oneWayReverse.steps, null);

// 双向通行必须显式给两条边；给齐后可往返且各算 1 步。
const bidirectional = [{ from: 'A', to: 'B' }, { from: 'B', to: 'A' }];
assert.equal(pathEstimate({ start: 'A', goal: 'B', edges: bidirectional }).steps, 1);
const bidirectionalReverse = pathEstimate({ start: 'B', goal: 'A', edges: bidirectional });
assert.equal(bidirectionalReverse.steps, 1);
assert.equal(pathEstimate({ start: 'A', goal: 'A', edges: bidirectional }).steps, 0);
console.log('ok undirected behavior requires explicit edges in both directions');

// 环路与自环不会让 BFS 循环：A->B->C->A，另有 C->D。
const cyclic = [
  { from: 'A', to: 'A' },
  { from: 'A', to: 'B' },
  { from: 'B', to: 'C' },
  { from: 'C', to: 'A' },
  { from: 'C', to: 'D' },
];
const throughCycle = pathEstimate({ start: 'A', goal: 'D', edges: cyclic });
assert.equal(throughCycle.reachable, true);
assert.equal(throughCycle.steps, 3, 'A->B->C->D，自环不缩短路径');
const backThroughCycle = pathEstimate({ start: 'D', goal: 'A', edges: cyclic });
assert.equal(backThroughCycle.reachable, false, '环路中 D 没有出边');
assert.equal(backThroughCycle.steps, null);
assert.equal(pathEstimate({ start: 'A', goal: 'A', edges: cyclic }).steps, 0);
console.log('ok cycles and self-loops terminate with shortest distances');

// 不可达与未知节点都返回 false/null，起点等于终点即使在空图中也是 0 步。
const isolated = pathEstimate({ start: 'start', goal: 'goal', edges: [] });
assert.equal(isolated.reachable, false);
assert.equal(isolated.steps, null);
const same = pathEstimate({ start: 'start', goal: 'start', edges: [] });
assert.equal(same.reachable, true);
assert.equal(same.steps, 0);
const unknownStart = pathEstimate({ start: 'X', goal: 'A', edges });
assert.equal(unknownStart.reachable, false);
assert.equal(unknownStart.steps, null);
console.log('ok unreachable and start-equals-goal cases');

// BFS 取最少边数：直连 1 步，绕行链再长也不会被选中。
const shortcut = [
  { from: 'S', to: 'M1' }, { from: 'M1', to: 'M2' }, { from: 'M2', to: 'M3' },
  { from: 'M3', to: 'T' }, { from: 'S', to: 'T' },
];
const direct = pathEstimate({ start: 'S', goal: 'T', edges: shortcut });
assert.equal(direct.steps, 1);

// 重复边与无关分支不改变结果，入队时不重复访问节点。
const duplicated = [
  { from: 'A', to: 'B' }, { from: 'A', to: 'B' }, { from: 'A', to: 'Z' },
  { from: 'Z', to: 'Z' }, { from: 'B', to: 'D' },
];
const dedup = pathEstimate({ start: 'A', goal: 'D', edges: duplicated });
assert.equal(dedup.reachable, true);
assert.equal(dedup.steps, 2, 'A->B->D，重复边不增加步数');
console.log('ok BFS prefers fewest edges and ignores duplicate edges');

// 只做静态可达性：模型不读取钥匙、机关或资源状态。
const gated = pathEstimate({
  start: 'entrance', goal: 'vault',
  edges: [{ from: 'entrance', to: 'vault' }],
});
assert.equal(gated.reachable, true, '静态边存在即返回可达，钥匙门需另行枚举状态');
assert.deepEqual(Object.keys(gated).sort(), ['assumptions', 'reachable', 'source', 'steps']);
console.log('ok static graph only: key and switch states are out of scope');
