# PROJECT WILDERNESS — Technical Design Document
v0.1 | 설계 제안, 구현 전 | 2026-12-05

## T01. 선택과 기술 검증
GDD가 게임 규칙의 기준. 본 문서는 구현 제안이며 실제 프로젝트/의존성은 설치하지 않았다. 대안: 순수 Canvas(JS, 적은 의존성이나 입력/타일/카메라 직접 구현), Phaser(TypeScript, 2D 기능 재사용), Godot(네이티브 확장에 유리하나 브라우저 배포 검증 부담). Phaser + TypeScript + Vite + PWA, IndexedDB, Vitest + Playwright를 우선 후보로 한다. Phaser 메이저 버전은 최신이라는 이유만으로 채택하지 않고 P0 실험 후 고정. WebGL 기본, Canvas 대체는 기능/성능 검증 후 지원 여부 결정. React 등 UI 프레임워크는 필요성 검증 전 도입하지 않는다. npm lockfile 고정, 의존성/라이선스 기록, 동일 origin HTTPS 배포.

## T02. 모듈 경계 및 의존성
아래는 신규 저장소의 제안 구조이며 실제 파일이 존재한다는 의미가 아니다.
```
src/
  core/          # clock, rng, state, action dispatcher, event queue
  simulation/    # physiology, health, world, weather, ecology, rescue
  content/       # versioned definitions + validation
  world/         # macro generator, chunk details, traversal graph
  presentation/  # Phaser scenes, rendering, input adapter, view models
  ui/            # DOM menus/HUD, accessibility, overlays
  storage/       # IndexedDB adapter, migration, recovery
  app/           # lifecycle, composition root, offline/update
 tests/          # unit, integration, generator, e2e, benchmarks
```
core와 simulation은 Phaser/DOM/IndexedDB에 직접 의존하지 않는다. 렌더러는 스냅샷과 게임 이벤트를 읽고 입력을 명령으로 변환. 임시 카메라/패널 상태는 진실의 원천이 아님. 게임 규칙은 하나의 권위 있는 상태에서 처리. 직접 상태 조작 금지. 단일 실행 루프에서 결정 순서 고정. 초기에 범용 ECS, 네트워크 서버, 무한 월드, 프레임워크 다중화 금지. 워커는 측정된 병목이 있을 때 생성/헤드리스 검증에 도입.

## T03. 시간·이동·행동 계약
- gameTick: 게임 시간의 정수 단위, 단조 증가. **[P0 S3 결정] 게임 밀리초 정수(`elapsedMs`)**: 고정 스텝(30Hz)당 86,400,000/(D×60×30) ms로 후보 배율 5/10/20/30/60분 모두 정수(9600/4800/2400/1600/800). 세계 시각은 `config.startMinuteOfDay + elapsedMs`에서 파생, 실제 플레이 시간은 진행 스텝 수(`activeTicks`, 메뉴·정지 제외)로 기록. UI 날짜는 경과 시간에서 파생. 실제 시스템 시계 변경은 게임 시간에 영향 없음. 렌더 delta와 simulation delta 분리. 고정 스텝 또는 정수 누산기로 프레임 드롭에 따른 상태 차이를 제한. 프레임 중 긴 정지는 pause 취급 또는 제한된 catch-up으로 명시.
- D = 하루 실제 분(5,10,20,30,60), 배율 = 1440/D 게임 분/실제 분. 이동은 실제 화면에서 조작 가능한 속도를 유지해야 하지만 게임 시간당 이동량도 일관되어야 한다. 두 요구를 동시에 유지하려면 공간/경로 길이 조정 또는 이동 중 시간 배율 보정이 필요하다. 동일 지도에서 이동 속도 고정+전체 시간 배율만 변경하면 공정하지 않다.
- 비교 실험: A) 동일 물리 거리·게임 시간당 속도 고정(빠른 모드 입력 난도), B) 화면 속도 고정+모드별 공간 축척(동일 시드 물리 거리 비교 문제), C) 동일 세계·조작 속도 유지+이동 시간 진행률 분리(표시되는 하루가 명목과 달라짐). **P0에서 A/B/C의 실측 비교 전 최종 선택 보류.** 일단 20분 기준 구현, 타 배율은 실험 플래그로 검증 후 공개. 시간별 기록 분리, 시드가 같아도 동일 행동 로그가 아니면 결과 동일 보장 없음.
- Action: id, actor, target, requirements, durationGameTicks, costSchedule, riskRules, interruptRules, effect. 명령 수락 시 조건 확인; 진행 중 자원·위험 변화 재평가. 재료 예약과 소비 시점 구분, 성공/실패/취소 각각 상태 확정. 타겟 사라짐/입력 취소 처리. 재진입으로 중복 소비/획득 금지. UI 메뉴는 pause, 실제 작업은 별도 running state.
- 시간 압축도 동일 이벤트 큐와 생리/환경 계산을 통과. 위험 발생 즉시 중지하고 다음 입력을 기다림. 큰 시간 이동은 다음 사건/임계점으로 나누고 프레임 단위 일괄 반복을 피함. pause/app hidden/종료 상태에서는 시간 전진 금지.

## T04. 데이터 계약 (초안)
| 모델 | 필수 개념 필드 |
|---|---|
| RunConfig | runId, seed, generatorVersion, rulesVersion, contentVersion, scenarioId, difficulty, timeMode, customSettings |
| RunState | gameTick, lifecycle, player, worldDeltas, regionStates, pendingEvents, rngStreams, rescue, revision |
| Character | professionId, attributes, skills, traits, knownFacts, position, physiology, injuries, mental, equipment |
| ItemDef / ItemInstance | defId, tags, unitMass, volume, permittedRoles / instanceId, quantity, durability, freshness, contamination, containerId, customState |
| RecipeDef | requirements/role predicates, tools, knowledge, duration, outputs, quality rules |
| Entity / Chunk | stableId, position, typeId, state / coord, baseSeed, overrides, removedIds, lastSimTick |
| EncounterDef / Instance | eligible region/time/weather/action/state, weight, cooldown, effects / stableId, chosen outcomes, status, dueTick |
| RescueState | phase, requestTick?, openTick?, closeTick?, siteId?, messageState, outcome? |
| Profile | profileVersion, run summaries, discoveries, unlocks, achievements, settings |
- 콘텐츠 정의는 버전 있는 데이터로 관리, 개별 아이템마다 새 로직을 만들지 않는다. 허용된 typed effect/condition 목록을 사용하고 문자열 eval 금지. 참조 ID 유효성, 범위, 중복 ID, 필수 필드, 양수 무게/시간 등 빌드 시 검증. unknown 정보는 실제 상태와 UI 인지 상태 분리. 신규 콘텐츠의 신규 메커니즘이 필요하면 공통 코드 확장 근거 기록.
- 좌표/질량/부피/시간 단위 일관성, NaN/Infinity/음수 방지. 아이템 인스턴스는 한 소유자만 가짐; 컨테이너 순환 금지. 아이템 이동/제작/폐기/드롭의 양 보존. 상태 클램프는 오류 은폐에 사용하지 말고 입력 검증과 테스트로 원인 확인.

## T05. 시드와 절차 월드
- 거시 세계: 유한 경계, 고도/수계/생태 구역, 통행 그래프, 주요 장소, 잠재 구조·시작 후보. 이후 청크의 세부 오브젝트. 각 청크는 seed+generatorVersion+coordinate+domain 기반으로 독립 생성. 경계 이음새 공유. 물, 암벽 등 통행 불가 지형 검사. 유효 시작 및 구조 후보가 없으면 제한된 재생성 후 명시적 생성 실패; 임의의 불가능한 월드로 진입하지 않음.
- RNG는 영역별 독립 스트림(world, encounters, physiology, AI, loot 등) 또는 안정 키 기반 난수. 렌더·시각 효과 난수는 분리. 생성/순회 순서나 FPS가 초기 월드/판정에 영향 주지 않도록 정렬 및 결정 순서 규정. 임계값 판정은 해당 상태의 확률 및 결과를 이벤트 생성/확정 시 저장. 타겟을 다시 열어도 재추첨하지 않는다.
- 플레이어 주변만 활성화. 인접 청크 프리로드, 먼 지역 예약/집계 처리. 거시 그래프와 세부 충돌을 검증. 청크 이탈·재진입 시 제거된 물자, 시설, 드롭, 동물 상태가 원복/복제되지 않도록 delta 적용. 시뮬레이션 활성화와 렌더 가시성 별도.
- 공정성: 구조 지점 후보는 구조 가능한 가상 지형, 정상적인 경로 및 기준 캐릭터의 도달 가능 시간 조건. 현재 상태에 맞춘 보상/난이도 자동 보정 금지. 초기 생성 검증은 승리 보장과 다름. 이동 단절은 의도된 사건인지 오류인지 기록. 특수모드 통신 지역은 가상 게임 룰만 사용하며 최소 1개 접근 가능 후보 검증. 무전기 손실 정책은 P4에서 확정.

## T06. 구조 상태기계
일반: WAITING(request=0, open=168h) → WINDOW(open..close=open+72h) → terminal.
특수: UNSENT → WAITING(request=t, open=t+72h) → WINDOW → terminal(창 길이 72h 잠정).
요청 성공 시점은 한 번만 저장. 신호 불가/배터리 부족 등 게임 조건 실패 시 UNSENT 유지. 구조 창 시작 이벤트는 중복 실행 금지. 선택된 siteId와 메시지 저장. 구조 지점은 통보와 동시에 확정(후보는 거시 생성 시 계산). [제안] 구조 확인 명령 완료 시각이 closeTick 미만이면 생환, 정확히 closeTick에는 철수 우선. 같은 tick 사망/성공 경합은 사망 우선. 종료 이후 명령/시간/이벤트 처리 금지. 시간 건너뛰기로 창 시작/종료 누락 금지. 세부 구조 확인 행동은 P1에서 테스트용 최소 규칙, P4에서 확정.

## T07. 상태 계산 및 AI
- 공통 risk evaluator: hazard(노출/독성 등), susceptibility(상태/특성), dose, mitigation, context → 유효 범위의 결과/분포. 확정 피해와 확률 피해 별도. 숨겨진 실제 상태 vs 캐릭터가 아는 설명. 지연 이벤트를 저장 큐에 등록. 실제 의학/독성 수치는 아님. [제안] P1의 임시 공식은 설정 데이터와 테스트로 분리.
- 근거리 AI 단순 상태기계(평상시/경계/도주/공격/휴식), 감지와 이동 분리. 지역 외 개체는 요약 상태와 다음 사건 예약만 관리. 근거리 진입 시 요약 상태를 현재 tick에 맞춰 복원. 사건을 멀리서 발생시키더라도 플레이어 주변 재추첨 금지. NPC 상세 생활 모델 P3 이후.
- 렌더링 목표 60fps/절전 30fps, 실제 AI 판단 5~10Hz 후보, 근접 검색 5Hz 또는 위치 변화 시, 생리/기상은 게임시간 이벤트 주기. 초기값이며 P0 실측 이후 변경. 충돌 broadphase/공간 해시, 카메라 컬링, 아틀라스 배치, bounded pool. 청크 생성은 프레임 예산 안에서 분할. 먼 세계 개체 수에 비례하는 매 프레임 순회 금지.

## T08. 저장, 복구, 영구 사망
- IndexedDB stores 제안: runs(snapshot/meta), runChunks, profile, terminalLedger, migrations. 시드/버전과 변경 상태, 난수, 이벤트 큐, 진행 중 행동, 구조 상태, 발견 상태 저장. 한 시점의 일관된 revision으로 묶어 트랜잭션 commit. 저장 후 complete 확인해야 저장 완료 표시. 다중 탭 단일 쓰기 소유권 또는 revision 검증으로 경쟁 차단.
- 저장은 행동 완료/확정 사건/구조 단계/종료 및 주기적 checkpoint에서. [제안] 이동 중 5~10초 간격 목표; 실제 테스트 후 조절. visibilitychange에서 입력 제거, clock 정지, 즉시 저장 시도. 모바일 강제 종료 시 마지막 저장 보장 불가. 실패 경고 및 재시도. 마지막 정상 snapshot 보존. 진행 중 행동은 명시적 resume/cancel 규칙과 자원 소비 기록을 복구.
- 사망/생환/실패/포기는 terminalLedger와 보고서, 프로필 업데이트를 원자적으로 확정. 종료된 runId는 오래된 checkpoint로 정상 UI 재개 금지. 종료 commit 실패 시 읽기 전용 오류 상태에서 재시도하고 성공을 거짓 표시하지 않는다. 오류 복구는 마지막 유효 revision으로, 임의 저장 시점 선택 기능 없음. 완전 로컬 환경은 파일 조작/백업 악용을 막을 수 없다. 백업 가져오기 시 종료 기록과 충돌하면 재개 거절(기존 데이터가 있는 경우); 가져온 기록은 비교 시 별도 표기 제안.
- schemaVersion/contentVersion/generatorVersion별 호환 정책. 진행 중 회차의 규칙 버전 유지 또는 테스트된 마이그레이션, 실패 시 원본 보존/명시적 안내. 세이브 삭제와 앱 캐시 갱신 분리. quota 초과, private mode, storage eviction, 사용자 삭제 대응. 백업 export/import 제공하되 개인정보/실제 위치 포함 금지. 저장 데이터 외부 전송 기본 없음.

## T09. PWA·라이프사이클
HTTPS + manifest + versioned service worker precache. 최초 온라인 로딩 후 필수 리소스 캐시 완료 및 오프라인 준비 여부를 실제 확인. CDN 런타임 의존 금지. 앱 재실행/비행기 모드 지원. SW 업데이트는 안전한 메뉴/저장 완료 후 적용, 활성 회차와 리소스 버전 불일치 방지. 화면 숨김/블러/회전/터치 cancel 시 입력 초기화, pause. 복귀 시 벽시계 경과분 적용 금지. 가로 방향 lock은 지원 시 선택적으로 요청, 미지원 시 회전 안내 및 안전한 viewport. OS 종료는 항상 감지할 수 없음. 홈 화면 설치와 브라우저 각각 실제 검증.

## T10. 기술 출처 및 확인 범위
2026-12-05 공개 문서 조회. Phaser의 버전별 API는 P0에 선택한 버전으로 재확인 필요.
- Phaser Scale Manager: https://docs.phaser.io/phaser/concepts/scale-manager
- Phaser Input: https://docs.phaser.io/phaser/concepts/input
- Phaser 타일 컬링 관련 API: https://docs.phaser.io/api-documentation/namespace/tilemaps-components
- MDN IndexedDB: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB
- MDN 저장 공간/삭제 정책: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- MDN Service Worker: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
- Chrome Page Lifecycle: https://developer.chrome.com/docs/web-platform/page-lifecycle-api
이 문서들은 API와 제약을 확인하는 근거이며 게임 성능이나 실제 구현을 검증했다는 의미가 아니다.
