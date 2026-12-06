// P4 fishing (기본안 2026-12-06): a fishing line by drinkable water; skill and aquatic knowledge raise the odds; a raw fish
// is cooked like meat. Opens the fisher profession.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { FISH, RECIPES } from '../dist/content/content.js';
import { PROFESSIONS, playableProfessions } from '../dist/content/professions.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('water');
const finish = (s, sim) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; };
const atWater = (runId, id) => {
  const s = newState(world, runId, id), sim = new Simulation(world, s);
  const w = world.nearby(s.x, s.y, 4000).find(e => e.kind === 'water');
  Object.assign(s, { x: w.x, y: w.y + 20 });
  if (!sim.waterNear()) Object.assign(s, { x: w.x + 20, y: w.y });
  return { s, sim };
};

test('fishing needs a line and water in reach; a try takes FISH.ms; catches vary but are fixed per run; state stays valid', () => {
  const dry = newState(world, 'fish-dry', 'fisher'), dsim = new Simulation(world, dry);
  dry.bag = { fishing_line: 1 };
  if (!dsim.waterNear() && !dsim.shore()) assert.equal(dsim.beginSelf('fish', 'fishing_line'), '물가나 바닷가 모래밭에서 낚시할 수 있다.');
  const tries = id => Array.from({ length: 30 }, (_, i) => {
    const { s, sim } = atWater(`fish-${i}`, id);
    s.bag = {};
    assert.equal(sim.beginSelf('fish', 'fishing_line'), '낚싯줄이 없다.');
    s.bag = { fishing_line: 1 };
    sim.beginSelf('fish', 'fishing_line');
    assert.equal(s.action.endMs - s.action.startMs, FISH.ms);
    assert.ok(validState(s));
    finish(s, sim);
    assert.equal(s.bag.fishing_line, 1, 'the line is kept');
    return s.bag.fish_raw ?? 0;
  });
  const fisher = tries('fisher'), guide = tries('guide');
  const n = a => a.reduce((x, y) => x + y, 0);
  assert.ok(n(fisher) > 0 && n(fisher) < 30 && n(guide) < 30);
  assert.ok(n(fisher) >= n(guide), JSON.stringify({ fisher: n(fisher), guide: n(guide) }));
  assert.deepEqual(tries('fisher'), fisher, 'same runs, same catches');
});

test('fisher is offered, its line is real; a line is crafted from cordage with a cutting tool; raw fish cooks like meat', () => {
  assert.ok(playableProfessions().some(p => p.id === 'fisher'));
  assert.ok(PROFESSIONS.fisher.gear.some(g => g.item === 'fishing_line'));
  assert.deepEqual(RECIPES.fishing_line.inputs, [{ tag: 'cord', n: 1 }]);
  const { s, sim } = atWater('fish-cook', 'fisher');
  s.bag = { fish_raw: 1 };
  s.ages = { fish_raw: [s.elapsedMs] };
  sim.devGive('branch', 2);
  assert.match(sim.beginSelf('dry', 'fish_raw'), /가까이에서 구울 수 있다/);
});

test('fish trap: set at the water edge it fills a fish pile beside it, never past maxPile; away from water it cannot be placed', async () => {
  const { FACILITIES } = await import('../dist/content/content.js');
  const { chunkKeyAt, TILE } = await import('../dist/world/world.js');
  const { s, sim } = atWater('trap', 'fisher');
  s.bag = { branch: 2, cordage: 1 };
  const far = newState(world, 'trap-far', 'fisher'), fsim = new Simulation(world, far);
  far.bag = { branch: 2, cordage: 1 };
  if (!fsim.nearTerrain(['water', 'ford', 'sea'], 2)) assert.equal(fsim.craftProblem('trap'), '물가 바로 옆을 바라보고 놓아야 한다.');
  const trap = { id: `trap:${s.nextSeq++}`, kind: 'trap', x: s.x, y: s.y };
  assert.ok(sim.nearTerrain(['water', 'ford', 'sea'], 1, trap.x, trap.y));
  s.placed = { [chunkKeyAt(trap.x, trap.y)]: [trap] };
  const out = sim.devSkip(48 * 3_600_000, true);
  const piles = Object.values(s.placed).flat().filter(p => p.kind === 'pile' && p.item === 'fish_raw');
  assert.ok(out.includes('통발에 물고기가 걸렸다.'));
  assert.ok(piles.length >= 1 && piles.every(p => p.n <= FACILITIES.trap.maxPile), JSON.stringify(piles));
  assert.ok(validState(s));
});
