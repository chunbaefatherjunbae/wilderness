# P0 안정화 작업 기록 (v0.0.3~)

형식: ROADMAP "진행 기록 형식". 상태 표기 PASS/FAIL/BLOCKED/NOT RUN. 환경: macOS, Node 26.12.0, npm 11.20.0.

## S1. 기반 정비 — 2026-12-05
- 승인 범위: git 초기화, lockfile, 동작 변경 없는 소스 포맷팅.
- 변경: `.gitignore`, `package-lock.json`, `src/*.ts`·`tests/*.mjs` 포맷팅(TypeScript 내장 포매터), 개발 의존성 `@playwright/test` 1.65.2·`prettier` 3.10.2(고정).
- 검증: 포맷 전후 AST 구조 동일(변경 감지 자체도 확인), `npm test` 13/13 PASS, Playwright Chromium 159·WebKit 27.2 홈 화면 및 SW 등록 PASS.

## S2. 모듈 분리 · RunConfig · 저장 v2 — 2026-12-05
- 승인 범위: TDD T02 경계에 맞춘 모듈 분리(필요 범위), RunConfig 도입, 저장 스키마 v2와 v1 마이그레이션, 손상 저장 복구.
- 구조: `core/rng`, `world/world`, `simulation/simulation`, `storage/{schema,indexedDb,saveQueue}`, `presentation/render`, `app/main`. 코어/월드/시뮬레이션/스키마는 DOM·IndexedDB 비의존.
- RunConfig: `runId, seed, generatorVersion, rulesVersion, contentVersion, dayMinutes`. 시나리오/난이도는 미구현이므로 넣지 않음. `dayMinutes`는 검증된 20만 허용하며 시간 배율(×72)은 여기서 파생.
- 저장 v2: `{schemaVersion:2, current, previous}`. 
  - v1(`{current,previous}` + `version:1`)은 읽을 때 메모리에서 변환. runId는 시드에서 결정적으로 생성(`v1-…`).
  - 생성/규칙/콘텐츠 버전이 다른 회차는 이어하기 거절(마이그레이션 미구현).
  - 정상 v2가 아닌 기록(v1, 직전본 복구, 손상, 더 새로운 형식)은 첫 저장 트랜잭션에서 `archive:<시각>` 키로 원본 보관 후 교체. 삭제 없음.
  - 손상/비호환 저장이 있어도 새 탐사 가능(기존: 앱 전체 차단).
- 빌드: dist를 매 빌드 삭제 후 재생성, SW precache 목록 하위 폴더 포함.
- 검증:
  | 항목 | 결과 |
  |---|---|
  | `npm test` (빌드 포함) | 18/18 PASS (기존 13 + 스키마 5) |
  | 실제 IndexedDB, Chromium·WebKit 각 10항목: 신규 저장 v2, 재접속 복원, v1 변환·보관, 손상 보관·새 회차, 새 형식 거절, SW 준비 후 오프라인 재실행·복원, 페이지 오류 없음 | 20/20 PASS (자동화 데스크톱 브라우저, 스크립트는 저장소 외부 임시 파일; 4단계에서 정식 E2E로 이관) |
  | `tests/browser_test.py` | NOT RUN (4단계에서 Playwright Test로 대체 예정) |
  | 실기기 iOS Safari / Android Chrome | NOT RUN |
- 알려진 한계: archive 키 정리/내보내기 UI 없음. 다중 탭 동시 쓰기, 저장 중 강제 종료, quota 초과는 미검증. 새 게임 확인은 여전히 `confirm()`(7단계).
- 다음: 3단계 시간 모델(정수 tick, 경과/세계 시각 분리, 플레이 시간, 시간 UI).

## S3. 시간 모델 · 시간 UI — 2026-12-05
- 승인 범위: 정수 tick, 경과 시간과 세계 시각 분리, 플레이 시간 기록, 시간 UI 재배치(요청 3).
- 모델:
  - `State.seconds`(08:00 기준 절대 실수 초) 제거 → `elapsedMs`(회차 시작 후 게임 ms, 정수) + `activeTicks`(게임 진행 중 고정 스텝 수).
  - `RunConfig.startMinuteOfDay`(480) 추가. 세계 날짜/시각은 파생(`simulation/time.ts`), 저장하지 않음.
  - `Simulation.tick`은 고정 1스텝만 진행(dt 인자 제거). 배율은 `gameMsPerStep(dayMinutes)`에서 정수로 파생, 비정수면 거부.
  - TDD T03 gameTick 단위 결정 기록.
- 저장 v3: v1·v2(실수 `seconds`)를 `elapsedMs = round((seconds-28800)×1000)`, `activeTicks = round(경과초/2.4)`로 변환. v1/v2는 20분·압축 없음이었으므로 실제 진행 스텝과 일치(추정치 아님). v2 runId 유지. 첫 저장 시 원본 archive 보관(S2 규칙).
- UI:
  | 정보 | 위치 | 상태 |
  |---|---|---|
  | 현재 날짜·시각 | 메인 HUD `DAY nn hh:mm` (자정에 날짜 변경) | 구현 |
  | 누적 생존 시간 | 생존 현황(기존 탐사 현황) `N일 N시간 N분` | 구현, 기존 "게임 경과 N분" 제거 |
  | 시간 배율 | 일시정지 → 설정(이 회차, 변경 불가 안내) / 홈(새 회차, 검증된 20분만 표시) | 구현, 읽기 전용 |
  | 실제 플레이 시간 | 종료 보고서 | 데이터만 기록, 보고서는 P1이라 표시 없음 |
  | 구조 타이머 | 별도 정보 | P1 RescueState 전까지 표시 없음 |
- 검증:
  | 항목 | 결과 |
  |---|---|
  | `npm test` | 22/22 PASS (시간 3, v2 마이그레이션 1 추가) |
  | 실제 브라우저 Chromium·WebKit 각 18항목(S2 항목 + HUD 시각, 생존 현황 문구, 메뉴 중 시간 정지, 설정 패널, 홈 배율 표시, v2 변환·runId 유지) | 36/36 PASS (저장소 외부 임시 스크립트) |
  | 실기기 | NOT RUN |
- 알려진 한계: 667×375에서 홈 패널이 13px 넘쳐 스크롤됨(저장 안내가 뜨면 더 길어짐) → 7단계 UI 정비 대상. HUD의 `DAY`는 달력 날짜이며 표기 방식(예: "1일차") 최종안은 미정.
- 다음: 4단계 E2E 환경 정식화(Playwright Test, 화면비 매트릭스, 임시 스크립트 이관).

## S4. E2E 환경 정식화 — 2026-12-05
- 승인 범위: Playwright Test 도입, 화면비 매트릭스, 임시 스크립트와 `tests/browser_test.py` 이관.
- 변경: `playwright.config.mjs`, `tests/e2e/{helpers,storage.spec,gameplay.spec,layout.spec}.mjs`, `npm run test:e2e`, `tests/browser_test.py` 삭제(전 항목 이관), `.gitignore`에 테스트 산출물 추가.
- 프로젝트: 기능 테스트는 `Pixel 7 landscape`(Chromium), `iPhone 14 landscape`(WebKit). 레이아웃은 가로 프리셋 5종(iPhone SE 568×320, iPhone 14 750×340, 14 Pro Max 814×380, Galaxy S9+ 658×320, Pixel 7 863×360). 브라우저 툴바를 뺀 실제 가시 영역 기준.
- 시나리오: 저장 8(v3 저장, 재접속 복원, v1·v2 변환·보관, 손상 보관, 새 형식 거절, 직전본 복구, 오프라인 재실행), 게임플레이 7(탭 채집, 길게 누르기 중복 방지, 조이스틱+행동 동시 터치[Chromium CDP], 키보드·Esc, 세로 회전 정지·복귀, 메뉴 중 시간 정지, 시간 UI), 레이아웃 2×5(조작부 화면 내·비중첩·44px, 패널 버튼 스크롤 없이 표시).
- 앱 수정 1건: 시드 입력칸 글자 16px. iOS는 16px 미만 입력칸에 포커스가 가면 화면을 확대한다. WebKit 테스트가 "새 탐사" 클릭에서 `<html> intercepts pointer events`로 간헐 실패하던 시점에 적용했으나, 이후 한 번 WebKit 전체 실패가 다시 발생했다가 재현되지 않아 **간헐 실패의 원인으로 확정하지 못함**. 16px 자체는 iOS 자동 확대 방지 목적으로 유지.
- 검증:
  | 항목 | 결과 |
  |---|---|
  | `npm test` | 22/22 PASS |
  | `npm run test:e2e` | 39 PASS(예상 실패 1 포함), 1 SKIP(WebKit 동시 터치: CDP 미지원) |
  | 반복 실행 | `--repeat-each=2~5`, workers 3/6: 위 결과와 동일. 단, 1회(repeat 3, 기본 workers) WebKit 워커의 모든 테스트가 같은 클릭 가로채기로 실패, 이후 4회 재현 안 됨 → 간헐 결함으로 관찰 중 |
  | 실기기 | NOT RUN |
- 발견된 결함(7단계 대상): iPhone SE 568×320에서 하단 "현황" 버튼 폭 40.8px(<44px). `test.fail`로 표시해 두었으며 수정되면 테스트가 실패로 바뀌어 표시 제거를 요구한다. 같은 화면에서 홈 패널 하단 안내 문구가 잘려 스크롤 필요(버튼은 보임).
- 한계: 동시 터치는 CDP 제약으로 "두 손가락 동시 누름 후 함께 뗌"까지만 검증(한 손가락만 떼기 불가), WebKit은 미검증. safe area 인셋은 에뮬레이션에서 0.
- 다음: 5단계 Phaser 스파이크.
