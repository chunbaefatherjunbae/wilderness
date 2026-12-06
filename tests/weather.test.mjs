// P3 weather v1: fixed per 3 h block by the world seed; rain/storm burn or drown open fires and wet the explorer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, chunkKeyAt, TILE } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { WEATHER, WET, CHILL, FACILITIES } from '../dist/content/content.js';
import { validState } from '../dist/storage/schema.js';

const world = new World('weather'), H = 3_600_000;
const run = (runId = 'w-1') => { const s = newState(world, runId, 'guide'); return { s, sim: new Simulation(world, s) }; };
// First block start (relative game ms) with this weather, at or after `from`.
const when = (sim, w, from = 0) => { const off = sim.state.config.startMinuteOfDay * 60_000; for (let b = Math.ceil((off + from) / WEATHER.blockMs); ; b++) { const t = b * WEATHER.blockMs - off; if (sim.weather(t) === w) return t; } };
const idle = (s, sim, ms) => { const end = s.elapsedMs + ms; while (s.elapsedMs < end && s.lifecycle === "active") sim.tick(0, 0); };
const place = (s, extra) => { s.placed = {}; for (const p of extra) (s.placed[chunkKeyAt(p.x, p.y)] ??= []).push(p); };

test('weather is fixed by the world seed, not by run, instance or order; afternoons rain more', () => {
  const a = run('w-a').sim, b = run('w-b').sim;
  for (let t = 0; t < 30 * 24 * H; t += 5 * H) assert.equal(a.weather(t), b.weather(t));
  const wet = { day: 0, afternoon: 0 }, n = { day: 0, afternoon: 0 };
  for (let b = 0; b < 4000; b++) {
    const t = b * WEATHER.blockMs - a.state.config.startMinuteOfDay * 60_000;
    if (t < 0) continue;
    const hour = (b * 3) % 24, k = hour >= 12 && hour < 18 ? 'afternoon' : 'day';
    n[k]++; if (a.raining(t)) wet[k]++;
  }
  assert.ok(wet.afternoon / n.afternoon > wet.day / n.day + .15, JSON.stringify({ wet, n }));
});

test('storm puts out an open fire; a fire by a shelter keeps burning; rain blocks lighting in the open', () => {
  const { s, sim } = run();
  const t = when(sim, 'storm');
  s.elapsedMs = Math.max(0, t - 60_000);
  const open = { id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 40, y: s.y, fuelUntilMs: t + 6 * H };
  const roofed = { id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 600, y: s.y, fuelUntilMs: t + 6 * H };
  const shelter = { id: `shelter:${s.nextSeq++}`, kind: 'shelter', x: s.x + 600 + TILE, y: s.y };
  place(s, [open, roofed, shelter]);
  assert.ok(validState(s));
  idle(s, sim, 3 * 60_000);
  assert.ok(!sim.lit(open), 'open fire drowned');
  assert.ok(sim.lit(roofed), 'sheltered fire burns');
  s.bag = { matches: 3 };
  assert.match(sim.begin(open.id, 'ignite'), /비 때문에/);
  assert.equal(s.bag.matches, 3);
});

test('rain soaks you outside, a shelter keeps you dry, a fire dries you; wet makes you hungrier; saves validate', () => {
  const { s, sim } = run();
  s.elapsedMs = when(sim, 'rain');
  place(s, []);
  idle(s, sim, 30 * 60_000);
  assert.ok(s.wet > 0, 'wet in the rain');
  assert.ok(validState(s));
  const soaked = s.wet;
  place(s, [{ id: `shelter:${s.nextSeq++}`, kind: 'shelter', x: s.x, y: s.y }]);
  idle(s, sim, 10 * 60_000);
  assert.ok(s.wet < soaked, 'drying under the roof');
  // Hunger: same step, wet vs dry.
  const dry = run('w-dry'), wet = run('w-wet');
  for (const x of [dry, wet]) { x.s.elapsedMs = when(x.sim, 'clear'); place(x.s, []); }
  wet.s.wet = WET.maxMs;
  idle(dry.s, dry.sim, 20 * 60_000); idle(wet.s, wet.sim, 20 * 60_000);
  assert.ok(wet.s.body.energy < dry.s.body.energy, 'wet burns more energy');
  assert.ok(wet.s.wet < WET.maxMs, 'dries when the rain stops');
});

test('rain collector: fills while it rains (storm twice as fast) up to its cap; a bottle takes what is there, clean; count kept', () => {
  const c = FACILITIES.collector, { s, sim } = run();
  s.elapsedMs = when(sim, 'clear');
  const col = { id: `collector:${s.nextSeq++}`, kind: 'collector', x: s.x + 20, y: s.y, rainMs: 0 };
  place(s, [col]);
  s.bag = { bottle: 1 };
  assert.match(sim.beginSelf('fill', 'bottle'), /빗물 받이/);
  idle(s, sim, 20 * 60_000);
  assert.equal(col.rainMs, 0, 'nothing collects in dry weather');
  const rain = when(sim, 'rain');
  s.elapsedMs = rain;
  idle(s, sim, c.rainMsPerQ + 60_000); // a quarter and a bit
  assert.ok(col.rainMs >= c.rainMsPerQ && col.rainMs < 2 * c.rainMsPerQ, String(col.rainMs));
  assert.ok(validState(s));
  sim.beginSelf('fill', 'bottle');
  assert.deepEqual((() => { const out = []; while (s.action) out.push(...sim.tick(0, 0)); return out; })(), ['빗물을 담았다. 물병 25%.']);
  assert.deepEqual(s.bag, { bottle_boiled_1q: 1 });
  assert.ok(col.rainMs < c.rainMsPerQ);
  const storm = run('w-storm');
  storm.s.elapsedMs = when(storm.sim, 'storm');
  const sc = { id: `collector:${storm.s.nextSeq++}`, kind: 'collector', x: storm.s.x + 20, y: storm.s.y, rainMs: 0 };
  place(storm.s, [sc]);
  idle(storm.s, storm.sim, 5 * 60_000);
  assert.ok(sc.rainMs >= 2 * 5 * 60_000 - 2 * 2000, String(sc.rainMs));
  sc.rainMs = c.capQ * c.rainMsPerQ;
  idle(storm.s, storm.sim, 60_000);
  assert.equal(sc.rainMs, c.capQ * c.rainMsPerQ, 'capped');
});

test('chill: soaked at night you cool (half under a shelter, not by a fire); fully chilled you lose health and can die of cold', () => {
  const at = (runId, extra = () => []) => { const x = run(runId); x.s.elapsedMs = 14 * H; x.s.wet = WET.maxMs; place(x.s, extra(x.s)); return x; }; // 22:00
  const open = at('c-open'), roofed = at('c-roof', s => [{ id: `shelter:${s.nextSeq++}`, kind: 'shelter', x: s.x, y: s.y }]);
  const fire = at('c-fire', s => [{ id: `campfire:${s.nextSeq++}`, kind: 'campfire', x: s.x + 20, y: s.y, fuelUntilMs: s.elapsedMs + 6 * H }]);
  for (const x of [open, roofed, fire]) idle(x.s, x.sim, 30 * 60_000);
  assert.ok(open.s.chill > roofed.s.chill && roofed.s.chill > 0, `${open.s.chill} > ${roofed.s.chill} > 0`);
  assert.ok(Math.abs(roofed.s.chill - open.s.chill * CHILL.shelterRate) < open.s.chill * .2 || open.sim.weather() !== roofed.sim.weather());
  assert.equal(fire.s.chill, 0, 'a fire keeps you warm');
  assert.ok(validState(open.s));
  // Fully chilled: health falls; the cause of death is the cold.
  const cold = at('c-cold');
  Object.assign(cold.s, { chill: CHILL.maxMs });
  cold.s.body.health = 10 * 60_000;
  idle(cold.s, cold.sim, 60 * 60_000);
  assert.equal(cold.s.lifecycle, 'ended');
  assert.match(cold.s.outcome.cause, /식어/);
});

test('fords swell in a storm and for 3 h after: no wading in, but one in the water can wade out', async () => {
  const { FLOOD } = await import('../dist/content/content.js');
  let bank, ford;
  outer: for (let y = 100; y < 900; y++) for (let x = 100; x < 900; x++) if (world.terrain(x, y) === 'ford' && world.terrain(x + 1, y) === 'ford' && world.walkable(x - 1, y) && world.walkable(x - 2, y) && world.terrain(x - 1, y) !== 'ford' && world.terrain(x - 2, y) !== 'ford') { bank = { x: (x - 1.5) * TILE, y: (y + .5) * TILE }; ford = { x: (x + 1.5) * TILE, y: (y + .5) * TILE }; break outer; }
  assert.ok(bank, 'a ford beside dry land');
  const { s, sim } = run('flood');
  const storm = when(sim, 'storm');
  assert.ok(sim.flooded(storm) && sim.flooded(storm + WEATHER.blockMs + FLOOD.afterMs - 60_000));
  const walkEast = () => { const out = []; for (let i = 0; i < 60; i++) out.push(...sim.tick(1, 0)); return out; };
  Object.assign(s, { ...bank, elapsedMs: storm, events: s.events.filter(e => e.at > storm), body: { ...s.body } });
  const msgs = walkEast();
  assert.notEqual(world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)), 'ford', 'kept out of the swollen ford');
  assert.ok(msgs.some(m => m.includes('물이 불어')));
  Object.assign(s, { ...ford });
  for (let i = 0; i < 60; i++) sim.tick(-1, 0);
  assert.notEqual(world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)), 'ford', 'waded out');
  let dry = storm; while (sim.flooded(dry)) dry += WEATHER.blockMs;
  Object.assign(s, { ...bank, elapsedMs: dry });
  for (let i = 0; i < 90 && world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) !== 'ford'; i++) sim.tick(1, 0);
  assert.equal(world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)), 'ford', 'wades in once the water is down');
});

test('rain gear: a worn poncho keeps most rain off, hat and cape less; shares multiply; a leaf cape is crafted from fibre', async () => {
  const { ITEMS } = await import('../dist/content/content.js');
  const soak = worn => {
    const { s, sim } = run('gear');
    const t = when(sim, 'rain');
    Object.assign(s, { elapsedMs: t, events: s.events.filter(e => e.at > t), worn, wet: 0, placed: {} });
    sim.devSkip(H, true);
    return s.wet;
  };
  const bare = soak({}), poncho = soak({ body: 'poncho' }), both = soak({ body: 'poncho', head: 'jungle_hat' });
  assert.ok(bare > 0);
  assert.ok(Math.abs(poncho - bare * (1 - ITEMS.poncho.rainproof)) <= bare * .02, `${poncho} vs ${bare}`);
  assert.ok(both < poncho);
  const { s, sim } = run('cape');
  s.bag = { fiber: 4, cordage: 1 };
  assert.equal(sim.craftProblem('leaf_cape'), '');
  sim.beginSelf('craft', 'leaf_cape');
  while (s.action) sim.compress(1e9);
  assert.deepEqual(s.bag, { leaf_cape: 1 });
  assert.ok(validState(s));
});

test('storm wash-up: when a storm ends, some runs find things on a ford/beach tile nearby; same run, same find; state stays valid', async () => {
  const { DRIFT } = await import('../dist/content/content.js');
  let bank;
  outer: for (let y = 100; y < 900; y++) for (let x = 100; x < 900; x++) if (world.terrain(x, y) === 'ford' && world.walkable(x - 3, y) && world.terrain(x - 3, y) !== 'ford') { bank = { x: (x - 2.5) * TILE, y: (y + .5) * TILE }; break outer; }
  const after = runId => {
    const { s, sim } = run(runId), end = when(sim, 'storm') + WEATHER.blockMs;
    if (sim.weather(end) === 'storm') return null; // storm runs on into the next block: no end here
    Object.assign(s, { ...bank, elapsedMs: end - 5_000, events: s.events.filter(e => e.at > end + H), placed: {} });
    const msgs = []; for (let i = 0; i < 10; i++) msgs.push(...sim.tick(0, 0));
    return { s, msgs, piles: Object.values(s.placed).flat().filter(p => p.kind === 'pile') };
  };
  let found = 0, tried = 0;
  for (let i = 0; i < 30; i++) {
    const r = after(`drift-${i}`);
    if (!r) continue;
    tried++;
    if (!r.piles.length) { assert.ok(!r.msgs.some(m => m.includes('물가로'))); continue; }
    found++;
    assert.ok(r.msgs.some(m => m.includes('물가로')));
    for (const p of r.piles) {
      assert.ok(['ford', 'sand'].includes(world.terrain(Math.floor(p.x / TILE), Math.floor(p.y / TILE))) || Math.hypot(p.x - r.piles[0].x, p.y - r.piles[0].y) < TILE, 'on the shore');
      assert.ok(Math.hypot(p.x - bank.x, p.y - bank.y) <= (DRIFT.tiles + 1.5) * TILE * Math.SQRT2);
      assert.ok(DRIFT.loot.some(l => l.item === p.item));
    }
    assert.equal(validState(r.s), true);
    assert.deepEqual(after(`drift-${i}`).piles, r.piles, 'same run, same find');
  }
  assert.ok(tried > 0 && found > 0 && found < tried, JSON.stringify({ found, tried }));
});
