import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/world/world.js';
import { Simulation, newState, gameMsPerStep } from '../dist/simulation/simulation.js';
import { duration, worldClock, survivalTime, playTimeMs } from '../dist/simulation/time.js';

const H = 3_600_000, M = 60_000;
const at = elapsedMs => ({ ...newState(new World('time'), 'run-t'), elapsedMs });

test('world calendar rolls over at midnight; survival time is a separate duration', () => {
  assert.deepEqual(worldClock(at(0)), { day: 1, hour: 8, minute: 0, hourOfDay: 8 });
  const midnight = at(16 * H);
  assert.equal(worldClock(midnight).day, 2, 'DAY 02 starts after 16 h, at 00:00');
  assert.equal(worldClock(midnight).hour, 0);
  assert.deepEqual(survivalTime(midnight), { days: 0, hours: 16, minutes: 0 }, 'but only 16 h survived');
  const later = at(3 * 24 * H + 5 * H + 7 * M + 59_999);
  assert.deepEqual(survivalTime(later), { days: 3, hours: 5, minutes: 7 }, 'floors, never rounds up');
  assert.deepEqual([worldClock(later).day, worldClock(later).hour, worldClock(later).minute], [4, 13, 7]);
  assert.deepEqual(duration(0), { days: 0, hours: 0, minutes: 0 });
});

test('every candidate day length maps to an integer game ms per step', () => {
  assert.deepEqual([5, 10, 20, 30, 60].map(gameMsPerStep), [9600, 4800, 2400, 1600, 800]);
  assert.throws(() => gameMsPerStep(7), /정수/);
});

test('play time counts only simulated steps, independent of game time', () => {
  const w = new World('time'), s = newState(w), sim = new Simulation(w, s);
  for (let i = 0; i < 90; i++) sim.tick(0, 0);
  assert.equal(playTimeMs(s), 3000, '90 steps = 3 real seconds');
  assert.equal(s.elapsedMs, 90 * 2400);
  // 10 game days at 20 min/day = 200 real minutes of play, without float drift.
  const long = { ...s, activeTicks: 200 * 60 * 30, elapsedMs: 200 * 60 * 30 * 2400 };
  assert.equal(playTimeMs(long), 200 * M);
  assert.deepEqual(survivalTime(long), { days: 10, hours: 0, minutes: 0 });
});
