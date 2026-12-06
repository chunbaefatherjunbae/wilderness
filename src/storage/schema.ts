// Save record format, validation and migration. Pure: no IndexedDB, so it is unit-testable in Node.
import { GENERATOR_VERSION, WORLD } from '../world/world.js';
import { BOTTLE, DIFFICULTY, FACILITIES, FLASHLIGHT, TORCH, RADIO, WET, CHILL, ITEMS, RECIPES, SLOT_LABEL, type ItemDef, type ItemId } from '../content/content.js';
import { PROFESSIONS, allocationProblem } from '../content/professions.js';
import { traitProblem } from '../content/traits.js';
import { validBody } from '../simulation/body.js';
import { validMap } from '../simulation/map.js';
import { validInjuries } from '../simulation/injury.js';
import { chunkKeyAt } from '../world/world.js';
import { CONTENT_VERSION, RESCUE_WAIT_MS, RESCUE_WINDOW_MS, RULES_VERSION, SUPPORTED_DAY_MINUTES, type ActionState, type Animal, type RunConfig, type State } from '../simulation/simulation.js';

/**
 * v1-v3: P0 technical-test runs (128-tile world, instant pickups). Not migrated to P1: they are archived and the
 * player is told to start a new run (decision 2026-12-05).
 * v4: P1 M1 - 1024-tile world (generator v2), chunked world deltas, typed items, timed action + event queue.
 *     Short-lived test build without rescue rules; archived like P0 (no migration).
 * v5: P1 M2 - rescue state machine, terminal lifecycle + outcome.
 * v6: P1 M3 - body (water/energy/fatigue/health), eat/drink/rest/sleep actions.
 * v7: P1 M4 - placed piles/facilities per chunk, craft/pickup/stoke actions, sharp stone.
 * v8: P1 M5 - character in the run config (scenario, profession, skills), body.sick, poison events, treat action,
 *     two fruit species (generator v3).
 * v9: P1 M5b - explored map, body.sprain.
 * v10: P2 M1 - attributes and free skill points in the run config (rules v8).
 * v11: P2 M2 - traits in the run config (rules v9).
 * v12: P2 M3 - injuries by body part (state.injuries); body.sprain removed (rules v10).
 * v13: P2 M4 - bottles (raw/boiled water), fill/boil actions, waterborne illness events (rules v11, content v6).
 * v14: P2 M5 - expedition camp (generator v4), state.campLooted, search action (rules v12, content v7).
 * v15: P2 M6 - state.campNoticed (smoke cue), perception rules (rules v14).
 * v16: P2 M4 freshness - state.ages and pile ages for perishable items, dry action (rules v16, content v10).
 * v17: P2 M3 2nd - wound infection (injury dirtyMs/infected; rules v17).
 * v18: P2 worn gear - state.worn by body slot (rules v19, content v12).
 * v19: P2 M6 2nd - state.battery (flashlight; rules v22, content v15).
 * v20: state.regrowAt (fruit regrowth; rules v23, content v16).
 * v21: campfire.ready (laid, never lit), matches (rules v26, content v17).
 * v22: state.wet (weather; rules v27, content v18).
 * v23: state.chill (cold; rules v29, content v20).
 * v24: state.animals, state.culled (boars; rules v32, content v23).
 * v25: state.mate (an injured expedition mate; rules v37, content v28).
 * v25 (same format, superset 2026-12-06): rescue.phase 'unrequested' and the 'radio' action for MIL (rules v41); optional state.seen (codex). Older v25 saves stay valid.
 * v25 (same format, superset 2026-12-06): bottles in quarters (new item ids), the 'collector' facility, fill targets a bottle id. Older v25 saves stay valid.
 * v4-v22 were short-lived development builds: archived with an explanation, not migrated.
 */
export const SCHEMA_VERSION = 25;
export type SaveRecord = { schemaVersion: typeof SCHEMA_VERSION; current: State; previous?: State };
export type Loaded =
  | { status: 'empty' }
  | { status: 'ok'; current: State; previous?: State; notice?: 'recovered' }
  | { status: 'unreadable'; reason: string };
export type WritePlan = { conflict: true } | { conflict: false; revision: number; puts: [key: string, value: unknown][] };
type Raw = Record<string, unknown>;

function record(v: unknown): v is Raw {
  return !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}
const positiveInt = (n: unknown) => Number.isInteger(n) && (n as number) >= 1;
const nonNegativeInt = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
function validConfig(c: unknown): c is RunConfig {
  if (!record(c)) return false;
  const k = c as unknown as RunConfig;
  return typeof k.runId === 'string' && /^[0-9a-z-]{1,64}$/.test(k.runId) && typeof k.seed === 'string' && k.seed.length > 0 && k.seed.length <= 80
    && positiveInt(k.generatorVersion) && positiveInt(k.rulesVersion) && positiveInt(k.contentVersion)
    && (SUPPORTED_DAY_MINUTES as readonly number[]).includes(k.dayMinutes) && nonNegativeInt(k.startMinuteOfDay) && k.startMinuteOfDay < 1440
    && typeof k.professionId === 'string' && Object.hasOwn(PROFESSIONS, k.professionId) && k.scenarioId === PROFESSIONS[k.professionId].scenario
    && allocationProblem(k.professionId, k.attributes, k.skills) === '' && traitProblem(k.traits) === ''
    && (k.difficulty === undefined || Object.hasOwn(DIFFICULTY, k.difficulty)) && (k.hideSite === undefined || typeof k.hideSite === 'boolean');
}
const ENTITY_ID = /^(starter:[0-2]|\d+:\d+:(branch|fruit_red|fruit_yellow|stone|bush))$/;
function validRemoved(r: unknown) {
  return record(r) && Object.entries(r).every(([chunk, ids]) => /^\d+,\d+$/.test(chunk) && record(ids) && Object.entries(ids).every(([id, v]) => v === true && ENTITY_ID.test(id)));
}
const RESCUE_ID = /^rescue:\d+:\d+$/;
/** Events are sorted (at, seq); exactly one actionDone per running action; rescue events match the rescue phase. */
function validEvents(s: State) {
  const ev = s.events as unknown[];
  if (!ev.every(e => record(e) && nonNegativeInt(e.at) && positiveInt(e.seq) && ['actionDone', 'rescueOpen', 'rescueClose', 'poison', 'waterborne', 'fever'].includes(e.type as string))) return false;
  const list = s.events;
  if (list.some((e, i) => i > 0 && (list[i - 1].at > e.at || (list[i - 1].at === e.at && list[i - 1].seq >= e.seq)))) return false;
  const done = list.filter(e => e.type === 'actionDone'), a = s.action, r = s.rescue;
  if (a ? done.length !== 1 || done[0].seq !== a.seq || done[0].at !== a.endMs : done.length) return false;
  const has = (t: string, at: number) => list.filter(e => e.type === t).length === 1 && list.some(e => e.type === t && e.at === at);
  const none = (t: string) => !list.some(e => e.type === t);
  if (s.lifecycle === 'ended') return list.length === 0;
  if (r.phase === 'unrequested') return none('rescueOpen') && none('rescueClose');
  return r.phase === 'waiting' ? has('rescueOpen', r.openMs) && has('rescueClose', r.closeMs) : r.phase === 'window' ? none('rescueOpen') && has('rescueClose', r.closeMs) : false;
}
function validAnimal(a: unknown) {
  if (!record(a)) return false;
  const x = a as unknown as Animal;
  return /^boar:\d+:\d+$/.test(x.id) && x.kind === 'boar' && [x.x, x.y, x.hx, x.hy, x.dir].every(Number.isFinite) && ['wander', 'alert', 'charge', 'flee'].includes(x.mode) && nonNegativeInt(x.untilMs);
}
function validAction(a: unknown) {
  if (a === null) return true;
  if (!record(a)) return false;
  const x = a as unknown as ActionState;
  if (!(positiveInt(x.seq) && typeof x.target === 'string' && nonNegativeInt(x.startMs) && nonNegativeInt(x.endMs) && x.endMs > x.startMs)) return false;
  const hours = (x.endMs - x.startMs) / 3_600_000;
  switch (x.kind) {
    case 'collect': return ENTITY_ID.test(x.target);
    case 'signal': return RESCUE_ID.test(x.target);
    case 'drink': return /^\d+:\d+:water$/.test(x.target);
    case 'eat': return x.target in ITEMS && !!ITEMS[x.target as ItemId].food;
    case 'rest': case 'sleep': return x.target === '' && Number.isInteger(hours) && hours >= 1 && hours <= 12;
    case 'pickup': return /^pile:\d+$/.test(x.target);
    case 'stoke': case 'ignite': return /^campfire:\d+$/.test(x.target);
    case 'craft': return x.target in RECIPES;
    case 'treat': case 'bandage': case 'radio': case 'fish': case 'clam': return x.target === '';
    case 'fill': return x.target in BOTTLE || x.target === 'rain'; // 'rain': a pre-collector held-up rain catch (fails safely on completion)
    case 'search': return x.target === 'basecamp' || x.target === 'mate';
    case 'aid': return x.target === 'mate';
    case 'boil': return /^campfire:\d+$/.test(x.target);
    case 'hunt': return /^boar:\d+:\d+$/.test(x.target);
    case 'climb': return /^\d+:\d+:palm$/.test(x.target);
    case 'dry': return x.target in ITEMS && !!ITEMS[x.target as ItemId].dried;
    default: return false;
  }
}
function validRescue(s: State) {
  const r = s.rescue as unknown;
  if (!record(r)) return false;
  const x = r as unknown as State['rescue'];
  // Timing is fixed by GDD G02 (EXP/AIR: accepted at start; MIL: at the radio call, or not yet); other numbers were not made by these rules.
  const site = x.siteId === null || (typeof x.siteId === 'string' && RESCUE_ID.test(x.siteId));
  if (s.config.scenarioId === 'MIL') {
    const none = x.requestMs === 0 && x.openMs === 0 && x.closeMs === 0 && x.siteId === null;
    if (x.phase === 'unrequested') return none && s.lifecycle === 'active';
    if (x.phase === 'over' && none) return s.lifecycle === 'ended';
    if (!(nonNegativeInt(x.requestMs) && x.requestMs <= s.elapsedMs && x.openMs === x.requestMs + RADIO.waitMs && x.closeMs === x.openMs + RESCUE_WINDOW_MS)) return false;
    return x.phase === 'waiting' ? x.siteId === null && s.elapsedMs < x.openMs
      : x.phase === 'window' ? site && s.elapsedMs >= x.openMs && s.elapsedMs < x.closeMs
        : x.phase === 'over' && s.lifecycle === 'ended' && site;
  }
  return x.requestMs === 0 && x.openMs === RESCUE_WAIT_MS && x.closeMs === RESCUE_WAIT_MS + RESCUE_WINDOW_MS
    && (x.phase === 'waiting' ? x.siteId === null && s.elapsedMs < x.openMs
      : x.phase === 'window' ? (x.siteId === null || (typeof x.siteId === 'string' && RESCUE_ID.test(x.siteId))) && s.elapsedMs >= x.openMs && s.elapsedMs < x.closeMs
        : x.phase === 'over' && s.lifecycle === 'ended' && (x.siteId === null || (typeof x.siteId === 'string' && RESCUE_ID.test(x.siteId))));
}
function validOutcome(s: State) {
  if (s.lifecycle === 'active') return s.outcome === null && s.rescue.phase !== 'over';
  const o = s.outcome as unknown;
  return record(o) && ['rescued', 'failed', 'dead', 'abandoned'].includes(o.kind as string) && o.atMs === s.elapsedMs && typeof o.cause === 'string' && s.action === null;
}
/** Placed things: right chunk, known kind, ids unique and below nextSeq, positive pile counts (no item from nothing). */
function validPlaced(s: State) {
  if (!record(s.placed)) return false;
  const ids = new Set<string>();
  for (const [key, list] of Object.entries(s.placed)) {
    if (!/^\d+,\d+$/.test(key) || !Array.isArray(list) || !list.length) return false;
    for (const p of list as unknown[]) {
      if (!record(p) || typeof p.id !== 'string' || ids.has(p.id)) return false;
      ids.add(p.id);
      const x = p.x as number, y = p.y as number, m = /^(pile|campfire|shelter|bed|cache|collector|trap):(\d+)$/.exec(p.id);
      if (!m || m[1] !== p.kind || Number(m[2]) >= s.nextSeq || ![x, y].every(Number.isFinite) || x < 0 || y < 0 || x >= WORLD || y >= WORLD || chunkKeyAt(x, y) !== key) return false;
      if (p.kind === 'pile' && !(typeof p.item === 'string' && p.item in ITEMS && positiveInt(p.n) && validAges(p.ages, ITEMS[p.item as ItemId], p.n as number, s.elapsedMs))) return false;
      if (p.kind === 'collector' && !(nonNegativeInt(p.rainMs) && (p.rainMs as number) <= FACILITIES.collector.capQ * FACILITIES.collector.rainMsPerQ)) return false;
      if (p.kind === 'campfire' && !(nonNegativeInt(p.fuelUntilMs) && (p.ready === undefined || p.ready === true))) return false;
    }
  }
  return true;
}
/** Perishable items carry one gathered-at time per unit (sorted, never in the future); items that keep carry none. */
function validAges(ages: unknown, item: ItemDef, n: number, now: number) {
  if (!item.spoilMs) return ages === undefined;
  return Array.isArray(ages) && ages.length === n && ages.every((a, i) => nonNegativeInt(a) && a <= now && (!i || ages[i - 1] <= a));
}
/** Structural validity of a current-format state (any versions). */
export function validState(v: unknown): v is State {
  if (!record(v) || !validConfig(v.config) || (v.lifecycle !== 'active' && v.lifecycle !== 'ended')) return false;
  const s = v as unknown as State;
  return [s.x, s.y, s.distance].every(Number.isFinite) && s.x >= 0 && s.x < WORLD && s.y >= 0 && s.y < WORLD && s.distance >= 0
    && nonNegativeInt(s.elapsedMs) && nonNegativeInt(s.activeTicks) && nonNegativeInt(s.revision) && Number.isInteger(s.facing) && s.facing >= 0 && s.facing < 8
    && validRemoved(s.removed) && record(s.bag) && Object.entries(s.bag).every(([k, n]) => k in ITEMS && nonNegativeInt(n))
    && nonNegativeInt(s.battery) && s.battery <= FLASHLIGHT.batteryMs && (s.torchMs === undefined || (positiveInt(s.torchMs) && s.torchMs <= TORCH.burnMs)) && nonNegativeInt(s.wet) && s.wet <= WET.maxMs && nonNegativeInt(s.chill) && s.chill <= CHILL.maxMs
    && Array.isArray(s.animals) && s.animals.every(validAnimal) && new Set(s.animals.map(a => a.id)).size === s.animals.length
    && record(s.culled) && Object.entries(s.culled).every(([id, at]) => /^(boar:\d+:\d+|\d+:\d+:palm)$/.test(id) && nonNegativeInt(at))
    && (s.seen === undefined || (Array.isArray(s.seen) && s.seen.length <= 64 && new Set(s.seen).size === s.seen.length && s.seen.every(k => typeof k === 'string' && /^[a-z_]{1,24}$/.test(k))))
    && record(s.regrowAt) && Object.entries(s.regrowAt).every(([k, at]) => { const [chunk, id] = k.split('|'); return nonNegativeInt(at) && at > s.elapsedMs && s.removed[chunk]?.[id] === true && /:fruit_(red|yellow)$|^starter:1$/.test(id); })
    && record(s.worn) && Object.entries(s.worn).every(([slot, k]) => Object.hasOwn(SLOT_LABEL, slot) && typeof k === 'string' && k in ITEMS && ITEMS[k as ItemId].wear === slot)
    && record(s.ages) && Object.keys(s.ages).every(k => k in ITEMS && k in s.bag) && (Object.keys(ITEMS) as ItemId[]).every(k => !s.bag[k] && !(k in s.ages) || validAges(s.ages[k], ITEMS[k], s.bag[k] ?? 0, s.elapsedMs))
    && (s.dev === undefined || s.dev === true) && validMap(s.map) && validPlaced(s) && validBody(s.body) && validInjuries(s.injuries) && typeof s.campLooted === 'boolean' && typeof s.campNoticed === 'boolean' && ['unheard', 'heard', 'helped', 'dead', 'looted'].includes(s.mate) && (s.mateAt === undefined || (record(s.mateAt) && [s.mateAt.x, s.mateAt.y].every(v => Number.isFinite(v) && v >= 0 && v < WORLD))) && (s.lifecycle === 'ended' || s.body.health > 0)
    && Array.isArray(s.events) && positiveInt(s.nextSeq) && validAction(s.action) && validRescue(s) && validOutcome(s) && validEvents(s) && s.events.every(e => e.seq < s.nextSeq);
}
/** A valid state this build can actually resume: same generator/rules/content as the running code. */
export function compatible(s: State) {
  return s.config.generatorVersion === GENERATOR_VERSION && s.config.rulesVersion === RULES_VERSION && s.config.contentVersion === CONTENT_VERSION;
}

export function parseRecord(raw: unknown): Loaded {
  if (raw === undefined) return { status: 'empty' };
  if (!record(raw)) return { status: 'unreadable', reason: '저장 데이터 형식을 읽을 수 없어.' };
  const version = raw.schemaVersion;
  if (typeof version === 'number' && version > SCHEMA_VERSION) return { status: 'unreadable', reason: `더 새로운 버전(저장 형식 v${version})에서 만든 저장이라 이 버전에서는 이어할 수 없어.` };
  if (version === undefined || (typeof version === 'number' && version >= 2 && version <= 3)) return { status: 'unreadable', reason: 'P0 기술 테스트 회차라 P1에서는 이어할 수 없어.' };
  if (typeof version === 'number' && version >= 4 && version <= 24) return { status: 'unreadable', reason: '규칙이 바뀌기 전의 P1 개발 테스트 회차라 이어할 수 없어.' };
  if (version !== SCHEMA_VERSION) return { status: 'unreadable', reason: '저장 데이터가 손상되어 읽을 수 없어.' };
  const candidates = [raw.current, raw.previous].map(s => validState(s) ? s : undefined);
  const [current, previous] = candidates.map(s => s && compatible(s) ? s : undefined);
  if (current) return { status: 'ok', current, previous };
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
