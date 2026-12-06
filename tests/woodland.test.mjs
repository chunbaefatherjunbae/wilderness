import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { forestEdge } from '../dist/presentation/woodland.js';

test('forest transitions read across chunks, use stable priority, and keep terrain unchanged', () => {
  const types = new Map([['15,31', 'water'], ['16,32', 'mud'], ['17,31', 'water']]);
  const world = { terrain: (x, y) => types.get(`${x},${y}`) ?? 'forest' };
  assert.deepEqual(forestEdge(world, 16, 31), { terrain: 'water', mask: 10 });
  assert.equal(forestEdge(world, 20, 31), undefined);
});

test('woodland atlas has separate idle and two walking frames in each direction', () => {
  const { frames } = JSON.parse(readFileSync('dist/art/woodland.json'));
  // One frame size for every pose (the feet anchor stays put while walking); about the explorer's world height.
  const { w: W, h: H } = frames['person:2:idle'].frame;
  assert.ok(H >= 32 && H <= 44, `explorer frame height ${H}`);
  for (let direction = 0; direction < 8; direction++) {
    const poses = ['idle', '0', '1'].map(pose => frames[`person:${direction}:${pose}`].frame);
    assert.equal(new Set(poses.map(({ x, y }) => `${x},${y}`)).size, 3);
    for (const { w, h } of poses) assert.deepEqual([w, h], [W, H]);
  }
});
