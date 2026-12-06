// Permanent records (GDD G10): stats and achievements computed from the ledger of ended runs. Pure, so it is unit-tested.
// [임시 2026-12-06] 기본안: achievements are only a record — no ability bonus and no content unlock (all professions open).
import { TILE } from '../world/world.js';
import type { ProfessionId, ScenarioId } from '../content/professions.js';
import type { OutcomeKind, State } from './simulation.js';

export type Achievement = { id: string; label: string; note: string; done: (runs: readonly State[]) => boolean };
const rescued = (s: State) => s.outcome?.kind === 'rescued';
const DAY = 24 * 3_600_000;
export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first_rescue', label: '첫 생환', note: '구조대와 만나 섬을 벗어났다.', done: r => r.some(rescued) },
  { id: 'week', label: '일주일', note: '한 회차에서 7일을 버텼다.', done: r => r.some(s => s.elapsedMs >= 7 * DAY) },
  { id: 'boar', label: '멧돼지 사냥', note: '창으로 멧돼지를 잡았다.', done: r => r.some(s => Object.keys(s.culled ?? {}).length > 0) },
  { id: 'together', label: '함께 나가다', note: '돌봐 준 동료와 함께 구조되었다.', done: r => r.some(s => rescued(s) && s.mate === 'helped') },
  { id: 'salvage', label: '흩어진 물자', note: '탐사대 야영지나 추락 잔해를 뒤졌다.', done: r => r.some(s => s.campLooted) },
  { id: 'radio', label: '교신 성공', note: '특수모드에서 무전으로 구조 요청을 접수시켰다.', done: r => r.some(s => s.config.scenarioId === 'MIL' && s.rescue.openMs > 0) },
  { id: 'far', label: '먼 길', note: '한 회차에서 1000칸 넘게 걸었다.', done: r => r.some(s => s.distance >= 1000 * TILE) },
  { id: 'all_stories', label: '세 갈래 길', note: '탐사대·추락·특수모드에서 모두 생환했다.', done: r => (['EXP', 'AIR', 'MIL'] as ScenarioId[]).every(k => r.some(s => rescued(s) && s.config.scenarioId === k)) },
];
export type Records = {
  runs: number; outcomes: Record<OutcomeKind, number>; longestMs: number; farthestTiles: number;
  /** Best (longest) survival per profession, rescued runs counted first. */
  best: Partial<Record<ProfessionId, { ms: number; rescued: boolean }>>;
  achieved: string[];
};
/** Ended runs only (the ledger holds only those; anything else is ignored). */
export function records(ledger: readonly State[]): Records {
  const runs = ledger.filter(s => s.lifecycle === 'ended' && s.outcome);
  const outcomes: Record<OutcomeKind, number> = { rescued: 0, failed: 0, dead: 0, abandoned: 0 };
  const best: Records['best'] = {};
  for (const s of runs) {
    outcomes[s.outcome!.kind]++;
    const b = best[s.config.professionId], r = rescued(s);
    if (!b || (r && !b.rescued) || (r === b.rescued && s.elapsedMs > b.ms)) best[s.config.professionId] = { ms: s.elapsedMs, rescued: r };
  }
  return {
    runs: runs.length, outcomes, best,
    longestMs: Math.max(0, ...runs.map(s => s.elapsedMs)),
    farthestTiles: Math.floor(Math.max(0, ...runs.map(s => s.distance)) / TILE),
    achieved: ACHIEVEMENTS.filter(a => a.done(runs)).map(a => a.id),
  };
}
