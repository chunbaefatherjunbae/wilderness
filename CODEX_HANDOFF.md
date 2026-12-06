# CODEX 인계 — 2026-12-05

이 문서는 Claude Code 세션에서 Codex로 작업을 넘기기 위한 현재 상태 요약이다. 먼저 `AGENTS.md`(작업 원칙), 그다음 이 문서, 필요할 때 `GDD.md`·`TDD.md`·`ROADMAP.md`·`TEST_PLAN.md`·`P0_WORKLOG.md`(전체 작업 기록)를 읽는다.

## 사용자와 작업 방식
- **모든 응답은 한국어.** 사용자가 여러 번 지적함.
- 사용자는 iPhone 14(홈 화면 앱, 화면 회전 잠금)로 테스트한다. 실기기 결과는 사용자 보고로만 기록한다.
- 승인된 범위만 구현. 수치·설계 결정은 [임시]로 표시하고 결정이 필요하면 먼저 묻는다. 구현/검증/미검증을 구분해 보고한다.
- 단계가 끝날 때마다: 테스트 → `P0_WORKLOG.md`에 기록 → 커밋 → push → Pages 배포 확인(라이브 파일 해시 = 로컬 `dist`).

## 현재 상태 (2026-12-06 저녁)
- 작업 브랜치 `claude/spritecook-temp-image-swap-19bea8`(worktree)가 `origin/main`보다 약 30커밋 앞섬, **미배포**. 사용자가 "배포"라고 할 때만 `git push origin HEAD:main`.
- 미배포 내용: 난이도·기록·직업 대사·나뭇가지 낙하·지점 숨김·안개·동료 동행/짐 분담/누움·흙탕물·소리 크기·물때/조개·야자/코코넛·모기 열병·폭풍 파도·극한 시작 멍·모기 소리·결과 화면 발견 목록·번개·폭우 번쩍임/천둥·별 보고 방향·새벽/구조 대사·까마귀 떼·구조 헬기 소리. RULES 66, CONTENT 37, SCHEMA 25. (+밀물 잠·통발·극한 어림말) (+까마귀·헬기 소리·생존 수칙·업적 2종·바다 낚시·횃불·바다거북)
- 주의: RULES가 바뀌면 진행 중 회차는 이어할 수 없다(`compatible()`). 배포 시 사용자에게 알릴 것.
- 검증: `npm test` 177 통과, E2E 116 통과(병렬 부하에서 art/professions/rescue 일부 간헐 실패, 재실행 통과). 실기기·실제 소리·번쩍임 체감은 미확인.

## 저장소와 명령
- 경로 `/Users/junseobkim/Projects/wilderness`, GitHub `chunbaefatherjunbae/wilderness`(main), Pages `https://chunbaefatherjunbae.github.io/wilderness/`.
- `npm test` = 빌드 + Node 단위 테스트(현재 65개). `npm run test:e2e` = Playwright(Pixel 7·iPhone 14 가로 기능 테스트 + 5개 기기 레이아웃; 현재 75 PASS / 1 SKIP). `npx tsc --noEmit` 타입 검사.
- 배포: push하면 `.github/workflows/pages.yml` 실행. **가끔 "Deployment failed, try again later"로 실패** → 실패한 job 재실행이 아니라 `gh workflow run pages.yml`로 전체 재실행하면 성공.
- 확인: `curl -s https://chunbaefatherjunbae.github.io/wilderness/app/main.js | shasum` 과 `shasum < dist/app/main.js` 비교.
- 커밋 메시지 끝에 `Co-Authored-By` 줄은 Claude 전용이었음 — Codex는 자체 규칙 따름.

## 구조 (TypeScript, Phaser 3.90.0, 오프라인 PWA)
- `src/simulation/` 순수 규칙: `simulation.ts`(State, 고정 30Hz tick, 사건 큐, 행동, 구조 상태기계, 직업 효과, 개발자 기능), `body.ts`(정수 생리: water/energy/fatigue/health/sick/sprain), `inventory.ts`, `map.ts`(탐색 지도 비트열), `time.ts`.
- `src/content/` typed 데이터: `content.ts`(아이템·엔티티·제작법·[임시] 수치), `professions.ts`(직업 11종, 로드 시 검증).
- `src/storage/` IndexedDB: `schema.ts`(**SCHEMA_VERSION 9**, 엄격 검증; 이전 개발 버전 v4~v8은 설명 후 보관, 마이그레이션 안 함), `saveQueue.ts`, `indexedDb.ts`(saves + ledger 영구 기록).
- `src/presentation/` 렌더(Phaser, 코드로 그린 임시 그림), `mapView.ts`(지도 패널), `camera.ts`.
- `src/app/main.ts` DOM UI(패널, HUD, 입력, 저장 호출). 규칙은 화면 코드에서 바꾸지 않는다.
- `build.mjs` → `dist/`, 서비스 워커 생성(캐시 이름 = 파일+워커 코드 해시, `cache:'reload'`).
- 버전 상수: GENERATOR 3, RULES 7, CONTENT 5, SCHEMA 9. 규칙/콘텐츠/저장 형식을 바꾸면 올리고 schema.ts 주석과 보관 범위를 갱신한다.

## 완료된 것 (P0, P1 전부)
- P1: 1024×1024 월드, 구조(168h 대기 → 72h 창, 통보 시 지점 확정), 엔딩 4종 + 영구 기록, 생리·수면 압축·사망, 가방 한도·제작·모닥불·쉼터, 직업 3종 선택(가이드·식물학자·의료진; 나머지 8종은 데이터만 있고 숨김), 시작 장비 확률, 숙련 효과, 독열매 지연 증상, 응급처치, 진단, 구조 지점 방향, 탐색 지도·높은 바위, 넘어짐/발목 염좌.
- 편의: 개발자 모드(설정에서 켬, 사용 회차는 `state.dev`로 표시), 세로 화면에서 게임을 90° 돌려 항상 가로, 구조 창 동안 화면에 구조 지점 표시/가장자리 화살표.
- PWA: 홈 "새 버전 적용" 버튼. 마지막 수정(9155f51): 홈을 열 때와 앱이 다시 앞으로 올 때 업데이트 확인, 홈 하단에 버전 6자리 표시.
- 실기기(P1-12): 사용자가 iPhone 14에서 개발자 모드로 구조 성공. 개발자 모드 없는 완주, 사망/실패/중단 복원은 미보고.

## 그래픽 현황 (2026-12-06)
- Redshrike 숲 환경 + 직접 그린 탐사대원 B안 배포. 작은 돌·나뭇가지·열매는 사람 대비로 축소한 코드 그림.
- 탐사대원은 `render.ts`의 `PERSON_SCALE = 2`로 2배 표시(사용자 요청: 캐릭터를 크게). 픽셀 크기가 환경의 2배라는 혼합 해상도 문제가 남음. 정석 해결은 더 큰 격자로 다시 그리기.
- 돌 충돌 반경(8px)이 그림보다 큼. 바꾸려면 RULES_VERSION 변경 필요(보류).

## 열려 있는 것
- 긴박감: HUD에 버틸 시간·경고·붉은 맥동까지 들어감(2026-12-06). 사건/위협 빈도 같은 게임 쪽 긴장은 미설계.
  - 긴박감 규칙 1차: 시작 물 24h, 한낮 뙤약볕 `HEAT`(물 1.6배, 숲은 그늘), `Simulation.sunlit()`. RULES 44. 밤 위협 1차 `BOAR_NIGHT` 1.6·19시 경고, RULES 45. 폭우 1시간 전 예고 `STORM_WARN_MS`, RULES 46. 밤 야영지 습격 `NIGHT_RAID`, RULES 47. 사운드 1차(합성 WebAudio `src/presentation/sound.ts`, `Simulation.sounds()`, 화면 표시 `soundCues` in main.ts, 설정 `wilderness.mute`). 다음 후보: 난이도 프리셋, 사건 빈도, 소리 종류 확장 1차 완료(행동 시작음·모닥불 탁탁·다칠 때·버튼).
  - 동료 따라 걷기(2026-12-06): `State.mateAt`(선택 필드, 저장 v25 상위 호환), `Simulation.follow()`(길 찾기 없음, 막히면 순간 따라붙기 [임시]), 동료 8방향 걷기 그림 `mate:<방향>:<자세>`. RULES 51. 짐 나눠 들기 `MATE.shareG`/`mateShare()`(편한 무게만), RULES 52.
  - 흙탕물 `WATER_RISK.muddy`(2026-12-06), RULES 53. 동료는 플레이어가 자면 눕는다(렌더러).
  - 사건: 폭우 속 나뭇가지 `BRANCH_FALL`(2026-12-06), RULES 49. 새벽 안개 `FOG`/`Simulation.foggy()`, RULES 50.
  - 물때·조개 `TIDE`(2026-12-06): 썰물 2시간/12.4시간, 해변 모래밭에서 쉬기 창 '조개 캐기'. RULES 54.
  - 야자 오르기 `COCONUT`(2026-12-06): 쉬기 창 버튼, 코코넛(물+식량), 미끄러짐 멍, 3일 재생(`state.culled` 재사용). RULES 55.
  - 모기 열병 `MOSQUITO`(2026-12-06): 밤 물가·진흙, 모닥불 연기가 막음, 1~3일 뒤 `fever` 사건. RULES 56.
  - 폭풍 파도 `surge()`(2026-12-06): 폭우 시작 때 해변 더미 제거. RULES 57.
  - 번개 `LIGHTNING`(2026-12-06): 폭우 속 높은 곳 시간당 10% 멍. 극한 시작 다리 멍. 모기 소리 신호. 결과 화면 '이번에 마주친 것'. RULES 59.
  - 별 보고 방향 `starsOut()`(RULES 60), 폭우 번쩍임·천둥, 직업 대사 새벽·구조 통보 추가(2026-12-06).
  - 이후(2026-12-06): 까마귀 떼, 구조 헬기 소리, 생존 수칙 창, 업적 11종(야자 `culled` 오인 버그 수정), 바다 낚시, 횃불 `TORCH`. RULES 63, CONTENT 35.
  - 직업별 대사 1차 + 알림 묶기(2026-12-06): `VOICE`(content/voice.ts) 시작·밤·폭우. 한 프레임에 나온 시뮬레이션 메시지는 `toastAll`로 한 알림에 줄바꿈해 모두 보임(전에는 마지막 것만 보였음).
  - 난이도 프리셋 1차(2026-12-06): `DIFFICULTY`(content), `config.difficulty`(선택 필드, 없으면 현실; 저장 형식 v25 상위 호환), `Simulation.difficulty()/threat()`. RULES 48. 기록 화면 집계에는 아직 난이도 없음.
  - 캐릭터 묶음 A-v3 적용(2026-12-06): 아틀라스 `job:<직업>:<방향>:<자세>`, `act:<행동>:<left|right>:<0|1>`, `mate:<down|sit>:<left|right>`. 남은 그림: 직업별 행동 자세, 부위 조합 외모, 멧돼지·잔해·빗물 받이. 외모 커스터마이징은 나중(직업군 전용 모습 + 부위 조합, 그림 필요; GDD).
1. **"새 버전 적용" 버튼이 실기기에서 안 보인다는 보고** → 9155f51로 수정했지만 실기기 미확인. 사용자에게 홈 하단 버전이 `622c97` (현재 라이브 캐시 `wilderness-622c97c8aa77`)인지 확인 요청. 처음 한 번은 앱을 완전히 종료 후 재실행해야 이 수정이 적용될 수 있음.
2. **P2-M1(능력치·자유 숙련 배분) 1차 구현 완료(2026-12-06)**, 사용자 지시("묻지 말고 쭉")에 따라 기본안 적용, 수치 전부 [임시]. 데이터·검증 `src/content/professions.ts`(`ATTR`, `allocationProblem`), 효과 `simulation.ts`(`attr/more/less/limits`)·`body.ts`(`Traits`), 화면 `main.ts` `allocate()`. SCHEMA 10, RULES 8(v9 저장은 이전 개발 회차로 보관). 현황 패널에는 높이 한계로 능력치를 표시하지 않음.
   - **P2-M2 특성 1차 구현 완료(2026-12-06)**: `src/content/traits.ts`(점수 교환, `traitProblem`), 효과 `Simulation.trait()`, 화면 `main.ts` `chooseTraits()`. SCHEMA 11, RULES 9.
   - **P2-M3 부위별 부상 1차 구현 완료(2026-12-06)**: `src/simulation/injury.ts`(순수 규칙), `State.injuries`, 원인은 넘어짐·뗀석기 제작. `body.sprain` 제거. SCHEMA 12, RULES 10.
   - **P2-M4 1차(물) 구현(2026-12-06)**: 오염 위험 `WATER_RISK`, 물병 3상태 아이템, `fill`/`boil` 행동, `waterborne` 이벤트. SCHEMA 13, RULES 11, CONTENT 6. WebKit E2E는 이 Mac 환경 문제로 미검증(직전 커밋도 같은 실패: `<html> intercepts pointer events`) — 다음 작업 전 WebKit 재실행 필요.
   - **P2-M5 1차(원래 야영지) 구현(2026-12-06)**: `World.baseCamp`(생성기 v4, POI 'basecamp'), `search` 행동, `BASECAMP` 물자표, `State.campLooted`, `Simulation.campHint()`. 현황 패널은 2열 격자로 바꿈(작은 화면 높이). SCHEMA 14, RULES 12, CONTENT 7.
   - **수납 장비 1차(배낭) 구현(2026-12-06)**: `ItemDef.pack`, `Simulation.limits(bag)`, 내려놓기 보호. RULES 13, CONTENT 8(저장 형식은 v14 그대로, 이전 규칙 회차는 호환 검사로 거부).
   - **P2-M6 1차(인지) 구현(2026-12-06)**: `PERCEPTION`, `Simulation.reach()`(어둠·관찰력·야맹증·불빛), 연기 단서 `smoke()`/`State.campNoticed`. SCHEMA 15, RULES 14. WebKit 환경 회복 후 전체 E2E 91 PASS.
   - **야영지 시설 1차(잠자리) 구현(2026-12-06)**: 레시피·시설 `bed`, `restQuality`에 곱. 제작·가방 화면을 2열 격자로(320px 높이). RULES 15, CONTENT 9(저장 형식 v15 유지).
   - **조작 편의(2026-12-06)**: 패널 마지막 버튼 줄 sticky 고정, `DISMISSABLE` 패널은 배경 탭으로 닫힘(구조 통보·결과·오류는 제외), 조이스틱·행동 버튼 안쪽 이동, iOS 더블탭 확대 차단(`touchend` 재전송, `gesturestart`). 실기기 확인 대기.
   - **패널 고정 버튼 재수정 + P2-M4 2차 신선도(2026-12-06)**: sticky 대신 `#sheet` = `#panel`(스크롤) + `#foot`(마지막 버튼 줄, `beginPanel` microtask가 옮김). 가방·제작 1열 복귀. 열매 `spoilMs`, `State.ages`/더미 `ages`, `dry` 행동, 말린 열매 2종, `SPOIL`. SCHEMA 16, RULES 16, CONTENT 10.
   - **P2-M3 2차 상처 감염(2026-12-06)**: `INFECT`, `Injury.dirtyMs/infected`, `festering()`, 체온 대신 `Factors.fever`(DAMAGE.fever), 사인 `fever`. 응급처치가 소독. SCHEMA 17, RULES 17.
   - **직업 장비 1차(2026-12-06)**: `rope`(tag cord, `GEAR.cord`), `forage_kit`(tag forage_tool, `GEAR.forage`), `bandage`(행동 `bandage`, 베인 상처만). RULES 18, CONTENT 11. 미해결: WebKit E2E에서 간헐 페이지 오류 "The provided value is non-finite" 1회 관찰(재현 안 됨) — 재현 시 helpers.mjs가 stack을 남김.
   - **착용 칸 1차(2026-12-06)**: `Slot`, `ItemDef.wear`, `State.worn`, `Simulation.wear/unwear/wornMass`, `limits(worn)`(배낭은 착용 시에만, 착용 무게는 한도에서 차감), `WEAR`(장갑·등산화). SCHEMA 18, RULES 19, CONTENT 12. 저장 E2E는 버전 상수 import.
   - **속성 제작 1차(2026-12-06)**: `fiber`, `cordage`(tag cord), 레시피 `cordage`, 수풀 `collect.tool: 'cutting'`(도구 있을 때만 대상, 버튼 '베기'). RULES 20, CONTENT 13.
   - **지도 야영 표시(2026-12-06)**: `Simulation.mapMarks()`(내 시설, 탐색/뒤진 탐사대 야영지) → `mapView.ts`. HUD 레이아웃 E2E 흔들림 원인(부하 중 자동 일시정지)을 한 번에 재는 방식으로 해결. 최신 배포 `wilderness-b77651be8d53`(215ec7d).
   - **도구 내구도 1차(2026-12-06)**: `ItemDef.breakChance`(뗀석기 .2), `Simulation.useTool()`(튼튼한 것 먼저). RULES 21, CONTENT 14.
   - **손전등(2026-12-06)**: `flashlight`, `FLASHLIGHT`, `State.battery`, `Simulation.torch()`/`unlit()`(dark()는 손전등 반영). SCHEMA 19, RULES 22, CONTENT 15. 화면 밤 셰이드는 `sim.torch()`로 밝은 원을 넓힘.
   - **열매 재생(2026-12-06)**: `collect.regrowMs`, `State.regrowAt`(키 `chunk|id`), `step()`에서 만료 시 `removed` 해제, 렌더러 `regrowSeen`. SCHEMA 20, RULES 23, CONTENT 16.
   - **점화(2026-12-06)**: `matches`, `IGNITE`, `campfire.ready`, 행동 `ignite`, `cannotIgnite`/`drillChance`. SCHEMA 21, RULES 26, CONTENT 17.
   - **P3 날씨 1차(2026-12-06)**: `WEATHER`, `WET`, `Simulation.weather()/raining()/rain()/roofed()`, `state.wet`, `#rain` 오버레이. SCHEMA 22, RULES 27, CONTENT 18. 후속: 빗물 받기·체온.
   - **빗물 받기(2026-12-06)**: `RAIN_CATCH`, 가방 버튼 `'rain'`(빈 물병 → 깨끗한 물, 비 그치면 실패). RULES 28.
   - **체온 1차(2026-12-06)**: `CHILL`, `state.chill`, `DAMAGE.cold`, 증상 오한·저체온, 사인 "젖은 몸이 식어…". SCHEMA 23, RULES 29, CONTENT 20. 배포 `wilderness-9218b7dd7cd8`(31c70d0). 단위 124, E2E 98+1 skip.
   - **장시간 작업 압축(2026-12-06)**: `LONG_ACTION_MS`(10게임분) 이상 작업은 `compressed()`로 휴식처럼 압축, 위험 시 중단. RULES 30.
   - **반 남은 물병(2026-12-06)**: `bottle_raw_half`/`bottle_boiled_half`, `ItemDef.half`, `Simulation.rawBottle()`. RULES 31, CONTENT 21(저장 형식 v23 유지).
   - **배경 확정 + 섬 지형(2026-12-06)**: 보르네오풍 가상 열대섬(GDD [합의]). `World` 생성기 v6: `sides` 전부 sea, 중심 거리 감쇠(`rn`), 모래 3칸, `palm`(Kind, 반경 9, 코드 그림 `palmSprite`), 높은 강둑은 `ridge`. CONTENT 22.
   - **동물 1차(2026-12-06)**: `BOAR`, `LEECH`, `COOK_MS`, `State.animals/culled`(`Animal`), `Simulation.boarHome/populate/boars/gored/leech`, 행동 `hunt`, `spear`/`meat_raw`/`meat_cooked`(굽기 = dry 메커니즘), 렌더 `syncAnimals`/`boarSprite`. SCHEMA 24, RULES 32, CONTENT 23. 테스트 `tests/animals.test.mjs`.
   - **물길 변화(2026-12-06)**: `FLOOD`, `Simulation.flooded/swollen/stopped`, 알림 간격 `floodWarn`(저장 안 함). RULES 33, CONTENT 24.
   - **비옷(2026-12-06)**: `ItemDef.rainproof`, `poncho`/`leaf_cape`(레시피)/`jungle_hat`, `rain()`의 `shed`. RULES 34, CONTENT 25.
   - **동물 2차(2026-12-06)**: `MONKEY`, 시설 `cache`(FACILITIES·RECIPES·ENTITIES·schema 정규식·코드 그림), `Simulation.monkeys()`(step에서 게임 시간 정시마다). RULES 35, CONTENT 26.
   - **뱀(2026-12-06)**: `SNAKE`, `Simulation.snake(seq)`(채집 완료 시 덤불·열매). RULES 36, CONTENT 27.
   - **다른 생존자 1차(2026-12-06)**: `MATE`, `State.mate`, `Simulation.mateSpot/groan/hand`, 행동 `aid`, 시신은 `search`(target `mate`), 렌더 `this.mate`(사람 그림 눕힘). SCHEMA 25, RULES 37, CONTENT 28. 테스트 `tests/mate.test.mjs`.
   - **연쇄 인카운트 1차·구조 결과 동료 문구(2026-12-06)**: `Simulation.signs()`(멧돼지 흔적, 저장 안 하는 `signed`), `BOAR.signTiles`, 생환 문구에 `state.mate`. RULES 38, CONTENT 29.
   - **저장 백업(2026-12-06, P5 선행)**: 설정(홈에서만) `저장 백업` 내보내기(JSON 다운로드)/가져오기(`importSave`: parseRecord 검사, 기존 기록 `archive:import:<ts>` 보관, 성공 시 새로고침). `readRaw`. E2E `storage.spec` 백업 왕복(Chromium만).
   - **결과 공유(2026-12-06)**: 결과 화면 `결과 공유`(navigator.share, 없으면 클립보드). 최신 배포 `wilderness-6a63635cccbd`(fbe234a). 단위 141, E2E 99+2 skip.
   - **녹화 피드백 수정(2026-12-06)**: 대각선 아래 얼굴 방향(아틀라스 `build-wilderness.mjs` 뒤집기 대상), 나무 가장자리 반투명 깜박임(몸 점 6/15 이상일 때만, 덤불은 1). E2E `rimAlpha`.
   - **사건 확장(2026-12-06)**: 폭우 뒤 떠밀려 온 물건 `DRIFT`, `Simulation.washUp()`. RULES 39, CONTENT 30.
   - **P4 AIR 1차(2026-12-06, 사용자가 판단 위임)**: `WRECK`(content), `airStart()`(simulation, 잔해 2칸 옆·부상 1곳), `Simulation.label()`(잔해·동승자 이름), 잔해 수색, 오프닝 `OPENING`(main), 렌더 `wreckSprite()`(2배, `this.air`). 공개 직업 9종(어부·군인 숨김), `BOAR.huntPerHunt`·`trackSigns`. RULES 40. 테스트 `tests/air.test.mjs`, E2E professions AIR. 최신 배포 `wilderness-76f5e87f062d`. 단위 145, E2E 101+2 skip.
   - **사용자 위임(2026-12-06)**: "중간에 물어볼 것은 자체 판단 후 진행, 완성된 걸 보고 싶다" → P4 미정 항목도 기본안으로 정해 GDD [임시]로 기록하고 진행한다.
   - **P4 MIL 특수모드(2026-12-06)**: `RADIO`, `radio` 아이템/행동, `rescue.phase 'unrequested'`, `highGround()/acceptCall()/devRadio()`, 홈 `특수모드`(`specialProfessions()`), SCHEMA 25 상위 호환. RULES 41. `tests/mil.test.mjs`.
   - **낚시(2026-12-06)**: `FISH`, `fishing_line`/`fish_raw`/`fish_cooked`, 행동 `fish`, 어부 공개, 직업 화면 4열. RULES 42, CONTENT 31. 최신 배포 `wilderness-f690cda274cc`. 단위 151, E2E 103+2 skip.
   - **기록·업적(2026-12-06)**: `src/simulation/records.ts`, `readLedger()`, 홈 `기록`. 해금 없음. 홈 문구 갱신(FIELD TEST BUILD). 단위 153, E2E 105+2 skip.
   - **도감(2026-12-06)**: 선택 항목 `State.seen`(SCHEMA 25 상위 호환), `Simulation.see()`, `CODEX`/`codexSeen`(records.ts), 기록 화면 하단. 단위 154, E2E 105+2.
   - **다음 후보**: 직업별 대사·사건 확장, 수치 균형(실기기 피드백 필요), 그림 교체(사용자 제작 대기: 잔해·멧돼지·동료·야자 등 코드 그림).
   - **(완료된 옛 계획)** MIL 특수모드(홈의 별도 진입 → 군인, 무전기 아이템, 높은 바위(viewpoint)에서 구조 요청 → 그때부터 168h? 아니 GDD: 접수 후 72h 창, 요청 전 타이머 없음, 재전송 초기화 금지, 무전기 분실 대체 경로), 어부(낚시), 해금/도감/업적.
   - **다음 후보**: 사건 종류 확장, 장시간 성능 측정(실기기), 수치 균형. 알려진 문제: `art.spec.mjs` 첫 테스트 간헐 실패(재실행 통과, 멧돼지와 무관 확인).
   - **다음 후보(P2 남은 것)**: 저장 시설(야영지 보관함, 위협이 생기는 P3와 함께 권장), 머리·상의 등 나머지 착용 칸은 기상(P3) 이후. WebKit 간헐 오류 "The provided value is non-finite" 원인 미확인.
   - 이후 P2 순서 제안: M3 부위별 부상, M4 식품·물·장비 속성(끓이기, 신선도, 착용 칸/배낭), M5 속성 제작·원래 야영지, M6 장비/능력 기반 인지.
3. 그래픽: **Redshrike 환경 + 직접 픽셀 제작 B안의 1차 적용(2026-12-06)**. 로컬 기본 빌드는 숲, 숲 경계, 나무·수풀·돌과 탐사대원 8방향 정지·보행을 표시한다. Immunity v1.1은 시각 기준이며 배포 파일에는 Redshrike CC BY 3.0 환경을 사용한다. 재현과 크레딧은 `art/direction/README.md`. iPhone 14 실기기 검토와 나머지 환경·자원 자산 제작이 남아 있다.
4. 하드코어 모드(구조 지점 화면 표시 없음): 1차 완료(2026-12-06, `config.hideSite`).
5. 모든 수치 [임시], 균형 미검증.

## UI/UX 개편 (2026-12-06)
- 현장 장비 방향 UI(`public/style.css` 전면, `ART_GUIDE.md` UI 팔레트 [임시]), 홈 타이틀 화면·픽셀 로고·아이콘(`main.ts` `pixelSvg`/`logo`/`ICON`), 플레이어를 SpriteCook 4방향 시트로 교체. 기록 `P0_WORKLOG.md`. SpriteCook 크레딧 0.
- 남은 것: 실기기 확인(특히 회전 화면), 해안 모래 경계, 소유자 그림(수풀·돌) 외곽선 화풍 차이, 플레이어 얼굴 디테일, WebKit 간헐 non-finite.

## SpriteCook 임시 그림 교체 — 1차 완료 (2026-12-06)
- **완료**: 나무(소유자 나무 대체, 사용자 승인)·야자·잔해·멧돼지·동료 누움/앉음. 기록 `art/ASSETS.md`, `P0_WORKLOG.md`. SpriteCook 무료 계정 크레딧 40 중 38 사용(남은 2, 6크레딧 모델 불가).
- **남은 것**: 플레이어 8방향·걷기(사용자가 교체 허용함, 크레딧 필요), 해안 모래 경계 타일(`generate_tileset`), 앉은 동료 머리 비율, SpriteCook 외곽선 vs 소유자 그림(외곽선 없음) 화풍 차이, 실기기 확인.

### (준비 메모)
- 도구: SpriteCook 플러그인(계정에 켜짐, 원격 MCP — 처음 사용 시 `/mcp` 인증 필요할 수 있음). 생성 자산은 **이용 약관(상업적 이용·재배포) 확인 후** 포함(AGENTS.md 라이선스 규칙). 확인 결과를 `art/ASSETS.md`와 `public/art/woodland-credits.txt`에 기록.
- 교체 대상(현재 코드 그림, `src/presentation/render.ts`):
  1. 추락 잔해 `wreckSprite()` — 96×80, 기준점(발) (48, 60). AIR 전용(`this.air`).
  2. 멧돼지 `boarSprite` — 24×36 측면(오른쪽 향함, 좌우 반전으로 왼쪽), 기준점 (16, 18).
  3. 동료 — 현재 사람 그림(`person:2:idle`)을 눕혀 씀. 눕힌 그림/앉은 그림 별도 제작.
  4. 야자 `palmSprite()`, 해안 모래 경계 타일(`EDGE_TERRAINS`, 32px 타일 15 마스크).
- 기준: 1 아트 픽셀 = 1 월드 단위(카메라가 확대), 기존 Redshrike 숲·탐사대원(24×36) 색감과 맞춤, 습하고 그늘진 열대우림(GDD 배경 [합의]).
- 통합: 아틀라스는 `art/direction/build-wilderness.mjs`로 `public/art/woodland.png/json`에 묶음(`add(key, img, anchor)`). 렌더러는 아틀라스에 키가 있으면 자동으로 우선 사용(`this.woodland?.has(key)`). 새 키 예: `entity:wreck`, `entity:boar0`(현재 boar는 별도 텍스처 — `syncAnimals` 확인).
- 검증: `npx tsc --noEmit`, `npm test`, `npx playwright test`(art.spec 기준값이 프레임 이름·좌표를 비교하므로 함께 갱신), 화면 캡처로 확인 후 배포.

## 물병 25% 단위·빗물 받이·증상 명사 (2026-12-06)
- 사용자 지적: "목이 마르다 대신 갈증처럼 상태로만", "빗물 받기는 설치형", "물을 나눠 채우고 마시기". 셋 다 반영.
- 증상: `body.ts` WORDS, `injury.ts` injurySymptoms를 명사형으로. 사건 알림 문장(예: '배가 아프고 메스껍다.')은 상태 표시가 아니라 그대로 둠.
- 물: `content.ts` `BOTTLE`(아이템 id와 칸 수·깨끗함), `BOTTLE_Q_MS`, `bottleId()`; 새 id `bottle_raw_1q/_3q`, `bottle_boiled_1q/_3q`(기존 id 유지, 라벨에 %). `returns`/`half` 필드 삭제. 시설 `collector`(`Placed.rainMs`, `FACILITIES.collector`, 레시피, `render.ts` 코드 그림). `RAIN_CATCH`와 'rain' 채우기 삭제(옛 저장의 진행 중 'rain'은 검증 통과, 완료 시 "채울 물병이 없다"로 안전 실패). 저장 형식 v25 상위 호환 확장, RULES 43, CONTENT 32.
- 검증: `npx tsc --noEmit` 통과, `npm test` 154/154(물·날씨 테스트를 새 규칙으로 교체), `npx playwright test` 105 통과·2 건너뜀.
- 미검증: 빗물 받이 그림을 화면에서 직접 보지 않음(타입·단위 테스트만), 실기기. 수치 전부 [임시].

## 쉼터·잠자리 행동과 효과 표시 (2026-12-06)
- 사용자 지적: 쉼터에 따로 행동이 없다. 효과(잠 회복 1.4배, 비·추위 막기)는 원래 곁에 서면 자동이었지만 화면에 안 보였음.
- 변경: `Simulation.primary`가 쉼터·잠자리에 'rest'를 돌려 행동 버튼이 '쉬기'(쉬기 창 열기). 효과 반경(1칸) 밖에서 누르면 "바짝 붙어야 효과가 있다" 안내. `restBoosts()`(restQuality와 같은 검사), `sheltered()` 추가. HUD 지형 줄에 '쉼터 안', 쉬기 창에 "지금 받는 효과: 간이 쉼터(회복 1.4배)…". 규칙 수치 변화 없음(RULES 그대로).
- 검증: `npx tsc --noEmit` 통과, `npm test` 154/154, `npx playwright test` 106 통과·2 건너뜀·1 실패(rescue.spec 저장 복원 확인, 전체 병렬에서만; chromium 단독 재실행 6/6 통과, 이번 변경과 무관해 보임). 새 E2E: 쉼터 앞 행동 버튼 → 쉬기 창 효과 문구, HUD '쉼터 안'.

## 소유자 Part 1 그림 묶음 적용 (2026-12-06)
- 사용자 제공 `project_wilderness_part1_core_fx_ui.zip`(소유자 제작) → `art/source/owner_part1`. 아틀라스를 이 묶음으로 다시 만듦(197프레임, 1024×512).
- 교체: 탐사대원 8방향(SpriteCook 시트 대체), 지형 9종(64px 사분면), 나무(활엽수 3+키 큰 나무)·야자 2·섬유 수풀 3·열매 덤불·돌·나뭇가지, 모닥불(꺼짐/타는 3프레임 순환)·쉼터·잠자리·구조 신호·버려진 작업 캠프·탐사대 야영지·높은 바위·폐허 2종·내려놓은 물건. SpriteCook 그대로: 추락 잔해·멧돼지·동료. 코드 그림 그대로: 빗물 받이·보관함·물가 표시.
- 지형 경계: `woodland.ts` `EDGE_RULES`/`groundEdge`(네 변+외딴 대각선 8비트). 숲 잎 테두리→물·얕은 물길(water_shore)·개활지(forest_edge), 진흙 테두리→숲(mud_edge), 모래→바다(coastline_sand). 렌더러가 바닥 첫 타일 위에 덮개를 합성해 경계 타일을 미리 만든다.
- 효과(`Renderer.effects`): 타는 모닥불 불빛(가산 혼합)·연기·불꽃, 쉬기/잠 Zzz, 경계·돌진 멧돼지 '!', 물·얕은 물길을 걸을 때 물 튐, 출혈 중 핏방울. 비·폭우는 묶음 프레임(CSS, 3프레임).
- UI 아이콘: HUD 시각(낮/밤), 날씨, 증상별(갈증·허기·피로·배탈·체온·젖음·쇠약·부상). 잉크색으로 어둡게 칠해 픽셀 그대로.
- 수정한 버그: Phaser `setTexture`가 프레임 기준점을 원점으로 바꿔 시설이 두 번 밀려 그려짐 → `setOrigin(0)`. 증상 span에 `dataset`을 Object.assign 하면 예외로 HUD 갱신이 멈춤 → 따로 지정.
- 검증: `npx tsc --noEmit` 통과, `npm test` 154/154(경계 테스트를 새 규칙으로), `npx playwright test` 107 통과·2 건너뜀. 임시 캡처(chromium Pixel 7 가로)로 야영 장면·해안·폐허 화면 확인.
- 미사용·미검증: 밤 어둠·손전등 빛 그림, 발자국·반짝임, 32px 타일·안쪽 모서리 조각. 실기기 확인 없음. 폐허 그림(돌 아치)은 설정('낡은 조사 시설')과 결이 조금 다름.
