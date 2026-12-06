// P4 MIL special mode (기본안 2026-12-06): no rescue timer until a radio call from high ground is accepted; then 72 h
// wait and the 72 h window. A second call never resets the wait. Saves stay valid in every phase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { Simulation, newState, RESCUE_WINDOW_MS } from '../dist/simulation/simulation.js';
import { RADIO } from '../dist/content/content.js';
import { PROFESSIONS, playableProfessions, specialProfessions } from '../dist/content/professions.js';
import { validState } from '../dist/storage/schema.js';

const w = new World('mil'), H = 3_600_000;
const idle = (s, sim, ms) => { const end = s.elapsedMs + ms; while (s.elapsedMs < end && s.lifecycle === 'active') sim.tick(0, 0); };
// A walkable ridge tile (radio reach) and a forest tile (no reach) on the start landmass.
let ridge, low;
for (let y = 100; y < 900 && !(ridge && low); y++) for (let x = 100; x < 900; x++) {
  const p = { x: (x + .5) * TILE, y: (y + .5) * TILE };
  if (!w.reachable(x, y) || w.blocked(p.x, p.y, {})) continue;
  if (!ridge && w.terrain(x, y) === 'ridge') ridge = p;
  if (!low && w.terrain(x, y) === 'forest' && !w.pois.some(q => q.kind === 'viewpoint' && Math.hypot(q.x - p.x, q.y - p.y) < 4 * TILE)) low = p;
}

test('soldier: special mode only, the radio always in the bag, no rescue timer and no rescue events at start', () => {
  assert.ok(specialProfessions().some(p => p.id === 'soldier') && !playableProfessions().some(p => p.id === 'soldier'));
  assert.equal(PROFESSIONS.soldier.scenario, 'MIL');
  for (let i = 0; i < 10; i++) {
    const s = newState(w, `mil-${i}`, 'soldier');
    assert.equal(s.bag.radio, 1);
    assert.deepEqual(s.rescue, { phase: 'unrequested', requestMs: 0, openMs: 0, closeMs: 0, siteId: null });
    assert.ok(!s.events.some(e => e.type === 'rescueOpen' || e.type === 'rescueClose'));
    assert.ok(validState(s));
  }
});

test('no timer before the call: 10 days pass with no notice and no failure', () => {
  const s = newState(w, 'mil-wait', 'soldier'), sim = new Simulation(w, s);
  sim.devSkip(10 * 24 * H, true);
  assert.equal(s.rescue.phase, 'unrequested');
  assert.equal(s.lifecycle, 'active');
  assert.ok(validState(s));
});

test('the call needs high ground and the radio; once accepted: 72 h wait then the window; a second call changes nothing', () => {
  assert.ok(ridge && low, 'ridge and forest tiles found');
  const s = newState(w, 'mil-call', 'soldier'), sim = new Simulation(w, s);
  Object.assign(s, low);
  assert.match(sim.beginSelf('radio', 'radio'), /신호가 닿지 않는다/);
  Object.assign(s, ridge);
  delete s.bag.radio;
  assert.equal(sim.beginSelf('radio', 'radio'), '무전기가 없다.');
  s.bag.radio = 1;
  const at = s.elapsedMs;
  assert.match(sim.beginSelf('radio', 'radio'), /무전으로 구조를 요청하는 중/);
  assert.ok(validState(s), 'valid mid-call');
  idle(s, sim, RADIO.callMs + 5_000);
  assert.equal(s.rescue.phase, 'waiting');
  const requested = s.rescue.requestMs;
  assert.ok(requested >= at + RADIO.callMs && requested < at + RADIO.callMs + 5_000);
  assert.equal(s.rescue.openMs, requested + RADIO.waitMs);
  assert.equal(s.rescue.closeMs, requested + RADIO.waitMs + RESCUE_WINDOW_MS);
  assert.ok(validState(s));
  assert.match(sim.beginSelf('radio', 'radio'), /이미 접수됐다/);
  assert.equal(s.rescue.requestMs, requested, 'no reset');
  sim.devSkip(s.rescue.openMs - s.elapsedMs + 1_000, true);
  assert.equal(s.rescue.phase, 'window');
  assert.ok(validState(s));
  sim.devSkip(RESCUE_WINDOW_MS, true);
  assert.equal(s.lifecycle, 'ended');
  assert.equal(s.outcome.kind, 'failed');
  assert.ok(validState(s));
});

test('a soldier who dies before calling ends cleanly (valid save, no rescue)', () => {
  const s = newState(w, 'mil-dead', 'soldier'), sim = new Simulation(w, s);
  sim.devSkip(20 * 24 * H);
  assert.equal(s.lifecycle, 'ended');
  assert.equal(s.outcome.kind, 'dead');
  assert.ok(validState(s));
});
