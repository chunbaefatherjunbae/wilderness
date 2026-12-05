# PROJECT WILDERNESS / P0 기술 프로토타입 v0.0.2

현재는 완성된 게임이 아니라 **P0 부분 구현(인수 미완료)** 이다. 기존 6개 명세는 v0.1 기준선이며, 초기 구현 상태는 `P0_STATUS.md`, v0.0.2 검증 결과는 `P0_VALIDATION_v0.0.2.md`, 이후 안정화 작업 기록은 `P0_WORKLOG.md`를 참조한다. MNTRK와 독립이다.

## 실행 (Mac / PC)
ZIP을 풀고 `PROJECT_WILDERNESS` 폴더에서 터미널을 연다.

```sh
python3 -m http.server 8080 --directory dist
```

브라우저에서 http://localhost:8080/ 를 연다. `dist`는 이미 빌드되어 있어 실행에는 npm 설치가 필요하지 않다. 서버는 실행한 터미널에서 Ctrl+C로 중지한다. HTML을 파일로 직접 열면 모듈/저장/서비스 워커 제약이 있으므로 HTTP로 제공한다. 모바일 테스트는 같은 사설 네트워크의 로컬 HTTP로 화면/입력을 확인할 수 있으나 서비스 워커/PWA 오프라인은 신뢰할 수 있는 HTTPS origin에서 시험해야 한다. 기지/군 네트워크에 서비스를 임의 배포하지 않는다. 외부 배포는 이 작업에서 수행하지 않았다.

- 가로 화면. 터치: 좌측 조이스틱, 우측 행동, 길게 누르기 메뉴. 데스크톱: WASD 또는 방향키, E, Esc.
- 새 탐사에서 시드 입력 가능. 가까운 물체 채집/조사. 가방 및 현황. 자동 저장 시도. 새 게임은 기존 회차 교체 확인.
- 시뮬레이션 단위는 임시 논리 좌표, 게임 하루 20분 기준. 시간 배율 선택과 실제 거리, 완결 생존 및 구조 시스템은 미구현.
- 테스트용 픽셀 스타일 그래픽은 코드로 생성한 원본 임시 자산이며 최종 아트가 아니다.

## 개발
```sh
npm install
npm test            # 빌드 + Node 단위 테스트
npx playwright install chromium webkit   # 최초 1회, 브라우저 다운로드
npm run test:e2e    # 빌드 + Playwright E2E (Chromium·WebKit, 가로 기기 5종 레이아웃)
```
- 구조: `src/{core,world,simulation,storage,presentation,app}`, 단위 테스트 `tests/*.test.mjs`, E2E `tests/e2e/*.spec.mjs`. E2E 서버는 `python3 -m http.server`로 `dist`를 제공한다.
- E2E는 데스크톱에서 모바일 화면을 흉내 낸 자동화이며 실제 iOS Safari / Android Chrome 검증, safe area(노치·홈 인디케이터) 검증을 대체하지 않는다.
- 외부 런타임 의존성 없음. 개발 의존성은 `package.json`에 정확한 버전으로 고정. Phaser는 여전히 우선 후보이며 현재의 Canvas 렌더러는 임시 어댑터다.
- 작업·검증 기록: `P0_WORKLOG.md`.
