// Minimal physiology for P1 (GDD G05, TDD T07). Pure and integer: every reserve is "game ms left at the base rate",
// so one idle game ms drains exactly 1 and other activities scale it. [임시] All numbers are P1 placeholders,
// kept here as data and checked by tests; tuning belongs to P2/P5. Not real medical values.
const H = 3_600_000;
export type Body = {
  /** Water reserve: full = 72 h idle. */
  water: number;
  /** Energy reserve: full = 240 h idle. */
  energy: number;
  /** Awake time since rested: 0 = rested, max = 20 h idle. */
  fatigue: number;
  /** Condition: falls only while a reserve is empty / fatigue is maxed; 0 = death. */
  health: number;
  /** Illness left (food poisoning), game ms; 0 = well. Drains water, costs health and blocks recovery while > 0. */
  sick: number;
};
export type Mode = 'idle' | 'walk' | 'haul' | 'rest' | 'sleep';
export const MAX: Body = { water: 72 * H, energy: 240 * H, fatigue: 20 * H, health: 72 * H, sick: 48 * H };
/** [임시] Start of an EXP run: woke up after fleeing the camp — already thirsty and hungry (first goal: find water). */
export const START: Body = { water: 24 * H, energy: 160 * H, fatigue: 6 * H, health: 64 * H, sick: 0 };
/** Drain multipliers per mode (negative fatigue = recovery). */
const RATE: Record<Mode, { water: number; energy: number; fatigue: number }> = {
  idle: { water: 1, energy: 1, fatigue: 1 },
  walk: { water: 1.5, energy: 1.5, fatigue: 1.3 },
  /** Walking overloaded (GDD G06: overload costs movement and fatigue). */
  haul: { water: 1.8, energy: 2, fatigue: 2 },
  rest: { water: .9, energy: .9, fatigue: -1 },
  sleep: { water: .7, energy: .8, fatigue: -2.5 }
};
/** Health loss multipliers while critical: no water ~18 h, no energy ~72 h, maxed fatigue ~48 h to collapse from full. */
const DAMAGE = { water: 4, energy: 1, fatigue: 1.5, sick: .5, bleed: 2, fever: .25, cold: .75 };
/** [임시] Extra water loss while ill (vomiting/diarrhoea): +100% of the idle rate. */
const SICK_WATER = 1;
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
export type Cause = 'water' | 'energy' | 'fatigue' | 'sick' | 'bleed' | 'fever' | 'cold';
/** First critical cause (water beats energy beats fatigue), or null when nothing is damaging. */
export function critical(b: Body): Cause | null {
  return b.water === 0 ? 'water' : b.energy === 0 ? 'energy' : b.fatigue >= MAX.fatigue ? 'fatigue' : b.sick > 0 ? 'sick' : null;
}
/**
 * Character multipliers: move scales walking/hauling drain (END), damage health loss (CON), recover rest (WIL and
 * traits); water/energy scale those drains in every mode (traits).
 */
export type Factors = { move: number; damage: number; recover: number; water: number; energy: number; bleeding?: boolean; /** A festering wound (injury.ts). */ fever?: boolean; /** Body heat fully lost (weather chill). */ cold?: boolean };
export const NEUTRAL: Factors = { move: 1, damage: 1, recover: 1, water: 1, energy: 1 };
/**
 * Advance the body by `ms` game ms in `mode`. Linear inside one call: callers use small steps
 * (one 30 Hz step, or at most one game minute while time is compressed), so threshold error stays below a minute.
 */
export function drain(b: Body, ms: number, mode: Mode, quality = 1, t: Factors = NEUTRAL): Body {
  const r = RATE[mode], q = mode === 'rest' || mode === 'sleep' ? quality : 1; // shelter/fire improve rest only
  const ill = b.sick > 0, m = mode === 'walk' || mode === 'haul' ? t.move : 1;
  const next = { water: clamp(b.water - ms * (r.water * m * t.water + (ill ? SICK_WATER : 0)), MAX.water), energy: clamp(b.energy - ms * r.energy * m * t.energy, MAX.energy), fatigue: clamp(b.fatigue + ms * r.fatigue * (r.fatigue < 0 ? q * t.recover : m), MAX.fatigue), health: b.health, sick: clamp(b.sick - ms, MAX.sick) };
  const damage = t.damage * ((next.water === 0 ? DAMAGE.water : 0) + (next.energy === 0 ? DAMAGE.energy : 0) + (next.fatigue >= MAX.fatigue ? DAMAGE.fatigue : 0) + (ill ? DAMAGE.sick : 0) + (t.bleeding ? DAMAGE.bleed : 0) + (t.fever ? DAMAGE.fever : 0) + (t.cold ? DAMAGE.cold : 0));
  // Slow recovery only when reasonably fed and watered (twice as fast asleep).
  const recover = !damage && next.water > MAX.water * .3 && next.energy > MAX.energy * .3 ? (mode === 'sleep' ? 2 : mode === 'rest' ? 1.5 : 1) : 0;
  next.health = clamp(b.health - ms * damage + ms * recover * q, MAX.health);
  return next;
}
/** Movement speed factor from symptoms (never zero: no control takeover, GDD G05). */
export function speedFactor(b: Body) {
  let f = 1;
  if (b.fatigue >= MAX.fatigue * .95) f *= .6; else if (b.fatigue >= MAX.fatigue * .8) f *= .8;
  if (b.water < MAX.water * .1) f *= .8;
  if (b.energy < MAX.energy * .1) f *= .8;
  if (b.health < MAX.health * .2) f *= .7;
  return Math.max(.4, f);
}
/** Symptom levels 0 (none) .. 3 (critical) per system. The UI turns these into words, never numbers. */
export function levels(b: Body) {
  const low = (v: number, max: number) => v < max * .1 ? 3 : v < max * .3 ? 2 : v < max * .6 ? 1 : 0;
  return {
    // First on equal levels: an acute illness is the news the player must not miss in the 2-symptom HUD.
    sick: b.sick > 24 * H ? 2 : b.sick > 0 ? 1 : 0,
    water: low(b.water, MAX.water),
    // Hunger shows earlier than the reserve runs out: the body asks for food long before starvation.
    energy: b.energy < MAX.energy * .15 ? 3 : b.energy < MAX.energy * .4 ? 2 : b.energy < MAX.energy * .7 ? 1 : 0,
    fatigue: b.fatigue >= MAX.fatigue * .95 ? 3 : b.fatigue >= MAX.fatigue * .8 ? 2 : b.fatigue >= MAX.fatigue * .6 ? 1 : 0,
    health: b.health < MAX.health * .2 ? 3 : b.health < MAX.health * .5 ? 2 : 0
  };
}
export type Levels = ReturnType<typeof levels>;
const WORDS: Record<keyof Levels, string[]> = {
  // Status nouns only (owner 2026-12-06: '갈증', not '목이 마르다').
  sick: ['', '배탈', '심한 배탈', ''],
  water: ['', '갈증', '심한 갈증', '탈수'],
  energy: ['', '허기', '심한 허기', '기력 고갈'],
  fatigue: ['', '피로', '심한 피로', '탈진'],
  health: ['', '', '쇠약', '의식 흐림']
};
/** Current symptoms, most severe first. */
export function symptoms(b: Body): string[] {
  const l = levels(b);
  return (Object.keys(l) as (keyof Levels)[]).filter(k => l[k] > 0).sort((a, c) => l[c] - l[a]).map(k => WORDS[k][l[k]]);
}
/** Symptoms that got worse between two level snapshots (for warnings). */
export function worsened(before: Levels, after: Levels): string[] {
  return (Object.keys(after) as (keyof Levels)[]).filter(k => after[k] > before[k] && WORDS[k][after[k]]).map(k => WORDS[k][after[k]]);
}
export const DEATH_CAUSE: Record<Cause, string> = { water: '탈수로 쓰러져 깨어나지 못했다.', energy: '굶주림으로 쓰러져 깨어나지 못했다.', fatigue: '탈진으로 쓰러져 깨어나지 못했다.', sick: '심한 탈이 나 쓰러져 깨어나지 못했다.', bleed: '피를 많이 흘려 쓰러져 깨어나지 못했다.', fever: '곪은 상처의 열에 쓰러져 깨어나지 못했다.', cold: '젖은 몸이 식어 쓰러져 깨어나지 못했다.' };
export function validBody(b: unknown): b is Body {
  if (!b || typeof b !== 'object') return false;
  const x = b as Record<string, unknown>;
  return (Object.keys(MAX) as (keyof Body)[]).every(k => Number.isInteger(x[k]) && (x[k] as number) >= 0 && (x[k] as number) <= MAX[k]);
}
