// 可玩循环端到端证明的最小样例：Ready → Running → 动作改变进度 → Won → 重开
// → 再次 Running → 动作 → Lost，并检测重开后的旧局分数/实体残留。
// 零依赖，仅用 Node 内置模块；在仓库根运行 node examples/reference/verification/loop-proof.mjs 退出 0。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const CFG = Object.freeze({ goal: 3, timeLimit: 5, pointsPerAction: 10 });

// 单局状态与跨局会话计数分开：重开只清单局字段，会话计数保留用于核对。
function createGame(options = {}) {
  const {
    leakScoreOnRestart = false,
    leakEntitiesOnRestart = false,
  } = options;
  const freshRun = () => ({
    phase: 'Ready',
    progress: 0,
    timeLeft: CFG.timeLimit,
    score: 0,
    entities: [],
  });
  let run = freshRun();
  let nextEntityId = 0;
  const session = { runsStarted: 0, wins: 0, losses: 0 };
  const phases = [run.phase];

  function enter(phase) {
    run.phase = phase;
    phases.push(phase);
  }

  function startRun() {
    if (run.phase !== 'Ready') throw new Error(`cannot start from ${run.phase}`);
    session.runsStarted += 1;
    nextEntityId = 0;
    enter('Running');
  }

  function act() {
    if (run.phase !== 'Running') throw new Error(`cannot act from ${run.phase}`);
    run.progress = Math.min(CFG.goal, run.progress + 1);
    run.score += CFG.pointsPerAction;
    run.entities.push(`e${++nextEntityId}`);
    if (run.progress >= CFG.goal) {
      enter('Won');
      session.wins += 1;
    }
  }

  function tick(seconds) {
    if (run.phase !== 'Running') throw new Error(`cannot tick from ${run.phase}`);
    run.timeLeft = Math.max(0, run.timeLeft - seconds);
    if (run.timeLeft === 0) {
      enter('Lost');
      session.losses += 1;
    }
  }

  function restart() {
    if (run.phase !== 'Won' && run.phase !== 'Lost') {
      throw new Error(`cannot restart from ${run.phase}`);
    }
    const leakedScore = leakScoreOnRestart ? run.score : 0;
    const leakedEntities = leakEntitiesOnRestart ? run.entities.slice() : [];
    run = freshRun();
    run.score = leakedScore;
    run.entities = leakedEntities;
    nextEntityId = leakedEntities.length;
    phases.push('Ready');
  }

  return {
    get run() {
      return { ...run, entities: run.entities.slice() };
    },
    session,
    phases,
    startRun,
    act,
    tick,
    restart,
  };
}

// 重开后的干净状态检测：任一旧局字段未清零就抛出，而不是只在报告里写“已清理”。
function assertFreshRun(game, where) {
  const { phase, progress, score, entities, timeLeft } = game.run;
  const residue = [];
  if (phase !== 'Ready') residue.push(`phase=${phase}`);
  if (progress !== 0) residue.push(`progress=${progress}`);
  if (score !== 0) residue.push(`score=${score}`);
  if (entities.length !== 0) residue.push(`entities=${entities.length}`);
  if (timeLeft !== CFG.timeLimit) residue.push(`timeLeft=${timeLeft}`);
  assert.deepEqual(residue, [], `${where}: 重开后残留 ${residue.join(', ')}`);
}

// 证据新鲜度：evidence.verifiedAt 必须严格晚于它所声称验证的最新源码 mtime，
// 且 sourceDigest 必须等于按当前来源清单复算的摘要。
function digestSources(sources) {
  const hash = createHash('sha256');
  for (const source of [...sources].sort((a, b) => a.path.localeCompare(b.path))) {
    hash.update(`${source.path}\0${source.mtimeMs}\0${source.digest}\n`);
  }
  return hash.digest('hex');
}

function assertFreshEvidence(evidence, sources) {
  assert.ok(Array.isArray(sources) && sources.length > 0, '至少需要一个源码来源');
  const latest = Math.max(...sources.map((source) => source.mtimeMs));
  const verifiedAt = typeof evidence.verifiedAt === 'number'
    ? evidence.verifiedAt
    : Date.parse(evidence.verifiedAt);
  assert.ok(Number.isFinite(verifiedAt), 'verifiedAt 必须可解析为时间');
  assert.ok(
    verifiedAt > latest,
    `证据过期: verifiedAt=${new Date(verifiedAt).toISOString()} 不晚于最新源码 mtime=${new Date(latest).toISOString()}`,
  );
  assert.equal(
    evidence.sourceDigest,
    digestSources(sources),
    '证据 sourceDigest 与当前源码摘要不一致',
  );
}

// ---- 第一局：Ready → Running → 动作改变进度 → Won ----
const game = createGame();
assert.equal(game.run.phase, 'Ready');
assert.equal(game.run.progress, 0);
assert.equal(game.run.score, 0);
assert.equal(game.run.entities.length, 0);
assert.equal(game.run.timeLeft, CFG.timeLimit);

game.startRun();
assert.equal(game.run.phase, 'Running');
assert.equal(game.session.runsStarted, 1);

game.act();
assert.equal(game.run.phase, 'Running');
assert.equal(game.run.progress, 1);
assert.equal(game.run.score, 10);
assert.deepEqual(game.run.entities, ['e1']);

game.act();
game.act();
assert.equal(game.run.phase, 'Won');
assert.equal(game.run.progress, CFG.goal);
assert.equal(game.run.score, 30);
assert.equal(game.run.entities.length, 3);
assert.equal(game.session.wins, 1);
assert.throws(() => game.startRun(), /cannot start from Won/);

// ---- 重开：单局字段清零，会话级累计计数保留 ----
game.restart();
assertFreshRun(game, 'win 后重开');
assert.equal(game.session.wins, 1, '会话级累计计数不应被重开清零');
assert.equal(game.session.runsStarted, 1);

// ---- 第二局：另一条路径（Running → 动作 → 超时落败），确认没有旧局残留 ----
game.startRun();
assert.equal(game.run.phase, 'Running');
assert.equal(game.session.runsStarted, 2);
game.act();
assert.equal(game.run.progress, 1);
assert.equal(game.run.score, 10, '第二局首次动作后是 10 分，不是上一局的 30 分');
assert.equal(game.run.entities.length, 1);
assert.deepEqual(game.run.entities, ['e1']);

game.tick(CFG.timeLimit);
assert.equal(game.run.phase, 'Lost');
assert.equal(game.run.timeLeft, 0);
assert.equal(game.run.score, 10);
assert.equal(game.run.entities.length, 1);
assert.equal(game.session.losses, 1);
assert.throws(() => game.act(), /cannot act from Lost/);

// ---- 从失败结局也能干净重开 ----
game.restart();
assertFreshRun(game, 'lose 后重开');
assert.deepEqual(game.phases, ['Ready', 'Running', 'Won', 'Ready', 'Running', 'Lost', 'Ready']);

// ---- 反例：模拟忘记清零的变体，检测器必须抛出 ----
const leaky = createGame({ leakScoreOnRestart: true, leakEntitiesOnRestart: true });
leaky.startRun();
leaky.act();
leaky.act();
leaky.act();
assert.equal(leaky.run.phase, 'Won');
leaky.restart();
assert.throws(
  () => assertFreshRun(leaky, '泄漏变体'),
  (error) => /重开后残留/.test(error.message)
    && /score=30/.test(error.message)
    && /entities=3/.test(error.message),
);

// ---- 证据新鲜度：时间更晚且摘要一致才通过；同刻/更早或摘要变化都拒绝 ----
const sources = [
  { path: 'src/game-loop.js', mtimeMs: Date.parse('2026-12-28T10:00:00.000Z'), digest: 'a'.repeat(64) },
  { path: 'src/hud.js', mtimeMs: Date.parse('2026-12-28T10:00:01.000Z'), digest: 'b'.repeat(64) },
];
const evidence = {
  verifiedAt: '2026-12-28T10:00:01.100Z',
  sourceDigest: digestSources(sources),
};
assertFreshEvidence(evidence, sources);
assert.throws(
  () => assertFreshEvidence({ ...evidence, verifiedAt: '2026-12-28T10:00:01.000Z' }, sources),
  /证据过期/,
);
assert.throws(
  () => assertFreshEvidence({ ...evidence, sourceDigest: 'c'.repeat(64) }, sources),
  /sourceDigest/,
);

const finalCounts = {
  runsStarted: game.session.runsStarted,
  wins: game.session.wins,
  losses: game.session.losses,
};
assert.deepEqual(finalCounts, { runsStarted: 2, wins: 1, losses: 1 });

console.log('ok ready: initial phase=Ready progress=0 score=0 entities=0');
console.log('ok round 1: progress 0 -> 1 -> 3, score=30, entities=3, phase=Won; start while Won rejected');
console.log('ok restart after win: Ready, progress=0, score=0, entities=0, timeLeft=5; session wins=1 kept');
console.log('ok round 2: Running, progress 0 -> 1, score=10 (not leaked 30), entities=1, phase=Lost');
console.log('ok restart after lose: Ready and clean; roundsStarted=2 wins=1 losses=1');
console.log('ok residue detector: leaky restart rejected with score=30, entities=3');
console.log('ok evidence freshness: later timestamp plus matching digest accepted; same-time timestamp and digest mismatch rejected');
