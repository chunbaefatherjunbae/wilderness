// Versioned content as typed data (TDD T04). Behaviour comes from shared rules, not per-item code.
import type { Kind } from '../world/world.js';
import type { SkillId } from './professions.js';

export type ItemId = 'branch' | 'stone' | 'fruit_red' | 'fruit_yellow' | 'sharp_stone' | 'compass' | 'knife' | 'field_guide' | 'first_aid_kit' | 'bottle' | 'bottle_raw' | 'bottle_boiled' | 'bottle_raw_half' | 'bottle_boiled_half' | 'bottle_raw_1q' | 'bottle_raw_3q' | 'bottle_boiled_1q' | 'bottle_boiled_3q' | 'backpack' | 'fruit_red_dried' | 'fruit_yellow_dried' | 'rope' | 'forage_kit' | 'bandage' | 'gloves' | 'boots' | 'fiber' | 'cordage' | 'flashlight' | 'matches' | 'spear' | 'meat_raw' | 'meat_cooked' | 'poncho' | 'leaf_cape' | 'jungle_hat' | 'radio' | 'fishing_line' | 'fish_raw' | 'fish_cooked' | 'clam_raw' | 'clam_cooked' | 'coconut' | 'torch_wood' | 'turtle_egg';
/** Body slots for worn gear (GDD G06). Only some have items yet. */
export type Slot = 'head' | 'face' | 'body' | 'legs' | 'hands' | 'feet' | 'waist' | 'back';
export const SLOT_LABEL: Record<Slot, string> = { head: '머리', face: '얼굴', body: '상의', legs: '하의', hands: '손', feet: '발', waist: '허리', back: '등' };
/** Eating: game ms of energy / water reserve restored, and how long eating takes. */
export type FoodDef = { energyMs: number; waterMs: number; durationMs: number; /** Untreated water: rolls WATER_RISK. */ raw?: true };
/** pack: storage gear (GDD G06) - extra bag volume and comfortable mass while carried; only the best one counts. */
/** spoilMs: perishable - each unit spoils this long after it was gathered (State.ages). dried/from: drying at a fire swaps a fresh unit for its dried form. */
export type ItemDef = { id: ItemId; label: string; massG: number; volumeMl: number; tags: readonly string[]; food?: FoodDef; pack?: { volumeMl: number; comfortG: number }; /** Worn in this slot (State.worn): its mass still counts, its volume does not; effects need it worn. */ wear?: Slot; /** Tool wear: chance to break each time it is used as a tool. */ breakChance?: number; spoilMs?: number; dried?: ItemId; from?: ItemId; /** Worn: share of rain it keeps off (wetting x (1 - rainproof)). */ rainproof?: number };
/** [임시] Masses/volumes are P1 placeholders (ROADMAP: provisional in P1, tuned in P2/P5). */
export const ITEMS: Record<ItemId, ItemDef> = {
  branch: { id: 'branch', label: '나뭇가지', massG: 300, volumeMl: 600, tags: ['wood', 'fuel'] },
  stone: { id: 'stone', label: '돌', massG: 800, volumeMl: 300, tags: ['stone'] },
  // [임시] 12 h energy, 2 h water. Which of the two species makes you ill is fixed per world (simulation toxicFruit);
  // an unknown fruit is not toxic by itself (GDD G05) and knowledge decides whether the character can tell.
  // [임시] P2-M4 freshness: a fresh fruit spoils 48 game h after picking; dried at a fire it keeps (lighter, no water).
  fruit_red: { id: 'fruit_red', label: '붉은 열매', massG: 150, volumeMl: 200, tags: ['food', 'fruit'], food: { energyMs: 43_200_000, waterMs: 7_200_000, durationMs: 120_000 }, spoilMs: 172_800_000, dried: 'fruit_red_dried' },
  fruit_yellow: { id: 'fruit_yellow', label: '노란 열매', massG: 150, volumeMl: 200, tags: ['food', 'fruit'], food: { energyMs: 43_200_000, waterMs: 7_200_000, durationMs: 120_000 }, spoilMs: 172_800_000, dried: 'fruit_yellow_dried' },
  fruit_red_dried: { id: 'fruit_red_dried', label: '말린 붉은 열매', massG: 50, volumeMl: 80, tags: ['food', 'fruit'], food: { energyMs: 43_200_000, waterMs: 0, durationMs: 120_000 }, from: 'fruit_red' },
  fruit_yellow_dried: { id: 'fruit_yellow_dried', label: '말린 노란 열매', massG: 50, volumeMl: 80, tags: ['food', 'fruit'], food: { energyMs: 43_200_000, waterMs: 0, durationMs: 120_000 }, from: 'fruit_yellow' },
  // [임시] A knapped edge chips: 20% to break per use as a tool (cutting a bush, building a shelter). The knife keeps.
  sharp_stone: { id: 'sharp_stone', label: '뗀석기', massG: 250, volumeMl: 150, tags: ['tool', 'cutting'], breakChance: .2 },
  // Starting gear (M5). Each has a rule behind it: bearing (compass), cutting tool (knife), plant ID (guide), treatment (kit).
  compass: { id: 'compass', label: '나침반', massG: 60, volumeMl: 50, tags: ['compass'] },
  radio: { id: 'radio', label: '무전기', massG: 900, volumeMl: 600, tags: ['radio'] },
  fishing_line: { id: 'fishing_line', label: '낚싯줄', massG: 60, volumeMl: 100, tags: ['fishing'] },
  fish_raw: { id: 'fish_raw', label: '날생선', massG: 250, volumeMl: 300, tags: ['food', 'meat', 'raw'], food: { energyMs: 43_200_000, waterMs: 0, durationMs: 150_000 }, spoilMs: 43_200_000, dried: 'fish_cooked' },
  fish_cooked: { id: 'fish_cooked', label: '구운 생선', massG: 200, volumeMl: 300, tags: ['food', 'meat'], food: { energyMs: 43_200_000, waterMs: 0, durationMs: 150_000 }, spoilMs: 172_800_000, from: 'fish_raw' },
  clam_raw: { id: 'clam_raw', label: '날조개', massG: 150, volumeMl: 200, tags: ['food', 'meat', 'raw'], food: { energyMs: 14_400_000, waterMs: 0, durationMs: 60_000 }, spoilMs: 43_200_000, dried: 'clam_cooked' },
  clam_cooked: { id: 'clam_cooked', label: '구운 조개', massG: 100, volumeMl: 200, tags: ['food', 'meat'], food: { energyMs: 14_400_000, waterMs: 0, durationMs: 60_000 }, spoilMs: 172_800_000, from: 'clam_raw' },
  turtle_egg: { id: 'turtle_egg', label: '바다거북 알', massG: 60, volumeMl: 60, tags: ['food'], food: { energyMs: 10_800_000, waterMs: 0, durationMs: 30_000 }, spoilMs: 86_400_000 },
  torch_wood: { id: 'torch_wood', label: '횃불', massG: 300, volumeMl: 600, tags: ['light'] },
  coconut: { id: 'coconut', label: '코코넛', massG: 800, volumeMl: 1200, tags: ['food'], food: { energyMs: 28_800_000, waterMs: 21_600_000, durationMs: 180_000 }, spoilMs: 604_800_000 },
  knife: { id: 'knife', label: '나이프', massG: 150, volumeMl: 120, tags: ['tool', 'cutting'] },
  field_guide: { id: 'field_guide', label: '식물 도감', massG: 400, volumeMl: 500, tags: ['book'] },
  first_aid_kit: { id: 'first_aid_kit', label: '응급처치 키트', massG: 350, volumeMl: 600, tags: ['medical'] },
  // [임시] P2 storage gear: a worn pack adds 7 L and 3 kg of comfortable load; its own volume is the folded size (in the bag).
  backpack: { id: 'backpack', label: '배낭', massG: 900, volumeMl: 500, tags: ['pack'], pack: { volumeMl: 7000, comfortG: 3000 }, wear: 'back' },
  // [임시] Worn protection (WEAR): gloves guard the hands, boots steady the feet.
  gloves: { id: 'gloves', label: '작업 장갑', massG: 120, volumeMl: 200, tags: ['wear'], wear: 'hands' },
  boots: { id: 'boots', label: '등산화', massG: 1100, volumeMl: 2500, tags: ['wear'], wear: 'feet' },
  // [임시] Rain gear (P3 weather): worn, it keeps part of the rain off; the shares multiply.
  poncho: { id: 'poncho', label: '판초 우의', massG: 400, volumeMl: 600, tags: ['wear'], wear: 'body', rainproof: .7 },
  leaf_cape: { id: 'leaf_cape', label: '잎 망토', massG: 700, volumeMl: 1500, tags: ['wear'], wear: 'body', rainproof: .4 },
  jungle_hat: { id: 'jungle_hat', label: '정글 모자', massG: 120, volumeMl: 400, tags: ['wear'], wear: 'head', rainproof: .15 },
  // [임시] Profession gear (P2): rope speeds building (GEAR.cord), a forage kit speeds gathering (GEAR.forage),
  // bandages dress cuts only (stop bleeding, clean against infection) and leave illness alone.
  // [임시] Property crafting (P2): fibre cut from a bush, twisted into cordage that serves as a cord like rope.
  fiber: { id: 'fiber', label: '식물 섬유', massG: 60, volumeMl: 250, tags: ['fiber'] },
  cordage: { id: 'cordage', label: '노끈', massG: 120, volumeMl: 150, tags: ['cord'] },
  // [임시] P2-M6 gear perception: lights the dark like a fire while its battery lasts (FLASHLIGHT, State.battery).
  flashlight: { id: 'flashlight', label: '손전등', massG: 200, volumeMl: 200, tags: ['light'] },
  matches: { id: 'matches', label: '성냥', massG: 2, volumeMl: 5, tags: ['ignite'] },
  // [임시] P3 animals 1st: a sharpened pole for hunting; boar meat must be cooked at a fire (the drying mechanism: raw -> cooked).
  spear: { id: 'spear', label: '나무창', massG: 900, volumeMl: 1200, tags: ['weapon'] },
  meat_raw: { id: 'meat_raw', label: '날고기', massG: 300, volumeMl: 300, tags: ['food', 'meat', 'raw'], food: { energyMs: 64_800_000, waterMs: 0, durationMs: 180_000 }, spoilMs: 86_400_000, dried: 'meat_cooked' },
  meat_cooked: { id: 'meat_cooked', label: '구운 고기', massG: 250, volumeMl: 300, tags: ['food', 'meat'], food: { energyMs: 64_800_000, waterMs: 0, durationMs: 180_000 }, spoilMs: 259_200_000, from: 'meat_raw' },
  rope: { id: 'rope', label: '로프', massG: 500, volumeMl: 800, tags: ['cord'] },
  forage_kit: { id: 'forage_kit', label: '채집 도구', massG: 400, volumeMl: 600, tags: ['forage_tool'] },
  bandage: { id: 'bandage', label: '붕대', massG: 30, volumeMl: 60, tags: ['medical'] },
  bottle: { id: 'bottle', label: '빈 물병', massG: 150, volumeMl: 1100, tags: ['container'] },
  bottle_raw_1q: { id: 'bottle_raw_1q', label: '물병(떠 온 물 25%)', massG: 400, volumeMl: 1100, tags: ['container'], food: { energyMs: 0, waterMs: 5400000, durationMs: 30_000, raw: true } },
  bottle_raw_half: { id: 'bottle_raw_half', label: '물병(떠 온 물 50%)', massG: 650, volumeMl: 1100, tags: ['container'], food: { energyMs: 0, waterMs: 10800000, durationMs: 30_000, raw: true } },
  bottle_raw_3q: { id: 'bottle_raw_3q', label: '물병(떠 온 물 75%)', massG: 900, volumeMl: 1100, tags: ['container'], food: { energyMs: 0, waterMs: 16200000, durationMs: 30_000, raw: true } },
  bottle_raw: { id: 'bottle_raw', label: '물병(떠 온 물 100%)', massG: 1150, volumeMl: 1100, tags: ['container'], food: { energyMs: 0, waterMs: 21600000, durationMs: 30_000, raw: true } },
  bottle_boiled_1q: { id: 'bottle_boiled_1q', label: '물병(깨끗한 물 25%)', massG: 400, volumeMl: 1100, tags: ['container'], food: { energyMs: 0, waterMs: 5400000, durationMs: 30_000 } },
  bottle_boiled_half: { id: 'bottle_boiled_half', label: '물병(깨끗한 물 50%)', massG: 650, volumeMl: 1100, tags: ['container'], food: { energyMs: 0, waterMs: 10800000, durationMs: 30_000 } },
  bottle_boiled_3q: { id: 'bottle_boiled_3q', label: '물병(깨끗한 물 75%)', massG: 900, volumeMl: 1100, tags: ['container'], food: { energyMs: 0, waterMs: 16200000, durationMs: 30_000 } },
  bottle_boiled: { id: 'bottle_boiled', label: '물병(깨끗한 물 100%)', massG: 1150, volumeMl: 1100, tags: ['container'], food: { energyMs: 0, waterMs: 21600000, durationMs: 30_000 } }
};
/**
 * [임시 2026-12-06, owner: fill and drink in parts] One bottle, filled in quarters (25% = 1.5 h of water), raw or clean.
 * Filling, boiling and drinking swap the item for another level: the bottle count never changes.
 */
export const BOTTLE: Partial<Record<ItemId, { q: number; clean: boolean }>> = {
  bottle: { q: 0, clean: true },
  bottle_raw_1q: { q: 1, clean: false }, bottle_raw_half: { q: 2, clean: false }, bottle_raw_3q: { q: 3, clean: false }, bottle_raw: { q: 4, clean: false },
  bottle_boiled_1q: { q: 1, clean: true }, bottle_boiled_half: { q: 2, clean: true }, bottle_boiled_3q: { q: 3, clean: true }, bottle_boiled: { q: 4, clean: true }
};
export const BOTTLE_Q_MS = 5_400_000;
export const bottleId = (q: number, clean: boolean) => (Object.keys(BOTTLE) as ItemId[]).find(k => BOTTLE[k]!.q === q && (!q || BOTTLE[k]!.clean === clean))!;
/** [임시] Carrying (GDD G06): volume is a hard limit (no room = refused), mass over `comfortG` is overload, over `maxG` refused. */
export const CARRY = { volumeMl: 8000, comfortG: 12_000, maxG: 25_000 };
export type FacilityKind = 'campfire' | 'shelter' | 'bed' | 'cache' | 'collector' | 'trap';
/**
 * [임시] Facilities improve rest/sleep nearby (sleep quality multiplies fatigue and health recovery).
 * A campfire burns `burnMs` when built and `stokeMs` per added wood, up to `maxFuelMs` ahead.
 */
export const FACILITIES = {
  campfire: { label: '모닥불', radiusTiles: 3, sleepQuality: 1.2, burnMs: 6 * 3_600_000, stokeMs: 2 * 3_600_000, maxFuelMs: 12 * 3_600_000 },
  shelter: { label: '간이 쉼터', radiusTiles: 1, sleepQuality: 1.4 },
  // [임시] P2 camp facility: a raised bed of branches keeps you off the wet ground.
  bed: { label: '나뭇가지 잠자리', radiusTiles: 1, sleepQuality: 1.2 },
  // [임시] P3 animals 2nd: piles within radiusTiles of a cache are safe from monkeys (no inventory of its own).
  cache: { label: '보관함', radiusTiles: 1.5, sleepQuality: 1 },
  // [임시 2026-12-06] Installed rain catch: fills while it rains (storm twice as fast), holds capQ quarters; fill a bottle beside it.
  collector: { label: '빗물 받이', radiusTiles: 1.5, sleepQuality: 1, capQ: 8, rainMsPerQ: 600_000 },
  // [임시 2026-12-06] Fish trap: set at the water's edge; each game hour it may catch a fish (a pile beside it, up to maxPile).
  trap: { label: '통발', radiusTiles: 1, sleepQuality: 1, chance: .12, maxPile: 3 }
} as const;
export type RecipeId = 'sharp_stone' | 'campfire' | 'shelter' | 'bed' | 'cordage' | 'spear' | 'leaf_cape' | 'cache' | 'fishing_line' | 'collector' | 'torch' | 'trap';
/**
 * Role-based recipes (GDD G06): inputs name a tag, so any item with that tag can serve; tools are needed, not consumed.
 * [임시] P1 minimal set. Ignition for the campfire is not modelled yet (starting gear is decided in M5).
 */
export type RecipeDef = { id: RecipeId; label: string; skill: SkillId; inputs: readonly { tag: string; n: number }[]; tools: readonly string[]; durationMs: number; make: { item: ItemId } | { facility: FacilityKind } };
export const RECIPES: Record<RecipeId, RecipeDef> = {
  sharp_stone: { id: 'sharp_stone', label: '뗀석기', skill: 'crafting', inputs: [{ tag: 'stone', n: 2 }], tools: [], durationMs: 600_000, make: { item: 'sharp_stone' } },
  campfire: { id: 'campfire', label: '모닥불', skill: 'survival', inputs: [{ tag: 'fuel', n: 5 }, { tag: 'stone', n: 3 }], tools: [], durationMs: 1_200_000, make: { facility: 'campfire' } },
  shelter: { id: 'shelter', label: '간이 쉼터', skill: 'building', inputs: [{ tag: 'wood', n: 8 }], tools: ['cutting'], durationMs: 2_400_000, make: { facility: 'shelter' } },
  bed: { id: 'bed', label: '나뭇가지 잠자리', skill: 'building', inputs: [{ tag: 'wood', n: 4 }], tools: [], durationMs: 1_200_000, make: { facility: 'bed' } },
  cordage: { id: 'cordage', label: '노끈', skill: 'crafting', inputs: [{ tag: 'fiber', n: 3 }], tools: [], durationMs: 1_800_000, make: { item: 'cordage' } },
  spear: { id: 'spear', label: '나무창', skill: 'crafting', inputs: [{ tag: 'wood', n: 1 }, { tag: 'cord', n: 1 }], tools: ['cutting'], durationMs: 1_200_000, make: { item: 'spear' } },
  fishing_line: { id: 'fishing_line', label: '낚싯줄', skill: 'crafting', inputs: [{ tag: 'cord', n: 1 }], tools: ['cutting'], durationMs: 900_000, make: { item: 'fishing_line' } },
  leaf_cape: { id: 'leaf_cape', label: '잎 망토', skill: 'crafting', inputs: [{ tag: 'fiber', n: 4 }, { tag: 'cord', n: 1 }], tools: [], durationMs: 1_800_000, make: { item: 'leaf_cape' } },
  cache: { id: 'cache', label: '보관함', skill: 'building', inputs: [{ tag: 'wood', n: 6 }, { tag: 'cord', n: 1 }], tools: [], durationMs: 1_800_000, make: { facility: 'cache' } },
  trap: { id: 'trap', label: '통발', skill: 'building', inputs: [{ tag: 'wood', n: 2 }, { tag: 'cord', n: 1 }], tools: [], durationMs: 900_000, make: { facility: 'trap' } },
  torch: { id: 'torch', label: '횃불', skill: 'crafting', inputs: [{ tag: 'wood', n: 1 }, { tag: 'fiber', n: 1 }], tools: [], durationMs: 600_000, make: { item: 'torch_wood' } },
  collector: { id: 'collector', label: '빗물 받이', skill: 'building', inputs: [{ tag: 'wood', n: 3 }, { tag: 'fiber', n: 4 }], tools: [], durationMs: 1_200_000, make: { facility: 'collector' } }
};
export const TAG_LABEL: Record<string, string> = { stone: '돌', fuel: '땔감', wood: '나무 재료', cutting: '자르는 도구', fiber: '식물 섬유', cord: '끈' };
export type EntityDef = { label: string; inspect: string; collect?: { item: ItemId; durationMs: number; skill?: SkillId; /** Tool tag the gathering needs (the tool is kept). */ tool?: string; /** Comes back this long after gathering (game ms). */ regrowMs?: number }; drink?: { waterMs: number; durationMs: number } };
/** [임시] Durations in game ms (1 game min = 0.83 real s at the 20-minute day). */
export const ENTITIES: Record<Kind, EntityDef> = {
  tree: { label: '나무', inspect: '굵은 활엽수다. 덩굴이 감겨 있다.' },
  palm: { label: '야자나무', inspect: '바닷바람에 기운 야자나무다.' },
  boar: { label: '멧돼지', inspect: '수염이 덥수룩한 멧돼지다. 너무 가까이 가면 들이받는다.' },
  // [임시] Cutting a bush for fibre clears it (3 game min, a cutting tool needed).
  bush: { label: '수풀', inspect: '빽빽한 수풀이다. 자르는 도구가 있으면 섬유를 얻을 수 있다.', collect: { item: 'fiber', durationMs: 180_000, skill: 'forage', tool: 'cutting' } },
  stone: { label: '돌', inspect: '손에 들 수 있는 돌이다.', collect: { item: 'stone', durationMs: 60_000 } },
  branch: { label: '나뭇가지', inspect: '지면에 떨어진 마른 가지다.', collect: { item: 'branch', durationMs: 60_000 } },
  fruit_red: { label: '붉은 열매', inspect: '붉은 열매가 달린 덤불이다.', collect: { item: 'fruit_red', durationMs: 90_000, skill: 'forage', regrowMs: 259_200_000 } },
  fruit_yellow: { label: '노란 열매', inspect: '노란 열매가 달린 덤불이다.', collect: { item: 'fruit_yellow', durationMs: 90_000, skill: 'forage', regrowMs: 259_200_000 } },
  // [임시] Fruit comes back on a picked bush 72 game h later (State.regrowAt); branches, stones and cut bushes do not.
  // [임시] One drink restores 24 h of water reserve; untreated water may make you ill (WATER_RISK).
  water: { label: '물가', inspect: '물이 고이거나 흐르는 곳이다. 수질은 확인되지 않았다.', drink: { waterMs: 86_400_000, durationMs: 120_000 } },
  camp: { label: '버려진 작업 캠프', inspect: '오래전 작업자들이 머문 곳이다. 삭은 천막 기둥과 녹슨 드럼통이 남아 있다.' },
  basecamp: { label: '탐사대 야영지', inspect: '습격당한 우리 탐사대의 야영지다. 천막이 찢기고 물건이 흩어져 있다.' },
  ruin: { label: '낡은 조사 시설', inspect: '버려진 조사 시설이다. 무너진 판잣집과 녹슨 측량 장비가 습기에 삭아 가고 있다.' },
  viewpoint: { label: '높은 바위', inspect: '주변보다 높이 솟은 바위 지대다.' },
  rescue: { label: '구조 지점', inspect: '통보받은 구조 지점이다. 신호 표식이 세워져 있다.' },
  pile: { label: '내려놓은 물건', inspect: '직접 내려놓은 물건이다.' },
  campfire: { label: '모닥불', inspect: '돌로 둘러싼 모닥불 자리다.' },
  shelter: { label: '간이 쉼터', inspect: '나뭇가지로 엮은 비스듬한 쉼터다. 안에서 자면 더 잘 쉴 수 있다.' },
  bed: { label: '나뭇가지 잠자리', inspect: '땅에서 조금 띄워 엮은 잠자리다. 위에서 자면 덜 축축하다.' },
  mate: { label: '탐사대 동료', inspect: '습격 때 흩어진 우리 탐사대원이다.' },
  collector: { label: '빗물 받이', inspect: '나뭇가지 틀에 넓은 잎을 깔아 빗물이 고이게 했다.' },
  trap: { label: '통발', inspect: '나뭇가지와 끈으로 엮은 통발이다. 물고기가 걸리면 곁에 꺼내 둔다.' },
  cache: { label: '보관함', inspect: '나뭇가지를 엮어 끈으로 묶은 상자다. 곁에 내려놓은 물건은 원숭이가 가져가지 못한다.' }
};
/** [임시] Picking up a dropped pile and adding wood to a fire, in game ms. */
export const PICKUP_MS = 30_000, STOKE_MS = 60_000;
/**
 * [임시] P3 weather v1: one state per 3 game h block, fixed by the world seed (never by loading order or saves).
 * Afternoons (12-18 h) rain more. Rain doubles an unsheltered fire's burn, a storm puts it out; neither lets you light one
 * in the open. Rain wets you outside a shelter; wet makes you hungrier and sleep worse; you dry slowly, fast by a fire.
 */
export type Weather = 'clear' | 'cloudy' | 'rain' | 'storm';
/** [임시] A storm is felt coming this long before it breaks (owner asked for more urgency, 2026-12-06). */
export const STORM_WARN_MS = 3_600_000;
export const WEATHER = {
  blockMs: 3 * 3_600_000,
  odds: { day: [.5, .3, .15, .05], afternoon: [.25, .25, .35, .15] } as Record<'day' | 'afternoon', readonly [number, number, number, number]>,
  label: { clear: '맑음', cloudy: '흐림', rain: '비', storm: '폭우' } as Record<Weather, string>,
  fireShelterTiles: 2,
};
/**
 * [임시] Chill: soaked (half wet or more) at night or in a storm, away from a lit fire, the body cools (faster the wetter,
 * x1.5 in a storm, x0.5 under a shelter). Cooling raises hunger; fully chilled costs health. Warms up otherwise, fast by a fire.
 */
export const CHILL = { maxMs: 6 * 3_600_000, stormRate: 1.5, shelterRate: .5, warmRate: 1, fireWarmRate: 4, energy: .3 };
/** [임시] Midday sun (owner asked for more urgency, 2026-12-06): 10–16 h, clear sky, open ground (not forest, not under a roof) dries the body faster. */
export const HEAT = { from: 10, to: 16, water: 1.6, shade: ['forest'] as readonly string[] };
export const WET = { maxMs: 4 * 3_600_000, stormRate: 2, dryRate: .5, fireDryRate: 4, energy: .25, recover: .3 };
/** [임시] Lighting a fire: a match (1 min, always) or a bow drill with a cord (30 min, 35% + 15% per survival level, nothing used up on failure). */
export const IGNITE = { matchMs: 60_000, drillMs: 1_800_000, drillBase: .35, drillPerSurvival: .15 };
/** [임시] P1 minimal rescue-confirm action (TDD T06: final rule in P4). 10 game minutes. */
export const RESCUE_CONFIRM_MS = 600_000;
/** [임시] Searching the expedition camp once (P2-M5): 30 game min; each item rolled once per run (seed + runId). */
export const BASECAMP = { searchMs: 1_800_000, loot: [{ item: 'backpack', chance: .5 }, { item: 'bottle', chance: .8 }, { item: 'first_aid_kit', chance: .6 }, { item: 'knife', chance: .5 }, { item: 'compass', chance: .4 }, { item: 'field_guide', chance: .3 }, { item: 'rope', chance: .3 }, { item: 'bandage', chance: .5 }, { item: 'gloves', chance: .5 }, { item: 'boots', chance: .4 }, { item: 'flashlight', chance: .4 }, { item: 'matches', chance: .6, n: 8 }, { item: 'poncho', chance: .4 }, { item: 'jungle_hat', chance: .4 }] as readonly { item: ItemId; chance: number; n?: number }[] };
/**
 * [임시 2026-12-06] AIR (P4 기본안): the crash wreck stands where the expedition camp would be, and the run starts
 * `startTiles` from it, hurt (one bruise or cut from the crash, run RNG). Its own words and loot; search like the camp.
 */
export const WRECK = {
  label: '추락한 비행기', inspect: '우리가 타고 있던 소형 비행기의 잔해다. 동체가 찢겨 짐칸이 드러나 있다.', startTiles: 2, cut: .4,
  mateLabel: '동승자', mateInspect: '추락 때 튕겨 나간 동승자다.',
  loot: [{ item: 'first_aid_kit', chance: .7 }, { item: 'bottle', chance: .9 }, { item: 'backpack', chance: .5 }, { item: 'flashlight', chance: .5 }, { item: 'matches', chance: .5, n: 6 }, { item: 'knife', chance: .3 }, { item: 'rope', chance: .3 }, { item: 'bandage', chance: .4, n: 2 }, { item: 'compass', chance: .4 }, { item: 'poncho', chance: .3 }] as readonly { item: ItemId; chance: number; n?: number }[]
};
/**
 * [임시 2026-12-06] MIL special mode (P4 기본안): no rescue timer until a radio call is accepted. The call needs the radio
 * and high ground (a ridge, or beside a viewpoint rock) and takes `callMs`; once accepted, help comes after `waitMs`
 * and the usual 72 h window follows. A second call never resets the wait. The radio is never destroyed: dropped, it stays.
 */
/**
 * [임시 2026-12-06] Fishing (P4 기본안, opens the fisher): with a fishing line by drinkable water, `ms` per try; a catch is one
 * raw fish (cook it like meat). Hunting/fishing skill and aquatic knowledge raise the odds (run RNG per try).
 */
export const FISH = { ms: 1_800_000, base: .35, perHunt: .1, aquatic: .15, max: .85 };
/**
 * [임시 2026-12-06] Tides (P5 긴박감): the sea is low for `lowMs` once every `periodMs` (about twice a day; the phase is
 * fixed by the world seed). At low tide clams can be dug on sand within `seaTiles` of the sea: `digMs` per try, 1..`max`
 * raw clams (run RNG). A dig the tide overtakes finds nothing.
 */
export const TIDE = { periodMs: 44_700_000, lowMs: 7_200_000, digMs: 1_200_000, max: 3, seaTiles: 2 };
/**
 * [임시 2026-12-06] Coconuts: climbing a palm in reach takes `climbMs` and brings down `n` coconuts (food and water).
 * A slip (`fall`, agility ±, double in rain or dark) bruises a leg and brings down nothing. A picked palm is bare for `regrowMs`.
 */
export const COCONUT = { climbMs: 1_200_000, fall: .08, n: 2, regrowMs: 72 * 3_600_000, reach: 44 };
/**
 * [임시 2026-12-06] Mosquitoes: each night hour spent within `tiles` of mud or fresh water, with no lit campfire close by,
 * rolls `chance` (× difficulty threat) for a fever that starts 1-3 game days later and lasts `sickMs` (the illness state).
 */
export const MOSQUITO = { chance: .04, tiles: 3, terrains: ['mud', 'water', 'ford'] as readonly string[], fireTiles: 3, onsetMinMs: 24 * 3_600_000, onsetMaxMs: 72 * 3_600_000, sickMs: 18 * 3_600_000 };
/** [임시 2026-12-06] Sea turtles: each night hour spent on the beach (TIDE.seaTiles from the sea), one may come up and leave `n` eggs a few steps away. */
export const TURTLE = { chance: .06, n: 4 };
export const RADIO = { callMs: 600_000, waitMs: 72 * 3_600_000, viewpointTiles: 2 };
/** [임시] Food poisoning (GDD G05 delayed symptom): onset 2-6 game h after eating, 12 h of illness per fruit. */
export const POISON = { onsetMinMs: 2 * 3_600_000, onsetMaxMs: 6 * 3_600_000, sickMs: 12 * 3_600_000 };
/**
 * [임시] Untreated water (GDD G05, P2-M4): each drink from a source or a raw bottle rolls 15%, outdoor survival -25% per
 * level; onset 6-24 game h later, 12 h of illness (the food-poisoning illness). Boiling at a lit fire makes it safe.
 */
/** muddy: [임시] while the fords are swollen (a storm and 3 h after), untreated water is muddy: the risk is this many times higher. */
export const WATER_RISK = { muddy: 2, chance: .15, perSurvival: .25, onsetMinMs: 6 * 3_600_000, onsetMaxMs: 24 * 3_600_000, sickMs: 12 * 3_600_000, fillMs: 60_000, boilMs: 900_000 };
/** [임시] Spoiled food (P2-M4): half the energy, 50% chance of the food-poisoning illness. Drying one fruit at a lit fire: 2 game h (cooking skill shortens it). */
export const SPOIL = { energy: .5, sickChance: .5, dryMs: 7_200_000 };
/** [임시] Cooking raw meat at a lit fire (the drying action); eating it raw counts as spoiled food (half energy, sickness roll). */
export const COOK_MS = 1_800_000;
/** [임시] Macaque troops (P3 animals 2nd): once per game hour, each food pile on the ground away from a cache may lose one unit. */
export const MONKEY = { chance: .15 };
/** [임시] Snakes in fruit bushes and undergrowth: a bite when gathering there (double at night, gloves halve it): a hand cut and venom sickness. */
/**
 * [임시] Another survivor (P3, minimal state model): an injured expedition mate lies at a spot fixed by the world seed.
 * Tended with a bandage or a first aid kit, they share what they know of the land (map) and their supplies; unfound
 * for `lastsMs` they die, and their belongings can be taken once.
 */
/** shareG: [임시] the walking mate takes some weight off you (comfort load only: nothing is moved out of your bag). */
/** crowTiles: [임시] crows over the dead mate are seen this far in daylight. */
export const MATE = { crowTiles: 30, shareG: 3000, shareTiles: 3, followTiles: 1.6, followSpeed: 1.05, followLeapTiles: 10, minTiles: 100, maxTiles: 180, hearTiles: 20, lastsMs: 96 * 3_600_000, aidMs: 1_200_000, revealCells: 12, gift: [{ item: 'matches', n: 4 }, { item: 'fruit_red_dried', n: 2 }] as readonly { item: ItemId; n: number }[], belongings: [{ item: 'bottle', n: 1 }, { item: 'bandage', n: 1 }, { item: 'matches', n: 3 }] as readonly { item: ItemId; n: number }[] };
export const SNAKE = { chance: .02, night: 2, gloves: .5, sickMs: 6 * 3_600_000 };
/** [임시] Fords swell in a storm and stay too deep to wade into until this long after it. */
export const FLOOD = { afterMs: 3 * 3_600_000 };
/**
 * [임시] Storm wash-up (GDD G08 chain: flood → things carried → later find). When a storm ends, the swollen water leaves a
 * few things on a ford or beach tile within `tiles` of the explorer (one roll per storm, run RNG). Fords stay swollen for
 * FLOOD.afterMs, so a find on a ford waits until the water drops.
 */
export const DRIFT = { tiles: 12, chance: .6, loot: [{ item: 'branch', chance: .9, n: 3 }, { item: 'bottle', chance: .3 }, { item: 'rope', chance: .1 }, { item: 'cordage', chance: .25 }] as readonly { item: ItemId; chance: number; n?: number }[] };
/**
 * [임시] Boars (P3 animals 1st). Homes are fixed per chunk by the world seed; a boar exists in the run only while the player
 * is within `activeChunks` chunks of its home (farther ones are not tracked: the aggregate is "somewhere in its range").
 * Speeds in px per real second (walking is 82); timers in game ms. A killed boar's home stays empty for `cullMs`.
 */
/**
 * [임시] Difficulty presets (P5, chosen at run start, fixed for the run). drain scales water and food use; startWaterH is
 * the water reserve at the start; startBruise: a bruised leg at the start (G11 초기 부상; AIR keeps its crash injury instead); threat scales leeches, snakes, trips and night raids. Rescue timing is the same.
 */
export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTY: Record<Difficulty, { label: string; note: string; drain: number; startWaterH: number; threat: number; startBruise?: boolean }> = {
  easy: { label: '입문', note: '물·식량이 천천히 줄고 위험한 일이 절반으로 일어난다. 처음 해 보는 사람에게.', drain: .75, startWaterH: 36, threat: .5 },
  normal: { label: '현실', note: '기본 난이도.', drain: 1, startWaterH: 24, threat: 1 },
  hard: { label: '극한', note: '물·식량이 빨리 줄고 거의 목마른 채, 다리에 멍이 든 채 시작한다. 위험한 일도 1.5배. 남은 시간은 어림으로만 안다.', drain: 1.25, startWaterH: 16, threat: 1.5, startBruise: true }
};
/** [임시] Morning fog: 05–09 h after rain or a storm in the night before; nothing in the sky above, but things are told apart only this close (fraction of the normal reach), and smoke is not seen. */
export const FOG = { from: 5, to: 9, lookbackMs: 9 * 3_600_000, reach: .6 };
/** [임시] In a storm, under the forest canopy and not under a shelter roof: each game hour a falling branch may hit (a bruise). */
/** [임시 2026-12-06] In a storm on high ground (a ridge, or beside a viewpoint rock): each game hour lightning may strike close (knocked down: a bruise, work stopped). */
export const LIGHTNING = { chance: .1, parts: ['torso', 'legL', 'legR'] as const };
export const BRANCH_FALL = { chance: .15, parts: ['head', 'armL', 'armR', 'torso'] as const };
/** [임시] At night boars notice and charge from further away (owner asked for more urgency, 2026-12-06). */
export const BOAR_NIGHT = 1.6;
/** [임시] Sleeping at night with no lit fire close by: each game hour a boar may root through the camp (wakes you, takes one food from the bag). */
export const NIGHT_RAID = { chance: .12 };
export const BOAR = { signTiles: 10, chance: .08, rangeTiles: 6, alertTiles: 4, chargeTiles: 2.5, calmTiles: 7, wanderSpeed: 28, chargeSpeed: 125, fleeSpeed: 95, alertMs: 216_000, chargeMs: 180_000, fleeMs: 600_000, activeChunks: 2, cullMs: 7 * 24 * 3_600_000, huntMs: 60_000, huntBase: .3, huntPerSurvival: .1, huntPerHunt: .1, trackSigns: 1.5, huntTiles: 2, meat: 2, bruise: .7 };
/** [임시] Leeches: walking through mud or a ford, each game minute; boots halve it. A small bleeding bite on a leg. */
export const LEECH = { chance: .03, boots: .5, healMs: 24 * 3_600_000, bleedMs: 1_800_000 };
/** [임시] Gear time multipliers: carrying rope makes building facilities 25% faster; a forage kit makes gathering 25% faster. */
export const GEAR = { cord: .75, forage: .75 };
/** [임시] Worn gear: gloves cut the chance of a knapping cut to 30%; boots cut the chance of tripping to 60%. */
export const WEAR = { gloveCut: .3, bootTrip: .6 };
/** [임시] Bandaging cuts: 10 game min, medical skill shortens it; healing cut by the same share as first aid (TREAT). */
export const BANDAGE = { durationMs: 600_000 };
/** [임시] First aid: 20 game min; cuts the remaining illness by 25% + 10% per medical level (expert 55%), never cures. */
export const TREAT = { durationMs: 1_200_000, base: .25, perLevel: .1 };
/**
 * [임시] Tripping (GDD G05 basic injury): rolled once per game minute of walking on rough ground (mud, ridge, ford);
 * 0.1% by day, 0.5% in the dark (night away from a lit fire); outdoor survival cuts it 20% per level. Each fall hurts a foot, leg or hand (simulation trip, injury.ts).
 */
export const TRIP = { day: .001, dark: .005, perSurvival: .2, terrains: ['mud', 'ridge', 'ford'] as readonly string[], nightFrom: 19, nightTo: 6 };
/** [임시] Each skill level shortens the matching work by 10% (expert -30%). */
export const SKILL_TIME_STEP = .1;
/**
 * [임시] Perception (GDD G07, P2-M6): reach in world px within which the character can tell and use things. In the
 * dark (night away from a lit fire) it shrinks to `darkReach`, ±`perDark` px per perception point from 5. Smoke from
 * the attacked camp is noticed within `smokeTiles`, ±`perSmoke` tiles per perception point.
 */
/** [임시] Flashlight: on by itself in the dark while awake and carried; 8 game h of battery, not rechargeable. One per run (camp loot). */
export const FLASHLIGHT = { batteryMs: 8 * 3_600_000 };
/** [임시 2026-12-06] A torch (branch and fibre) lights the dark like the flashlight while awake and dry; each burns `burnMs`. The flashlight is used first. */
export const TORCH = { burnMs: 3_600_000 };
export const PERCEPTION = { reach: 52, darkReach: 30, perDark: 3, smokeTiles: 20, perSmoke: 2,
  /** [임시] Small things are seen only ahead (cone, degrees) and in light; within `near` px they are felt anyway. */
  coneDeg: 120, near: 20, nightSee: 64, torchSee: 224 };
/** Things small enough to vanish when not looked at (trees, bushes, places and facilities stay visible). */
export const SMALL_THINGS: readonly string[] = ['branch', 'stone', 'fruit_red', 'fruit_yellow', 'pile'];
/** Object particle by final consonant (을/를) for Hangul labels. */
export function obj(word: string) {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (c >= 0 && c < 11172 && c % 28 ? '을' : '를');
}
/** Build-time style checks (run by unit tests and at startup): ids, references, positive quantities. */
export function validateContent(): string[] {
  const errors: string[] = [];
  for (const [key, d] of Object.entries(ITEMS)) {
    if (d.id !== key) errors.push(`item ${key}: id 불일치`);
    if (!d.label) errors.push(`item ${key}: 이름 없음`);
    if (!(d.massG > 0 && Number.isFinite(d.massG))) errors.push(`item ${key}: 질량은 양수`);
    if (!(d.volumeMl > 0 && Number.isFinite(d.volumeMl))) errors.push(`item ${key}: 부피는 양수`);
    if (d.spoilMs !== undefined && !(Number.isInteger(d.spoilMs) && d.spoilMs > 0)) errors.push(`item ${key}: 상하는 시간은 양의 정수`);
    if (d.breakChance !== undefined && !(d.breakChance > 0 && d.breakChance < 1)) errors.push(`item ${key}: 부서질 확률은 0과 1 사이`);
    if (d.pack && d.wear !== 'back') errors.push(`item ${key}: 배낭은 등에 착용`);
    if (d.dried && (ITEMS[d.dried]?.from !== d.id || !d.spoilMs || (ITEMS[d.dried].spoilMs ?? Infinity) <= d.spoilMs)) errors.push(`item ${key}: 말린 형태 정의 불일치`);
    if (d.food && ![d.food.energyMs, d.food.waterMs, d.food.durationMs].every(n => Number.isInteger(n) && n >= 0) || d.food?.durationMs === 0) errors.push(`item ${key}: 음식 값은 0 이상의 정수`);
  }
  for (const [key, d] of Object.entries(ENTITIES)) {
    if (!d.label || !d.inspect) errors.push(`entity ${key}: 문구 없음`);
    if (d.collect && !(d.collect.item in ITEMS)) errors.push(`entity ${key}: 없는 아이템 ${d.collect.item}`);
    if (d.collect?.tool && !(TAG_LABEL[d.collect.tool] && Object.values(ITEMS).some(i => i.tags.includes(d.collect!.tool!)))) errors.push(`entity ${key}: 없는 도구 역할 ${d.collect.tool}`);
    if (d.collect && !(Number.isInteger(d.collect.durationMs) && d.collect.durationMs > 0)) errors.push(`entity ${key}: 작업 시간은 양의 정수`);
    if (d.drink && !(Number.isInteger(d.drink.durationMs) && d.drink.durationMs > 0 && Number.isInteger(d.drink.waterMs) && d.drink.waterMs > 0)) errors.push(`entity ${key}: 마시기 값은 양의 정수`);
  }
  for (const [key, r] of Object.entries(RECIPES)) {
    if (r.id !== key) errors.push(`recipe ${key}: id 불일치`);
    if (!(Number.isInteger(r.durationMs) && r.durationMs > 0)) errors.push(`recipe ${key}: 작업 시간은 양의 정수`);
    for (const t of [...r.inputs.map(i => i.tag), ...r.tools]) if (!Object.values(ITEMS).some(i => i.tags.includes(t)) || !TAG_LABEL[t]) errors.push(`recipe ${key}: 쓸 수 있는 아이템이 없는 역할 ${t}`);
    if (r.inputs.some(i => !(Number.isInteger(i.n) && i.n > 0))) errors.push(`recipe ${key}: 수량은 양의 정수`);
    if ('item' in r.make && !(r.make.item in ITEMS)) errors.push(`recipe ${key}: 없는 결과 ${r.make.item}`);
  }
  return errors;
}
const problems = validateContent();
if (problems.length) throw Error('콘텐츠 정의 오류: ' + problems.join(', '));
