// Traits (GDD G04, P2-M2): strengths and flaws as typed data. Effects are multipliers on shared rules (simulation.ts),
// never per-trait code. [임시] Point-exchange proposal: flaws give points, strengths spend them (net cost <= 0),
// at most TRAIT_MAX traits, and traits in the same group conflict. Every number is a placeholder for testing.

/** Rule hooks a trait can scale: body drain (water, energy), rest recovery, food-poisoning length, trip chance. */
export type TraitEffect = 'water' | 'energy' | 'recover' | 'sickMs' | 'trip' | 'tripDark' | 'darkSight';
export type TraitId = 'iron_stomach' | 'weak_stomach' | 'deep_sleeper' | 'light_sleeper' | 'small_appetite' | 'big_eater'
  | 'sure_footed' | 'clumsy' | 'heavy_sweater' | 'night_blind';
export type TraitDef = {
  id: TraitId; label: string; note: string;
  /** Points: > 0 a strength spends them, < 0 a flaw gives them. */
  cost: number;
  /** Traits sharing a group cannot be taken together. */
  group?: string;
  effect: Partial<Record<TraitEffect, number>>
};
export const TRAIT_MAX = 4;
export const TRAITS: Record<TraitId, TraitDef> = {
  iron_stomach: { id: 'iron_stomach', label: '튼튼한 위장', note: '상한 음식으로 탈이 나도 절반쯤 짧게 지나간다.', cost: 2, group: 'stomach', effect: { sickMs: .5 } },
  weak_stomach: { id: 'weak_stomach', label: '예민한 위장', note: '탈이 나면 오래 간다(1.5배).', cost: -1, group: 'stomach', effect: { sickMs: 1.5 } },
  deep_sleeper: { id: 'deep_sleeper', label: '깊은 잠', note: '쉬거나 잘 때 피로가 더 빨리 풀린다.', cost: 1, group: 'sleep', effect: { recover: 1.2 } },
  light_sleeper: { id: 'light_sleeper', label: '얕은 잠', note: '쉬거나 자도 피로가 더디게 풀린다.', cost: -1, group: 'sleep', effect: { recover: .8 } },
  small_appetite: { id: 'small_appetite', label: '소식가', note: '배고픔이 천천히 찾아온다.', cost: 2, group: 'appetite', effect: { energy: .85 } },
  big_eater: { id: 'big_eater', label: '대식가', note: '배가 빨리 고파진다.', cost: -1, group: 'appetite', effect: { energy: 1.15 } },
  sure_footed: { id: 'sure_footed', label: '조심스러운 발걸음', note: '험한 땅에서 잘 넘어지지 않는다.', cost: 1, group: 'footing', effect: { trip: .5 } },
  clumsy: { id: 'clumsy', label: '덜렁댐', note: '험한 땅에서 더 잘 넘어진다.', cost: -1, group: 'footing', effect: { trip: 1.5 } },
  heavy_sweater: { id: 'heavy_sweater', label: '땀이 많음', note: '목이 빨리 마른다.', cost: -1, effect: { water: 1.15 } },
  night_blind: { id: 'night_blind', label: '야맹증', note: '어두울 때 가까운 것도 잘 안 보이고, 험한 땅에서 두 배 잘 넘어진다.', cost: -1, effect: { tripDark: 2, darkSight: .6 } }
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
export const traitPoints = (ids: readonly TraitId[]) => ids.reduce((n, id) => n - TRAITS[id].cost, 0);
/** Why a trait list is invalid, '' when valid (UI, run creation and save validation share it). */
export function traitProblem(ids: unknown): string {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !Object.hasOwn(TRAITS, id))) return '없는 특성';
  if (new Set(ids).size !== ids.length) return '중복 특성';
  if (ids.length > TRAIT_MAX) return `특성은 ${TRAIT_MAX}개까지`;
  const groups = ids.map(id => TRAITS[id as TraitId].group).filter(Boolean);
  if (new Set(groups).size !== groups.length) return '서로 맞지 않는 특성';
  return traitPoints(ids as TraitId[]) < 0 ? '장점에 쓸 점수가 부족해' : '';
}
for (const [k, t] of Object.entries(TRAITS)) {
  if (t.id !== k || !t.label || !t.note || !Number.isInteger(t.cost) || !t.cost || !Object.keys(t.effect).length
    || Object.values(t.effect).some(v => !(v! > 0))) throw Error(`특성 정의 오류: ${k}`);
}
