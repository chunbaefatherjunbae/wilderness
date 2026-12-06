// P2 profession gear: rope speeds building, a forage kit speeds gathering, bandages dress cuts only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState, startingGear, newConfig } from '../dist/simulation/simulation.js';
import { GEAR, TREAT, RECIPES } from '../dist/content/content.js';
import { hurt } from '../dist/simulation/injury.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('gear');
const run = (id = 'medic', runId = 'gear-1') => { const s = newState(world, runId, id); s.bag = {}; return { s, sim: new Simulation(world, s) }; };
const finish = (s, sim) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; };
const length = s => s.action.endMs - s.action.startMs;

test('forage kit: gathering takes 25% less time while carried', () => {
  const pick = kit => {
    const { s, sim } = run('guide', 'gear-forage'), f = world.nearby(s.x, s.y, 400).find(e => e.id === 'starter:1');
    if (kit) s.bag = { forage_kit: 1 };
    s.facing = (Math.round(Math.atan2(f.y - s.y, f.x - s.x) / (Math.PI / 4)) + 8) % 8; // small things are seen only ahead (rules v25)
    sim.begin(f.id, 'collect');
    return length(s);
  };
  assert.equal(pick(true), Math.round(pick(false) * GEAR.forage));
});

test('rope: building a facility takes 25% less time; other crafts are unchanged', () => {
  const ms = (recipe, bag) => {
    const { s, sim } = run('guide', 'gear-rope');
    s.bag = bag;
    assert.match(sim.beginSelf('craft', recipe), /만드는 중/, recipe);
    return length(s);
  };
  assert.equal(RECIPES.bed.skill, 'building');
  assert.equal(ms('bed', { branch: 4, rope: 1 }), Math.round(ms('bed', { branch: 4 }) * GEAR.cord));
  assert.equal(ms('sharp_stone', { stone: 2, rope: 1 }), ms('sharp_stone', { stone: 2 }));
});

test('bandage: cuts only - stops bleeding, cleans infection, shortens healing; illness untouched; one used', () => {
  const { s, sim } = run();
  s.bag = { bandage: 2 };
  assert.equal(sim.beginSelf('bandage', ''), '붕대를 감을 상처가 없다.');
  s.injuries = [{ ...hurt('handR', 'cut', true), infected: false }, hurt('footL', 'sprain')];
  s.injuries[0] = { ...s.injuries[0], dirtyMs: 0, infected: true };
  s.body.sick = 3_600_000;
  const before = s.injuries.map(i => i.healMs);
  assert.match(sim.beginSelf('bandage', ''), /붕대를 감는 중/);
  assert.deepEqual(finish(s, sim).at(-1), '상처를 깨끗이 하고 붕대를 감았다.');
  const cut = s.injuries.find(i => i.kind === 'cut'), sprain = s.injuries.find(i => i.kind === 'sprain');
  assert.equal(cut.bleedMs, 0);
  assert.equal(cut.infected, false);
  assert.ok(cut.healMs < before[0] * (1 - TREAT.base) + 600_000);
  assert.ok(sprain.healMs > before[1] - 3_600_000, 'the sprain is not bandaged');
  assert.ok(s.body.sick > 0);
  assert.equal(s.bag.bandage, 1);
  assert.ok(validState(s));
});

test('starting gear: each playable profession can now carry its own implemented tool', () => {
  const seen = id => new Set(Array.from({ length: 200 }, (_, i) => Object.keys(startingGear(newConfig('gear', `g-${i}`, id)))).flat());
  assert.ok(seen('guide').has('rope'));
  assert.ok(seen('botanist').has('forage_kit'));
  const medic = Array.from({ length: 200 }, (_, i) => startingGear(newConfig('gear', `g-${i}`, 'medic')).bandage ?? 0);
  assert.ok(medic.every(n => n === 0 || n === 3) && medic.some(n => n === 3));
});
