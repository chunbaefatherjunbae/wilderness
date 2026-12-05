// Shared bench harness: identical seed, viewport, scripted input and fixed-step simulation for every renderer.
import { World, type Terrain } from '../../src/world/world.ts';
import { Simulation, newState, STEP } from '../../src/simulation/simulation.ts';

export const SEED = 'bench';
export function makeSim() {
  const world = new World(SEED);
  return new Simulation(world, newState(world, 'bench'));
}
/** Deterministic wandering input: depends only on step count, not on frame rate. */
export function input(step: number) {
  const t = step * STEP;
  return { x: Math.cos(t * .7), y: Math.sin(t * .43) };
}
type Sample = { interval: number; work: number };
const samples: Sample[] = [];
let lastFrame = 0, workStart = 0, steps = 0, acc = 0;
/** Advance the sim by real elapsed time (capped like the game) and return the input used this frame. */
export function advance(sim: Simulation, dtMs: number) {
  acc += Math.min(dtMs / 1000, .1);
  let dir = input(steps);
  while (acc >= STEP) { dir = input(steps); sim.tick(dir.x, dir.y); steps++; acc -= STEP; }
  return dir;
}
export const beginWork = () => { workStart = performance.now(); };
export function endWork() {
  const now = performance.now();
  if (lastFrame) samples.push({ interval: now - lastFrame, work: now - workStart });
  lastFrame = now;
}
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2); };
(window as any).benchResult = () => {
  const iv = samples.slice(30).map(s => s.interval), wk = samples.slice(30).map(s => s.work);
  return { frames: iv.length, fps: +(1000 / (iv.reduce((a, b) => a + b, 0) / iv.length)).toFixed(1), intervalP95: pct(iv, .95), longFrames: iv.filter(x => x > 33.4).length, workMedian: pct(wk, .5), workP95: pct(wk, .95), steps };
};
export const TERRAINS: Terrain[] = ['forest', 'clearing', 'water', 'ford', 'mud', 'rock', 'ridge'];
const COLORS: Record<Terrain, string[]> = { forest: ['#364b32', '#40573a', '#30452f'], clearing: ['#66704a', '#747d53', '#555f40'], water: ['#426e70', '#527e7c', '#365e62'], ford: ['#6c8575', '#81927a', '#566f64'], mud: ['#62634a', '#74735a', '#51543c'], rock: ['#6a7064', '#7a8072', '#555e54'], ridge: ['#727b5c', '#87906d', '#646d50'] };
/** Tileset strip: 7 terrains x 6 variants of 32 px, pixel-noise similar in density to the game's tiles. */
export function tileset() {
  const c = document.createElement('canvas'); c.width = 32 * 42; c.height = 32;
  const g = c.getContext('2d')!;
  TERRAINS.forEach((t, ti) => { for (let v = 0; v < 6; v++) { const ox = (ti * 6 + v) * 32; g.fillStyle = COLORS[t][0]; g.fillRect(ox, 0, 32, 32); for (let i = 0; i < 36; i++) { g.fillStyle = COLORS[t][1 + i % 2]; g.fillRect(ox + ((i * 7 + v * 5) % 31), (i * 11 + v * 3) % 31, 1 + i % 3, 1 + i % 2); } } });
  return c;
}
export function blob(w: number, h: number, colors: string[]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 40; i++) { g.fillStyle = colors[i % colors.length]; const r = 4 + i % 9; g.fillRect((i * 13) % (w - r), (i * 7) % (h - r), r, r); }
  return c;
}
