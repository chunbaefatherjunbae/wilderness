import test from 'node:test';
import assert from 'node:assert/strict';
import { World, GENERATOR_VERSION } from '../dist/world/world.js';
import { Simulation, newState } from '../dist/simulation/simulation.js';
import { parseRecord, planWrite, validState, SCHEMA_VERSION } from '../dist/storage/schema.js';

const world = new World('schema');
const v2 = (revision = 3) => ({ ...newState(world, 'run-a'), revision });
// Exact shape the P0 v0.0.2 build wrote.
const v1 = (seed = 'schema', revision = 4) => {
  const s = newState(new World(seed));
  return { version: 1, seed, x: s.x, y: s.y, seconds: 30000.5, distance: 12, collected: { 'starter:0': true }, bag: { branch: 1 }, revision, facing: 2 };
};

test('v1 record migrates to v2 with versions, deterministic runId and preserved fields', () => {
  const raw = { current: v1('schema', 4), previous: v1('schema', 3) };
  const r = parseRecord(raw);
  assert.equal(r.status, 'ok');
  assert.equal(r.notice, 'migrated');
  assert.ok(validState(r.current) && validState(r.previous));
  assert.deepEqual(r.current.config, { runId: r.current.config.runId, seed: 'schema', generatorVersion: 1, rulesVersion: 1, contentVersion: 1, dayMinutes: 20 });
  assert.match(r.current.config.runId, /^v1-[0-9a-f]+$/);
  assert.equal(r.previous.config.runId, r.current.config.runId, 'same seed = same run');
  assert.equal(parseRecord(raw).current.config.runId, r.current.config.runId, 're-parse is stable');
  for (const k of ['x', 'y', 'seconds', 'distance', 'revision', 'facing']) assert.equal(r.current[k], raw.current[k]);
  assert.deepEqual([r.current.collected, r.current.bag], [raw.current.collected, raw.current.bag]);
  assert.equal('version' in r.current || 'seed' in r.current, false);
  assert.ok(new Simulation(new World(r.current.config.seed), r.current), 'migrated state is playable');
});

test('v2 load: clean, recovered from previous, unreadable, newer schema, other generator', () => {
  const clean = parseRecord({ schemaVersion: SCHEMA_VERSION, current: v2(3), previous: v2(2) });
  assert.equal(clean.status, 'ok');
  assert.equal(clean.notice, undefined);
  assert.equal(clean.current.revision, 3);

  const recovered = parseRecord({ schemaVersion: SCHEMA_VERSION, current: { ...v2(3), x: NaN }, previous: v2(2) });
  assert.equal(recovered.status, 'ok');
  assert.equal(recovered.notice, 'recovered');
  assert.equal(recovered.current.revision, 2);

  for (const raw of [{ schemaVersion: SCHEMA_VERSION, current: { broken: true } }, { current: { version: 1 } }, 'garbage', [], { schemaVersion: 'x' }])
    assert.equal(parseRecord(raw).status, 'unreadable', JSON.stringify(raw));
  assert.match(parseRecord({ schemaVersion: SCHEMA_VERSION + 1, current: {} }).reason, /새로운 버전/);
  const other = v2(3);
  other.config.generatorVersion = GENERATOR_VERSION + 1;
  assert.match(parseRecord({ schemaVersion: SCHEMA_VERSION, current: other }).reason, /다른 게임 생성/);
  assert.equal(parseRecord(undefined).status, 'empty');
});

test('planWrite: first save, clean overwrite, conflict', () => {
  const first = planWrite(undefined, v2(0), null, 'archive:1');
  assert.equal(first.conflict, false);
  assert.equal(first.revision, 1);
  assert.deepEqual(first.puts.map(p => p[0]), ['active']);
  assert.equal(first.puts[0][1].schemaVersion, SCHEMA_VERSION);
  assert.equal(first.puts[0][1].current.revision, 1);

  const raw = first.puts[0][1];
  const next = planWrite(raw, { ...v2(1), x: raw.current.x + 1 }, 1, 'archive:2');
  assert.deepEqual(next.puts.map(p => p[0]), ['active'], 'clean v2 is not archived');
  assert.equal(next.revision, 2);
  assert.deepEqual(next.puts[0][1].previous, raw.current);

  assert.deepEqual(planWrite(raw, v2(1), null, 'a'), { conflict: true });
  assert.deepEqual(planWrite(raw, v2(1), 7, 'a'), { conflict: true });
});

test('planWrite archives legacy, recovered and unreadable records instead of dropping them', () => {
  const legacy = { current: v1('schema', 4) };
  const migrated = parseRecord(legacy).current;
  const p1 = planWrite(legacy, migrated, 4, 'archive:9');
  assert.deepEqual(p1.puts.map(p => p[0]), ['archive:9', 'active']);
  assert.equal(p1.puts[0][1], legacy, 'original object archived untouched');
  assert.equal(p1.puts[1][1].current.revision, 5);
  assert.equal(p1.puts[1][1].previous.config.runId, migrated.config.runId);

  const corrupt = { schemaVersion: SCHEMA_VERSION, current: { broken: true } };
  const p2 = planWrite(corrupt, v2(0), null, 'archive:10');
  assert.deepEqual(p2.puts.map(p => p[0]), ['archive:10', 'active']);
  assert.equal(p2.puts[1][1].previous, undefined);
  assert.equal(p2.revision, 1);

  const newer = { schemaVersion: SCHEMA_VERSION + 5, current: {} };
  assert.deepEqual(planWrite(newer, v2(0), null, 'archive:11').puts.map(p => p[0]), ['archive:11', 'active']);

  const recoveredRaw = { schemaVersion: SCHEMA_VERSION, current: { ...v2(3), x: NaN }, previous: v2(2) };
  assert.deepEqual(planWrite(recoveredRaw, v2(2), 2, 'archive:12').puts.map(p => p[0]), ['archive:12', 'active']);
});

test('run config fixes the time rate and must match the world', () => {
  const s = newState(world);
  assert.match(s.config.runId, /^[0-9a-f]{24}$/);
  assert.notEqual(newState(world).config.runId, s.config.runId);
  assert.throws(() => new Simulation(new World('other'), s), /불일치/);
});
