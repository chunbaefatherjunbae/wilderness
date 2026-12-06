// Permanent records (GDD G10, 기본안 2026-12-06): stats and achievements from ended runs only; a record, no bonuses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { newState } from '../dist/simulation/simulation.js';
import { ACHIEVEMENTS, records } from '../dist/simulation/records.js';

const w = new World('records'), D = 24 * 3_600_000;
const ended = (runId, prof, kind, ms, extra = {}) => ({ ...newState(w, runId, prof), lifecycle: 'ended', elapsedMs: ms, outcome: { kind, atMs: ms, cause: '' }, ...extra });

test('empty ledger: zero stats, no achievements; active runs are ignored', () => {
  const r = records([newState(w, 'active', 'guide')]);
  assert.equal(r.runs, 0);
  assert.equal(r.longestMs, 0);
  assert.deepEqual(r.achieved, []);
});

test('stats count outcomes, longest and farthest; best per profession prefers a rescue; achievements follow run facts', () => {
  const runs = [
    ended('a', 'guide', 'dead', 2 * D, { distance: 300 * TILE }),
    ended('b', 'guide', 'rescued', 8 * D, { mate: 'helped', campLooted: true }),
    ended('c', 'guide', 'failed', 9 * D),
    ended('d', 'hunter', 'rescued', 7.5 * D, { culled: { 'boar:1:2': 99 }, distance: 1200 * TILE }),
    ended('e', 'soldier', 'rescued', 6 * D, { rescue: { phase: 'over', requestMs: 1, openMs: 72 * 3_600_000 + 1, closeMs: 144 * 3_600_000 + 1, siteId: null } }),
  ];
  const r = records(runs);
  assert.equal(r.runs, 5);
  assert.deepEqual(r.outcomes, { rescued: 3, failed: 1, dead: 1, abandoned: 0 });
  assert.equal(r.longestMs, 9 * D);
  assert.equal(r.farthestTiles, 1200);
  assert.deepEqual(r.best.guide, { ms: 8 * D, rescued: true }, 'a rescue beats a longer failure');
  assert.deepEqual(new Set(r.achieved), new Set(['first_rescue', 'week', 'boar', 'together', 'salvage', 'radio', 'far', 'all_stories']));
  assert.equal(ACHIEVEMENTS.length, 11);
  assert.deepEqual(r.byDifficulty, { easy: { runs: 0, rescued: 0 }, normal: { runs: 5, rescued: 3 }, hard: { runs: 0, rescued: 0 } }, 'runs before presets count as normal');
  const hard = { ...runs[1], config: { ...runs[1].config, difficulty: 'hard' } };
  assert.ok(records([hard]).achieved.includes('hard_rescue'));
  assert.deepEqual(records([hard]).byDifficulty.hard, { runs: 1, rescued: 1 });
  assert.ok(!records(runs.slice(0, 3)).achieved.includes('all_stories'));
  // A picked palm (also kept in culled) is not a boar kill; fever and clams come from the run's codex marks.
  assert.deepEqual(records([ended('p', 'guide', 'dead', D, { culled: { '3:4:palm': 99 }, seen: ['clam'] })]).achieved, ['shore']);
  assert.ok(records([ended('f', 'guide', 'rescued', D, { seen: ['mosquito'] })]).achieved.includes('fever'));
  assert.ok(!records([ended('f2', 'guide', 'dead', D, { seen: ['mosquito'] })]).achieved.includes('fever'));
});

test('codex: inspecting a thing records its kind once (AIR camp as the wreck); old saves without seen stay valid; union across runs', async () => {
  const { Simulation } = await import('../dist/simulation/simulation.js');
  const { validState } = await import('../dist/storage/schema.js');
  const { CODEX, codexSeen } = await import('../dist/simulation/records.js');
  const ww = new World('water'), s = newState(ww, 'codex', 'guide'), sim = new Simulation(ww, s);
  assert.equal(s.seen, undefined);
  assert.ok(validState(s), 'no seen list is valid');
  const water = ww.nearby(s.x, s.y, 4000).find(t => t.kind === 'water');
  Object.assign(s, { x: water.x, y: water.y + 20 });
  if (!sim.waterNear()) Object.assign(s, { x: water.x + 20, y: water.y });
  const e = sim.targets().find(t => CODEX.some(c => c.id === t.kind));
  assert.ok(e, 'something to inspect by the water');
  sim.begin(e.id, 'inspect');
  sim.begin(e.id, 'inspect');
  assert.deepEqual(s.seen, [e.kind]);
  assert.ok(validState(s));
  assert.equal(validState({ ...s, seen: ['tree', 'tree'] }), false, 'no duplicates');
  const air = newState(new World('camp-a'), 'codex-air', 'cook'), wa = new World('camp-a'), asim = new Simulation(wa, air);
  for (let i = 0; i < 60 && !asim.targets().some(t => t.id === 'basecamp'); i++) asim.tick(Math.sign(wa.baseCamp.x - air.x) * .7, Math.sign(wa.baseCamp.y - air.y) * .7);
  asim.begin('basecamp', 'inspect');
  assert.ok(air.seen.includes('wreck') && !air.seen.includes('basecamp'));
  assert.deepEqual(codexSeen([{ seen: ['boar'] }, { seen: ['fish', 'boar'] }, {}]), ['boar', 'fish']);
});
