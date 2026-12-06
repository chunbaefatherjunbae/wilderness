// P2-M3 2nd: an undressed cut may fester (fever, slow healing); dressing it in time or later cleans it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { INFECT, INJURY, INJURY_MAX_MS, addInjury, festering, healInjuries, hurt, injurySymptoms, validInjuries } from '../dist/simulation/injury.js';
import { DEATH_CAUSE } from '../dist/simulation/body.js';
import { validState } from '../dist/storage/schema.js';

const H = 3_600_000, world = new World('infect');
const run = (runId = 'infect-1', id = 'medic') => { const s = newState(world, runId, id); return { s, sim: new Simulation(world, s) }; };

test('rule: a dirty cut festers when the countdown ends: longer, slower healing; only cuts; saves validate', () => {
  const cut = hurt('handL', 'cut', true);
  assert.equal(cut.dirtyMs, INFECT.afterMs);
  assert.equal(hurt('footL', 'sprain', true).dirtyMs, 0);
  let l = healInjuries([cut], INFECT.afterMs - 1, false);
  assert.equal(festering(l), 0);
  l = healInjuries(l, 1, false);
  assert.equal(festering(l), 1);
  assert.equal(l[0].dirtyMs, 0);
  assert.equal(l[0].healMs, INJURY.cut.healMs - INFECT.afterMs + INFECT.extraHealMs);
  assert.equal(healInjuries(l, H, false)[0].healMs, l[0].healMs - H * INFECT.healRate);
  assert.equal(injurySymptoms(l)[0], '왼손 상처 감염');
  assert.ok(validInjuries(l));
  for (const bad of [{ ...l[0], dirtyMs: 5 }, { ...l[0], infected: 'yes' }, { ...hurt('footL', 'sprain'), infected: true }, { ...cut, dirtyMs: INFECT.afterMs + 1 }]) assert.equal(validInjuries([bad]), false, JSON.stringify(bad));
  // Merging: a festering wound stays festering; otherwise the earliest pending infection wins.
  assert.equal(addInjury(l, hurt('handL', 'cut', true))[0].infected, true);
  assert.equal(addInjury(l, hurt('handL', 'cut', true))[0].dirtyMs, 0);
  assert.equal(addInjury(healInjuries([cut], H, false), hurt('handL', 'cut', true))[0].dirtyMs, INFECT.afterMs - H);
  assert.ok(addInjury([hurt('handL', 'cut', true)], hurt('handL', 'cut'))[0].healMs <= INJURY_MAX_MS);
});

test('the infection roll: ~40% without outdoor survival, far less for the guide; fixed per moment', () => {
  const rate = id => {
    let n = 0, want = 0;
    for (let i = 0; i < 400; i++) {
      const { s, sim } = run(`infect-r${i}`, id);
      s.elapsedMs = i;
      if (sim.dirty()) n++;
      assert.equal(sim.dirty(), sim.dirty());
      want = INFECT.chance * Math.max(0, 1 - INFECT.perSurvival * sim.skill('survival'));
    }
    assert.ok(Math.abs(n / 400 - want) < .08, `${id} ${n / 400} vs ${want}`);
    return n / 400;
  };
  const medic = rate('medic'), guide = rate('guide');
  assert.ok(guide < medic * .6, `guide ${guide} < medic ${medic}`);
});

test('simulation: festering wakes the sleeper, brings fever (health loss, no recovery); first aid cleans it', () => {
  const { s, sim } = run();
  s.injuries = [hurt('handR', 'cut', true)];
  s.bag = { first_aid_kit: 1 };
  assert.match(sim.diagnosis(), /소독하지 않으면 곪는다/);
  s.body.water = 40 * 3_600_000; // not woken by thirst first
  sim.beginSelf('sleep', 12);
  const out = [];
  while (s.action) out.push(...sim.compress(60_000).messages);
  assert.ok(out.includes('상처가 곪아 열이 오른다. 응급처치로 소독해야 한다.'), out.join('|'));
  assert.ok(s.elapsedMs <= INFECT.afterMs + 60_000);
  assert.equal(festering(s.injuries), 1);
  assert.match(sim.symptoms()[0], /상처 감염/);
  assert.ok(validState(s));
  const before = s.body.health;
  sim.beginSelf('rest', 1);
  while (s.action) sim.compress(60_000);
  assert.ok(s.body.health < before, 'fever costs health even while resting');
  sim.beginSelf('treat', '');
  const done = [];
  while (s.action) done.push(...sim.tick(0, 0));
  assert.equal(done.at(-1), '곪은 상처를 소독했다. 열이 내릴 것 같다.');
  assert.equal(festering(s.injuries), 0);
  assert.equal(s.injuries[0].dirtyMs, 0);
  assert.ok(validState(s));
});

test('an untreated fever can kill, with its own cause', () => {
  const { s, sim } = run();
  s.injuries = [{ ...hurt('handR', 'cut'), bleedMs: 0, infected: true, healMs: INJURY_MAX_MS }];
  s.body.health = 60_000;
  sim.beginSelf('rest', 2);
  while (s.lifecycle === 'active' && s.action) sim.compress(60_000);
  assert.equal(s.lifecycle, 'ended');
  assert.equal(s.outcome.cause, DEATH_CAUSE.fever);
});
