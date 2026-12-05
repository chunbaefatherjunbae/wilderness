import test from 'node:test';
import assert from 'node:assert/strict';
import { World, GENERATOR_VERSION } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { parseRecord, planWrite, validState, SCHEMA_VERSION } from '../dist/storage/schema.js';

const world = new World('schema');
const cur = (revision = 3) => ({ ...newState(world, 'run-a'), revision });
// Shapes earlier P0 builds wrote: v1 (flat, no schemaVersion) and v3 (integer clock).
const p0v1 = { current: { version: 1, seed: 'schema', x: 100, y: 100, seconds: 30000, distance: 12, collected: {}, bag: {}, revision: 4, facing: 2 } };
const p0v3 = { schemaVersion: 3, current: { config: { runId: 'abc123', seed: 'schema', generatorVersion: 1, rulesVersion: 1, contentVersion: 1, dayMinutes: 20, startMinuteOfDay: 480 }, x: 100, y: 100, elapsedMs: 0, activeTicks: 0, distance: 0, collected: {}, bag: {}, revision: 1, facing: 4 } };

test('P0 saves (v1-v3) are not migrated: unreadable with an explanation, archived on the next save', () => {
  for (const raw of [p0v1, p0v3, { schemaVersion: 2, current: {} }]) {
    const r = parseRecord(raw);
    assert.equal(r.status, 'unreadable');
    assert.match(r.reason, /P0 기술 테스트/);
    const plan = planWrite(raw, cur(0), null, 'archive:p0');
    assert.deepEqual(plan.puts.map(p => p[0]), ['archive:p0', 'active']);
    assert.equal(plan.puts[0][1], raw, 'original archived untouched');
  }
});

test('current load: clean, recovered from previous, unreadable, newer schema, other generator', () => {
  const clean = parseRecord({ schemaVersion: SCHEMA_VERSION, current: cur(3), previous: cur(2) });
  assert.equal(clean.status, 'ok');
  assert.equal(clean.notice, undefined);
  assert.equal(clean.current.revision, 3);

  const recovered = parseRecord({ schemaVersion: SCHEMA_VERSION, current: { ...cur(3), x: NaN }, previous: cur(2) });
  assert.equal(recovered.status, 'ok');
  assert.equal(recovered.notice, 'recovered');
  assert.equal(recovered.current.revision, 2);

  for (const raw of [{ schemaVersion: SCHEMA_VERSION, current: { broken: true } }, 'garbage', [], { schemaVersion: 'x' }])
    assert.equal(parseRecord(raw).status, 'unreadable', JSON.stringify(raw));
  assert.match(parseRecord({ schemaVersion: SCHEMA_VERSION + 1, current: {} }).reason, /새로운 버전/);
  const other = cur(3);
  other.config.generatorVersion = GENERATOR_VERSION + 1;
  assert.match(parseRecord({ schemaVersion: SCHEMA_VERSION, current: other }).reason, /다른 게임 생성/);
  assert.equal(parseRecord(undefined).status, 'empty');
});

test('planWrite: first save, clean overwrite, conflict', () => {
  const first = planWrite(undefined, cur(0), null, 'archive:1');
  assert.equal(first.conflict, false);
  assert.equal(first.revision, 1);
  assert.deepEqual(first.puts.map(p => p[0]), ['active']);
  assert.equal(first.puts[0][1].schemaVersion, SCHEMA_VERSION);
  assert.equal(first.puts[0][1].current.revision, 1);

  const raw = first.puts[0][1];
  const next = planWrite(raw, { ...cur(1), x: raw.current.x + 1 }, 1, 'archive:2');
  assert.deepEqual(next.puts.map(p => p[0]), ['active'], 'clean record is not archived');
  assert.equal(next.revision, 2);
  assert.deepEqual(next.puts[0][1].previous, raw.current);

  assert.deepEqual(planWrite(raw, cur(1), null, 'a'), { conflict: true });
  assert.deepEqual(planWrite(raw, cur(1), 7, 'a'), { conflict: true });
});

test('planWrite archives recovered and unreadable records instead of dropping them', () => {
  const corrupt = { schemaVersion: SCHEMA_VERSION, current: { broken: true } };
  const p2 = planWrite(corrupt, cur(0), null, 'archive:10');
  assert.deepEqual(p2.puts.map(p => p[0]), ['archive:10', 'active']);
  assert.equal(p2.puts[1][1].previous, undefined);
  assert.equal(p2.revision, 1);

  const newer = { schemaVersion: SCHEMA_VERSION + 5, current: {} };
  assert.deepEqual(planWrite(newer, cur(0), null, 'archive:11').puts.map(p => p[0]), ['archive:11', 'active']);

  const recoveredRaw = { schemaVersion: SCHEMA_VERSION, current: { ...cur(3), x: NaN }, previous: cur(2) };
  assert.deepEqual(planWrite(recoveredRaw, cur(2), 2, 'archive:12').puts.map(p => p[0]), ['archive:12', 'active']);
});

test('run config fixes the time rate and must match the world', () => {
  const s = newState(world);
  assert.match(s.config.runId, /^[0-9a-f]{24}$/);
  assert.notEqual(newState(world).config.runId, s.config.runId);
  assert.throws(() => new Simulation(new World('other'), s), /불일치/);
});
