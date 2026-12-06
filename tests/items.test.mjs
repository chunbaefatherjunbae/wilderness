// Carrying, drop/pickup conservation, crafting and facilities (TEST_PLAN P1-07, P1-08).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { CARRY, ITEMS, obj } from '../dist/content/content.js';
import { load, noRoom, pickInputs, room } from '../dist/simulation/inventory.js';
import { validState } from '../dist/storage/schema.js';

const H = 3_600_000, world = new World('items');
const fresh = (bag = {}, runId = 'i') => { const s = newState(world, runId); s.bag = { ...bag }; s.worn = {}; return { s, sim: new Simulation(world, s) } };
const finish = (sim, s) => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out };
/** Every item the run owns: bag + piles. */
const owned = s => {
  const t = { ...s.bag };
  for (const list of Object.values(s.placed)) for (const p of list) if (p.kind === 'pile') t[p.item] = (t[p.item] ?? 0) + p.n;
  return t;
};

test('capacity: volume is a hard limit, overload over the comfortable mass slows and tires', () => {
  const full = { branch: Math.floor(CARRY.volumeMl / ITEMS.branch.volumeMl) };
  assert.match(noRoom(full, 'branch'), /공간/);
  assert.equal(room(full, 'branch'), 0);
  assert.equal(noRoom({}, 'stone'), '');
  assert.deepEqual(pickInputs({ branch: 3 }, [{ tag: 'fuel', n: 4 }]), null);
  assert.deepEqual(pickInputs({ branch: 9, stone: 3 }, [{ tag: 'fuel', n: 5 }, { tag: 'stone', n: 3 }]), [['branch', 5], ['stone', 3]]);
  const { s, sim } = fresh(full);
  const e = sim.target();
  if (e?.kind === 'branch') assert.match(sim.begin(e.id, 'collect'), /공간/);
  // Overload: 9 stones = 7.2 kg ok; 16 stones = 12.8 kg > 12 kg comfort (volume 4.8 L fits).
  const light = fresh({ stone: 9 }, 'l'), heavy = fresh({ stone: 16 }, 'h');
  const x0 = light.s.x, x1 = heavy.s.x;
  for (let i = 0; i < 30; i++) { light.sim.tick(1, 0); heavy.sim.tick(1, 0) }
  assert.ok(Math.abs(heavy.s.x - x1) < Math.abs(light.s.x - x0) * .8);
  assert.ok(heavy.s.body.fatigue > light.s.body.fatigue);
});

test('drop and pick up: items are conserved, piles merge, persist through save/restore', () => {
  const { s, sim } = fresh({ branch: 4, stone: 1 });
  const before = owned(s);
  assert.match(sim.drop('branch', 1), /내려놓았다/);
  assert.match(sim.drop('branch', 2), /내려놓았다/);
  assert.equal(sim.drop('stone', 5), '그만큼 가지고 있지 않다.');
  assert.deepEqual(owned(s), before);
  const piles = Object.values(s.placed).flat();
  assert.equal(piles.length, 1, 'merged into one pile');
  assert.equal(piles[0].n, 3);
  const restored = JSON.parse(JSON.stringify(s));
  assert.ok(validState(restored));
  const sim2 = new Simulation(new World('items'), restored);
  const t = sim2.target();
  assert.equal(t.kind, 'pile');
  assert.equal(sim2.primary(t), 'pickup');
  sim2.begin(t.id, 'pickup');
  finish(sim2, restored);
  assert.deepEqual(owned(restored), before);
  assert.deepEqual(restored.placed, {}, 'empty pile removed');
  assert.equal(restored.bag.branch, 4);
});

test('pickup takes only what fits; the rest stays in the pile', () => {
  const { s, sim } = fresh({ branch: 10 });
  sim.drop('branch', 10);
  s.bag = { stone: Math.floor((CARRY.volumeMl - 2 * ITEMS.branch.volumeMl) / ITEMS.stone.volumeMl) };
  sim.begin(sim.target().id, 'pickup');
  const msgs = finish(sim, s);
  assert.equal(s.bag.branch, 2);
  assert.equal(Object.values(s.placed).flat()[0].n, 8);
  assert.ok(msgs.some(m => m.includes('남겼다')));
});

test('craft: reasons first, inputs consumed only on completion, tools kept', () => {
  const { s, sim } = fresh({ stone: 1 });
  assert.match(sim.craftProblem('sharp_stone'), /돌 1개/);
  assert.match(sim.beginSelf('craft', 'sharp_stone'), /모자란다/);
  s.bag = { stone: 2 };
  sim.beginSelf('craft', 'sharp_stone');
  sim.tick(1, 0); // moving cancels: nothing consumed
  assert.deepEqual(s.bag, { stone: 2 });
  sim.beginSelf('craft', 'sharp_stone');
  finish(sim, s);
  assert.deepEqual(s.bag, { sharp_stone: 1 });
  s.bag = { branch: 8 };
  assert.match(sim.craftProblem('shelter'), /자르는 도구/);
  s.bag = { branch: 8, knife: 1 }; // the knife never breaks (sharp stone wear: tests/tools.test.mjs)
  assert.equal(sim.craftProblem('shelter'), '');
  sim.beginSelf('craft', 'shelter');
  finish(sim, s);
  assert.deepEqual(s.bag, { knife: 1 }, 'tool kept, wood used');
  assert.equal(Object.values(s.placed).flat()[0].kind, 'shelter');
  s.bag = { branch: 8, sharp_stone: 1 };
  assert.match(sim.craftProblem('shelter'), /가깝다/, 'no stacking facilities');
  s.bag = { sharp_stone: 1 };
  assert.ok(validState(JSON.parse(JSON.stringify(s))));
});

test('campfire burns out in game time, stoking extends it (capped), and fire/shelter improve sleep', () => {
  const { s, sim } = fresh({ branch: 9, stone: 3 });
  sim.beginSelf('craft', 'campfire');
  finish(sim, s);
  const fire = Object.values(s.placed).flat()[0];
  assert.equal(fire.kind, 'campfire');
  assert.ok(!sim.lit(fire) && fire.ready, 'built fires are laid, not lit (rules v26)');
  assert.equal(s.bag.branch, 4);
  assert.equal(sim.primary(sim.targetById(fire.id)), 'inspect', 'nothing to light it with');
  s.bag.matches = 1;
  assert.equal(sim.primary(sim.targetById(fire.id)), 'ignite');
  sim.begin(fire.id, 'ignite');
  finish(sim, s);
  assert.ok(sim.lit(fire) && !fire.ready && !s.bag.matches);
  assert.equal(sim.primary(sim.targetById(fire.id)), 'stoke');
  sim.begin(fire.id, 'stoke');
  finish(sim, s);
  assert.equal(fire.fuelUntilMs, s.elapsedMs - 60_000 + 8 * H, '6 h + 2 h');
  for (let i = 0; i < 6; i++) { sim.begin(fire.id, 'stoke'); finish(sim, s) }
  assert.ok(fire.fuelUntilMs <= s.elapsedMs + 12 * H, 'capped at 12 h ahead');
  assert.equal(s.bag.branch, undefined);
  assert.equal(sim.primary(sim.targetById(fire.id)), 'inspect', 'no fuel: inspect only');
  // Sleep by the fire recovers fatigue faster than in the open.
  const open = fresh({}, 'open');
  for (const x of [s, open.s]) x.body.fatigue = 18 * H;
  for (const [sm, st] of [[sim, s], [open.sim, open.s]]) { sm.beginSelf('sleep', 2); while (st.action) sm.compress(1e9) }
  assert.ok(s.body.fatigue < open.s.body.fatigue);
  s.elapsedMs = fire.fuelUntilMs;
  assert.equal(sim.lit(fire), false);
  assert.match(sim.begin(fire.id, 'inspect'), /꺼져/);
});

test('malformed placed state is rejected', () => {
  const { s, sim } = fresh({ branch: 2 });
  sim.drop('branch', 2);
  const key = Object.keys(s.placed)[0], pile = s.placed[key][0];
  for (const bad of [{ [key]: [{ ...pile, n: 0 }] }, { [key]: [{ ...pile, item: 'gold' }] }, { '0,0': [pile] }, { [key]: [pile, pile] }, { [key]: [{ ...pile, id: 'pile:999' }] }, { [key]: [] }])
    assert.equal(validState({ ...s, placed: bad }), false, JSON.stringify(bad));
  assert.equal(validState({ ...s, action: { seq: s.nextSeq, kind: 'craft', target: 'gold_bar', startMs: 0, endMs: 10 } }), false);
});

test('Korean object particle follows the final consonant', () => {
  assert.deepEqual(['모닥불', '미확인 열매', '뗀석기', '간이 쉼터', '돌'].map(obj), ['모닥불을', '미확인 열매를', '뗀석기를', '간이 쉼터를', '돌을']);
});

test('long work runs compressed like rest; short work does not; result matches real-time ticking', async () => {
  const { compressed, LONG_ACTION_MS } = await import('../dist/simulation/simulation.js');
  const a = fresh({ branch: 8, knife: 1 }, 'long'), b = fresh({ branch: 8, knife: 1 }, 'long');
  a.sim.beginSelf('craft', 'shelter');
  b.sim.beginSelf('craft', 'shelter');
  assert.ok(compressed(a.s.action) && a.s.action.endMs - a.s.action.startMs >= LONG_ACTION_MS);
  while (a.s.action) a.sim.compress(1e9);
  finish(b.sim, b.s);
  assert.deepEqual(a.s.bag, b.s.bag);
  assert.equal(Object.values(a.s.placed).flat()[0].kind, 'shelter');
  assert.ok(Math.abs(a.s.body.energy - b.s.body.energy) < 2000, 'same body drain either way');
  const c = fresh({ stone: 2 }, 'short');
  c.sim.beginSelf('craft', 'sharp_stone');
  assert.equal(compressed(c.s.action), c.s.action.endMs - c.s.action.startMs >= LONG_ACTION_MS);
  const g = fresh({}, 'short2');
  g.sim.begin(g.sim.target()?.id ?? '', 'collect');
  if (g.s.action) assert.equal(compressed(g.s.action), false, 'a one-minute pick-up stays real time');
});
