import test from 'node:test';
import assert from 'node:assert/strict';
import { SaveQueue } from '../dist/storage/saveQueue.js';
import { World } from '../dist/world/world.js';
import { newState } from '../dist/simulation/simulation.js';
const state = () => newState(new World('queue'));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((r, j) => {
    resolve = r;
    reject = j
  });
  return { promise, resolve, reject }
};

test('overlapping saves commit immutable snapshots in revision order', async () => {
  const calls = [], gate = deferred();
  const q = new SaveQueue(null, async (s, expected) => {
    calls.push({ state: structuredClone(s), expected });
    if (calls.length === 1) await gate.promise;
    return (expected ?? 0) + 1
  });
  const s = state();
  s.bag.branch = 1;
  const first = q.enqueue(s);
  s.bag.branch = 2;
  const second = q.enqueue(s);
  s.bag.branch = 3;
  assert.equal(q.busy, true);
  await Promise.resolve();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].state.bag.branch, 1);
  gate.resolve();
  const a = await first, b = await second;
  assert.equal(a.revision, 1);
  assert.equal(b.revision, 2);
  assert.equal(b.bag.branch, 2);
  assert.equal(calls[1].expected, 1);
  assert.equal(q.busy, false);
});
test('failure latches the queue and prevents later writes', async () => {
  let attempts = 0;
  const gate = deferred();
  const q = new SaveQueue(8, async () => {
    attempts++;
    await gate.promise;
    return 9
  });
  const s = state();
  const a = q.enqueue(s), b = q.enqueue(s);
  const both = Promise.allSettled([a, b]);
  gate.reject(Error('conflict'));
  const result = await both;
  assert.deepEqual(result.map(r => r.status), ['rejected', 'rejected']);
  await assert.rejects(q.enqueue(s), /conflict/);
  assert.equal(attempts, 1);
  assert.equal(q.busy, false);
});
test('new world retains storage revision while snapshot keeps its own world', async () => {
  const q = new SaveQueue(12, async (s, expected) => {
    assert.equal(expected, 12);
    assert.equal(s.config.seed, 'new-run');
    return 13
  });
  const s = newState(new World('new-run'));
  const saved = await q.enqueue(s);
  assert.equal(saved.revision, 13);
  assert.equal(saved.config.seed, 'new-run');
  assert.equal(s.revision, 0);
});
