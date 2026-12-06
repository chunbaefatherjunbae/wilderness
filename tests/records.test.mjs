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
  assert.equal(ACHIEVEMENTS.length, 8);
  assert.ok(!records(runs.slice(0, 3)).achieved.includes('all_stories'));
});
