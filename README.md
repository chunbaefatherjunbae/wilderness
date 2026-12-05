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
npm test
```
v0.0.2 작성 환경에서는 npm registry DNS가 실패했다. 2026-12-05 로컬 Mac(Node 26.12.0, npm 11.20.0)에서 `npm install` 성공, `package-lock.json`(TypeScript 5.8.3) 생성, `npm test` 13/13 PASS. 소스는 TypeScript 내장 포매터로 줄 단위 포맷팅했으며 기존 코드와 AST 구조 동일함을 확인했다(동작 변경 없음, SW 캐시 해시만 변경). 외부 런타임 의존성 없음. Phaser는 여전히 우선 후보이며 현재의 Canvas 렌더러는 임시 어댑터다.

브라우저 테스트(로컬에서 Python Playwright 설치 후):
```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/browser_test.py
```
`CHROMIUM_PATH` 환경 변수로 기존 Chromium 경로 지정 가능. 자동화는 실제 모바일 단말 검증을 대체하지 않는다. 브라우저 테스트는 본 환경의 URL 차단 정책으로 최초 접속에서 중단됐고 이후 assertion은 미검증이다. v0.0.2에서는 Node 자동 테스트 13개가 통과했다.
