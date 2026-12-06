// Permanent records (GDD G10): stats and achievements computed from the ledger of ended runs. Pure, so it is unit-tested.
// [임시 2026-12-06] 기본안: achievements are only a record — no ability bonus and no content unlock (all professions open).
import { TILE } from '../world/world.js';
import type { ProfessionId, ScenarioId } from '../content/professions.js';
import type { OutcomeKind, State } from './simulation.js';
import type { Difficulty } from '../content/content.js';

export type Achievement = { id: string; label: string; note: string; done: (runs: readonly State[]) => boolean };
const rescued = (s: State) => s.outcome?.kind === 'rescued';
const DAY = 24 * 3_600_000;
export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first_rescue', label: '첫 생환', note: '구조대와 만나 섬을 벗어났다.', done: r => r.some(rescued) },
  { id: 'week', label: '일주일', note: '한 회차에서 7일을 버텼다.', done: r => r.some(s => s.elapsedMs >= 7 * DAY) },
  { id: 'boar', label: '멧돼지 사냥', note: '창으로 멧돼지를 잡았다.', done: r => r.some(s => Object.keys(s.culled ?? {}).some(k => k.startsWith('boar:'))) }, // culled also holds picked palms
  { id: 'together', label: '함께 나가다', note: '돌봐 준 동료와 함께 구조되었다.', done: r => r.some(s => rescued(s) && s.mate === 'helped') },
  { id: 'salvage', label: '흩어진 물자', note: '탐사대 야영지나 추락 잔해를 뒤졌다.', done: r => r.some(s => s.campLooted) },
  { id: 'radio', label: '교신 성공', note: '특수모드에서 무전으로 구조 요청을 접수시켰다.', done: r => r.some(s => s.config.scenarioId === 'MIL' && s.rescue.openMs > 0) },
  { id: 'far', label: '먼 길', note: '한 회차에서 1000칸 넘게 걸었다.', done: r => r.some(s => s.distance >= 1000 * TILE) },
  { id: 'fever', label: '열병을 이겨내다', note: '모기가 옮긴 열병을 앓고도 생환했다.', done: r => r.some(s => rescued(s) && !!s.seen?.includes('mosquito')) },
  { id: 'shore', label: '바닷가 사람', note: '썰물 때 조개를 캤다.', done: r => r.some(s => !!s.seen?.includes('clam')) },
  { id: 'hard_rescue', label: '극한 생환', note: '극한 난이도에서 생환했다.', done: r => r.some(s => rescued(s) && s.config.difficulty === 'hard') },
  { id: 'all_stories', label: '세 갈래 길', note: '탐사대·추락·특수모드에서 모두 생환했다.', done: r => (['EXP', 'AIR', 'MIL'] as ScenarioId[]).every(k => r.some(s => rescued(s) && s.config.scenarioId === k)) },
];
export type Records = {
  runs: number; outcomes: Record<OutcomeKind, number>; longestMs: number; farthestTiles: number;
  /** Best (longest) survival per profession, rescued runs counted first. */
  best: Partial<Record<ProfessionId, { ms: number; rescued: boolean }>>;
  achieved: string[];
  /** Ended runs and rescues per difficulty (runs from before presets count as normal). */
  byDifficulty: Record<Difficulty, { runs: number; rescued: number }>;
};
/** Ended runs only (the ledger holds only those; anything else is ignored). */
export function records(ledger: readonly State[]): Records {
  const runs = ledger.filter(s => s.lifecycle === 'ended' && s.outcome);
  const outcomes: Record<OutcomeKind, number> = { rescued: 0, failed: 0, dead: 0, abandoned: 0 };
  const best: Records['best'] = {};
  const byDifficulty: Records['byDifficulty'] = { easy: { runs: 0, rescued: 0 }, normal: { runs: 0, rescued: 0 }, hard: { runs: 0, rescued: 0 } };
  for (const s of runs) {
    outcomes[s.outcome!.kind]++;
    const d = byDifficulty[s.config.difficulty ?? 'normal'];
    d.runs++;
    if (rescued(s)) d.rescued++;
    const b = best[s.config.professionId], r = rescued(s);
    if (!b || (r && !b.rescued) || (r === b.rescued && s.elapsedMs > b.ms)) best[s.config.professionId] = { ms: s.elapsedMs, rescued: r };
  }
  return {
    runs: runs.length, outcomes, best, byDifficulty,
    longestMs: Math.max(0, ...runs.map(s => s.elapsedMs)),
    farthestTiles: Math.floor(Math.max(0, ...runs.map(s => s.distance)) / TILE),
    achieved: ACHIEVEMENTS.filter(a => a.done(runs)).map(a => a.id),
  };
}
/**
 * [임시 2026-12-06] Codex entries: things met in any run (State.seen). Our own short notes; fruit safety is left out on purpose
 * (it differs per world, so the codex never answers it).
 */
export const CODEX: readonly { id: string; label: string; note: string }[] = [
  { id: 'tree', label: '큰 활엽수', note: '숲을 덮는 큰 나무. 그늘이 깊고 길을 막는다.' },
  { id: 'palm', label: '야자', note: '해안 모래밭에 드문드문 선다.' },
  { id: 'bush', label: '수풀', note: '칼로 베면 섬유를 얻는다. 뱀이 숨어 있을 수 있다.' },
  { id: 'fruit_red', label: '붉은 열매 덤불', note: '먹을 수 있는지는 섬마다 다르다. 직접 알아봐야 한다.' },
  { id: 'fruit_yellow', label: '노란 열매 덤불', note: '먹을 수 있는지는 섬마다 다르다. 직접 알아봐야 한다.' },
  { id: 'water', label: '물가', note: '마실 수 있지만 끓이지 않으면 탈이 날 수 있다.' },
  { id: 'viewpoint', label: '높은 바위', note: '올라가면 주변 지형이 보인다. 무전이 닿는다.' },
  { id: 'ruin', label: '옛 구조물', note: '오래된 조사 시설의 흔적.' },
  { id: 'camp', label: '버려진 야영지', note: '누군가 머물다 떠난 자리.' },
  { id: 'basecamp', label: '탐사대 야영지', note: '습격당한 우리 탐사대의 자리. 물자가 흩어져 있다.' },
  { id: 'wreck', label: '추락한 비행기', note: '짐칸에 쓸 만한 것이 남아 있을 수 있다.' },
  { id: 'mate', label: '다친 동료', note: '붕대나 응급처치 키트로 돌보면 길을 알려 준다.' },
  { id: 'boar', label: '멧돼지', note: '흔적을 남긴다. 가까이 가면 경고하고 달려든다. 불을 꺼린다.' },
  { id: 'monkey', label: '원숭이 무리', note: '땅에 둔 음식을 훔쳐 간다. 보관함이 막아 준다.' },
  { id: 'snake', label: '덤불 뱀', note: '덤불을 뒤지다 물린다. 장갑이 도움이 된다.' },
  { id: 'leech', label: '거머리', note: '진흙과 여울에서 다리에 붙는다. 등산화가 막아 준다.' },
  { id: 'fish', label: '민물고기', note: '낚싯줄로 잡는다. 구워 먹어야 안전하다.' },
  { id: 'turtle', label: '바다거북', note: '밤 해변에 올라와 알을 낳는다.' },
  { id: 'crow', label: '까마귀 떼', note: '쓰러진 것 위를 맴돈다. 멀리서도 보인다.' },
  { id: 'mosquito', label: '모기', note: '밤 물가와 진흙에서 문다. 며칠 뒤 열이 난다. 모닥불 연기가 쫓는다.' },
  { id: 'clam', label: '조개', note: '썰물 때 바닷가 모래밭에서 캔다. 구워 먹어야 안전하다.' },
];
/** Codex ids met across the given runs (ledger plus the active run). */
export const codexSeen = (runs: readonly Pick<State, 'seen'>[]) => CODEX.filter(c => runs.some(s => s.seen?.includes(c.id))).map(c => c.id);
