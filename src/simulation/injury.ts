// Injuries by body part (GDD G05, P2-M3), pure and integer. A leg/foot injury slows walking, a hand/arm injury slows
// handwork, a cut bleeds (health loss) until it clots or is treated. Physiology (body.ts) stays separate.
// [임시] Every number is a placeholder; not real medical values.
const H = 3_600_000;
export type Part = 'head' | 'torso' | 'armL' | 'armR' | 'handL' | 'handR' | 'legL' | 'legR' | 'footL' | 'footR';
export const PART_LABEL: Record<Part, string> = {
  head: '머리', torso: '몸통', armL: '왼팔', armR: '오른팔', handL: '왼손', handR: '오른손', legL: '왼다리', legR: '오른다리', footL: '왼발목', footR: '오른발목'
};
export type InjuryKind = 'sprain' | 'cut' | 'bruise';
export type Injury = { part: Part; kind: InjuryKind; healMs: number; bleedMs: number };
/** New injury of each kind: time to heal, time a cut bleeds; slow = walk/work factor while it lasts. */
export const INJURY: Record<InjuryKind, { label: string; healMs: number; bleedMs: number; slow: number }> = {
  sprain: { label: '염좌', healMs: 24 * H, bleedMs: 0, slow: .7 },
  cut: { label: '베인 상처', healMs: 48 * H, bleedMs: 2 * H, slow: .8 },
  bruise: { label: '타박상', healMs: 12 * H, bleedMs: 0, slow: .9 }
};
/** One part and kind heal at most this long; repeated hurts extend it. */
export const INJURY_MAX_MS = 96 * H;
const LEGS: readonly Part[] = ['legL', 'legR', 'footL', 'footR'], HANDS: readonly Part[] = ['armL', 'armR', 'handL', 'handR'];
export const hurt = (part: Part, kind: InjuryKind): Injury => ({ part, kind, healMs: INJURY[kind].healMs, bleedMs: INJURY[kind].bleedMs });
/** Add an injury; the same part and kind merge (longer healing, bleeding restarts). Kept in a fixed order. */
export function addInjury(list: readonly Injury[], i: Injury): Injury[] {
  const old = list.find(x => x.part === i.part && x.kind === i.kind);
  const merged = old ? { ...old, healMs: Math.min(INJURY_MAX_MS, old.healMs + i.healMs), bleedMs: Math.max(old.bleedMs, i.bleedMs) } : i;
  return [...list.filter(x => x !== old), merged].sort((a, b) => a.part.localeCompare(b.part) || a.kind.localeCompare(b.kind));
}
/** Advance healing by `ms`; leg and foot injuries heal at half speed while walking. Healed ones drop off. */
export function healInjuries(list: readonly Injury[], ms: number, walking: boolean): Injury[] {
  return list.map(i => ({ ...i, healMs: Math.max(0, i.healMs - Math.round(ms * (walking && LEGS.includes(i.part) ? .5 : 1))), bleedMs: Math.max(0, i.bleedMs - ms) }))
    .filter(i => i.healMs > 0);
}
export const bleeding = (list: readonly Injury[]) => list.some(i => i.bleedMs > 0);
const factor = (list: readonly Injury[], parts: readonly Part[]) => list.filter(i => parts.includes(i.part)).reduce((f, i) => f * INJURY[i.kind].slow, 1);
/** Walking speed factor from leg/foot injuries (never below .4: no control takeover). */
export const walkFactor = (list: readonly Injury[]) => Math.max(.4, factor(list, LEGS));
/** Handwork time multiplier from hand/arm injuries (>= 1, at most 2). */
export const workFactor = (list: readonly Injury[]) => Math.min(2, 1 / factor(list, HANDS));
/** What the character feels, worst first: bleeding, then sprains, cuts, bruises. */
export function injurySymptoms(list: readonly Injury[]): string[] {
  const rank = (i: Injury) => (i.bleedMs ? 0 : 1) * 10 + ['sprain', 'cut', 'bruise'].indexOf(i.kind);
  return [...list].sort((a, b) => rank(a) - rank(b)).map(i => {
    const p = PART_LABEL[i.part];
    if (i.bleedMs) return `${p} 상처에서 피가 난다`;
    return i.kind === 'sprain' ? `${p}${(p.charCodeAt(p.length - 1) - 0xac00) % 28 ? '이' : '가'} 붓고 아프다` : i.kind === 'cut' ? `${p}에 상처가 쓰라리다` : `${p}에 멍이 들었다`;
  });
}
export function validInjuries(v: unknown): v is Injury[] {
  return Array.isArray(v) && v.length <= Object.keys(PART_LABEL).length * Object.keys(INJURY).length && v.every(i => !!i && typeof i === 'object'
    && Object.hasOwn(PART_LABEL, i.part) && Object.hasOwn(INJURY, i.kind)
    && Number.isInteger(i.healMs) && i.healMs > 0 && i.healMs <= INJURY_MAX_MS && Number.isInteger(i.bleedMs) && i.bleedMs >= 0 && i.bleedMs <= INJURY_MAX_MS)
    && new Set(v.map(i => `${i.part}:${i.kind}`)).size === v.length;
}
