// P4 AIR scenario (기본안 2026-12-06): start beside the crash wreck, hurt; the wreck is searched once with its own loot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE, dist } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { BOAR, WRECK } from '../dist/content/content.js';
import { PROFESSIONS } from '../dist/content/professions.js';
import { validState } from '../dist/storage/schema.js';

const w = new World('camp-a');

test('AIR professions start a few tiles from the wreck with one crash injury; fixed per run; EXP unchanged', () => {
  const air = ['carpenter', 'cook', 'hunter', 'athlete', 'unemployed'];
  for (const id of air) assert.equal(PROFESSIONS[id].scenario, 'AIR');
  const a = newState(w, 'air-1', 'hunter'), again = newState(w, 'air-1', 'hunter');
  assert.equal(a.config.scenarioId, 'AIR');
  assert.ok(Math.abs(dist(a, w.baseCamp) - WRECK.startTiles * TILE) < 2, 'beside the wreck');
  assert.ok(!w.blocked(a.x, a.y, {}));
  assert.equal(a.injuries.length, 1);
  assert.ok(['bruise', 'cut'].includes(a.injuries[0].kind));
  assert.deepEqual([again.x, again.y, again.injuries], [a.x, a.y, a.injuries]);
  assert.ok(a.campNoticed);
  assert.ok(validState(a));
  const kinds = new Set(Array.from({ length: 20 }, (_, i) => newState(w, `air-${i}`, 'cook').injuries[0].kind));
  assert.equal(kinds.size, 2, 'crash injuries vary');
  const exp = newState(w, 'air-1', 'guide');
  assert.deepEqual([exp.x, exp.y, exp.injuries.length, exp.campNoticed], [w.start.x, w.start.y, 0, false]);
});

test('AIR: the wreck is named and searched as a wreck, loot from the wreck list, once', () => {
  const s = newState(w, 'air-2', 'athlete'), sim = new Simulation(w, s);
  assert.equal(sim.begin('basecamp', 'inspect'), '대상이 범위를 벗어났다.'); // wakes a few steps away: walk over first
  for (let i = 0; i < 60 && !sim.targets().some(e => e.id === 'basecamp'); i++) sim.tick(Math.sign(w.baseCamp.x - s.x) * .7, Math.sign(w.baseCamp.y - s.y) * .7);
  assert.equal(sim.label('basecamp'), WRECK.label);
  assert.equal(sim.label('mate'), WRECK.mateLabel);
  assert.equal(sim.campHint(), '');
  assert.ok(sim.begin('basecamp', 'inspect').startsWith(WRECK.inspect));
  s.bag = {};
  assert.equal(sim.primary(sim.targetById('basecamp')), 'search');
  sim.begin('basecamp', 'search');
  while (s.action) sim.tick(0, 0);
  assert.ok(Object.keys(s.bag).length > 0 && Object.keys(s.bag).every(k => WRECK.loot.some(l => l.item === k)), JSON.stringify(s.bag));
  assert.equal(sim.begin('basecamp', 'search'), '이미 뒤진 곳이다.');
  assert.ok(validState(s));
});

test('hunt skill raises the spear hit chance; tracking or zoology widens boar sign distance', () => {
  assert.ok(BOAR.huntPerHunt > 0 && BOAR.trackSigns > 1);
  assert.ok(PROFESSIONS.hunter.skills.hunt === 3 && PROFESSIONS.hunter.knowledge.includes('tracking'));
  assert.ok(PROFESSIONS.zoologist.knowledge.includes('zoology') && PROFESSIONS.zoologist.playable);
});
