// Save record format, validation and migration. Pure: no IndexedDB, so it is unit-testable in Node.
import { GENERATOR_VERSION, WORLD } from '../world/world.js';
import { hash } from '../core/rng.js';
import { CONTENT_VERSION, RULES_VERSION, SUPPORTED_DAY_MINUTES, newConfig, type RunConfig, type State } from '../simulation/simulation.js';

/**
 * v1: { current, previous } of flat P0 states (no schemaVersion, `seconds` clock).
 * v2: { schemaVersion: 2, ... } with RunConfig, still `seconds` clock.
 * v3: integer `elapsedMs` + `activeTicks`, `config.startMinuteOfDay`.
 */
export const SCHEMA_VERSION = 3;
export type SaveRecord = { schemaVersion: typeof SCHEMA_VERSION; current: State; previous?: State };
export type Loaded =
  | { status: 'empty' }
  | { status: 'ok'; current: State; previous?: State; notice?: 'migrated' | 'recovered' }
  | { status: 'unreadable'; reason: string };
export type WritePlan = { conflict: true } | { conflict: false; revision: number; puts: [key: string, value: unknown][] };
type Raw = Record<string, unknown>;

function record(v: unknown): v is Raw {
  return !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}
const positiveInt = (n: unknown) => Number.isInteger(n) && (n as number) >= 1;
const nonNegativeInt = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
/** v2 config fields (v3 adds startMinuteOfDay). */
function validBaseConfig(c: unknown): c is Omit<RunConfig, 'startMinuteOfDay'> {
  if (!record(c)) return false;
  const k = c as unknown as RunConfig;
  return typeof k.runId === 'string' && /^[0-9a-z-]{1,64}$/.test(k.runId) && typeof k.seed === 'string' && k.seed.length > 0 && k.seed.length <= 80
    && positiveInt(k.generatorVersion) && positiveInt(k.rulesVersion) && positiveInt(k.contentVersion)
    && (SUPPORTED_DAY_MINUTES as readonly number[]).includes(k.dayMinutes);
}
function validConfig(c: unknown): c is RunConfig {
  return validBaseConfig(c) && nonNegativeInt((c as RunConfig).startMinuteOfDay) && (c as RunConfig).startMinuteOfDay < 1440;
}
/** Fields every schema version shares. */
function validCommon(v: Raw) {
  const s = v as unknown as State;
  return [s.x, s.y, s.distance].every(Number.isFinite) && s.x >= 0 && s.x < WORLD && s.y >= 0 && s.y < WORLD && s.distance >= 0 && nonNegativeInt(s.revision) && Number.isInteger(s.facing) && s.facing >= 0 && s.facing < 8 && record(s.collected) && Object.entries(s.collected).every(([id, x]) => x === true && (/^(starter:[0-2]|\d+:\d+:(branch|fruit|stone))$/).test(id)) && record(s.bag) && Object.entries(s.bag).every(([k, n]) => ['branch', 'fruit', 'stone'].includes(k) && nonNegativeInt(n));
}
/** Structural validity of a current-format state (any versions). */
export function validState(v: unknown): v is State {
  return record(v) && validConfig(v.config) && validCommon(v) && nonNegativeInt(v.elapsedMs) && nonNegativeInt(v.activeTicks);
}
/** A valid state this build can actually resume: same generator/rules/content as the running code. */
export function compatible(s: State) {
  return s.config.generatorVersion === GENERATOR_VERSION && s.config.rulesVersion === RULES_VERSION && s.config.contentVersion === CONTENT_VERSION;
}
const legacyClock = (v: Raw) => Number.isFinite(v.seconds) && (v.seconds as number) >= 28800;
/**
 * v1/v2 ran only at 20 min/day from 08:00 with no time compression, so elapsed game time and
 * active play ticks are exactly recoverable from the absolute `seconds` clock (2.4 game s per step).
 */
function fromLegacy(v: Raw, config: Omit<RunConfig, 'startMinuteOfDay'>): State {
  const { version: _v, seed: _s, config: _c, seconds, ...body } = v;
  const elapsedSec = (seconds as number) - 28800;
  return { ...(structuredClone(body) as Omit<State, 'config' | 'elapsedMs' | 'activeTicks'>), elapsedMs: Math.round(elapsedSec * 1000), activeTicks: Math.round(elapsedSec / 2.4), config: { ...config, startMinuteOfDay: 8 * 60 } };
}
/** v1 held one run per seed slot, so its runId is derived from the seed: re-parsing always yields the same id. */
function fromV1(v: unknown): State | undefined {
  if (!record(v) || v.version !== 1 || typeof v.seed !== 'string' || !legacyClock(v) || !validCommon(v)) return;
  const config = { ...newConfig(v.seed, 'v1-' + hash(v.seed, 'v1-run-id').toString(16)), generatorVersion: 1, rulesVersion: 1, contentVersion: 1, dayMinutes: 20 };
  return validBaseConfig(config) ? fromLegacy(v, config) : undefined;
}
function fromV2(v: unknown): State | undefined {
  if (!record(v) || !validBaseConfig(v.config) || v.config.dayMinutes !== 20 || !legacyClock(v) || !validCommon(v)) return;
  return fromLegacy(v, structuredClone(v.config));
}

export function parseRecord(raw: unknown): Loaded {
  if (raw === undefined) return { status: 'empty' };
  if (!record(raw)) return { status: 'unreadable', reason: '저장 데이터 형식을 읽을 수 없어.' };
  const version = raw.schemaVersion;
  if (typeof version === 'number' && version > SCHEMA_VERSION) return { status: 'unreadable', reason: `더 새로운 버전(저장 형식 v${version})에서 만든 저장이라 이 버전에서는 이어할 수 없어.` };
  const convert = version === SCHEMA_VERSION ? (s: unknown) => validState(s) ? s : undefined : version === 2 ? fromV2 : version === undefined ? fromV1 : () => undefined;
  const candidates = [convert(raw.current), convert(raw.previous)];
  const [current, previous] = candidates.map(s => s && compatible(s) ? s : undefined);
  const migrated = version !== SCHEMA_VERSION;
  if (current) return { status: 'ok', current, previous, ...(migrated ? { notice: 'migrated' as const } : {}) };
  if (previous) return { status: 'ok', current: previous, notice: 'recovered' };
  if (candidates.some(Boolean)) return { status: 'unreadable', reason: '다른 게임 생성/규칙 버전에서 만든 회차라 이 버전에서는 이어할 수 없어.' };
  return { status: 'unreadable', reason: '저장 데이터가 손상되어 읽을 수 없어.' };
}

/**
 * Decide what one save transaction writes. Anything that is not a clean current-format record
 * (legacy, recovered-from-previous, unreadable, newer) is copied to an archive key first, never dropped.
 */
export function planWrite(raw: unknown, state: State, expected: number | null, archiveKey: string): WritePlan {
  const parsed = parseRecord(raw);
  const prior = parsed.status === 'ok' ? parsed.current : undefined;
  if (expected !== (prior?.revision ?? null)) return { conflict: true };
  const revision = (prior?.revision ?? 0) + 1;
  const next: SaveRecord = { schemaVersion: SCHEMA_VERSION, current: { ...structuredClone(state), revision }, previous: prior };
  const clean = parsed.status === 'ok' && !parsed.notice;
  const puts: [string, unknown][] = raw !== undefined && !clean ? [[archiveKey, raw]] : [];
  puts.push(['active', next]);
  return { conflict: false, revision, puts };
}
