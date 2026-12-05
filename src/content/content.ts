// Versioned content as typed data (TDD T04). Behaviour comes from shared rules, not per-item code.
import type { Kind } from '../world/world.js';

export type ItemId = 'branch' | 'stone' | 'fruit_unknown';
/** Eating: game ms of energy / water reserve restored, and how long eating takes. */
export type FoodDef = { energyMs: number; waterMs: number; durationMs: number };
export type ItemDef = { id: ItemId; label: string; massG: number; volumeMl: number; tags: readonly string[]; food?: FoodDef };
/** [임시] Masses/volumes are P1 placeholders (ROADMAP: provisional in P1, tuned in P2/P5). */
export const ITEMS: Record<ItemId, ItemDef> = {
  branch: { id: 'branch', label: '나뭇가지', massG: 300, volumeMl: 600, tags: ['wood', 'fuel'] },
  stone: { id: 'stone', label: '돌', massG: 800, volumeMl: 300, tags: ['stone'] },
  // [임시] Unknown fruit is not toxic by itself (GDD G05); its risks arrive with M5. 12 h energy, 2 h water.
  fruit_unknown: { id: 'fruit_unknown', label: '미확인 열매', massG: 150, volumeMl: 200, tags: ['food', 'unidentified'], food: { energyMs: 43_200_000, waterMs: 7_200_000, durationMs: 120_000 } }
};
export type EntityDef = { label: string; inspect: string; collect?: { item: ItemId; durationMs: number }; drink?: { waterMs: number; durationMs: number } };
/** [임시] Durations in game ms (1 game min = 0.83 real s at the 20-minute day). */
export const ENTITIES: Record<Kind, EntityDef> = {
  tree: { label: '나무', inspect: '굵은 나무다.' },
  bush: { label: '수풀', inspect: '빽빽한 수풀이다.' },
  stone: { label: '돌', inspect: '손에 들 수 있는 돌이다.', collect: { item: 'stone', durationMs: 60_000 } },
  branch: { label: '나뭇가지', inspect: '지면에 떨어진 마른 가지다.', collect: { item: 'branch', durationMs: 60_000 } },
  fruit: { label: '미확인 열매', inspect: '종류를 알 수 없는 열매다.', collect: { item: 'fruit_unknown', durationMs: 90_000 } },
  // [임시] One drink restores 24 h of water reserve. Untreated-water risk arrives with M5.
  water: { label: '물가', inspect: '물이 고이거나 흐르는 곳이다. 수질은 확인되지 않았다.', drink: { waterMs: 86_400_000, durationMs: 120_000 } },
  camp: { label: '버려진 야영지', inspect: '오래전에 사람이 머문 흔적이 있다.' },
  ruin: { label: '오래된 구조물', inspect: '무너진 돌 구조물이다. 누가 만들었는지는 알 수 없다.' },
  viewpoint: { label: '높은 바위', inspect: '주변보다 높이 솟은 바위 지대다.' },
  rescue: { label: '구조 지점', inspect: '통보받은 구조 지점이다. 신호 표식이 세워져 있다.' }
};
/** [임시] P1 minimal rescue-confirm action (TDD T06: final rule in P4). 10 game minutes. */
export const RESCUE_CONFIRM_MS = 600_000;
/** Build-time style checks (run by unit tests and at startup): ids, references, positive quantities. */
export function validateContent(): string[] {
  const errors: string[] = [];
  for (const [key, d] of Object.entries(ITEMS)) {
    if (d.id !== key) errors.push(`item ${key}: id 불일치`);
    if (!d.label) errors.push(`item ${key}: 이름 없음`);
    if (!(d.massG > 0 && Number.isFinite(d.massG))) errors.push(`item ${key}: 질량은 양수`);
    if (!(d.volumeMl > 0 && Number.isFinite(d.volumeMl))) errors.push(`item ${key}: 부피는 양수`);
    if (d.food && ![d.food.energyMs, d.food.waterMs, d.food.durationMs].every(n => Number.isInteger(n) && n >= 0) || d.food?.durationMs === 0) errors.push(`item ${key}: 음식 값은 0 이상의 정수`);
  }
  for (const [key, d] of Object.entries(ENTITIES)) {
    if (!d.label || !d.inspect) errors.push(`entity ${key}: 문구 없음`);
    if (d.collect && !(d.collect.item in ITEMS)) errors.push(`entity ${key}: 없는 아이템 ${d.collect.item}`);
    if (d.collect && !(Number.isInteger(d.collect.durationMs) && d.collect.durationMs > 0)) errors.push(`entity ${key}: 작업 시간은 양의 정수`);
    if (d.drink && !(Number.isInteger(d.drink.durationMs) && d.drink.durationMs > 0 && Number.isInteger(d.drink.waterMs) && d.drink.waterMs > 0)) errors.push(`entity ${key}: 마시기 값은 양의 정수`);
  }
  return errors;
}
const problems = validateContent();
if (problems.length) throw Error('콘텐츠 정의 오류: ' + problems.join(', '));
