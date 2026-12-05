import { GENERATOR_VERSION, TILE, CHUNK, chunkKeyAt, dist, isRemoved, type Entity, type Removed, type World } from '../world/world.js';
import { ENTITIES, ITEMS, RESCUE_CONFIRM_MS, type ItemId } from '../content/content.js';
import { random } from '../core/rng.js';
import { DEATH_CAUSE, MAX, START, critical, drain, levels, speedFactor, worsened, type Body, type Mode } from './body.js';
import { schedule, takeDue, type GameEvent } from '../core/events.js';
/** Fixed simulation step: 30 steps per real second while the game runs. */
export const STEPS_PER_SECOND = 30, STEP = 1 / STEPS_PER_SECOND;
/** Integer game milliseconds advanced per step: 86,400,000 ms / (dayMinutes * 60 s * 30 steps). */
export function gameMsPerStep(dayMinutes: number) {
  const ms = 86_400_000 / (dayMinutes * 60 * STEPS_PER_SECOND);
  if (!Number.isInteger(ms)) throw Error(`하루 ${dayMinutes}분은 정수 tick으로 표현할 수 없음`);
  return ms;
}
/** Bump when action/physiology/time rules change results for the same inputs. v2: timed actions + event queue. v3: rescue state machine. v4: physiology, eat/drink, rest/sleep. */
export const RULES_VERSION = 4;
/** Bump when item/entity definitions (ids, meaning) change. v2: typed item ids (fruit -> fruit_unknown), POI kinds. v3: food/drink values. */
export const CONTENT_VERSION = 3;
/** Only the 20-minute day is implemented and validated (GDD G03; fixed for P1, decision 2026-12-05). */
export const SUPPORTED_DAY_MINUTES = [20] as const;
/** Base walking speed, world px per real second (P0 movement model). */
export const WALK_SPEED = 82;
const HOUR = 3_600_000;
/** EXP rescue (GDD G02 [합의]): request accepted at start, 168 game h wait, then a 72 game h window. */
export const RESCUE_WAIT_MS = 168 * HOUR, RESCUE_WINDOW_MS = 72 * HOUR;
/** [임시] Site choice: base-character walk from where the player stands when the window opens (decide/tune in P1 testing). */
export const SITE_MIN_MS = 2 * HOUR, SITE_MAX_MS = 12 * HOUR;
/** Fixed per run; never changes mid-run (GDD G03). */
export type RunConfig = {
  runId: string;
  seed: string;
  generatorVersion: number;
  rulesVersion: number;
  contentVersion: number;
  dayMinutes: number;
  /** World clock at run start, minutes after midnight. The world date/time is derived, never stored. */
  startMinuteOfDay: number
};
/** One running timed action (GDD G09). Time spent stays spent when cancelled; the result only lands on completion. */
export type ActionKind = 'collect' | 'signal' | 'drink' | 'eat' | 'rest' | 'sleep';
/** target: entity id (collect/signal/drink), item id (eat), '' (rest/sleep). */
export type ActionState = { seq: number; kind: ActionKind; target: string; startMs: number; endMs: number };
/** Rest and sleep run with compressed time (GDD G03, TDD T03). */
export const COMPRESSED: readonly ActionKind[] = ['rest', 'sleep'];
/** Largest single physiology step while compressed: one game minute (keeps linear-threshold error small). */
const CHUNK_MS = 60_000;
/** TDD T06. EXP: request at 0, WAITING until openMs, WINDOW until closeMs, then over. The site is fixed when announced. */
export type RescueState = { phase: 'waiting' | 'window' | 'over'; requestMs: number; openMs: number; closeMs: number; siteId: string | null };
export type OutcomeKind = 'rescued' | 'failed' | 'dead' | 'abandoned';
export type Outcome = { kind: OutcomeKind; atMs: number; cause: string };
export type State = {
  config: RunConfig;
  /** 'ended' is final: no input, time or events after it (TDD T06). */
  lifecycle: 'active' | 'ended';
  rescue: RescueState;
  outcome: Outcome | null;
  body: Body;
  x: number;
  y: number;
  /** Game time since run start, integer ms. Survival time and the world clock derive from it. */
  elapsedMs: number;
  /** Fixed steps simulated while playing (menus/pause excluded). Real play time = activeTicks / 30 s. */
  activeTicks: number;
  distance: number;
  /** World deltas per chunk (TDD T05). */
  removed: Removed;
  bag: Partial<Record<ItemId, number>>;
  action: ActionState | null;
  events: GameEvent[];
  /** Next event/action sequence number (deterministic tie-break). */
  nextSeq: number;
  revision: number;
  facing: number
};
/** Run identity, not game randomness. getRandomValues also works on insecure LAN http, unlike randomUUID. */
export function newRunId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
}
export function newConfig(seed: string, runId = newRunId()): RunConfig {
  return { runId, seed, generatorVersion: GENERATOR_VERSION, rulesVersion: RULES_VERSION, contentVersion: CONTENT_VERSION, dayMinutes: 20, startMinuteOfDay: 8 * 60 };
}
export function newState(world: World, runId?: string): State {
  const openMs = RESCUE_WAIT_MS, closeMs = openMs + RESCUE_WINDOW_MS;
  // Window open/close are queued once at start (seq 1, 2): the close beats any action completing at the same ms.
  const events: GameEvent[] = [{ at: openMs, seq: 1, type: 'rescueOpen' }, { at: closeMs, seq: 2, type: 'rescueClose' }];
  return {
    config: newConfig(world.seed, runId), lifecycle: 'active', rescue: { phase: 'waiting', requestMs: 0, openMs, closeMs, siteId: null }, outcome: null, body: { ...START },
    ...world.start, elapsedMs: 0, activeTicks: 0, distance: 0, removed: {}, bag: {}, action: null, events, nextSeq: 3, revision: 0, facing: 4
  };
}
export class Simulation {
  private readonly msPerStep: number;
  constructor(readonly world: World, readonly state: State) {
    if (world.seed !== state.config.seed) throw Error('월드 시드와 회차 설정 불일치');
    this.msPerStep = gameMsPerStep(state.config.dayMinutes);
  }
  /** Advance exactly one fixed step; returns messages for the player. Callers accumulate real time; never call while paused. */
  tick(dx: number, dy: number): string[] {
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || this.state.lifecycle !== 'active') return [];
    const messages: string[] = [];
    const dt = STEP;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len
    }
    const s = this.state, moving = len > .05;
    if (moving) {
      // Moving cancels the running action (GDD G09: input release/cancel stops work immediately).
      if (s.action) messages.push(this.cancel());
      const speed = WALK_SPEED * speedFactor(s.body) * (this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) === 'mud' ? .62 : 1);
      const ox = s.x, oy = s.y;
      const x = s.x + dx * speed * dt, y = s.y + dy * speed * dt;
      if (!this.world.blocked(x, s.y, s.removed)) s.x = x;
      if (!this.world.blocked(s.x, y, s.removed)) s.y = y;
      s.distance += Math.hypot(s.x - ox, s.y - oy);
      s.facing = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
    }
    s.activeTicks++;
    messages.push(...this.step(this.msPerStep, moving ? 'walk' : 'idle'));
    return messages;
  }
  /**
   * Compressed time for rest/sleep (TDD T03): spends up to `budgetMs` game ms in steps of at most one game minute,
   * cut at the next queued event, so events land on their exact time and the result does not depend on how the
   * budget was split across frames. Returns messages and the unspent budget. Stops when the action ends.
   */
  compress(budgetMs: number): { messages: string[]; left: number } {
    const s = this.state, messages: string[] = [];
    while (s.lifecycle === 'active' && s.action && COMPRESSED.includes(s.action.kind)) {
      const chunk = Math.min(CHUNK_MS, s.events[0].at - s.elapsedMs);
      if (chunk > budgetMs) break;
      budgetMs -= chunk;
      messages.push(...this.step(chunk, s.action.kind === 'sleep' ? 'sleep' : 'rest'));
    }
    return { messages, left: budgetMs };
  }
  /** Advance game time by `ms` in `mode`: body first (death beats anything due at the same time), then due events. */
  private step(ms: number, mode: Mode): string[] {
    const s = this.state, messages: string[] = [], before = levels(s.body);
    s.elapsedMs += ms;
    s.body = drain(s.body, ms, mode);
    if (s.body.health === 0) return [this.end('dead', DEATH_CAUSE[critical(s.body) ?? 'water'])];
    const worse = worsened(before, levels(s.body));
    messages.push(...worse);
    // Danger wakes the sleeper (GDD G05/G09): a symptom reaching a severe level interrupts rest/sleep.
    if (s.action && COMPRESSED.includes(s.action.kind) && Object.values(levels(s.body)).some((l, i) => l >= 2 && l > Object.values(before)[i])) {
      this.cancel();
      messages.push(`잠에서 깼다: ${worse[worse.length - 1]}`);
    }
    for (const event of takeDue(s.events, s.elapsedMs)) {
      if (s.lifecycle !== 'active') break;
      messages.push(...this.handle(event));
    }
    return messages.filter(Boolean);
  }
  private handle(event: GameEvent): string[] {
    const s = this.state, a = s.action, r = s.rescue;
    if (event.type === 'rescueOpen') {
      if (r.phase !== 'waiting') return []; // never twice
      r.phase = 'window';
      r.siteId = this.pickSite();
      const site = this.site();
      if (s.action && COMPRESSED.includes(s.action.kind)) this.cancel(); // the notice wakes the player
      return [site ? `구조 통보: ${site.clue}` : '구조 통보: 접근 가능한 구조 지점을 찾지 못했다.'];
    }
    if (event.type === 'rescueClose') {
      if (r.phase !== 'window') return [];
      return [this.end('failed', '구조 가능 시간이 끝나 구조대가 철수했다.')];
    }
    if (!a || a.seq !== event.seq) return [];
    s.action = null;
    if (a.kind === 'signal') {
      // Reaching here means completion < closeMs: at exactly closeMs the close event (lower seq) already ended the run.
      if (r.phase === 'window' && a.target === r.siteId) return [this.end('rescued', '구조 지점에서 구조대와 만났다.')];
      return ['구조 확인에 실패했다.'];
    }
    if (a.kind === 'rest' || a.kind === 'sleep') return [a.kind === 'sleep' ? '잠에서 깼다.' : '휴식을 마쳤다.'];
    if (a.kind === 'eat') {
      const food = ITEMS[a.target as ItemId]?.food;
      // Consumed only on completion (G09: cancelling keeps the item).
      if (!food || !s.bag[a.target as ItemId]) return ['먹을 것이 없다.'];
      s.bag[a.target as ItemId]! -= 1;
      if (!s.bag[a.target as ItemId]) delete s.bag[a.target as ItemId];
      s.body = { ...s.body, energy: Math.min(MAX.energy, s.body.energy + food.energyMs), water: Math.min(MAX.water, s.body.water + food.waterMs) };
      return [`${ITEMS[a.target as ItemId].label}을(를) 먹었다.`];
    }
    if (a.kind === 'drink') {
      const e = this.entity(a.target), drink = e && ENTITIES[e.kind].drink;
      if (!drink) return ['물가가 멀어졌다.'];
      s.body = { ...s.body, water: Math.min(MAX.water, s.body.water + drink.waterMs) };
      return ['물을 마셨다.'];
    }
    const e = this.entity(a.target);
    const def = e && ENTITIES[e.kind].collect;
    if (!e || !def || isRemoved(s.removed, e)) return ['대상이 사라졌다.'];
    (s.removed[chunkKeyAt(e.x, e.y)] ??= {})[e.id] = true;
    s.bag[def.item] = (s.bag[def.item] ?? 0) + 1;
    return [`${ITEMS[def.item].label} 획득`];
  }
  /** Terminal transition (TDD T06): one outcome, no further commands, time or events. */
  private end(kind: OutcomeKind, cause: string): string {
    const s = this.state;
    s.lifecycle = 'ended';
    s.outcome = { kind, atMs: s.elapsedMs, cause };
    s.rescue.phase = 'over';
    s.action = null;
    s.events = [];
    return cause;
  }
  /** Player gives up the run (GDD: 포기). */
  abandon(): string {
    return this.state.lifecycle === 'active' ? this.end('abandoned', '탐사를 포기했다.') : '';
  }
  /** Announced rescue site, if any. */
  site() {
    const id = this.state.rescue.siteId;
    return id ? this.world.rescueSites.find(r => r.id === id) : undefined;
  }
  /**
   * Choose the site when the window opens: candidates the base character can walk to in SITE_MIN..SITE_MAX from here,
   * picked with the run's fixed game RNG (seed + runId; independent of chunk/save order). If none fall in the band,
   * the candidate closest to it. Current injury/load is deliberately not considered (GDD G02).
   */
  private pickSite(): string | null {
    const s = this.state, msPerTile = Math.round(TILE / WALK_SPEED * STEPS_PER_SECOND * this.msPerStep);
    const times = [...this.world.walkTimes(s.x, s.y, msPerTile)].sort((a, b) => a[0].localeCompare(b[0]));
    if (!times.length) return null; // unreachable by construction: candidates are on the start landmass the player cannot leave
    const band = times.filter(([, t]) => t >= SITE_MIN_MS && t <= SITE_MAX_MS);
    if (band.length) return band[Math.floor(random(s.config.seed, s.config.runId, 'rescueSite') * band.length)][0];
    const off = (t: number) => t < SITE_MIN_MS ? SITE_MIN_MS - t : t - SITE_MAX_MS;
    return times.reduce((best, x) => off(x[1]) < off(best[1]) ? x : best)[0];
  }
  private entity(id: string) {
    const s = this.state;
    return this.world.nearby(s.x, s.y, TILE * CHUNK).find(e => e.id === id);
  }
  /** Start an action on a nearby target. Inspect is instant; collect becomes a timed action resolved by the event queue. */
  /** Start a timed action that needs no world target: eat an item from the bag, rest, or sleep for `hours`. */
  beginSelf(kind: 'eat' | 'rest' | 'sleep', arg: string | number): string {
    const s = this.state;
    if (s.lifecycle !== 'active') return '';
    if (s.action) return '이미 다른 작업 중이다.';
    let target = '', duration: number;
    if (kind === 'eat') {
      const item = ITEMS[arg as ItemId];
      if (!item?.food || !s.bag[arg as ItemId]) return '먹을 것이 없다.';
      target = item.id;
      duration = item.food.durationMs;
    } else {
      const hours = Number(arg);
      if (!(Number.isInteger(hours) && hours >= 1 && hours <= 12)) return '';
      duration = hours * 3_600_000;
    }
    const seq = s.nextSeq++;
    s.action = { seq, kind, target, startMs: s.elapsedMs, endMs: s.elapsedMs + duration };
    schedule(s.events, { at: s.action.endMs, seq, type: 'actionDone' });
    return kind === 'eat' ? `${ITEMS[target as ItemId].label} 먹는 중…` : kind === 'sleep' ? '잠드는 중…' : '쉬는 중…';
  }
  begin(id: string, kind: 'collect' | 'inspect' | 'signal' | 'drink'): string {
    const s = this.state, e = this.targetById(id);
    if (s.lifecycle !== 'active') return '';
    if (!e) return '대상이 범위를 벗어났다.';
    const def = ENTITIES[e.kind];
    if (kind === 'inspect') return def.inspect;
    if (kind === 'drink') {
      if (!def.drink) return '여기서는 마실 수 없다.';
      if (s.action) return '이미 다른 작업 중이다.';
      const seq = s.nextSeq++;
      s.action = { seq, kind: 'drink', target: e.id, startMs: s.elapsedMs, endMs: s.elapsedMs + def.drink.durationMs };
      schedule(s.events, { at: s.action.endMs, seq, type: 'actionDone' });
      return '물을 마시는 중…';
    }
    if (kind === 'signal') {
      if (e.kind !== 'rescue') return '여기서는 구조를 확인할 수 없다.';
      if (s.action) return '이미 다른 작업 중이다.';
      const seq = s.nextSeq++;
      s.action = { seq, kind: 'signal', target: e.id, startMs: s.elapsedMs, endMs: s.elapsedMs + RESCUE_CONFIRM_MS };
      schedule(s.events, { at: s.action.endMs, seq, type: 'actionDone' });
      return '구조 신호를 보내는 중…';
    }
    if (!def.collect) return '이 대상은 조사만 가능하다.';
    if (s.action) return '이미 다른 작업 중이다.';
    const seq = s.nextSeq++;
    s.action = { seq, kind: 'collect', target: e.id, startMs: s.elapsedMs, endMs: s.elapsedMs + def.collect.durationMs };
    schedule(s.events, { at: s.action.endMs, seq, type: 'actionDone' });
    return `${def.label} 줍는 중…`;
  }
  /** Cancel the running action: game time already spent stays spent, nothing is gained. */
  cancel(): string {
    const s = this.state, a = s.action;
    if (!a) return '';
    s.action = null;
    s.events = s.events.filter(e => !(e.type === 'actionDone' && e.seq === a.seq));
    return '작업을 중단했다.';
  }
  /** 0..1 progress of the running action, for the UI. */
  progress() {
    const a = this.state.action;
    return a ? Math.min(1, (this.state.elapsedMs - a.startMs) / (a.endMs - a.startMs)) : 0;
  }
  /** Default action for a target: confirm rescue at the site, pick up collectables, otherwise inspect. */
  primary(e: Entity): 'signal' | 'collect' | 'drink' | 'inspect' {
    return e.kind === 'rescue' ? 'signal' : ENTITIES[e.kind].collect ? 'collect' : ENTITIES[e.kind].drink ? 'drink' : 'inspect';
  }
  private targets() {
    const s = this.state, site = s.rescue.phase === 'window' ? this.site() : undefined;
    const list = this.world.nearby(s.x, s.y, 76).filter(e => !isRemoved(s.removed, e) && dist(s, e) < 52 && e.kind !== 'tree' && e.kind !== 'bush');
    if (site && dist(s, site) < 52) list.push({ id: site.id, kind: 'rescue', x: site.x, y: site.y, radius: 0, variant: 0 });
    return list;
  }
  target(): Entity | undefined {
    const a = this.state.action;
    if (a) return this.targetById(a.target);
    // The announced rescue site outranks nearby pickups, so the action button cannot hide it.
    return this.targets().sort((a, b) => +(b.kind === 'rescue') - +(a.kind === 'rescue') || dist(this.state, a) - dist(this.state, b) || a.id.localeCompare(b.id))[0]
  }
  targetById(id: string): Entity | undefined {
    return this.targets().find(e => e.id === id);
  }
}
