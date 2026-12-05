// P2-M2 traits: point exchange, conflicts and limits (shared by UI and saves), and that effects go through shared rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState, newConfig } from '../dist/simulation/simulation.js';
import { baseAttributes } from '../dist/content/professions.js';
import { TRAITS, traitPoints, traitProblem } from '../dist/content/traits.js';
import { POISON } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('traits'), skills = { survival: 3, navigation: 3, swimming: 1 };
const run = traits => {
  const s = newState(world, 'run-trait', 'guide', { attributes: baseAttributes(), skills, traits });
  return { s, sim: new Simulation(world, s) };
};

test('point exchange: flaws pay for strengths; same group conflicts; at most four', () => {
  assert.equal(traitProblem([]), '');
  assert.equal(traitProblem(['deep_sleeper']), '장점에 쓸 점수가 부족해');
  assert.equal(traitProblem(['deep_sleeper', 'heavy_sweater']), '');
  assert.equal(traitPoints(['iron_stomach', 'clumsy', 'big_eater']), 0);
  assert.equal(traitProblem(['deep_sleeper', 'light_sleeper']), '서로 맞지 않는 특성');
  assert.equal(traitProblem(['clumsy', 'clumsy']), '중복 특성');
  assert.equal(traitProblem(['clumsy', 'heavy_sweater', 'night_blind', 'weak_stomach', 'big_eater']), '특성은 4개까지');
  assert.equal(traitProblem(['lucky']), '없는 특성');
  assert.equal(traitProblem('clumsy'), '없는 특성');
  assert.throws(() => newConfig('traits', 'run-x', 'guide', { attributes: baseAttributes(), skills, traits: ['small_appetite'] }), /캐릭터 배분 오류/);
});

test('saves keep valid traits and reject invalid ones', () => {
  const { s } = run(['heavy_sweater', 'deep_sleeper']);
  assert.ok(validState(s));
  assert.equal(validState({ ...s, config: { ...s.config, traits: ['deep_sleeper'] } }), false);
  assert.equal(validState({ ...s, config: { ...s.config, traits: undefined } }), false);
});

test('effects: multipliers on shared rules', () => {
  const plain = run([]).sim, sweaty = run(['heavy_sweater', 'night_blind']).sim;
  assert.equal(plain.trait('water'), 1);
  assert.equal(sweaty.trait('water'), TRAITS.heavy_sweater.effect.water);
  assert.equal(sweaty.trait('tripDark'), 2);
  // Over the same idle hour the sweaty character loses more water and the small eater less energy.
  const idle = (traits, key) => { const { s, sim } = run(traits); const before = s.body[key]; for (let i = 0; i < 1500; i++) sim.tick(0, 0); return before - s.body[key]; };
  assert.ok(idle(['heavy_sweater'], 'water') > idle([], 'water'));
  assert.ok(idle(['small_appetite', 'clumsy', 'heavy_sweater'], 'energy') < idle([], 'energy'));
});

test('stomach traits change how long food poisoning lasts', () => {
  const sickFor = traits => {
    const { s, sim } = run(traits), bad = sim.toxicFruit();
    s.bag = { [bad]: 1 };
    sim.beginSelf('eat', bad);
    for (let i = 0; i < 20_000 && !s.body.sick; i++) sim.tick(0, 0);
    return s.body.sick;
  };
  const base = sickFor([]), iron = sickFor(['iron_stomach', 'clumsy', 'big_eater']);
  assert.ok(base > 0 && base <= POISON.sickMs);
  assert.ok(iron < base * .6, `iron ${iron} vs ${base}`);
});
