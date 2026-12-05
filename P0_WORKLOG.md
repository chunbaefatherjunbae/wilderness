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
