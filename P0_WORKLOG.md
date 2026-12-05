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

## S5. Phaser 스파이크 — 2026-12-05
- `spikes/phaser/` (본 앱 미포함). 같은 장면을 Canvas2D / Phaser 3.90.0 / 4.2.1로 렌더. 데스크톱 Chromium: 셋 다 ≈60 fps. 4× CPU 제한: Canvas2D ≈45 fps, Phaser(WebGL) ≈60 fps. 번들(gzip): Phaser 4.2.1 ≈368 KB, Canvas ≈3 KB.
- 실기기 수치 없음 → **채택 결정 보류**(사용자 승인 필요).

## S6. 렌더러 중립 카메라 — 2026-12-05
- `src/presentation/camera.ts`: `viewFor`(backing px = CSS px × dpr / round(dpr), world px당 정수 ppu), `cameraOrigin`(월드 경계 고정 + backing px 스냅), `toScreen`, `targetZoom`. 렌더러가 바뀌어도 재사용.
- 대상 라벨을 화면 중앙 고정에서 대상 월드 좌표 아래로 이동(월드 가장자리에서 카메라가 멈춰도 일치).
- 검증: `npm test` 25/25, `npm run test:e2e` 39 PASS(예상 실패 1 포함) / 1 SKIP. Chromium(DPR 2.625)·WebKit(DPR 3) 스크린샷 육안 확인.
- 발견(미수정): 스타터 채집물이 생성 채집물과 같은 칸에 겹치는 시드가 있음(10개 중 3개, 예 `harvest`). 수정 시 월드 생성 결과가 바뀌므로 GENERATOR_VERSION 정책과 함께 결정.

## S7. UI 정비 — 2026-12-05
- 모든 버튼 `min-width:44px` → iPhone SE "현황" 40.8px 결함 해소, `test.fail` 표시 제거.
- 네이티브 `confirm()` 2곳을 게임 내 확인 패널(취소/진행)로 교체. E2E가 취소·진행 둘 다 확인.
- HUD 저장 배지: 평상시 숨김, `저장 실패`일 때만 경고색으로 표시(A04 와이어프레임에 없음, "같은 기능 중복 노출 금지"). 저장 상태는 일시정지 패널에 실시간 표시.
- `apple-touch-icon.png`(180×180, 기존 icon.svg를 불투명 배경으로 렌더) 추가, SW 캐시 목록 포함 확인.
- 검증: `npm test` 25/25, `npm run test:e2e` 39 PASS / 1 SKIP(WebKit CDP 터치).
- 미처리: 667×375·568×320 홈 패널 하단 안내 문구 스크롤(버튼은 보임). 측정 스크립트 실행이 권한 검사에서 거부되어 수정 후 재측정 못 함. 설정 화면 확장·패널 탭은 표시할 실제 기능이 없어 보류.

## S8–S9. 이동 모델·월드 규모 분석, 실기기 체크리스트 — 2026-12-05
- `MOVEMENT_SCALE_ANALYSIS.md`: 현 수치(횡단 50 실제 초 = 60 게임 분), 하루 길이별 불공정, 화면 m 1:1 불가능 증명, A/B/C 비교, 결정 항목. 코드 변경 없음.
- `DEVICE_TEST_CHECKLIST.md`: 휴대폰 접속 방법(보안 컨텍스트 조건), P0-02/03/10/11/12 실기기 항목. **실기기 NOT RUN.**

## S10. 첫 실기기 확인 (iPhone 14) — 2026-12-05
- 배포: GitHub Pages (https://chunbaefatherjunbae.github.io/wilderness/), `main` 푸시 시 빌드·단위 테스트 후 자동 배포.
- 사용자 보고: 홈 화면 앱에서 월드가 가로로 늘어나 보임(캔버스 backing 크기 갱신 누락 추정) → `ResizeObserver`로 캔버스 실측 재계산. Safari 두 번 탭 확대 → `touch-action:manipulation`.
- 수정 후 사용자 보고: **화면 비율, 두 번 탭 확대 없음, 두 손가락 확대 없음 모두 정상.**
- 추가 사용자 보고: 동시 터치(조이스틱+행동)와 한 손가락 떼기, 길게 누르기 중복 실행 없음, 세로 회전 정지·복귀, 비행기 모드 종료 후 재실행·이어서 탐사 복원, 10분 플레이 발열·끊김 **모두 정상**(사용자 체감 보고, 수치 측정 없음).
- 미확인: Android 실기기, 성능 수치(fps·메모리).

## S11. 렌더러 Phaser 3.90.0 도입 — 2026-12-05
- 결정: 사용자 승인 "Phaser 도입". 버전은 스파이크 권고(4.2.1보다 39 KB 작고 성숙, ROADMAP "최신보다 안정성")에 따라 **3.90.0 고정**. 라이선스 MIT 확인, `dist/vendor/phaser.LICENSE.md` 동봉.
- 방식: 번들러 없이 Phaser 공식 ESM 빌드(`phaser.esm.min.js`, gzip ≈317 KB)를 `dist/vendor/phaser.js`로 복사하고 `index.html` import map으로 연결. 단위 테스트·모듈 구조 변경 없음. import map은 iOS Safari 16.4+ 필요.
- 교체: `presentation/render.ts`만 Phaser로 재작성(같은 `draw()` 계약). 기존 절차 생성 픽셀 비트맵을 텍스처로 재사용 → 화면은 Canvas 버전과 동일. 카메라 계산은 `camera.ts` 그대로(정수 ppu, Scale NONE + backing 크기 직접 지정). 입력은 DOM 유지(Phaser 입력 비활성). 야간 비네트는 DOM 레이어. 프레임 루프는 Phaser가 소유하고 시뮬레이션은 PRE_STEP에서 실행(렌더 전).
- 발견·수정: (1) 공급한 canvas에는 `AUTO` 불가 → WebGL 지원 시 WEBGL, 아니면 CANVAS. (2) Phaser는 일반 이미지를 화면 밖 컬링하지 않음 → 청크 단위 표시/숨김. (3) 최초 월드 구성(≈7천 스프라이트)이 한 프레임 250 ms를 넘어 "긴 실행 중단"으로 자동 일시정지 → 재구성 프레임은 정지 감지에서 제외.
- 검증: `npm test` 25/25. `npm run test:e2e` 마지막 7회 중 6회 39 PASS / 1 SKIP, 1회 병렬 부하에서 복구 테스트 `#pause` 대기 시간 초과(단독 반복 6/6 통과) → 간헐로 관찰.
- 미검증: 실기기(iPhone/Android)에서 Phaser 버전 성능·발열·메모리, iOS 16.4 미만 동작(import map 미지원 → 시작 불가).

## S12. 프레임 체감 개선 — 2026-12-05
- 사용자 보고(iPhone 14, Phaser 버전): 동작 정상, "프레임이 조금 낮은 듯".
- 측정(Chromium, CPU 4배 제한, 걷는 중 5초): 60 fps, P95 16.7 ms → 렌더 비용은 병목 아님. 원인 추정: 시뮬레이션 30 Hz 고정 스텝 위치를 보간 없이 표시해 이동이 30 fps처럼 보임(Canvas 버전도 동일).
- 변경: (1) 캐릭터/카메라 표시 위치를 직전·현재 스텝 사이에서 보간(표시 전용, 시뮬레이션·저장·결정성 불변, 새 회차/복원 시 초기화). (2) 화면 밖 청크 스프라이트를 디스플레이 리스트에서 제거해 깊이 정렬 대상을 ≈7천 → 주변 청크로 축소.
- 검증: `npm test` 25/25, `npm run test:e2e` 3회 연속 39 PASS / 1 SKIP. 수정 후 측정 59.2 fps(동일 조건). 사용자 보고(iPhone 14): **"부드러워졌어"** (체감, 수치 없음).

# P1

## P1-M1. 기반 + 오픈월드 — 2026-12-05
- 승인: "1024로 M1 시작" (오픈월드 원칙: 끊김 없는 이동, 자연 경계, 거시 지형, 장소 밀도, 원거리 단서).
- 월드 생성기 v2 (`GENERATOR_VERSION 2`): 1024×1024 타일. 사방 경계는 바다/산맥(최소 한 면 바다), 거시 고도·습도 노이즈, 내륙 산맥(ridged), 우선순위 범람(priority-flood)으로 모든 강이 바다까지 흐르고 합류, 경로상 저지대는 호수, 강마다 약 56타일 간격 여울. 바다 = 가장자리와 연결된 저지대, 내륙 저지대 = 담수호. 해안 모래톱. 시작점과 장소(POI, 96×96 구역당 약 1곳, 시드당 85~99곳: 야영지·구조물 흔적·높은 바위)는 걸어서 닿는 본토에만. 시작 실패 시 명시적 생성 실패.
- 성능: 노이즈 격자 사전 계산으로 전체 지형을 Uint8Array 1장에 생성(데스크톱 약 220 ms/시드). 렌더러는 카메라 주변 청크만 타일맵·스프라이트를 만들고 멀어지면 제거(화면 안은 즉시, 여유 구역은 프레임당 1개).
- 행동 엔진: 게임 시간 사건 큐(`core/events.ts`, (시각, 순번) 정렬, 순번은 저장됨). 줍기는 시간 드는 행동(임시 1~1.5 게임분), 이동하거나 버튼을 다시 누르면 취소(쓴 시간은 유지, 획득 없음), 중복 시작 불가, 진행 중 저장·복원 가능. 행동 버튼에 진행 링.
- 콘텐츠: `content/content.ts` 타입 데이터(아이템 질량·부피 [임시], 대상별 이름·조사 문구·줍기 결과·시간) + 검증(시작 시·단위 테스트). 가방에 합계 질량·부피(임시 수치) 표시.
- 상태/저장: 스키마 v4 — `lifecycle`, 청크별 월드 변경(`removed`), 아이템 ID 가방, 행동·사건 큐. P0 저장(v1~v3)은 변환하지 않고 설명 후 새 탐사 시 별도 보관. RULES/CONTENT 버전 2.
- 수정: v1의 스타터 채집물 겹침(같은 칸에 두 대상) 해소. 대상이 캐릭터 위쪽이면 라벨을 대상 위에 표시(캐릭터 가림 방지).
- 검증: `npm test` 26/26(20개 시드 생성·경계·POI 도달성·생성 시간, 시드 재현, 겹침 없음, 시간 행동 완료·취소·저장 중 복원, 사건 큐 순서, 콘텐츠 검증, 스냅샷 검증). `npm run test:e2e` 2회 연속 41 PASS / 1 SKIP.
- 측정(Chromium, CPU 4배 제한): 정지 60 fps, 청크 경계를 넘으며 걷기 약 54 fps — 청크 로드(Phaser 타일맵 생성) 프레임이 1 vsync 늦음. 실기기 미측정.
- 미구현/보류: 시간 압축(M3 수면과 함께), 별도 IndexedDB 청크 저장소(현재는 스냅샷 안의 청크별 기록; 드롭·시설이 생기는 M4에서 재검토), 지도/원거리 단서(M5). POI는 현재 조사만 가능.
- 배포: 첫 Pages 배포가 GitHub 쪽 일시 오류("Deployment failed, try again later")로 실패. 실패 job만 재실행하면 아티팩트 조회 실패 → `workflow_dispatch`로 전체 재실행해 성공. 라이브 `sw.js` 캐시 해시가 로컬 빌드와 일치, 데스크톱 브라우저에서 새 탐사 시작·콘솔 오류 없음 확인. 재확인: unit 26/26, E2E 41 PASS / 1 SKIP.
