// Headless rescue state machine and terminal boundaries (TDD T06, ROADMAP P1 acceptance).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { Simulation, newState, gameMsPerStep, RESCUE_WAIT_MS, RESCUE_WINDOW_MS, SITE_MIN_MS, SITE_MAX_MS, WALK_SPEED, STEPS_PER_SECOND } from '../dist/simulation/simulation.js';
import { RESCUE_CONFIRM_MS, CARRY } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const STEP_MS = gameMsPerStep(20), OPEN = RESCUE_WAIT_MS, CLOSE = RESCUE_WAIT_MS + RESCUE_WINDOW_MS;
const msPerTile = Math.round(TILE / WALK_SPEED * STEPS_PER_SECOND * STEP_MS);
const world = new World('rescue');
/** Fresh run fast-forwarded to just before `at` (test-only time jump; the game itself only advances by ticks). */
function runAt(at, runId = 'run-r') {
  const s = newState(world, runId), sim = new Simulation(world, s);
  s.elapsedMs = at - STEP_MS;
  return { s, sim };
}
function openWindow(runId) {
  const r = runAt(OPEN, runId);
  const msgs = r.sim.tick(0, 0);
  return { ...r, msgs };
}
/** Stand next to the site (half a tile east: clear of any stone on the site tile or its neighbour). */
const standAtSite = (s, sim) => Object.assign(s, { x: sim.site().x + TILE / 2, y: sim.site().y });
const tickUntil = (sim, done, max = 1e6) => { const out = []; for (let i = 0; i < max && !done(); i++) out.push(...sim.tick(0, 0)); return out };

test('waiting → window exactly at 168 h, once; site fixed at notice and kept through save/restore', () => {
  const { s, sim } = runAt(OPEN);
  assert.equal(s.rescue.phase, 'waiting');
  assert.equal(s.rescue.siteId, null);
  const msgs = sim.tick(0, 0);
  assert.equal(s.elapsedMs, OPEN);
  assert.equal(s.rescue.phase, 'window');
  assert.ok(s.rescue.siteId);
  assert.ok(msgs.some(m => m.startsWith('구조 통보: ')), msgs.join());
  const site = s.rescue.siteId;
  for (let i = 0; i < 100; i++) sim.tick(0, 0);
  assert.equal(s.rescue.siteId, site, 'no re-pick');
  assert.equal(s.events.filter(e => e.type === 'rescueOpen').length, 0);
  const restored = JSON.parse(JSON.stringify(s));
  assert.ok(validState(restored));
  assert.equal(new Simulation(new World('rescue'), restored).site().id, site);
});

test('site choice: deterministic per run, independent of chunk cache, within the walk-time band when possible', () => {
  const a = openWindow('run-x').s.rescue.siteId;
  world.cache.clear();
  world.chunk(5, 5);
  assert.equal(openWindow('run-x').s.rescue.siteId, a);
  for (let i = 0; i < 8; i++) {
    const w = new World('band-' + i), s = newState(w, 'r' + i), sim = new Simulation(w, s);
    s.elapsedMs = OPEN - STEP_MS;
    const times = w.walkTimes(s.x, s.y, msPerTile);
    assert.equal(times.size, w.rescueSites.length, `seed ${i}: every candidate reachable from start`);
    sim.tick(0, 0);
    const t = times.get(s.rescue.siteId), inBand = [...times.values()].some(v => v >= SITE_MIN_MS && v <= SITE_MAX_MS);
    if (inBand) assert.ok(t >= SITE_MIN_MS && t <= SITE_MAX_MS, `seed ${i}: ${t / 3.6e6} h`);
  }
});

test('rescue confirm finishing before the close → rescued; terminal state accepts no more time or commands', () => {
  const { s, sim } = openWindow();
  standAtSite(s, sim);
  const t = sim.target();
  assert.equal(t.kind, 'rescue');
  assert.equal(sim.primary(t), 'signal');
  assert.match(sim.begin(t.id, 'signal'), /구조 신호/);
  tickUntil(sim, () => s.lifecycle !== 'active');
  assert.equal(s.outcome.kind, 'rescued');
  assert.equal(s.outcome.atMs, OPEN + RESCUE_CONFIRM_MS);
  assert.equal(s.rescue.phase, 'over');
  assert.deepEqual(s.events, []);
  assert.ok(validState(JSON.parse(JSON.stringify(s))));
  const frozen = JSON.stringify(s);
  assert.deepEqual(sim.tick(1, 0), []);
  assert.equal(sim.begin(t.id, 'signal'), '');
  assert.equal(sim.abandon(), '');
  assert.equal(JSON.stringify(s), frozen, 'nothing changes after the end');
});

test('boundary: completion one step before close → rescued; exactly at close → failed (withdrawal wins)', () => {
  for (const [endAt, kind] of [[CLOSE - STEP_MS, 'rescued'], [CLOSE, 'failed']]) {
    const { s, sim } = openWindow();
    s.elapsedMs = endAt - RESCUE_CONFIRM_MS;
    standAtSite(s, sim);
    sim.begin(sim.target().id, 'signal');
    assert.equal(s.action.endMs, endAt);
    tickUntil(sim, () => s.lifecycle !== 'active');
    assert.equal(s.outcome.kind, kind, `end at close${endAt - CLOSE}`);
    assert.equal(s.outcome.atMs, endAt);
  }
});

test('window closes without rescue → failed exactly at 240 h; walking away cancels confirm', () => {
  const { s, sim } = openWindow();
  standAtSite(s, sim);
  sim.begin(sim.target().id, 'signal');
  assert.ok(sim.tick(1, 0).includes('작업을 중단했다.'));
  s.elapsedMs = CLOSE - 2 * STEP_MS;
  tickUntil(sim, () => s.lifecycle !== 'active');
  assert.equal(s.outcome.kind, 'failed');
  assert.equal(s.elapsedMs, CLOSE);
});

test('abandon ends the run; ended snapshots must be consistent', () => {
  const w = new World('give-up'), s = newState(w), sim = new Simulation(w, s);
  for (let i = 0; i < 30; i++) sim.tick(0, 0);
  assert.equal(sim.abandon(), '탐사를 포기했다.');
  assert.equal(s.outcome.kind, 'abandoned');
  assert.ok(validState(s));
  assert.equal(validState({ ...s, events: [{ at: CLOSE, seq: 2, type: 'rescueClose' }] }), false, 'no events after the end');
  assert.equal(validState({ ...s, outcome: null }), false, 'ended needs an outcome');
  assert.equal(validState({ ...s, lifecycle: 'active' }), false, 'active cannot carry an outcome');
  assert.equal(validState({ ...s, rescue: { ...s.rescue, closeMs: CLOSE + 1 } }), false, 'G02 timing is fixed');
});

test('developer shortcuts run through the normal rules and mark the run', () => {
  const s = newState(world, 'run-dev'), sim = new Simulation(world, s);
  assert.equal(s.dev, undefined);
  // Plain skip drains the body like real time: 168 h without water ends in death, through the normal ending.
  const dead = new Simulation(world, newState(world, 'run-dev2'));
  dead.devSkip(OPEN);
  assert.equal(dead.state.outcome.kind, 'dead');
  assert.equal(dead.state.dev, true);
  // keepBody skip stops at the notice; the site is chosen exactly like an un-skipped run.
  const msgs = sim.devSkip(OPEN - s.elapsedMs, true);
  assert.equal(s.rescue.phase, 'window');
  assert.equal(s.elapsedMs, OPEN);
  assert.ok(msgs.some(m => m.startsWith('구조 통보')));
  assert.equal(s.rescue.siteId, openWindow('run-dev').s.rescue.siteId);
  assert.equal(s.dev, true);
  assert.ok(validState(s));
  // Teleport next to the site, then the ordinary signal action ends the run as rescued.
  assert.equal(sim.devToSite(), '구조 지점으로 이동했어.');
  assert.equal(sim.target().kind, 'rescue');
  sim.begin(sim.target().id, 'signal');
  tickUntil(sim, () => s.lifecycle !== 'active');
  assert.equal(s.outcome.kind, 'rescued');
  assert.equal(sim.devHeal(), ''); // nothing after the end
});
test('developer item grant respects carrying limits', () => {
  const s = newState(world, 'run-give'), sim = new Simulation(world, s);
  for (let i = 0; i < 20; i++) sim.devGive('stone', 4);
  assert.ok(sim.load().massG <= CARRY.maxG && sim.load().volumeMl <= CARRY.volumeMl && s.bag.stone > 0);
  assert.ok(validState(s));
});
