// [임시 2026-12-06] Profession voice (P4 "직업별 대사"): one short line each at the start, at nightfall and before a storm,
// in the character's own words. Flavour only: the rules and the plain warnings stay the same for everyone.
import type { ProfessionId } from './professions.js';

export type VoiceMoment = 'start' | 'night' | 'storm';
export const VOICE: Record<ProfessionId, Record<VoiceMoment, string>> = {
  guide: { start: '물은 낮은 곳으로 흐른다. 물길부터 찾자.', night: '밤길은 발밑부터 본다. 불 없이 멀리 가지 말자.', storm: '폭우엔 물가에서 떨어져야 해. 여울이 금방 불어난다.' },
  botanist: { start: '식물을 보면 물과 먹을 것이 어디 있는지 보인다.', night: '밤꽃 냄새… 감상은 나중에. 불부터 피우자.', storm: '잎이 뒤집힌다. 비가 세게 오겠다.' },
  zoologist: { start: '새소리가 몰리는 쪽에 물이 있다. 짐승 흔적을 잘 보자.', night: '밤엔 멧돼지가 예민하다. 불 곁에서 쉬자.', storm: '새들이 한꺼번에 날아갔다. 큰비가 온다.' },
  medic: { start: '내 몸부터 살피자. 상처는 작을 때 소독해야 한다.', night: '어두우면 다치기 쉽다. 응급 도구를 손 닿는 곳에.', storm: '젖은 채로 밤을 보내면 저체온이 온다. 마른 곳을 찾자.' },
  carpenter: { start: '쓸 만한 나무부터 모으자. 쉼터 하나면 밤이 달라진다.', night: '지붕 없는 밤은 길다. 쉼터를 지어야겠다.', storm: '지붕이 버텨 줄까. 이음새를 한 번 더 묶자.' },
  cook: { start: '먹을 건 익히고 물은 끓인다. 그것만 지켜도 반은 산다.', night: '불 곁에서 남은 걸 데우자. 불이 짐승도 막아 준다.', storm: '불씨가 꺼지기 전에 장작을 덮어 두자.' },
  fisher: { start: '물가로 가면 먹을 것도 마실 것도 있다.', night: '밤바다는 조용하지만 정글은 아니다.', storm: '이런 하늘엔 배를 못 띄운다. 높은 데로 피하자.' },
  hunter: { start: '발자국과 파헤친 흙을 보자. 이 섬에도 짐승이 있다.', night: '밤엔 사냥감과 사냥꾼이 바뀐다. 불을 피우고 기다리자.', storm: '비가 흔적을 지운다. 오늘 사냥은 접자.' },
  athlete: { start: '숨부터 고르자. 체력은 아껴 써야 오래 간다.', night: '다리가 무겁다. 무리하지 말고 쉬자.', storm: '젖으면 체온이 금방 떨어진다. 몸을 말려야 해.' },
  unemployed: { start: '이런 데서 살아남게 될 줄이야… 일단 물부터.', night: '어둡다. 불이라도 있으면 좋겠다.', storm: '하늘이 왜 이래… 비 피할 데를 찾자.' },
  soldier: { start: '상황 파악. 고지대 확보 후 교신. 훈련대로 한다.', night: '야간이다. 불빛과 소음을 관리하고 경계를 유지한다.', storm: '기상 악화. 이동 중지, 비 피할 곳 확보.' },
};
