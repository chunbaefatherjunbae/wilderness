// P2-M6 perception (GDD G07): shorter reach in the dark (perception, traits, light adjust it); smoke cue near the camp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE, chunkKeyAt } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { PERCEPTION } from '../dist/content/content.js';
import { baseAttributes } from '../dist/content/professions.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('camp-a'), skills = { forage: 3, cooking: 1, medical: 1 }, H = 3_600_000;
const run = (attrs = {}, traits = []) => {
  const s = newState(world, 'run-see', 'botanist', { attributes: { ...baseAttributes(), ...attrs }, skills, traits });
  return { s, sim: new Simulation(world, s) };
};
const night = s => { s.elapsedMs = 14 * H; }; // 08:00 + 14 h = 22:00

test('reach: full by day; shorter in the dark; perception and night blindness change it; a lit fire restores it', () => {
  const { s, sim } = run();
  assert.equal(sim.reach(), PERCEPTION.reach);
  night(s);
  assert.equal(sim.reach(), PERCEPTION.darkReach);
  const keen = run({ PER: 10, STR: 4 }), blind = run({}, ['night_blind']);
  night(keen.s);
  night(blind.s);
  assert.equal(keen.sim.reach(), PERCEPTION.darkReach + 5 * PERCEPTION.perDark);
  assert.ok(blind.sim.reach() < PERCEPTION.darkReach);
  s.placed = { [chunkKeyAt(s.x + 10, s.y)]: [{ id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 10, y: s.y, fuelUntilMs: s.elapsedMs + H }] };
  assert.equal(sim.reach(), PERCEPTION.reach);
  assert.ok(validState(s));
});

test('in the dark a starter resource two tiles away cannot be told apart; by day it can', () => {
  const { s, sim } = run();
  const e = world.nearby(s.x, s.y, 200).find(x => x.id.startsWith('starter:'));
  Object.assign(s, { x: e.x, y: e.y + 40 });
  if (world.blocked(s.x, s.y, s.removed)) Object.assign(s, { x: e.x + 40, y: e.y });
  assert.ok(sim.target(), 'seen by day');
  night(s);
  assert.ok(!sim.target() || sim.target().id !== e.id, 'not told apart at night');
});

test('smoke cue: once, within the perception radius of the attacked camp', () => {
  const c = world.baseCamp;
  const walkTo = (attrs, tiles) => {
    const { s, sim } = run(attrs);
    // Stand `tiles` west of the camp on walkable ground, then walk a minute.
    for (let dx = tiles; dx < tiles + 8; dx++) {
      const x = c.x - dx * TILE;
      if (!world.blocked(x, c.y, s.removed)) { Object.assign(s, { x, y: c.y }); break; }
    }
    const msgs = [];
    for (let i = 0; i < 80; i++) msgs.push(...sim.tick(i % 2 ? .2 : -.2, 0));
    return { s, sim, msgs };
  };
  const near = walkTo({}, 10);
  assert.equal(near.s.campNoticed, true);
  assert.equal(near.msgs.filter(m => m.includes('탄 냄새')).length, 1);
  assert.match(near.sim.campHint(), /근처에서 탄 냄새를 맡았다/);
  assert.ok(validState(near.s));
  const far = walkTo({}, 26);
  assert.equal(far.s.campNoticed, false);
  const keen = walkTo({ PER: 10, STR: 4 }, 26); // 20 + 10 tiles
  assert.equal(keen.s.campNoticed, true);
});
