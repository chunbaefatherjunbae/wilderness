import { GENERATOR_VERSION, TILE, CHUNK, chunkKeyAt, dist, isRemoved, type Entity, type Removed, type World } from '../world/world.js';
import { ENTITIES, ITEMS, type ItemId } from '../content/content.js';
import { schedule, takeDue, type GameEvent } from '../core/events.js';
/** Fixed simulation step: 30 steps per real second while the game runs. */
export const STEPS_PER_SECOND = 30, STEP = 1 / STEPS_PER_SECOND;
/** Integer game milliseconds advanced per step: 86,400,000 ms / (dayMinutes * 60 s * 30 steps). */
export function gameMsPerStep(dayMinutes: number) {
  const ms = 86_400_000 / (dayMinutes * 60 * STEPS_PER_SECOND);
  if (!Number.isInteger(ms)) throw Error(`하루 ${dayMinutes}분은 정수 tick으로 표현할 수 없음`);
  return ms;
}
/** Bump when action/physiology/time rules change results for the same inputs. v2: timed actions + event queue. */
export const RULES_VERSION = 2;
/** Bump when item/entity definitions (ids, meaning) change. v2: typed item ids (fruit -> fruit_unknown), POI kinds. */
export const CONTENT_VERSION = 2;
/** Only the 20-minute day is implemented and validated (GDD G03; fixed for P1, decision 2026-12-05). */
export const SUPPORTED_DAY_MINUTES = [20] as const;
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
export type ActionState = { seq: number; kind: 'collect'; target: string; startMs: number; endMs: number };
export type State = {
  config: RunConfig;
  /** P1 M1 has only 'active'; terminal states arrive with the rescue state machine (M2). */
  lifecycle: 'active';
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
  return { config: newConfig(world.seed, runId), lifecycle: 'active', ...world.start, elapsedMs: 0, activeTicks: 0, distance: 0, removed: {}, bag: {}, action: null, events: [], nextSeq: 1, revision: 0, facing: 4 };
}
export class Simulation {
  private readonly msPerStep: number;
  constructor(readonly world: World, readonly state: State) {
    if (world.seed !== state.config.seed) throw Error('월드 시드와 회차 설정 불일치');
    this.msPerStep = gameMsPerStep(state.config.dayMinutes);
  }
  /** Advance exactly one fixed step; returns messages for the player. Callers accumulate real time; never call while paused. */
  tick(dx: number, dy: number): string[] {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return [];
    const messages: string[] = [];
    const dt = STEP;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len
    }
    const s = this.state;
    if (len > .05) {
      // Moving cancels the running action (GDD G09: input release/cancel stops work immediately).
      if (s.action) messages.push(this.cancel());
      const speed = 82 * (this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) === 'mud' ? .62 : 1);
      const ox = s.x, oy = s.y;
      const x = s.x + dx * speed * dt, y = s.y + dy * speed * dt;
      if (!this.world.blocked(x, s.y, s.removed)) s.x = x;
      if (!this.world.blocked(s.x, y, s.removed)) s.y = y;
      s.distance += Math.hypot(s.x - ox, s.y - oy);
      s.facing = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
    }
    s.elapsedMs += this.msPerStep;
    s.activeTicks++;
    for (const event of takeDue(s.events, s.elapsedMs)) messages.push(...this.handle(event));
    return messages;
  }
  private handle(event: GameEvent): string[] {
    const s = this.state, a = s.action;
    if (event.type !== 'actionDone' || !a || a.seq !== event.seq) return [];
    s.action = null;
    const e = this.entity(a.target);
    const def = e && ENTITIES[e.kind].collect;
    if (!e || !def || isRemoved(s.removed, e)) return ['대상이 사라졌다.'];
    (s.removed[chunkKeyAt(e.x, e.y)] ??= {})[e.id] = true;
    s.bag[def.item] = (s.bag[def.item] ?? 0) + 1;
    return [`${ITEMS[def.item].label} 획득`];
  }
  private entity(id: string) {
    const s = this.state;
    return this.world.nearby(s.x, s.y, TILE * CHUNK).find(e => e.id === id);
  }
  /** Start an action on a nearby target. Inspect is instant; collect becomes a timed action resolved by the event queue. */
  begin(id: string, kind: 'collect' | 'inspect'): string {
    const s = this.state, e = this.targetById(id);
    if (!e) return '대상이 범위를 벗어났다.';
    const def = ENTITIES[e.kind];
    if (kind === 'inspect') return def.inspect;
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
  private targets() {
    const s = this.state;
    return this.world.nearby(s.x, s.y, 76).filter(e => !isRemoved(s.removed, e) && dist(s, e) < 52 && e.kind !== 'tree' && e.kind !== 'bush');
  }
  target(): Entity | undefined {
    const a = this.state.action;
    if (a) return this.targetById(a.target);
    return this.targets().sort((a, b) => dist(this.state, a) - dist(this.state, b) || a.id.localeCompare(b.id))[0]
  }
  targetById(id: string): Entity | undefined {
    return this.targets().find(e => e.id === id);
  }
}
