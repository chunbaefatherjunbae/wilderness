// Baseline: the game's current Canvas 2D renderer, unchanged.
import { Renderer } from '../../src/presentation/render.ts';
import { makeSim, advance, beginWork, endWork } from './harness.ts';
const canvas = document.querySelector('canvas')!;
const renderer = new Renderer(canvas), sim = makeSim();
(window as any).benchLabel = 'canvas2d (current)';
(window as any).benchRenderer = () => 'Canvas2D';
let last = performance.now();
function frame(now: number) {
  const dir = advance(sim, now - last); last = now;
  beginWork();
  renderer.draw(sim, Math.hypot(dir.x, dir.y) > .05, now);
  sim.world.prune(sim.state.x, sim.state.y);
  endWork();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
