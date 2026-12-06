// Professions (spec 2026-12-05, P1-M5): data validity, starting gear, and that each playable profession's strength
// is a real rule effect through shared code (TEST_PLAN P1-10). Poisoning and treatment (GDD G05) live here too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState, startingGear, newConfig, gameMsPerStep, RESCUE_WAIT_MS } from '../dist/simulation/simulation.js';
import { PROFESSIONS, playableProfessions, validateProfessions } from '../dist/content/professions.js';
import { POISON, TREAT } from '../dist/content/content.js';
import { drain, MAX, START, symptoms } from '../dist/simulation/body.js';
import { validState } from '../dist/storage/schema.js';

const H = 3_600_000, STEP_MS = gameMsPerStep(20), world = new World('profession');
const run = (professionId, runId = 'run-p') => {
  const s = newState(world, runId, professionId);
  return { s, sim: new Simulation(world, s) };
};

test('11 professions, valid data; EXP and AIR professions with working strengths are offered (soldier: special mode)', () => {
  assert.deepEqual(validateProfessions(), []);
  assert.equal(Object.keys(PROFESSIONS).length, 11);
  assert.deepEqual(playableProfessions().map(p => p.id), ['guide', 'botanist', 'zoologist', 'medic', 'carpenter', 'cook', 'fisher', 'hunter', 'athlete', 'unemployed']);
  const soldier = PROFESSIONS.soldier;
  assert.ok(soldier.specialMode && soldier.scenario === 'MIL');
  assert.ok(soldier.gear.some(g => g.label === '무전기' && g.required && g.chance === 1), 'radio never lost at start');
  // Nobody is an expert everywhere; the free-point profession has no expertise at all.
  for (const p of Object.values(PROFESSIONS)) assert.ok(Object.values(p.skills).filter(v => v === 3).length <= 2, p.id);
  assert.deepEqual(PROFESSIONS.unemployed.skills, {});
});

test('starting gear: fixed per run, only implemented items, plausible rates', () => {
  const c = newConfig('profession', 'run-g', 'guide');
  assert.deepEqual(startingGear(c), startingGear({ ...c }));
  let compass = 0;
  for (let i = 0; i < 300; i++) {
    const bag = startingGear(newConfig('profession', `run-${i}`, 'guide'));
    assert.ok(Object.keys(bag).every(k => ['compass', 'knife', 'bottle', 'backpack', 'rope', 'matches', 'poncho'].includes(k)), JSON.stringify(bag));
    compass += bag.compass ?? 0;
  }
  assert.ok(compass > 300 * .55 && compass < 300 * .85, `compass ${compass}/300`);
  for (let i = 0; i < 50; i++) assert.ok(Object.keys(startingGear(newConfig('profession', `run-${i}`, 'botanist'))).every(k => k === 'field_guide' || k === 'bottle' || k === 'forage_kit' || k === 'jungle_hat'));
  const { s } = run('medic');
  assert.ok(validState(s));
  assert.equal(s.config.scenarioId, 'EXP');
  assert.deepEqual(s.config.skills, PROFESSIONS.medic.skills);
});

test('character config is validated in saves', () => {
  const { s } = run('guide');
  assert.equal(validState({ ...s, config: { ...s.config, professionId: 'wizard' } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, scenarioId: 'AIR' } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, skills: { survival: 4 } } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, skills: { flying: 1 } } }), false);
});

test('toxic fruit: delayed onset queued once, survives save, then illness; the other species is harmless', () => {
  const { s, sim } = run('guide', 'run-poison');
  const bad = sim.toxicFruit(), good = bad === 'fruit_red' ? 'fruit_yellow' : 'fruit_red';
  s.bag = { [good]: 1 };
  sim.beginSelf('eat', good);
  while (s.action) sim.tick(0, 0);
  assert.equal(s.events.filter(e => e.type === 'poison').length, 0);
  s.bag = { [bad]: 1 };
  sim.beginSelf('eat', bad);
  while (s.action) sim.tick(0, 0);
  const ev = s.events.filter(e => e.type === 'poison');
  assert.equal(ev.length, 1);
  assert.ok(ev[0].at >= s.elapsedMs + POISON.onsetMinMs - STEP_MS && ev[0].at <= s.elapsedMs + POISON.onsetMaxMs);
  assert.equal(s.body.sick, 0, 'no symptom before onset');
  // Restore from a save copy: the same onset, not a re-roll.
  const copy = JSON.parse(JSON.stringify(s));
  assert.ok(validState(copy));
  const sim2 = new Simulation(world, copy), msgs = [];
  while (!copy.body.sick) msgs.push(...sim2.tick(0, 0));
  assert.equal(copy.elapsedMs, ev[0].at);
  assert.ok(msgs.includes('배가 아프고 메스껍다.'));
  assert.ok(symptoms(copy.body).includes('배탈'));
  assert.equal(copy.events.filter(e => e.type === 'poison').length, 0, 'fires once');
  // Illness costs water and health and blocks recovery; it can kill with its own cause.
  const sick = drain({ ...START, sick: 10 * H }, H, 'idle');
  assert.equal(START.water - sick.water, 2 * H);
  assert.ok(sick.health < START.health && sick.sick === 9 * H);
});

test('first aid: medic treats faster and better; never a full cure; kit consumed', () => {
  const effect = id => {
    const { s, sim } = run(id, `run-treat-${id}`);
    s.bag = { first_aid_kit: 1 };
    assert.equal(sim.beginSelf('treat', ''), '지금은 치료할 증상이 없다.');
    s.body = { ...s.body, sick: 10 * H };
    sim.beginSelf('treat', '');
    const took = s.action.endMs - s.action.startMs;
    while (s.action) sim.tick(0, 0);
    return { took, left: s.body.sick, kits: s.bag.first_aid_kit ?? 0 };
  };
  const medic = effect('medic'), guide = effect('guide');
  assert.equal(medic.took, 840_000);
  assert.equal(guide.took, TREAT.durationMs);
  assert.ok(medic.left < guide.left && medic.left > 0);
  assert.equal(medic.kits, 0);
});

test('diagnosis only with medical knowledge', () => {
  for (const [id, has] of [['medic', true], ['guide', false], ['botanist', false]]) {
    const { s, sim } = run(id);
    s.body = { ...s.body, sick: 5 * H };
    assert.equal(!!sim.diagnosis(), has, id);
  }
});

test('botanist can usually tell the fruit apart; others cannot without a guide', () => {
  let known = 0, right = 0;
  for (let i = 0; i < 200; i++) {
    const { s, sim } = run('botanist', `run-b${i}`);
    delete s.bag.field_guide;
    const note = sim.foodNote(sim.toxicFruit());
    if (note !== '어떤 열매인지 확신할 수 없다.') known++;
    if (note === '먹으면 탈이 나는 열매다.') right++;
  }
  assert.ok(known > 160 && known < 200, `identified ${known}/200`);
  assert.equal(right, known, 'identification is never wrong, only unsure');
  const { s, sim } = run('guide');
  s.bag = {};
  assert.equal(sim.foodNote('fruit_red'), '');
  s.bag = { field_guide: 1 };
  assert.notEqual(sim.foodNote('fruit_red'), '');
});

test('bearing to the site: terrain knowledge or compass gives direction; navigation adds a time estimate', () => {
  const open = (id, bag, stars = false) => {
    const { s, sim } = run(id, 'run-bearing');
    sim.starsOut = () => stars;
    s.bag = bag;
    s.elapsedMs = RESCUE_WAIT_MS - STEP_MS;
    sim.tick(0, 0);
    assert.equal(s.rescue.phase, 'window');
    return sim.bearing();
  };
  assert.match(open('guide', {}), /^(동|서|남|북|북동|북서|남동|남서)쪽, 직선으로 걸어 약 \d+시간$/);
  assert.equal(open('botanist', {}), '');
  assert.match(open('botanist', { compass: 1 }), /^(동|서|남|북|북동|북서|남동|남서)쪽$/);
  // A clear night sky: direction without a compass, for someone with some navigation.
  const nav = Object.values(PROFESSIONS).filter(p => (p.skills.navigation ?? 0) >= 1 && !p.knowledge?.includes('terrain')).map(p => p.id);
  assert.ok(nav.includes('hunter'));
  for (const id of nav) assert.match(open(id, {}, true), /^(동|서|남|북|북동|북서|남동|남서)쪽.* \(별을 보고\)$/, id);
  assert.equal(open('botanist', {}, true), '', 'no navigation: the stars do not help');
});

test('skills shorten matching work through the shared rule', () => {
  // Forage 3 (botanist) picks fruit 30% faster than forage 0 (guide).
  const pick = id => {
    const { s: x, sim: y } = run(id, 'run-forage'), f = world.nearby(x.x, x.y, 400).find(e => e.id === 'starter:1');
    x.bag = {}; // starting gear may hold a forage kit (tested in gear.test.mjs)
    x.facing = (Math.round(Math.atan2(f.y - x.y, f.x - x.x) / (Math.PI / 4)) + 8) % 8; // small things are seen only ahead (rules v25)
    y.begin(f.id, 'collect');
    return x.action.endMs - x.action.startMs;
  };
  assert.equal(pick('botanist'), 63_000);
  assert.equal(pick('guide'), 90_000);
  // Recipe skill: survival 3 (guide) makes a campfire 30% faster than survival 1 (medic) 10%.
  const ms = id => { const { s: x, sim: y } = run(id, 'run-fire'); x.bag = { branch: 5, stone: 3 }; y.beginSelf('craft', 'campfire'); return x.action ? x.action.endMs - x.action.startMs : null; };
  const guideMs = ms('guide'), medicMs = ms('medic');
  if (guideMs !== null && medicMs !== null) {
    assert.equal(guideMs, 840_000);
    assert.equal(medicMs, 1_080_000);
  } else assert.fail('campfire could not be placed at the start spot');
});
