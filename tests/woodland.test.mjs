import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { groundEdge, validEdgeMask } from '../dist/presentation/woodland.js';

test('ground transitions: forest fringe over water/clearing, mud over forest, sand over sea; sides then lone diagonals; terrain unchanged', () => {
  const types = new Map([['16,31', 'water'], ['17,31', 'water'], ['16,32', 'water'], ['20,20', 'sea'], ['21,20', 'sea'], ['20,21', 'sea'], ['21,21', 'sea'], ['19,19', 'sand'], ['22,20', 'sand']]);
  const world = { terrain: (x, y) => types.get(`${x},${y}`) ?? (x >= 18 ? 'rock' : 'forest') };
  assert.deepEqual(groundEdge(world, 16, 31), { rule: 0, mask: 1 | 8 | 32 }); // forest N and W, and the lone SE diagonal
  assert.deepEqual(groundEdge(world, 20, 20), { rule: 4, mask: 128 }); // only the NW diagonal is sand
  assert.deepEqual(groundEdge(world, 21, 20), { rule: 4, mask: 2 });
  assert.equal(groundEdge(world, 30, 30), undefined); // rock: no fringe
  assert.deepEqual(groundEdge({ terrain: (x, y) => x === 1 && y === 0 ? 'mud' : 'forest' }, 1, 1), { rule: 3, mask: 1 }); // forest with mud to the north
  assert.ok(validEdgeMask(1 | 4) && !validEdgeMask(1 | 16) && validEdgeMask(2 | 128));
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
