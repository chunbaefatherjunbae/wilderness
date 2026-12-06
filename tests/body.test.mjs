// Headless physiology, eat/drink, rest/sleep and compressed time (TEST_PLAN P1-05, P1-06, P1-08).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TILE } from '../dist/world/world.js';
import { Simulation, newState, gameMsPerStep, RESCUE_WAIT_MS } from '../dist/simulation/simulation.js';
import { MAX, START, drain, levels, symptoms, speedFactor, validBody } from '../dist/simulation/body.js';
import { validState } from '../dist/storage/schema.js';

const H = 3_600_000, STEP_MS = gameMsPerStep(20);
const world = new World('body');
const fresh = (runId = 'b') => { const s = newState(world, runId); return { s, sim: new Simulation(world, s) } };

test('drain: integer, clamped, activity-scaled; health only falls while something is critical', () => {
  const idle = drain(START, H, 'idle'), walk = drain(START, H, 'walk'), sleep = drain(START, H, 'sleep');
  assert.equal(START.water - idle.water, H);
  assert.equal(START.water - walk.water, 1.5 * H);
  assert.ok(sleep.fatigue < START.fatigue && walk.fatigue > idle.fatigue);
  for (const b of [idle, walk, sleep]) assert.ok(validBody(b));
  let b = { ...START };
  for (let i = 0; i < 2000; i++) b = drain(b, H, 'walk');
  assert.deepEqual([b.water, b.energy, b.fatigue, b.health], [0, 0, MAX.fatigue, 0], 'clamped, no negatives/NaN');
  assert.equal(drain({ ...START, water: 0 }, H, 'idle').health, START.health - 4 * H, 'no water: ~18 h to collapse from full');
  assert.ok(speedFactor(b) >= .4);
  assert.deepEqual(symptoms({ ...MAX, fatigue: 0, sick: 0 }), []);
  assert.ok(symptoms({ ...MAX, fatigue: 0, sick: 0, water: 0 }).includes('탈수'));
});

test('one real second idle drains exactly 72 game s of water; walking drains more and slows when exhausted', () => {
  const { s, sim } = fresh();
  for (let i = 0; i < 30; i++) sim.tick(0, 0);
  assert.equal(START.water - s.body.water, 72_000);
  const a = fresh('walk');
  a.s.body.fatigue = MAX.fatigue; // exhausted
  const x0 = a.s.x;
  for (let i = 0; i < 30; i++) a.sim.tick(1, 0);
  const tired = Math.abs(a.s.x - x0);
  const b = fresh('walk2'), x1 = b.s.x;
  for (let i = 0; i < 30; i++) b.sim.tick(1, 0);
  assert.ok(tired < Math.abs(b.s.x - x1) * .7, `${tired} vs ${b.s.x - x1}`);
});

test('no water: warnings come first, then death with a cause; the end is terminal and valid', () => {
  const { s, sim } = fresh('thirst');
  s.body = { ...s.body, water: 0 };
  const warnings = [];
  while (s.lifecycle === 'active') warnings.push(...sim.tick(0, 0));
  assert.equal(s.outcome.kind, 'dead');
  assert.match(s.outcome.cause, /탈수/);
  assert.ok(warnings.includes('쇠약') && warnings.includes('의식 흐림'), warnings.join());
  assert.ok(s.elapsedMs > 10 * H, 'not sudden: hours of warning');
  assert.ok(validState(JSON.parse(JSON.stringify(s))));
});

test('death beats a rescue confirm completing on the same step (TDD T06)', () => {
  const { s, sim } = fresh('race'), site = () => sim.site();
  s.elapsedMs = RESCUE_WAIT_MS - STEP_MS;
  sim.tick(0, 0);
  Object.assign(s, { x: site().x + TILE / 2, y: site().y });
  sim.begin(sim.target().id, 'signal');
  s.elapsedMs = s.action.endMs - STEP_MS;
  s.body = { ...s.body, water: 0, health: 4 * STEP_MS }; // dies on exactly the next step
  sim.tick(0, 0);
  assert.equal(s.outcome.kind, 'dead');
});

test('eat: consumes the item only on completion; cancel keeps it; restores energy', () => {
  const { s, sim } = fresh('eat');
  s.bag = { fruit_red: 2 };
  s.ages = { fruit_red: [0, 0] };
  assert.match(sim.beginSelf('eat', 'fruit_red'), /먹는 중/);
  sim.tick(1, 0); // moving cancels
  assert.equal(s.bag.fruit_red, 2);
  const e0 = s.body.energy;
  sim.beginSelf('eat', 'fruit_red');
  while (s.action) sim.tick(0, 0);
  assert.equal(s.bag.fruit_red, 1);
  assert.ok(s.body.energy > e0 + 11 * H, 'fruit = 12 h of energy');
  assert.equal(sim.beginSelf('eat', 'branch'), '먹을 것이 없다.');
  s.bag = {};
  assert.equal(sim.beginSelf('eat', 'fruit_red'), '먹을 것이 없다.');
});

test('drink at a water edge restores water', () => {
  const { s, sim } = fresh('drink');
  const water = { id: '3:4:water', kind: 'water', x: s.x + 20, y: s.y, radius: 0, variant: 0 };
  world.nearby = (() => { const orig = World.prototype.nearby; return function (...a) { return [...orig.apply(this, a), water] } })();
  try {
    const t = sim.targetById(water.id);
    assert.equal(sim.primary(t), 'drink');
    s.body.water = 10 * H;
    const w0 = s.body.water;
    assert.match(sim.begin(water.id, 'drink'), /마시는 중/);
    while (s.action) sim.tick(0, 0);
    assert.ok(s.body.water > w0 + 20 * H);
    assert.ok(validState(JSON.parse(JSON.stringify(s))));
  } finally { delete world.nearby }
});

test('sleep: compressed time lands exactly, independent of frame budgets; recovers fatigue', () => {
  const runs = [[28.8e6], Array(500).fill(57_601), Array(3000).fill(9_999)].map((budgets, i) => {
    const { s, sim } = fresh('sleep');
    s.body.fatigue = 15 * H; s.body.water = 40 * H; // watered enough not to wake thirsty
    sim.beginSelf('sleep', 8);
    let left = 0;
    for (const b of budgets) { if (!s.action) break; left = sim.compress(left + b).left }
    while (s.action) left = sim.compress(left + 60_000).left;
    return s;
  });
  for (const s of runs) {
    assert.equal(s.elapsedMs, 8 * H, 'ends exactly at the chosen time');
    assert.equal(s.activeTicks, 0, 'compressed time is not real play time');
  }
  assert.deepEqual(runs[1], runs[0]);
  assert.deepEqual(runs[2], runs[0]);
  assert.equal(runs[0].body.fatigue, 0);
});

test('sleep is interrupted by danger and by the rescue notice, at the exact event time', () => {
  const a = fresh('wake-thirst');
  a.s.body.water = MAX.water * .3 + H; // reaches "심한 갈증" within the night
  a.sim.beginSelf('sleep', 8);
  const msgs = [];
  while (a.s.action) msgs.push(...a.sim.compress(1e9).messages);
  assert.ok(msgs.some(m => m.startsWith('잠에서 깼다')), msgs.join());
  assert.ok(a.s.elapsedMs < 8 * H);

  const b = fresh('wake-notice');
  b.s.elapsedMs = RESCUE_WAIT_MS - 2 * H;
  b.s.body = { ...MAX, fatigue: 0, sick: 0 };
  b.sim.beginSelf('sleep', 8);
  while (b.s.action) b.sim.compress(1e9);
  assert.equal(b.s.elapsedMs, RESCUE_WAIT_MS, 'woken exactly when the window opens');
  assert.equal(b.s.rescue.phase, 'window');
});

test('saved mid-sleep: valid snapshot, resumes and finishes', () => {
  const { s, sim } = fresh('mid');
  s.body.water = 40 * H;
  sim.beginSelf('sleep', 4);
  sim.compress(H);
  const restored = JSON.parse(JSON.stringify(s));
  assert.ok(validState(restored));
  assert.equal(validState({ ...restored, action: { ...restored.action, endMs: restored.action.endMs + 1 } }), false, 'sleep length must be whole hours');
  const sim2 = new Simulation(new World('body'), restored);
  while (restored.action) sim2.compress(1e9);
  assert.equal(restored.elapsedMs, 4 * H);
  assert.equal(validState({ ...restored, body: { ...restored.body, water: -1 } }), false);
  assert.equal(validState({ ...restored, body: { ...restored.body, health: 0 } }), false, 'active run cannot be at 0 health');
});

test('hoursLeft: walking-rate estimate matches the drain rules; zero once empty', async () => {
  const { World } = await import('../dist/world/world.js');
  const { Simulation, newState } = await import('../dist/simulation/simulation.js');
  const world = new World('left'), s = newState(world, 'left-1', 'guide'), sim = new Simulation(world, s);
  s.body = { ...s.body, water: 15 * H, sick: 0 };
  const a = sim.hoursLeft();
  assert.ok(Math.abs(a.water - 10) < .01, `water at walk 1.5x: ${a.water}`); // 15 h of idle reserve / 1.5
  s.body = { ...s.body, water: 0 };
  assert.equal(sim.hoursLeft().water, 0);
  assert.ok(sim.hoursLeft().energy > 0 && sim.hoursLeft().fatigue > 0);
});

test('midday sun: clear sky 10-16 h on open ground drains water 1.6x; forest shade and morning do not', async () => {
  const { World } = await import('../dist/world/world.js');
  const { Simulation, newState } = await import('../dist/simulation/simulation.js');
  const world = new World('heat'), s = newState(world, 'heat-1', 'guide'), sim = new Simulation(world, s);
  sim.weather = () => 'clear';
  s.body = { ...s.body, water: 16 * H, sick: 0 };
  const find = open => { for (let r = 0; r < 200; r++) for (let dx = -r; dx <= r; dx++) for (const dy of [-r, r]) { const x = Math.floor(s.x / TILE) + dx, y = Math.floor(s.y / TILE) + dy; if ((world.terrain(x, y) === 'forest') !== open) return [x, y]; } };
  const at = ([x, y]) => { s.x = x * TILE + TILE / 2; s.y = y * TILE + TILE / 2; };
  at(find(true));
  assert.equal(sim.sunlit(), false, '08:00 is not midday');
  s.elapsedMs = 4 * H; // 12:00
  assert.equal(sim.sunlit(), true);
  assert.ok(Math.abs(sim.hoursLeft().water - 16 / 1.5 / 1.6) < .01, `${sim.hoursLeft().water}`);
  at(find(false));
  assert.equal(sim.sunlit(), false, 'forest shade');
});

test('nightfall: one warning when the clock reaches 19:00', () => {
  const { s, sim } = fresh('dusk');
  s.body.water = 60 * H; s.body.energy = 200 * H; s.body.fatigue = 0;
  s.elapsedMs = 11 * H - 120_000; // 18:58
  const out = [];
  for (let i = 0; i < 4 * 60_000 / STEP_MS; i++) out.push(...sim.tick(0, 0));
  assert.equal(out.filter(m => m.startsWith('해가 진다')).length, 1, out.join('|'));
});

test('storm warning: one notice an hour before a storm breaks', () => {
  const { s, sim } = fresh('storm');
  s.body.water = 60 * H; s.body.energy = 200 * H; s.body.fatigue = 0;
  const at = b => b * 3 * H - 8 * H; // weather blocks are on the world clock; the run starts at 08:00
  let b = 4; while (!(sim.weather(at(b)) === 'storm' && sim.weather(at(b) - 2 * H) !== 'storm')) b++;
  s.elapsedMs = at(b) - H - 120_000;
  const out = [];
  for (let i = 0; i < 4 * 60_000 / STEP_MS; i++) out.push(...sim.tick(0, 0));
  assert.equal(out.filter(m => m.includes('폭우가 온다')).length, 1, out.join('|'));
});

test('night raid: asleep in the dark without a fire, a boar may take one food and wake you; never by day', () => {
  let hit;
  for (let r = 0; r < 40 && !hit; r++) {
    const { s, sim } = fresh(`raid-${r}`);
    s.body = { ...s.body, water: 60 * H, energy: 200 * H, fatigue: 15 * H };
    s.bag = { fruit_red: 3 }; s.ages = { fruit_red: [0, 0, 0] };
    s.elapsedMs = 12 * H; // 20:00
    sim.beginSelf('sleep', 8);
    const out = [];
    while (s.action) out.push(...sim.compress(60_000).messages);
    if (out.some(m => m.includes('멧돼지가 가방을 헤집어'))) hit = { s, out };
  }
  assert.ok(hit, 'some run is raided');
  assert.equal(hit.s.bag.fruit_red, 2);
  assert.equal(hit.s.ages.fruit_red.length, 2, 'ages stay one per unit');
  const { s, sim } = fresh('raid-day');
  s.body = { ...s.body, water: 60 * H, energy: 200 * H, fatigue: 15 * H };
  s.bag = { fruit_red: 3 }; s.ages = { fruit_red: [0, 0, 0] };
  sim.beginSelf('sleep', 4); // 08:00-12:00
  while (s.action) sim.compress(60_000);
  assert.equal(s.bag.fruit_red, 3);
});

test('sounds: a near boar grunts (charging louder kind), the living mate groans within hearing; nothing far away', () => {
  const { s, sim } = fresh('snd');
  const m = sim.mateSpot();
  assert.ok(m);
  s.x = m.x + 10 * TILE; s.y = m.y;
  assert.deepEqual(sim.sounds().map(x => x.kind), ['mate']);
  s.mate = 'helped';
  assert.deepEqual(sim.sounds(), []);
  s.animals = [{ id: 'b1', kind: 'boar', x: s.x + 3 * TILE, y: s.y, hx: s.x, hy: s.y, mode: 'wander', dir: 0, untilMs: 0 }];
  assert.deepEqual(sim.sounds().map(x => x.kind), ['boar']);
  s.animals[0].mode = 'charge';
  assert.deepEqual(sim.sounds().map(x => x.kind), ['charge']);
  s.animals[0] = { ...s.animals[0], mode: 'wander', x: s.x + 40 * TILE };
  assert.deepEqual(sim.sounds(), []);
});

test('difficulty: presets change start water, drain and threats; old runs without it play as normal and stay valid', async () => {
  const { DIFFICULTY } = await import('../dist/content/content.js');
  const { Simulation, newState } = await import('../dist/simulation/simulation.js');
  const { baseAttributes } = await import('../dist/content/professions.js');
  const { PROFESSIONS } = await import('../dist/content/professions.js');
  const make = d => { const s = newState(world, 'diff-' + d, 'guide', { attributes: baseAttributes(), skills: PROFESSIONS.guide.skills, difficulty: d }); return { s, sim: new Simulation(world, s) }; };
  const easy = make('easy'), hard = make('hard'), normal = make('normal');
  assert.equal(easy.s.body.water, DIFFICULTY.easy.startWaterH * H);
  assert.equal(hard.s.body.water, 16 * H);
  assert.equal(normal.s.body.water, START.water);
  assert.deepEqual(hard.s.injuries.map(i => i.kind), ['bruise'], 'hard starts with a bruised leg');
  assert.ok(/^leg[LR]$/.test(hard.s.injuries[0].part));
  assert.deepEqual([easy.s.injuries, normal.s.injuries], [[], []]);
  for (const x of [easy, hard, normal]) x.s.body = { ...x.s.body, water: 12 * H };
  assert.ok(easy.sim.hoursLeft().water > normal.sim.hoursLeft().water && normal.sim.hoursLeft().water > hard.sim.hoursLeft().water);
  assert.ok(validState(hard.s));
  const old = JSON.parse(JSON.stringify(normal.s)); delete old.config.difficulty;
  assert.ok(validState(old));
  assert.equal(new Simulation(world, old).difficulty().label, '현실');
  assert.equal(validState({ ...old, config: { ...old.config, difficulty: 'godmode' } }), false);
});

test('branch fall: a storm in the forest without a roof can bruise you; never in the open or in fair weather', () => {
  let hit;
  for (let r = 0; r < 60 && !hit; r++) {
    const { s, sim } = fresh(`branch-${r}`);
    s.body = { ...s.body, water: 60 * H, energy: 200 * H, fatigue: 0 };
    sim.weather = () => 'storm';
    for (let ty = 0; ty < 400 && sim.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) !== 'forest'; ty++) s.x += TILE;
    const out = [];
    for (let i = 0; i < 6 * H / STEP_MS; i++) out.push(...sim.tick(0, 0));
    if (out.some(m => m.includes('나뭇가지가 떨어져'))) hit = s;
  }
  assert.ok(hit, 'some run is hit');
  assert.ok(hit.injuries.some(i => i.kind === 'bruise'));
  const { s, sim } = fresh('branch-fair');
  sim.weather = () => 'clear';
  for (let i = 0; i < 6 * H / STEP_MS; i++) sim.tick(0, 0);
  assert.equal(s.injuries.length, 0);
});

test('lightning: a storm on high ground can knock you down; never off high ground', () => {
  let hit;
  for (let r = 0; r < 60 && !hit; r++) {
    const { s, sim } = fresh(`bolt-${r}`);
    s.body = { ...s.body, water: 60 * H, energy: 200 * H, fatigue: 0 };
    sim.weather = () => 'storm';
    sim.highGround = () => true;
    sim.branchFall = () => [];
    const out = [];
    for (let i = 0; i < 6 * H / STEP_MS; i++) out.push(...sim.tick(0, 0));
    if (out.some(m => m.includes('번개가 떨어져'))) hit = s;
  }
  assert.ok(hit, 'some run is hit');
  assert.ok(hit.injuries.some(i => i.kind === 'bruise'));
  const { s, sim } = fresh('bolt-low');
  sim.weather = () => 'storm';
  sim.highGround = () => false;
  sim.branchFall = () => [];
  for (let i = 0; i < 6 * H / STEP_MS; i++) sim.tick(0, 0);
  assert.ok(!s.injuries.some(i => i.kind === 'bruise'));
});

test('sounds: once the window opens, the rescue craft is heard from the site within 40 tiles (not at it, not far)', () => {
  const { s, sim } = fresh('rotor');
  s.body = { ...s.body, water: 100 * H, energy: 200 * H };
  s.elapsedMs = RESCUE_WAIT_MS - STEP_MS;
  sim.tick(0, 0);
  const site = sim.site();
  assert.ok(site);
  s.mate = 'helped';
  s.animals = [];
  sim.mosquitoes = () => false;
  for (const [tiles, heard] of [[20, true], [1, false], [60, false]]) {
    Object.assign(s, { x: site.x + tiles * TILE, y: site.y });
    assert.equal(sim.sounds().some(x => x.kind === 'rotor'), heard, String(tiles));
  }
});

test('hideSite: saved only when chosen, validated as a boolean', async () => {
  const { baseAttributes, PROFESSIONS } = await import('../dist/content/professions.js');
  const { newState } = await import('../dist/simulation/simulation.js');
  const c = { attributes: baseAttributes(), skills: PROFESSIONS.guide.skills };
  assert.equal(newState(world, 'hs-0', 'guide', c).config.hideSite, undefined);
  const s = newState(world, 'hs-1', 'guide', { ...c, hideSite: true });
  assert.equal(s.config.hideSite, true);
  assert.ok(validState(s));
  assert.equal(validState({ ...s, config: { ...s.config, hideSite: 'yes' } }), false);
});

test('morning fog: after night rain, 05-09 h without rain now shortens reach; none on a dry morning', () => {
  const { s, sim } = fresh('fog');
  const normal = sim.reach();
  // 21:00 rain, then dry: the next morning at 06:00 is foggy.
  sim.weather = at => { const h = Math.floor((8 * 60 + Math.floor(at / 60_000)) / 60) % 24 + Math.floor((8 * 60 + Math.floor(at / 60_000)) / 1440) * 24; return h === 21 ? 'rain' : 'clear'; };
  s.elapsedMs = 22 * H; // 06:00 next day
  assert.equal(sim.foggy(), true);
  assert.ok(sim.reach() < normal);
  s.elapsedMs = 26 * H; // 10:00
  assert.equal(sim.foggy(), false);
  sim.weather = () => 'clear';
  s.elapsedMs = 22 * H;
  assert.equal(sim.foggy(), false);
});

test('muddy water: drinking straight from swollen water doubles the risk', () => {
  let clear = 0, muddy = 0;
  for (let r = 0; r < 200; r++) for (const storm of [false, true]) {
    const { s, sim } = fresh(`mud-${r}`);
    sim['waterRisk'](50 + r, storm); // same rolls, only the muddy factor differs
    const queued = s.events.some(ev => ev.type === 'waterborne');
    if (queued) storm ? muddy++ : clear++;
  }
  assert.ok(muddy > clear * 1.4, `clear ${clear}, muddy ${muddy}`);
});
