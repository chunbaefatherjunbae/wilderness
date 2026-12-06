// P2-M3 injuries by body part: pure rules (merge, healing, bleeding, slowdowns, symptoms) and simulation wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { INJURY, INJURY_MAX_MS, addInjury, bleeding, healInjuries, hurt, injurySymptoms, validInjuries, walkFactor, workFactor } from '../dist/simulation/injury.js';
import { MAX } from '../dist/simulation/body.js';
import { validState } from '../dist/storage/schema.js';

const H = 3_600_000, world = new World('injury');
const run = () => { const s = newState(world, 'run-i', 'guide'); return { s, sim: new Simulation(world, s) }; };

test('same part and kind merge up to a cap; order is fixed', () => {
  let l = addInjury([], hurt('footR', 'sprain'));
  l = addInjury(l, hurt('footL', 'sprain'));
  l = addInjury(l, hurt('footR', 'sprain'));
  assert.deepEqual(l.map(i => [i.part, i.healMs]), [['footL', INJURY.sprain.healMs], ['footR', 2 * INJURY.sprain.healMs]]);
  for (let i = 0; i < 10; i++) l = addInjury(l, hurt('footR', 'sprain'));
  assert.equal(l.find(i => i.part === 'footR').healMs, INJURY_MAX_MS);
  assert.ok(validInjuries(l));
  assert.equal(validInjuries([...l, l[0]]), false);
  assert.equal(validInjuries([{ part: 'tail', kind: 'cut', healMs: H, bleedMs: 0 }]), false);
});

test('healing: legs heal at half speed while walking; cuts stop bleeding; healed ones drop', () => {
  const l = [hurt('footL', 'sprain'), hurt('handL', 'cut')];
  const walked = healInjuries(l, H, true), rested = healInjuries(l, H, false);
  assert.equal(walked[0].healMs, INJURY.sprain.healMs - H / 2);
  assert.equal(rested[0].healMs, INJURY.sprain.healMs - H);
  assert.equal(walked[1].healMs, INJURY.cut.healMs - H, 'hands heal at full speed while walking');
  assert.ok(bleeding(l) && !bleeding(healInjuries(l, INJURY.cut.bleedMs, false)));
  assert.deepEqual(healInjuries([hurt('legL', 'bruise')], INJURY.bruise.healMs, false), []);
});

test('legs slow walking, hands slow handwork; symptoms put bleeding first', () => {
  assert.equal(walkFactor([hurt('handL', 'cut')]), 1);
  assert.equal(walkFactor([hurt('footL', 'sprain')]), INJURY.sprain.slow);
  assert.equal(walkFactor([hurt('footL', 'sprain'), hurt('footR', 'sprain'), hurt('legL', 'cut')]), .4);
  assert.equal(workFactor([hurt('footL', 'sprain')]), 1);
  assert.ok(workFactor([hurt('handL', 'cut')]) > 1 && workFactor([hurt('handL', 'cut'), hurt('handR', 'cut'), hurt('armL', 'sprain')]) === 2);
  assert.deepEqual(injurySymptoms([hurt('legR', 'bruise'), hurt('footL', 'sprain'), hurt('handR', 'cut')]), ['오른손 상처에서 피가 난다', '왼발목이 붓고 아프다', '오른다리에 멍이 들었다']);
  assert.deepEqual(injurySymptoms([{ ...hurt('legL', 'sprain') }]), ['왼다리가 붓고 아프다']);
});

test('simulation: bleeding costs health and can kill; a hand cut slows picking; saves validate injuries', () => {
  const { s, sim } = run();
  s.injuries = [hurt('handR', 'cut')];
  assert.ok(validState(s));
  const pick = () => { const f = world.nearby(s.x, s.y, 400).find(e => e.id === 'starter:1'); s.facing = (Math.round(Math.atan2(f.y - s.y, f.x - s.x) / (Math.PI / 4)) + 8) % 8; sim.begin(f.id, 'collect'); const ms = s.action.endMs - s.action.startMs; sim.cancel(); return ms; };
  const hurtMs = pick();
  const before = s.body.health;
  for (let i = 0; i < 300; i++) sim.tick(0, 0);
  assert.ok(s.body.health < before, 'bleeding lowers health');
  s.injuries = [];
  assert.ok(pick() < hurtMs);
  // Bleeding out: low health and a fresh cut.
  const d = run();
  d.s.body = { ...MAX, sick: 0, fatigue: 0, health: 60_000 };
  d.s.injuries = [hurt('torso', 'cut')];
  for (let i = 0; i < 300 && d.s.lifecycle === 'active'; i++) d.sim.tick(0, 0);
  assert.equal(d.s.lifecycle, 'ended');
  assert.match(d.s.outcome.cause, /피를 많이 흘려/);
  assert.match(d.sim.symptoms()[0], /피가 난다/);
});
