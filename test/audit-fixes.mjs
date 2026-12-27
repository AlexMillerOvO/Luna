// 2026-12-27 审计修复的回归用例。每个用例对应报告里的一条发现。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateProbe } from '../src/gates.mjs';
import { summarize } from '../src/simulation/statistics.mjs';
import { conflict } from '../src/simulation/conditions.mjs';
import { designBrief } from '../src/wiki/brief.mjs';
import { search } from '../src/wiki/query.mjs';
import { checkProject } from '../src/core/check.mjs';
import { impact } from '../src/simulation/project.mjs';
import { tools } from '../src/core/operations.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '..');
const LUNA = path.join(pkg, 'bin', 'luna.mjs');
const EXAMPLE = path.join(pkg, 'examples', 'orchestration');
const fresh = prefix => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
const cli = (args, cwd) => spawnSync(process.execPath, [LUNA, ...args], { cwd, encoding: 'utf8' });
const write = (dir, rel, value) => {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
};
let passed = 0;
const ok = name => { console.log('✓ ' + name); passed++; };

// P1-2 timeout 错误信息要输出真实上限
assert.throws(() => validateProbe({
  id: 'x', run: ['node', 'a.js'], counterexample: ['node', 'b.js'],
  assert: { path: 'v', equals: true }, timeout_ms: 30001,
}), /1–30000 间的整数/);
assert.throws(() => validateProbe({
  id: 'x', run: ['node', 'a.js'], counterexample: ['node', 'b.js'],
  assert: { path: 'v', equals: true }, timeout_ms: 90001, browser: true,
}), /1–90000 间的整数/);
ok('timeout_ms 错误信息已插值');

// P1-10 只用均值判定 → 要求 95% CI 全区间；样本不足不判 supported
const sample = value => ({ value });
const decide = observations => summarize({ operator: 'lte', target: 10, minSamples: 30, observations });
assert.equal(decide([sample(10)]).outcome, 'insufficient');
assert.equal(decide(Array.from({ length: 30 }, () => sample(10))).outcome, 'supported');
assert.equal(decide(Array.from({ length: 30 }, () => sample(20))).outcome, 'not_supported');
const noisy = [...Array.from({ length: 15 }, () => sample(0)), ...Array.from({ length: 15 }, () => sample(18))];
assert.equal(decide(noisy).outcome, 'inconclusive');
assert.equal(decide(noisy).groups.default.outcome, 'inconclusive');
assert.equal(decide(Array.from({ length: 30 }, () => sample(10))).groups.default.outcome, 'supported');
assert.equal(decide(Array.from({ length: 30 }, () => sample(10))).minEvidence, 30);
const experimentTool = tools.find(t => t.name === 'luna_experiment');
assert.equal(experimentTool.inputSchema.properties.minSamples.minimum, 30);
ok('实验用 95% 区间判定，minSamples 至少 30');

// P1-5 否定语义：没有固定起手 / 敌人无法回血 不再是触发机制
assert.equal(conflict({ combat: true }, '敌人无法回血，请算输出', {}), undefined);
assert.equal(conflict({ combat: true }, '敌人有护盾', {}).model, 'combat');
const draw = { drawMode: 'random', requirement: 'any_of', redrawAllowed: false, deck: 30, usable: 6, hand: 5 };
const noKb = path.join(fresh('luna-fix-kb-'), 'none');
const negated = designBrief(noKb, {
  goal: '我们没有固定起手，起手是随机抽的，请算一下起手概率', genres: ['cards'], draw,
});
assert.equal(negated.status, 'ok');
assert.ok(Math.abs(negated.estimates.draw.probability - 0.7017388741526673) < 1e-9);
const noPity = designBrief(noKb, { goal: '抽牌没有保底，起手 5 张', genres: ['cards'], draw });
assert.notEqual(noPity.status, 'conflict');
ok('否定语义不再误判固定起手与回血');

// P1-6/P1-7/P1-8 status 与 selection 拆分，品类/关键词回退
assert.equal(designBrief(noKb, { goal: '卡牌游戏怎么设计？', genres: ['cards'] }).status, 'ok');
assert.equal(designBrief(noKb, { goal: '卡牌游戏怎么设计？', genres: ['cards'] }).decisions[0].citation.id,
  'design/24_cards#overview');
const cardWords = designBrief(noKb, { goal: '打牌时总是卡手，起手抽不到关键牌' });
assert.equal(cardWords.status, 'ok');
assert.deepEqual(cardWords.genres, ['cards']);
const metricOnly = designBrief(noKb, {
  goal: 'xyz', combat: { hp: 100, damage: 10, intervalMs: 200, magazine: 5, extraReloadMs: 500 },
});
assert.equal(metricOnly.status, 'ok');
assert.equal(metricOnly.selection, 'metric');
const conflictOut = designBrief(noKb, {
  goal: 'boss 有护盾', focus: ['combat'],
  combat: { hp: 100, damage: 10, intervalMs: 200, magazine: 5, extraReloadMs: 500 },
});
assert.equal(conflictOut.status, 'conflict');
assert.equal(conflictOut.selection, undefined);
assert.equal(conflictOut.genreSelection, 'metrics');
ok('status/selection 拆开，显式品类与卡手词能回退到品类总览');

// P1-4 search limit 不再被截到 3；full 也返回 nextOffset
const cardResult = search(noKb, { detail: 'card', limit: 5 });
assert.equal(cardResult.items.length, 5);
const fullResult = search(noKb, { detail: 'full', limit: 5 });
assert.equal(fullResult.items.length, 5);
assert.equal(fullResult.nextOffset, 5);
ok('knowledge_search 的 limit 生效，full 有 nextOffset');

// P0-3 项目模型 targetMs / targetRuns 与可选估算块进入 baseline/candidate
const modelDir = fresh('luna-fix-model-');
fs.mkdirSync(path.join(modelDir, 'docs'), { recursive: true });
const modelFile = path.join(pkg, 'examples', 'design', 'design-model.json');
fs.copyFileSync(modelFile, path.join(modelDir, 'docs', 'design-model.json'));
const baseline = impact({ root: modelDir }, {});
assert.equal(baseline.baseline.combatWithinTarget, false);
assert.equal(baseline.baseline.minDamageForTarget, 19);
const candidate = impact({ root: modelDir }, { combat: { damage: 19 } });
assert.equal(candidate.candidate.combatWithinTarget, true);
assert.equal(candidate.delta.ttkMs, -160);
assert.ok(candidate.affected.includes('combatWithinTarget'));
const withExtras = JSON.parse(fs.readFileSync(modelFile, 'utf8'));
withExtras.draw = { deck: 30, usable: 6, hand: 5 };
withExtras.growth = { base: 0, step: 10, levels: 5, target: 45 };
fs.writeFileSync(path.join(modelDir, 'docs', 'design-model.json'), JSON.stringify(withExtras));
const extras = impact({ root: modelDir }, {});
assert.ok(Math.abs(extras.baseline.drawProbability - 0.7017388741526673) < 1e-9);
assert.equal(extras.baseline.growthFirstLevel, 5);
assert.equal(extras.baseline.purchaseSeconds, 22.8);
ok('targetMs/targetRuns 与 draw/growth 估算进入 baseline/candidate/delta');

// P0-4 CLI 接受带尾斜杠的 --scopes；--rev 缺值时是用法错误
const teamDir = fresh('luna-fix-team-');
fs.mkdirSync(path.join(teamDir, 'src', 'input'), { recursive: true });
assert.equal(cli(['team', 'init', '--by', 'lead'], teamDir).status, 0);
const created = cli(['team', 'create', 'X', '--by', 'lead', '--scopes', 'src/input/'], teamDir);
assert.equal(created.status, 0, created.stderr);
const state = JSON.parse(fs.readFileSync(path.join(teamDir, '.team', 'state.json'), 'utf8'));
const taskX = Object.values(state.tasks).find(t => t.subject === 'X');
assert.deepEqual(taskX.writeScopes, ['src/input']);
cli(['team', 'create', 'Y', '--by', 'lead'], teamDir);
const missingRev = cli(['team', 'claim', 'task-2', '--by', 'd1', '--rev'], teamDir);
assert.equal(missingRev.status, 2);
assert.match(missingRev.stderr, /缺少 --rev/);
ok('--scopes 名路径归一化，--rev 缺值被拒');

// P0-2 必引知识：认领后 submit 不传 knowledge 必须被拒
const proj = fresh('luna-fix-knowledge-');
fs.cpSync(EXAMPLE, proj, { recursive: true, filter: src => path.basename(src) !== '.DS_Store' });
const roleFile = path.join(proj, 'roles', 'D4.json');
const role = JSON.parse(fs.readFileSync(roleFile, 'utf8'));
role.knowledge = ['design/12_subsystems#input-pause'];
fs.writeFileSync(roleFile, JSON.stringify(role, null, 2));
assert.equal(cli(['team', 'init', '--by', 'lead'], proj).status, 0);
assert.equal(cli(['team', 'create', 'k', '--manifestRole', 'D4', '--scopes', 'src/input', '--by', 'lead'], proj).status, 0);
const claim = cli(['team', 'claim', 'task-1', '--by', 'D4', '--rev', '1'], proj);
assert.equal(claim.status, 0, claim.stderr);
const taskState = JSON.parse(fs.readFileSync(path.join(proj, '.team', 'state.json'), 'utf8')).tasks['task-1'];
write(proj, 'data.json', { hp: 100, state: 'paused' });
const withoutKnowledge = cli(['submit', 'D4', 'player-state', 'data.json', '--rev', '0',
  '--taskId', 'task-1', '--runId', taskState.runId], proj);
assert.equal(withoutKnowledge.status, 1);
assert.match(withoutKnowledge.stderr, /缺少必引知识 design\/12_subsystems#input-pause/);
const withKnowledge = cli(['submit', 'D4', 'player-state', 'data.json', '--rev', '0',
  '--taskId', 'task-1', '--runId', taskState.runId,
  '--knowledge', JSON.stringify([{ id: 'design/12_subsystems#input-pause', rev: 1 }])], proj);
assert.equal(withKnowledge.status, 0, withKnowledge.stderr);
ok('认领后的必引知识不能省略');

// P1-1 playable=false 时 releaseBlockers 必须给出原因
const plain = fresh('luna-fix-blockers-');
fs.cpSync(EXAMPLE, plain, { recursive: true, filter: src => path.basename(src) !== '.DS_Store' });
write(plain, 'data.json', { hp: 100, state: 'paused' });
assert.equal(cli(['submit', 'D4', 'player-state', 'data.json', '--rev', '0'], plain).status, 0);
fs.rmSync(path.join(plain, 'data.json'));
const { report } = checkProject(plain, { runProbes: true });
const orchestration = report.orchestration;
assert.equal(orchestration.playable, false);
assert.equal(orchestration.releaseReady, false);
assert.ok(orchestration.playableBlockers.includes('scope:unavailable'));
assert.ok(orchestration.releaseBlockers.includes('scope:unavailable'));
assert.equal(orchestration.quality.contracts.status, 'passed');
ok('releaseBlockers 说明 playable=false 的原因');

console.log(`\nPASS audit-fixes · ${passed} 组`);
