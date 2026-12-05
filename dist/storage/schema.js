// Save record format, validation and migration. Pure: no IndexedDB, so it is unit-testable in Node.
import { GENERATOR_VERSION, WORLD } from '../world/world.js';
import { hash } from '../core/rng.js';
import { CONTENT_VERSION, RULES_VERSION, SUPPORTED_DAY_MINUTES, newConfig } from '../simulation/simulation.js';
/** v1: { current, previous } of flat P0 states (no schemaVersion). v2: { schemaVersion, current, previous } with RunConfig. */
export const SCHEMA_VERSION = 2;
function record(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}
const positiveInt = (n) => Number.isInteger(n) && n >= 1;
function validConfig(c) {
    if (!record(c))
        return false;
    const k = c;
    return typeof k.runId === 'string' && /^[0-9a-z-]{1,64}$/.test(k.runId) && typeof k.seed === 'string' && k.seed.length > 0 && k.seed.length <= 80
        && positiveInt(k.generatorVersion) && positiveInt(k.rulesVersion) && positiveInt(k.contentVersion)
        && SUPPORTED_DAY_MINUTES.includes(k.dayMinutes);
}
/** Fields shared by v1 and v2 run state. */
function validBody(s) {
    const v = s;
    return [v.x, v.y, v.seconds, v.distance, v.revision, v.facing].every(Number.isFinite) && v.x >= 0 && v.x < WORLD && v.y >= 0 && v.y < WORLD && v.seconds >= 28800 && v.distance >= 0 && Number.isInteger(v.revision) && v.revision >= 0 && Number.isInteger(v.facing) && v.facing >= 0 && v.facing < 8 && record(v.collected) && Object.entries(v.collected).every(([id, x]) => x === true && (/^(starter:[0-2]|\d+:\d+:(branch|fruit|stone))$/).test(id)) && record(v.bag) && Object.entries(v.bag).every(([k, n]) => ['branch', 'fruit', 'stone'].includes(k) && Number.isInteger(n) && n >= 0);
}
/** Structural validity of a current-format state (any versions). */
export function validState(v) {
    return record(v) && validConfig(v.config) && validBody(v);
}
/** A valid state this build can actually resume: same generator/rules/content as the running code. */
export function compatible(s) {
    return s.config.generatorVersion === GENERATOR_VERSION && s.config.rulesVersion === RULES_VERSION && s.config.contentVersion === CONTENT_VERSION;
}
function validV1(v) {
    return record(v) && v.version === 1 && typeof v.seed === 'string' && v.seed.length > 0 && v.seed.length <= 80 && validBody(v);
}
/**
 * v1 states were produced by generator/rules/content 1 at 20 min/day. v1 held one run per seed slot,
 * so the id is derived from the seed: re-parsing the same record always yields the same runId.
 */
function fromV1(v) {
    const { version: _v, seed, ...body } = v;
    const runId = 'v1-' + hash(seed, 'v1-run-id').toString(16);
    return { ...structuredClone(body), config: { ...newConfig(seed, runId), generatorVersion: 1, rulesVersion: 1, contentVersion: 1, dayMinutes: 20 } };
}
export function parseRecord(raw) {
    if (raw === undefined)
        return { status: 'empty' };
    if (!record(raw))
        return { status: 'unreadable', reason: '저장 데이터 형식을 읽을 수 없어.' };
    const version = raw.schemaVersion;
    let current, previous, structurallyValid = false;
    if (version === SCHEMA_VERSION) {
        const ok = (s) => validState(s) && compatible(s) ? s : undefined;
        current = ok(raw.current);
        previous = ok(raw.previous);
        structurallyValid = validState(raw.current) || validState(raw.previous);
    }
    else if (version === undefined) {
        if (validV1(raw.current))
            current = fromV1(raw.current);
        if (validV1(raw.previous))
            previous = fromV1(raw.previous);
    }
    else if (typeof version === 'number' && version > SCHEMA_VERSION) {
        return { status: 'unreadable', reason: `더 새로운 버전(저장 형식 v${version})에서 만든 저장이라 이 버전에서는 이어할 수 없어.` };
    }
    const migrated = version === undefined;
    if (current)
        return { status: 'ok', current, previous, ...(migrated ? { notice: 'migrated' } : {}) };
    if (previous)
        return { status: 'ok', current: previous, notice: 'recovered' };
    if (structurallyValid)
        return { status: 'unreadable', reason: '다른 게임 생성/규칙 버전에서 만든 회차라 이 버전에서는 이어할 수 없어.' };
    return { status: 'unreadable', reason: '저장 데이터가 손상되어 읽을 수 없어.' };
}
/**
 * Decide what one save transaction writes. Anything that is not a clean current-format record
 * (legacy, recovered-from-previous, unreadable, newer) is copied to an archive key first, never dropped.
 */
export function planWrite(raw, state, expected, archiveKey) {
    const parsed = parseRecord(raw);
    const prior = parsed.status === 'ok' ? parsed.current : undefined;
    if (expected !== (prior?.revision ?? null))
        return { conflict: true };
    const revision = (prior?.revision ?? 0) + 1;
    const next = { schemaVersion: SCHEMA_VERSION, current: { ...structuredClone(state), revision }, previous: prior };
    const clean = parsed.status === 'ok' && !parsed.notice;
    const puts = raw !== undefined && !clean ? [[archiveKey, raw]] : [];
    puts.push(['active', next]);
    return { conflict: false, revision, puts };
}
