// Professions as typed data (GDD G04, spec 2026-12-05: 11 professions). Effects come from shared rules keyed by
// skill/knowledge (simulation.ts), never from per-profession code. [임시] Every number here is a proposal for testing.
import { ITEMS, type ItemId } from './content.js';

export type SkillId = 'survival' | 'navigation' | 'medical' | 'forage' | 'hunt' | 'cooking' | 'crafting' | 'building' | 'electronics' | 'mechanics' | 'swimming';
export const SKILL_LABEL: Record<SkillId, string> = {
  survival: '야외 생존', navigation: '항법', medical: '의료', forage: '채집', hunt: '사냥/낚시', cooking: '조리',
  crafting: '제작', building: '건축', electronics: '전자기기', mechanics: '기계', swimming: '수영'
};
/** Skill levels 0..3. Free points (P2) may raise a skill to 2 at most; level 3 comes only from a profession. */
export const SKILL_MAX = 3, FREE_SKILL_CAP = 2;
export const LEVEL_LABEL = ['', '기초', '숙련', '전문'] as const;
/** Expert knowledge: profession-only (never bought with free points), so no profession is a superset of another. */
export type KnowledgeId = 'terrain' | 'botany' | 'zoology' | 'diagnosis' | 'carpentry' | 'cookery' | 'aquatic' | 'tracking' | 'radio';
export const KNOWLEDGE_LABEL: Record<KnowledgeId, string> = {
  terrain: '지형 판독', botany: '식물 식별', zoology: '동물 흔적·위험 징후', diagnosis: '증상 진단', carpentry: '목공',
  cookery: '조리·보존', aquatic: '수생생물 식별', tracking: '추적', radio: '무전 사용'
};
export type AttributeId = 'STR' | 'END' | 'AGI' | 'DEX' | 'PER' | 'CON' | 'WIL';
/** EXP: expedition camp attacked; AIR: light aircraft crash; MIL: separated from the unit (special mode). GDD G02. */
export type ScenarioId = 'EXP' | 'AIR' | 'MIL';
/** Scenarios this build actually runs (AIR/MIL: ROADMAP P4). */
export const IMPLEMENTED_SCENARIOS: readonly ScenarioId[] = ['EXP'];
/**
 * Starting-gear candidate. `item` only when the item exists in this build; label-only candidates are design notes
 * and are never shown or given. `chance` already includes loss in the scenario's opening (fleeing, crash).
 */
export type GearCandidate = { label: string; chance: number; item?: ItemId; n?: number; required?: true };
export type ProfessionId = 'guide' | 'botanist' | 'zoologist' | 'medic' | 'carpenter' | 'cook' | 'fisher' | 'hunter' | 'athlete' | 'unemployed' | 'soldier';
export type ProfessionDef = {
  id: ProfessionId; label: string; summary: string; scenario: ScenarioId;
  skills: Partial<Record<SkillId, number>>; knowledge: readonly KnowledgeId[]; freeSkillPoints: number;
  attributeBonus: Partial<Record<AttributeId, number>>; gear: readonly GearCandidate[];
  /** Selectable now: its scenario runs and its strengths have real effects (decision 2026-12-05: others hidden). */
  playable: boolean;
  /** Entered from the separate special mode only, not the normal list (decision 2026-12-05). */
  specialMode?: true
};
export const PROFESSIONS: Record<ProfessionId, ProfessionDef> = {
  guide: {
    id: 'guide', label: '탐사 가이드', summary: '야외 활동과 길 찾기에 익숙하다. 구조 지점의 방향과 거리를 가늠한다.', scenario: 'EXP',
    skills: { survival: 3, navigation: 3, swimming: 1 }, knowledge: ['terrain'], freeSkillPoints: 1, attributeBonus: {}, playable: true,
    gear: [{ label: '나침반', item: 'compass', chance: .7 }, { label: '나이프', item: 'knife', chance: .6 }, { label: '로프', chance: .5 }]
  },
  botanist: {
    id: 'botanist', label: '식물학자', summary: '식물을 알아보고 채집이 빠르다. 다만 모든 식물을 확신하지는 못한다.', scenario: 'EXP',
    skills: { forage: 3, cooking: 1, medical: 1 }, knowledge: ['botany'], freeSkillPoints: 2, attributeBonus: {}, playable: true,
    gear: [{ label: '식물 도감', item: 'field_guide', chance: .6 }, { label: '채집 도구', chance: .6 }]
  },
  zoologist: {
    id: 'zoologist', label: '동물학자', summary: '동물의 종류와 흔적, 위험 징후를 읽는다.', scenario: 'EXP',
    skills: { survival: 2, hunt: 1 }, knowledge: ['zoology'], freeSkillPoints: 2, attributeBonus: {}, playable: false,
    gear: [{ label: '쌍안경', chance: .6 }, { label: '관찰 기록장', chance: .7 }]
  },
  medic: {
    id: 'medic', label: '탐사대 의료진', summary: '증상의 원인과 경과를 알아보고 응급처치를 잘한다.', scenario: 'EXP',
    skills: { medical: 3, survival: 1 }, knowledge: ['diagnosis'], freeSkillPoints: 2, attributeBonus: {}, playable: true,
    gear: [{ label: '응급처치 키트', item: 'first_aid_kit', chance: .7 }, { label: '의료용품', chance: .5 }]
  },
  carpenter: {
    id: 'carpenter', label: '목수', summary: '도구와 구조물을 잘 만든다.', scenario: 'AIR',
    skills: { crafting: 3, building: 3, mechanics: 1 }, knowledge: ['carpentry'], freeSkillPoints: 1, attributeBonus: {}, playable: false,
    gear: [{ label: '소형 공구', chance: .3 }]
  },
  cook: {
    id: 'cook', label: '요리사', summary: '식재료를 가공하고 보존한다.', scenario: 'AIR',
    skills: { cooking: 3, forage: 1 }, knowledge: ['cookery'], freeSkillPoints: 2, attributeBonus: {}, playable: false,
    gear: [{ label: '개인 식량', chance: .6 }, { label: '조리 도구', chance: .2 }]
  },
  fisher: {
    id: 'fisher', label: '어부', summary: '물에서 식량을 구하고 수생생물을 알아본다.', scenario: 'AIR',
    skills: { hunt: 2, swimming: 2 }, knowledge: ['aquatic'], freeSkillPoints: 2, attributeBonus: {}, playable: false,
    gear: [{ label: '낚싯줄', chance: .4 }, { label: '낚시 도구', chance: .25 }]
  },
  hunter: {
    id: 'hunter', label: '사냥꾼', summary: '동물을 추적하고 사냥한다.', scenario: 'AIR',
    skills: { hunt: 3, survival: 1, navigation: 1 }, knowledge: ['tracking'], freeSkillPoints: 1, attributeBonus: {}, playable: false,
    gear: [{ label: '나이프', item: 'knife', chance: .4 }, { label: '소형 쌍안경', chance: .3 }]
  },
  athlete: {
    id: 'athlete', label: '운동선수', summary: '체력이 좋아 오래 움직인다.', scenario: 'AIR',
    skills: { swimming: 2, survival: 1 }, knowledge: [], freeSkillPoints: 2, attributeBonus: { END: 1, STR: 1 }, playable: false,
    gear: [{ label: '스포츠 물병', chance: .7 }]
  },
  unemployed: {
    id: 'unemployed', label: '무직', summary: '전문 분야 대신 원하는 대로 능력을 나눈다.', scenario: 'AIR',
    skills: {}, knowledge: [], freeSkillPoints: 7, attributeBonus: {}, playable: false,
    gear: [{ label: '무작위 개인 소지품', chance: 1 }]
  },
  soldier: {
    id: 'soldier', label: '군인', summary: '야외 활동, 항법, 응급처치를 고루 익혔다. 무전으로 구조를 요청해야 한다.', scenario: 'MIL',
    skills: { survival: 2, navigation: 2, medical: 1, electronics: 1 }, knowledge: ['terrain', 'radio'], freeSkillPoints: 2, attributeBonus: {}, playable: false, specialMode: true,
    // The radio is never lost or broken at the start: a run must not begin unwinnable (spec §6).
    gear: [{ label: '무전기', chance: 1, required: true }, { label: '군용 배낭', chance: .8 }, { label: '수통', chance: .7 }, { label: '나침반', item: 'compass', chance: .6 }, { label: '응급처치 키트', item: 'first_aid_kit', chance: .6 }, { label: '손전등', chance: .5 }]
  }
};
/** Professions offered on the normal new-run screen. */
export const playableProfessions = () => Object.values(PROFESSIONS).filter(p => p.playable && !p.specialMode);

export function validateProfessions(): string[] {
  const errors: string[] = [];
  for (const [key, p] of Object.entries(PROFESSIONS)) {
    if (p.id !== key || !p.label || !p.summary) errors.push(`profession ${key}: id/이름/설명`);
    for (const [k, v] of Object.entries(p.skills)) if (!(k in SKILL_LABEL) || !(Number.isInteger(v) && v >= 1 && v <= SKILL_MAX)) errors.push(`profession ${key}: 숙련 ${k}=${v}`);
    if (p.knowledge.some(k => !(k in KNOWLEDGE_LABEL))) errors.push(`profession ${key}: 없는 지식`);
    if (!(Number.isInteger(p.freeSkillPoints) && p.freeSkillPoints >= 0)) errors.push(`profession ${key}: 자유 포인트`);
    for (const g of p.gear) {
      if (!(g.chance > 0 && g.chance <= 1) || (g.item && !(g.item in ITEMS)) || (g.n !== undefined && !(Number.isInteger(g.n) && g.n > 0))) errors.push(`profession ${key}: 장비 ${g.label}`);
      if (g.required && g.chance !== 1) errors.push(`profession ${key}: 필수 장비 ${g.label}는 확률 1`);
    }
    if (p.playable && !IMPLEMENTED_SCENARIOS.includes(p.scenario)) errors.push(`profession ${key}: 시나리오 ${p.scenario} 미구현`);
    if (p.playable && p.gear.some(g => g.required && !g.item)) errors.push(`profession ${key}: 필수 장비 미구현`);
  }
  return errors;
}
const problems = validateProfessions();
if (problems.length) throw Error('직업 정의 오류: ' + problems.join(', '));
