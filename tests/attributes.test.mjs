// P2-M1 attributes and free skill points: allocation rules (shared by UI and saves) and that each attribute is a real
// rule effect through shared code. [임시] numbers: these tests pin the formula, not a balance decision.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState, newConfig } from '../dist/simulation/simulation.js';
import { ATTR, allocationProblem, attributePointsLeft, baseAttributes, skillPointsLeft } from '../dist/content/professions.js';
import { CARRY } from '../dist/content/content.js';
import { drain, NEUTRAL, START } from '../dist/simulation/body.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('attributes');
const attrs = changes => ({ ...baseAttributes(), ...changes });
const run = (attributes, professionId = 'guide', skills) => {
  const s = newState(world, 'run-attr', professionId, { attributes, skills: skills ?? { guide: { survival: 3, navigation: 3, swimming: 1 }, medic: { medical: 3, survival: 1 }, botanist: { forage: 3, cooking: 1, medical: 1 } }[professionId] });
  return { s, sim: new Simulation(world, s) };
};

test('allocation: base 5, range 1..10, six free points; lowering one frees points', () => {
  assert.equal(attributePointsLeft(baseAttributes()), ATTR.free);
  const skills = { survival: 3, navigation: 3, swimming: 1 };
  assert.equal(allocationProblem('guide', attrs({ STR: 10, END: 6 }), skills), '');
  assert.equal(allocationProblem('guide', attrs({ STR: 10, END: 7 }), skills), '능력치 점수 초과');
  assert.equal(allocationProblem('guide', attrs({ STR: 10, END: 10, AGI: 1, DEX: 3 }), skills), '');
  assert.equal(allocationProblem('guide', attrs({ STR: 11 }), skills), '능력치 범위');
  assert.equal(allocationProblem('guide', attrs({ WIL: 0 }), skills), '능력치 범위');
  assert.equal(allocationProblem('guide', { ...baseAttributes(), LUCK: 5 }, skills), '능력치 범위');
  assert.equal(allocationProblem('guide', attrs({ STR: 5.5 }), skills), '능력치 범위');
});

test('free skill points: up to the profession budget, a skill to level 2 at most, never below the profession', () => {
  // Guide has 1 free point, medic 2.
  assert.equal(allocationProblem('guide', baseAttributes(), { survival: 3, navigation: 3, swimming: 2 }), '');
  assert.equal(allocationProblem('guide', baseAttributes(), { survival: 3, navigation: 3, swimming: 2, forage: 1 }), '숙련 점수 초과');
  assert.equal(allocationProblem('guide', baseAttributes(), { survival: 3, navigation: 3, swimming: 3 }), '자유 숙련 상한');
  assert.equal(allocationProblem('guide', baseAttributes(), { survival: 2, navigation: 3, swimming: 1 }), '직업 숙련보다 낮음');
  assert.equal(allocationProblem('medic', baseAttributes(), { medical: 3, survival: 2, forage: 1 }), '');
  assert.equal(skillPointsLeft('medic', { medical: 3, survival: 2 }), 1);
  assert.throws(() => newConfig('attributes', 'run-x', 'guide', { attributes: attrs({ STR: 10, END: 10 }), skills: { survival: 3, navigation: 3, swimming: 1 } }), /캐릭터 배분 오류/);
});

test('saves reject an invalid allocation and keep a valid one', () => {
  const { s } = run(attrs({ STR: 9, END: 7 }));
  assert.ok(validState(s));
  assert.deepEqual(s.config.attributes, attrs({ STR: 9, END: 7 }));
  assert.equal(validState({ ...s, config: { ...s.config, attributes: attrs({ STR: 10, END: 10 }) } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, attributes: undefined } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, skills: { ...s.config.skills, swimming: 3 } } }), false);
});

test('STR scales the mass limits, not the bag volume', () => {
  const strong = run(attrs({ STR: 9 })).sim.limits(), weak = run(attrs({ STR: 1 })).sim.limits(), base = run(baseAttributes()).sim.limits();
  assert.deepEqual(base, CARRY);
  assert.equal(strong.comfortG, Math.round(CARRY.comfortG * 1.2));
  assert.equal(weak.maxG, Math.round(CARRY.maxG * .8));
  assert.equal(strong.volumeMl, CARRY.volumeMl);
});

test('END slows walking drain only; CON slows damage; WIL speeds rest', () => {
  const H = 3_600_000;
  const walk = drain(START, H, 'walk'), fit = drain(START, H, 'walk', 1, { ...NEUTRAL, move: .8, damage: 1, recover: 1 });
  assert.ok(START.water - fit.water < START.water - walk.water);
  assert.deepEqual(drain(START, H, 'idle', 1, { ...NEUTRAL, move: .8, damage: 1, recover: 1 }), drain(START, H, 'idle'));
  const dry = { ...START, water: 0 };
  assert.ok(drain(dry, H, 'idle', 1, { ...NEUTRAL, move: 1, damage: .8, recover: 1 }).health > drain(dry, H, 'idle').health);
  const tired = { ...START, fatigue: 15 * H };
  assert.ok(drain(tired, H, 'rest', 1, { ...NEUTRAL, move: 1, damage: 1, recover: 1.2 }).fatigue < drain(tired, H, 'rest').fatigue);
  // Through the simulation: a high-END character loses less water over the same walk.
  const walked = a => { const { s, sim } = run(a); for (let i = 0; i < 300; i++) sim.tick(1, 0); return s.body.water; };
  assert.ok(walked(attrs({ END: 10, STR: 4 })) > walked(baseAttributes()));
});

test('DEX shortens crafting and first aid; PER only sharpens existing knowledge', () => {
  const fire = a => { const { s, sim } = run(a); s.bag = { branch: 5, stone: 3 }; sim.beginSelf('craft', 'campfire'); return s.action && s.action.endMs - s.action.startMs; };
  const base = fire(baseAttributes()), deft = fire(attrs({ DEX: 10, STR: 4 }));
  assert.ok(base, 'campfire placeable at the start');
  assert.equal(deft, Math.round(base * .75));
  // Guide has no botany and no field guide: perception alone never identifies a fruit.
  const { sim } = run(attrs({ PER: 10, STR: 4 }));
  assert.equal(sim.foodNote('fruit_red'), '');
});
