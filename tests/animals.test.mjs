// P3 animals 1st: boars (warning, charge, fire keeps them off, hunting), leeches, raw meat and cooking.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE, CHUNK, CHUNKS, chunkKeyAt } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { BOAR, ITEMS } from '../dist/content/content.js';
import { MAX } from '../dist/simulation/body.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('animals');
const run = (runId = 'a') => { const s = newState(world, runId); s.bag = {}; s.worn = {}; return { s, sim: new Simulation(world, s) }; };
const probe = run().sim;
let home, hc;
for (let cy = 4; cy < CHUNKS - 4 && !home; cy++) for (let cx = 4; cx < CHUNKS - 4 && !home; cx++) {
  const h = probe.boarHome(cx, cy);
  if (h && !world.blocked(h.x + 3 * TILE, h.y, {}) && !world.blocked(h.x + 9 * TILE, h.y, {})) { home = h; hc = { cx, cy } }
}
/** Stand `tiles` east of the home, wait a minute for the boar to show up (it spawns only out of plain sight). */
function nearBoar(runId, tiles = 9) {
  const { s, sim } = run(runId);
  Object.assign(s, { x: home.x + tiles * TILE, y: home.y });
  for (let i = 0; i < 40 && !s.animals.length; i++) sim.tick(0, 0);
  return { s, sim, boar: s.animals.find(a => a.id === `boar:${hc.cx}:${hc.cy}`) };
}

test('boar homes are fixed by the world seed; a boar is tracked only near its home and never pops up beside the player', () => {
  assert.ok(home, 'some chunk has a boar home');
  assert.deepEqual(new Simulation(world, newState(world, 'x')).boarHome(hc.cx, hc.cy), home);
  const { s, boar } = nearBoar('spawn');
  assert.ok(boar, 'spawned at its home');
  assert.ok(Math.hypot(boar.x - home.x, boar.y - home.y) < 2 * TILE);
  assert.ok(validState(s));
  // Far away: forgotten.
  const { sim } = { sim: new Simulation(world, s) };
  Object.assign(s, { x: home.x + (BOAR.activeChunks + 3) * CHUNK * TILE, y: home.y });
  if (!world.blocked(s.x, s.y, {})) {
    for (let i = 0; i < 40 && s.animals.some(a => a.id === boar.id); i++) sim.tick(0, 0);
    assert.ok(!s.animals.some(a => a.id === boar.id));
  }
});

test('a boar warns, then charges a player who stays close; the hit hurts a leg; same inputs give the same run', () => {
  const play = runId => {
    const { s, sim, boar } = nearBoar(runId);
    const msgs = [];
    Object.assign(boar, { x: s.x - 3 * TILE, y: s.y, mode: 'wander' });
    for (let i = 0; i < 600 && !s.injuries.length; i++) msgs.push(...sim.tick(0, 0));
    return { s, msgs };
  };
  const a = play('charge'), b = play('charge');
  assert.ok(a.msgs.some(m => m.includes('노려본다')), 'a warning first');
  assert.ok(a.msgs.some(m => m.includes('달려든다')), 'then a charge');
  assert.equal(a.s.injuries.length, 1);
  assert.match(a.s.injuries[0].part, /^leg[LR]$/);
  assert.deepEqual(a.s.injuries, b.s.injuries);
  assert.deepEqual(a.s.animals, b.s.animals);
  assert.equal(a.s.animals[0].mode, 'flee');
  assert.ok(validState(a.s));
});

test('a burning torch in hand keeps a boar off in the dark', () => {
  const { s, sim, boar } = nearBoar('torch-boar');
  sim.night = () => true;
  sim.unlit = () => true;
  sim.raining = () => false;
  s.bag = { torch_wood: 3 };
  assert.ok(sim.torch());
  Object.assign(boar, { x: s.x - 3 * TILE, y: s.y, mode: 'wander' });
  for (let i = 0; i < 600; i++) sim.tick(0, 0);
  assert.equal(s.injuries.length, 0);
});

test('a lit fire near the player keeps a boar off; a boar close by wakes a sleeper', () => {
  const { s, sim, boar } = nearBoar('fire');
  s.placed = { [chunkKeyAt(s.x + 10, s.y)]: [{ id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 10, y: s.y, fuelUntilMs: s.elapsedMs + 6 * 3_600_000 }] };
  Object.assign(boar, { x: s.x - 3 * TILE, y: s.y, mode: 'wander' });
  for (let i = 0; i < 600; i++) sim.tick(0, 0);
  assert.equal(s.injuries.length, 0);
  s.placed = {};
  Object.assign(boar, { x: s.x - 3 * TILE, y: s.y, mode: 'wander' });
  sim.beginSelf('sleep', 4);
  assert.equal(s.action?.kind, 'sleep');
  const r = sim.compress(3_600_000);
  assert.equal(s.action, null);
  assert.ok(r.messages.some(m => m.includes('멧돼지')));
});

test('hunting needs a spear; a kill gives raw meat and empties the home for a week; a miss brings a charge', () => {
  let kills = 0, misses = 0;
  for (let i = 0; i < 40; i++) {
    const { s, sim, boar } = nearBoar(`hunt${i}`);
    Object.assign(boar, { x: s.x - TILE, y: s.y, mode: 'flee', untilMs: s.elapsedMs + 9e9 });
    boar.x = s.x - TILE; // keep it in reach: no movement this test
    const e = sim.target();
    assert.equal(e?.kind, 'boar');
    assert.equal(sim.primary(e), 'inspect');
    assert.match(sim.begin(boar.id, 'hunt'), /창이 있어야/);
    s.bag = { spear: 1 };
    assert.equal(sim.primary(e), 'hunt');
    sim.begin(boar.id, 'hunt');
    boar.mode = 'alert'; boar.untilMs = s.elapsedMs + 9e9; // stands still, close enough not to wander off
    const before = { ...boar };
    const out = []; for (let k = 0; k < 200 && s.action; k++) { Object.assign(boar, { x: before.x, y: before.y, mode: boar.mode === 'charge' ? 'charge' : 'alert' }); out.push(...sim.tick(0, 0)); }
    if (out.some(m => m.includes('잡았다'))) {
      kills++;
      assert.equal(s.bag.meat_raw, BOAR.meat);
      assert.ok(!s.animals.some(a => a.id === boar.id));
      assert.ok(s.culled[boar.id] > s.elapsedMs);
    } else if (out.some(m => m.includes('빗나갔다'))) misses++;
    assert.ok(validState(s));
  }
  assert.ok(kills > 0 && misses > 0, `kills ${kills} misses ${misses}`);
});

test('spear recipe, raw meat counts as spoiled food, cooking at a fire turns it into cooked meat', () => {
  const { s, sim } = run('meat');
  s.bag = { branch: 1, cordage: 1, knife: 1 };
  assert.equal(sim.craftProblem('spear'), '');
  sim.beginSelf('craft', 'spear');
  while (s.action) sim.compress(1e9), sim.tick(0, 0);
  assert.deepEqual(s.bag, { knife: 1, spear: 1 });
  s.bag = { meat_raw: 2 };
  s.ages = { meat_raw: [s.elapsedMs, s.elapsedMs] };
  s.body = { ...s.body, energy: 0 };
  sim.beginSelf('eat', 'meat_raw');
  while (s.action) sim.tick(0, 0);
  assert.ok(s.body.energy <= ITEMS.meat_raw.food.energyMs / 2 + 10, 'half the energy when raw');
  assert.match(sim.beginSelf('dry', 'meat_raw'), /모닥불/);
  s.placed = { [chunkKeyAt(s.x + 10, s.y)]: [{ id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 10, y: s.y, fuelUntilMs: s.elapsedMs + 6 * 3_600_000 }] };
  assert.equal(sim.beginSelf('dry', 'meat_raw'), '날고기를 굽는 중…');
  let msgs = [];
  while (s.action) msgs.push(...sim.compress(1e9).messages);
  assert.ok(msgs.includes('고기를 구웠다. 날것보다 안전하고 오래간다.'), msgs.join('|'));
  assert.deepEqual(s.bag, { meat_cooked: 1 });
  assert.ok(validState(s));
});

test('leeches bite in mud now and then; boots halve it', () => {
  let mud;
  for (let y = 300; y < 700 && !mud; y++) for (let x = 300; x < 700 && !mud; x++) if (world.terrain(x, y) === 'mud' && world.terrain(x + 1, y) === 'mud' && world.terrain(x - 1, y) === 'mud') mud = { x: (x + .5) * TILE, y: (y + .5) * TILE };
  assert.ok(mud);
  const bites = boots => {
    const { s, sim } = run(boots ? 'boots' : 'bare');
    if (boots) s.worn = { feet: 'boots' };
    let n = 0;
    for (let i = 0; i < 25_000; i++) { // 2.4 game s per tick: about 1000 game minutes in mud
      Object.assign(s, { x: mud.x, y: mud.y, injuries: [], body: { ...MAX, sick: 0 } });
      if (sim.tick(i % 2 ? .06 : -.06, 0).some(m => m.includes('거머리'))) n++;
    }
    return n;
  };
  const bare = bites(false), shod = bites(true);
  assert.ok(bare > 0, `bare ${bare}`);
  assert.ok(shod < bare, `boots ${shod} < bare ${bare}`);
});

test('monkeys take food from piles left on the ground, never from beside a cache, never other things', () => {
  const { s, sim } = run('monkeys');
  s.bag = { branch: 6, cordage: 1 };
  assert.equal(sim.craftProblem('cache'), '');
  sim.beginSelf('craft', 'cache');
  while (s.action) sim.compress(1e9);
  const cache = Object.values(s.placed).flat().find(p => p.kind === 'cache');
  assert.ok(cache, 'cache built');
  const pile = (id, x, y, item, n) => { const p = { id: `pile:${s.nextSeq++}`, kind: 'pile', x, y, item, n, ...(ITEMS[item].spoilMs ? { ages: Array(n).fill(s.elapsedMs) } : {}) }; (s.placed[chunkKeyAt(x, y)] ??= []).push(p); return p; };
  const open = pile(0, s.x + 20 * TILE, s.y, 'fruit_red_dried', 20), guarded = pile(0, cache.x + TILE, cache.y, 'fruit_red_dried', 20), stones = pile(0, s.x + 20 * TILE, s.y + TILE, 'stone', 5);
  const msgs = sim.devSkip(48 * 3_600_000, true);
  assert.ok(open.n < 20 && open.n >= 20 - 48, `open pile ${open.n}`);
  assert.equal(guarded.n, 20);
  assert.equal(stones.n, 5);
  assert.equal(msgs.filter(m => m.includes('원숭이')).length, 20 - open.n);
  assert.ok(validState(s));
});

test('snakes bite now and then when gathering fruit: a hand cut and venom sickness; gloves halve it', () => {
  const fruit = world.nearby(world.start.x, world.start.y, 3000).find(e => (e.kind === 'fruit_red' || e.kind === 'fruit_yellow') && !world.blocked(e.x, e.y + 10, {}));
  assert.ok(fruit);
  const bites = gloves => {
    let n = 0;
    for (let i = 0; i < 600; i++) {
      const { s, sim } = run(`snake${i}`);
      Object.assign(s, { x: fruit.x, y: fruit.y + 10, facing: 6 });
      if (gloves) s.worn = { hands: 'gloves' };
      assert.equal(sim.begin(fruit.id, 'collect').length > 0, true);
      const out = []; while (s.action) out.push(...sim.tick(0, 0));
      if (out.some(m => m.includes('뱀'))) {
        n++;
        assert.ok(s.body.sick > 0 && s.injuries.some(j => /^hand[LR]$/.test(j.part) && j.kind === 'cut'));
        assert.ok(validState(s));
      }
    }
    return n;
  };
  const bare = bites(false), gloved = bites(true);
  assert.ok(bare >= 3 && bare <= 30, `bare ${bare}/600`);
  assert.ok(gloved < bare, `gloves ${gloved} < bare ${bare}`);
});

test('re-entry (P3 acceptance): a killed boar stays gone when you leave and come back, and returns only after cullMs', () => {
  const { s, sim, boar } = nearBoar('reentry');
  s.animals = s.animals.filter(a => a !== boar);
  s.culled[boar.id] = s.elapsedMs + BOAR.cullMs; // as a kill leaves it
  const back = { x: s.x, y: s.y }, away = { x: home.x + (BOAR.activeChunks + 3) * CHUNK * TILE, y: home.y };
  for (const spot of [away, back, away, back]) {
    if (world.blocked(spot.x, spot.y, {})) continue;
    Object.assign(s, spot);
    for (let i = 0; i < 40; i++) sim.tick(0, 0);
    assert.ok(!s.animals.some(a => a.id === boar.id), 'no respawn on re-entry');
  }
  assert.ok(validState(s));
  sim.devSkip(BOAR.cullMs, true);
  Object.assign(s, back);
  for (let i = 0; i < 40 && !s.animals.some(a => a.id === boar.id); i++) sim.tick(0, 0);
  assert.ok(s.animals.some(a => a.id === boar.id), 'a new boar holds the home after the cull');
  assert.equal(new Set(s.animals.map(a => a.id)).size, s.animals.length, 'never doubled');
});

test('encounter chain: boar signs come first (once), then the warning when closer', () => {
  const { s, sim, boar } = nearBoar('signs');
  Object.assign(boar, { x: s.x - 8 * TILE, y: s.y, mode: 'wander', untilMs: 9e15, dir: Math.PI }); // walking away slowly
  const msgs = [];
  for (let i = 0; i < 120; i++) msgs.push(...sim.tick(i % 2 ? .06 : -.06, 0));
  assert.equal(msgs.filter(m => m.includes('발자국')).length, 1);
  assert.ok(!msgs.some(m => m.includes('노려본다')));
});
