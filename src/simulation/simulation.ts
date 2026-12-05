import { GENERATOR_VERSION, TILE, dist, type Entity, type Kind, type World } from '../world/world.js';
/** Fixed simulation step: 30 steps per real second while the game runs. */
export const STEPS_PER_SECOND = 30, STEP = 1 / STEPS_PER_SECOND;
/** Integer game milliseconds advanced per step: 86,400,000 ms / (dayMinutes * 60 s * 30 steps). */
export function gameMsPerStep(dayMinutes: number) {
  const ms = 86_400_000 / (dayMinutes * 60 * STEPS_PER_SECOND);
  if (!Number.isInteger(ms)) throw Error(`하루 ${dayMinutes}분은 정수 tick으로 표현할 수 없음`);
  return ms;
}
/** Bump when action/physiology/time rules change results for the same inputs. */
export const RULES_VERSION = 1;
/** Bump when item/entity definitions (kinds, ids, labels' meaning) change. */
export const CONTENT_VERSION = 1;
/** Only the 20-minute day is implemented and validated (GDD G03, TDD T03). */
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
export type State = {
  config: RunConfig;
  x: number;
  y: number;
  /** Game time since run start, integer ms. Survival time and the world clock derive from it. */
  elapsedMs: number;
  /** Fixed steps simulated while playing (menus/pause excluded). Real play time = activeTicks / 30 s. */
  activeTicks: number;
  distance: number;
  collected: Record<string, boolean>;
  bag: Record<string, number>;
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
  return { config: newConfig(world.seed, runId), ...world.start, elapsedMs: 0, activeTicks: 0, distance: 0, collected: {}, bag: {}, revision: 0, facing: 4 };
}
export const LABELS: Record<Kind, string> = { tree: '나무', bush: '수풀', stone: '돌', branch: '나뭇가지', fruit: '미확인 열매', camp: '버려진 야영지', water: '강물' };
export class Simulation {
  private readonly msPerStep: number;
  constructor(readonly world: World, readonly state: State) {
    if (world.seed !== state.config.seed) throw Error('월드 시드와 회차 설정 불일치');
    this.msPerStep = gameMsPerStep(state.config.dayMinutes);
  }
  /** Advance exactly one fixed step. Callers accumulate real time; never call while paused. */
  tick(dx: number, dy: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const dt = STEP;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len
    }
    const s = this.state;
    const speed = 82 * (this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) === 'mud' ? .62 : 1);
    if (len > .05) {
      const ox = s.x, oy = s.y;
      const x = s.x + dx * speed * dt, y = s.y + dy * speed * dt;
      if (!this.world.blocked(x, s.y, s.collected)) s.x = x;
      if (!this.world.blocked(s.x, y, s.collected)) s.y = y;
      s.distance += Math.hypot(s.x - ox, s.y - oy);
      s.facing = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
    }
    s.elapsedMs += this.msPerStep;
    s.activeTicks++;
  }
  private targets() {
    const s = this.state;
    return this.world.nearby(s.x, s.y, 76).filter(e => !s.collected[e.id] && dist(s, e) < 52 && e.kind !== 'tree' && e.kind !== 'bush');
  }
  target(): Entity | undefined {
    return this.targets().sort((a, b) => dist(this.state, a) - dist(this.state, b) || a.id.localeCompare(b.id))[0]
  }
  targetById(id: string): Entity | undefined {
    return this.targets().find(e => e.id === id);
  }
  interact(id: string, action: 'collect' | 'inspect') {
    const e = this.targetById(id);
    if (!e) return '대상이 범위를 벗어났다.';
    if (action === 'inspect') return ({ fruit: '종류를 알 수 없는 열매다.', branch: '지면에 떨어진 마른 가지다.', stone: '손에 들 수 있는 돌이다.', camp: '버려진 야영지다. 시설 기능은 아직 구현 전이다.', water: '흐르는 강물이다. 수질은 확인되지 않았다.' } as Partial<Record<Kind, string>>)[e.kind] || LABELS[e.kind];
    if (!['stone', 'branch', 'fruit'].includes(e.kind)) return '이 대상은 조사만 가능하다.';
    this.state.collected[e.id] = true;
    this.state.bag[e.kind] = (this.state.bag[e.kind] || 0) + 1;
    return `${LABELS[e.kind]} 획득`;
  }
}
