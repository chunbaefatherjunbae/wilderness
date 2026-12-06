// Injuries by body part (GDD G05, P2-M3), pure and integer. A leg/foot injury slows walking, a hand/arm injury slows
// handwork, a cut bleeds (health loss) until it clots or is treated, and an uncleaned cut may fester (P2-M3 2nd: fever,
// slow healing) unless dressed in time. Physiology (body.ts) stays separate.
// [임시] Every number is a placeholder; not real medical values.
const H = 3_600_000;
export type Part = 'head' | 'torso' | 'armL' | 'armR' | 'handL' | 'handR' | 'legL' | 'legR' | 'footL' | 'footR';
export const PART_LABEL: Record<Part, string> = {
  head: '머리', torso: '몸통', armL: '왼팔', armR: '오른팔', handL: '왼손', handR: '오른손', legL: '왼다리', legR: '오른다리', footL: '왼발목', footR: '오른발목'
};
export type InjuryKind = 'sprain' | 'cut' | 'bruise';
/** dirtyMs: a cut that will fester when this countdown ends (0 = clean); infected: festering (fever, slow healing). */
export type Injury = { part: Part; kind: InjuryKind; healMs: number; bleedMs: number; dirtyMs: number; infected: boolean };
/** New injury of each kind: time to heal, time a cut bleeds; slow = walk/work factor while it lasts. */
export const INJURY: Record<InjuryKind, { label: string; healMs: number; bleedMs: number; slow: number }> = {
  sprain: { label: '염좌', healMs: 24 * H, bleedMs: 0, slow: .7 },
  cut: { label: '베인 상처', healMs: 48 * H, bleedMs: 2 * H, slow: .8 },
  bruise: { label: '타박상', healMs: 12 * H, bleedMs: 0, slow: .9 }
};
/**
 * [임시] Wound infection: a new cut festers with 40% (outdoor survival -20%/level) unless dressed within 12 game h.
 * Festering adds 24 h of healing, heals at half speed and brings fever (slow health loss, no recovery) until dressed or healed.
 */
export const INFECT = { chance: .4, perSurvival: .2, afterMs: 12 * H, extraHealMs: 24 * H, healRate: .5 };
/** One part and kind heal at most this long; repeated hurts extend it. */
export const INJURY_MAX_MS = 96 * H;
const LEGS: readonly Part[] = ['legL', 'legR', 'footL', 'footR'], HANDS: readonly Part[] = ['armL', 'armR', 'handL', 'handR'];
/** `dirty`: the infection roll came up (only cuts fester). */
export const hurt = (part: Part, kind: InjuryKind, dirty = false): Injury => ({ part, kind, healMs: INJURY[kind].healMs, bleedMs: INJURY[kind].bleedMs, dirtyMs: dirty && kind === 'cut' ? INFECT.afterMs : 0, infected: false });
/** Add an injury; the same part and kind merge (longer healing, bleeding restarts). Kept in a fixed order. */
export function addInjury(list: readonly Injury[], i: Injury): Injury[] {
  const old = list.find(x => x.part === i.part && x.kind === i.kind);
  // A festering wound stays so; otherwise the earliest pending infection wins.
  const dirtyMs = !old || old.infected ? 0 : old.dirtyMs && i.dirtyMs ? Math.min(old.dirtyMs, i.dirtyMs) : old.dirtyMs || i.dirtyMs;
  const merged = old ? { ...old, healMs: Math.min(INJURY_MAX_MS, old.healMs + i.healMs), bleedMs: Math.max(old.bleedMs, i.bleedMs), dirtyMs } : i;
  return [...list.filter(x => x !== old), merged].sort((a, b) => a.part.localeCompare(b.part) || a.kind.localeCompare(b.kind));
}
/**
 * Advance healing by `ms`; leg and foot injuries heal at half speed while walking, festering ones at INFECT.healRate.
 * A pending infection whose countdown ends turns the wound festering. Healed ones drop off.
 */
export function healInjuries(list: readonly Injury[], ms: number, walking: boolean): Injury[] {
  return list.map(i => {
    const rate = (walking && LEGS.includes(i.part) ? .5 : 1) * (i.infected ? INFECT.healRate : 1);
    const turns = i.dirtyMs > 0 && i.dirtyMs <= ms, healMs = Math.max(0, i.healMs - Math.round(ms * rate));
    return { ...i, healMs: turns ? Math.min(INJURY_MAX_MS, Math.max(healMs, 1) + INFECT.extraHealMs) : healMs, bleedMs: Math.max(0, i.bleedMs - ms), dirtyMs: turns ? 0 : Math.max(0, i.dirtyMs - ms), infected: i.infected || turns };
  }).filter(i => i.healMs > 0);
}
export const bleeding = (list: readonly Injury[]) => list.some(i => i.bleedMs > 0);
export const festering = (list: readonly Injury[]) => list.filter(i => i.infected).length;
const factor = (list: readonly Injury[], parts: readonly Part[]) => list.filter(i => parts.includes(i.part)).reduce((f, i) => f * INJURY[i.kind].slow, 1);
/** Walking speed factor from leg/foot injuries (never below .4: no control takeover). */
export const walkFactor = (list: readonly Injury[]) => Math.max(.4, factor(list, LEGS));
/** Handwork time multiplier from hand/arm injuries (>= 1, at most 2). */
export const workFactor = (list: readonly Injury[]) => Math.min(2, 1 / factor(list, HANDS));
/** What the character feels, worst first: bleeding, festering, then sprains, cuts, bruises. */
export function injurySymptoms(list: readonly Injury[]): string[] {
  const rank = (i: Injury) => (i.bleedMs ? 0 : i.infected ? 1 : 2) * 10 + ['sprain', 'cut', 'bruise'].indexOf(i.kind);
  return [...list].sort((a, b) => rank(a) - rank(b)).map(i => {
    const p = PART_LABEL[i.part];
    if (i.bleedMs) return `${p} 상처에서 피가 난다`;
    if (i.infected) return `${p} 상처가 곪아 열이 난다`;
    return i.kind === 'sprain' ? `${p}${(p.charCodeAt(p.length - 1) - 0xac00) % 28 ? '이' : '가'} 붓고 아프다` : i.kind === 'cut' ? `${p}에 상처가 쓰라리다` : `${p}에 멍이 들었다`;
  });
}
export function validInjuries(v: unknown): v is Injury[] {
  return Array.isArray(v) && v.length <= Object.keys(PART_LABEL).length * Object.keys(INJURY).length && v.every(i => !!i && typeof i === 'object'
    && Object.hasOwn(PART_LABEL, i.part) && Object.hasOwn(INJURY, i.kind)
    && Number.isInteger(i.healMs) && i.healMs > 0 && i.healMs <= INJURY_MAX_MS && Number.isInteger(i.bleedMs) && i.bleedMs >= 0 && i.bleedMs <= INJURY_MAX_MS
    && typeof i.infected === 'boolean' && Number.isInteger(i.dirtyMs) && i.dirtyMs >= 0 && i.dirtyMs <= INFECT.afterMs && (i.kind === 'cut' || (!i.infected && !i.dirtyMs)) && !(i.infected && i.dirtyMs))
    && new Set(v.map(i => `${i.part}:${i.kind}`)).size === v.length;
}
