# 환경 에셋과 탐사대원 시안 검토

2026-12-06 KST · 방향 비교 및 로컬 1차 적용 기록

## 1차 적용

기본 로컬 빌드에서 Redshrike 숲 바닥, 나무·수풀·돌과 B안 탐사대원을 표시한다. B안은 하체 색면을 밝히고 8방향마다 정지 1장과 보행 2장을 배치했다. 기존 `(12, 31)` 발 앵커로 정렬한다. 나무·수풀은 크기 및 색 변형을 사용한다. 숲 타일은 개활지·진흙·물·여울에 닿는 변을 렌더링에서만 처리하며, 한 타일에서 서로 다른 지형이 맞닿으면 물 → 여울 → 진흙 → 개활지 순으로 선택한다. 다른 지형의 전체 이미지 교체와 별도 수관 레이어는 후속 작업이다.

`node art/direction/build-assets.mjs` → `node art/direction/build-woodland.mjs` → `npm run build` 순서로 재현한다. `public/art/woodland-credits.txt`는 빌드와 서비스 워커 캐시에 포함된다. `?art=classic`으로 코드 그래픽 기준판을, `?art=pilot`으로 이전 AI 시범을 비교할 수 있다.

[낮 캡처](captures/chromium-woodland-day.png) · [밤 캡처](captures/chromium-woodland-night.png) · [숲 경계 캡처](captures/chromium-woodland-edge.png) · [24개 정지·보행 프레임](captures/woodland-poses.png)

## 방향 비교 기록

**B안(완만한 탑다운)을 추천한다.** STUDIO × JOBS 참고 이미지의 작은 머리, 긴 팔다리, 직선 실루엣과 넓은 색면을 유지하면서 머리 윗면과 어깨가 보인다. 1×에서 카키 상의가 시선을 잡고, 팔다리가 A보다 읽히며 C보다 길게 느껴진다. 환경은 Redshrike의 어두운 32px 숲 에셋을 배포 가능한 후보로 검토했다. 정글을 위해서는 잎·목재 색과 수관 변형을 더 조정해야 한다.

## 환경 에셋과 라이선스

| 에셋 | 프로젝트 적용 판단 | 확인 범위 |
|---|---|---|
| Immunity · Forest Top-Down Pixel 32x32 Tileset v1.1 | 시각 기준. 게임 내 편집·개인 및 상업 사용은 허용한다. 수정 여부와 관계없이 에셋 재패키징·재배포를 금지한다. 공개 GitHub에 PNG·Aseprite·파생 아틀라스 포함은 재배포에 해당한다. GitHub Pages의 직접 요청 가능한 PNG와 PWA 캐시를 위한 예외는 명시되지 않아 적용 대상에서 보류했다. | [제작자 페이지와 이용 범위](https://immunitys.itch.io/resurected-rpg-tile) · [v1.1 수정 기록](https://immunitys.itch.io/resurected-rpg-tile/devlog/383982/sprite-fix) |
| Stephen Challener (Redshrike) · 32x32 (and 16x16) RPG Tiles—Forest | CC BY 3.0. 제작자·지정 크레딧·원본과 라이선스 링크·변경 사항을 표시하면 공개 저장소 및 Pages에서 공유하고 수정할 수 있다. 녹색이 어둡고 잎과 뿌리가 선명해 조합 화면에 사용했다. | [제작자 게시물](https://opengameart.org/content/32x32-rpg-tiles-forest-and-some-interior-tiles) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| Luis Zuno (ansimuz) · Trees & Bushes | CC0. 식생 보충 후보. 배포·수정 가능하다. 나무·수풀 PNG 및 PSD로 구성되어 지면·연결 타일은 다른 소스가 필요하다. | [제작자 게시물](https://opengameart.org/content/trees-bushes) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |

Immunity의 공식 무료 다운로드 경로에서 ZIP을 받아 프로젝트 바깥 임시 디렉터리에서만 열었다. 공개 페이지는 같은 버전의 ZIP과 RAR을 제공한다. 검토한 ZIP SHA-256은 `dedfb75e8d1979362ad270ca83f271b4cc9772b96fef6ada07ba7f97aa2a30bd`이다. 총 15개 파일이며 Aseprite 8개, PNG 7개, 별도 라이선스 텍스트는 0개였다. 아래 오브젝트 크기는 시트 전체 크기와 구분하기 위해 알파 128 이상인 경계를 표본 측정했다.

| ZIP 내 PNG | 실제 시트 크기 | 구성 및 엔진 호환 검토 |
|---|---:|---|
| `Grass.png`, `Grass 2 layer.png` | 각각 1024×512 | 32px 논리 타일, 기본 잔디와 굴곡 있는 색 경계, 장식용 잎·꽃과 흙색 패치. 모서리와 경계용 그림은 있으나 바로 읽을 Tiled/Wang 규칙 파일은 없다. |
| `Plants.png` | 1024×1024 | 제작자 목록의 6종 나무, 작은 나무 2종, 수풀 5종과 색상 변형, 그루터기. 녹색 나무 표본 109×189와 84×110, 수풀 표본 33×23과 53×46. 한 타일로 자르지 않고 독립 스프라이트와 밑동 기준점이 필요하다. |
| `PlantShadow.png` | 512×512 | 식생 그림자 분리 시트. 그림자 원점·합성 순서를 정해야 한다. |
| `Props.png` | 512×512 | 벽 조각·유적·돌 등. 암석 표본 29×28 및 59×70. 작은 돌과 높이 있는 암석의 스케일을 구분해야 한다. |
| `Wall.png`, `portal-Sheet.png` | 2048×1024, 3264×112 | 벽 시트와 포털 애니메이션. 이번 검증 대상은 숲 지면·수풀·나무·돌이다. |

## 캐릭터와 조합 화면

첨부 이미지의 비례와 색면을 참고해 24×36 격자에 독립적인 탐사대원을 직접 작성했다. 세 안의 발 앵커는 `(12, 31)`이고 순수한 검정 외곽선과 별도 투사 그림자는 쓰지 않았다. [원본 픽셀과 7× 비교 시트](captures/explorers-comparison.png)

| 안 | 실루엣 높이·색 수 | 장점·제약 | 결과 |
|---|---|---|---|
| A · 긴 비례 | 30px · 8색 | 좁고 긴 팔다리, 단순 정면. 참고 이미지에 가장 가까운 비례. 지면에 수직으로 선 인물이 배경보다 눈높이에 가까워 보인다. | [PNG](sprites/explorer-a.png) · [인게임](captures/iphone14-a.png) |
| B · 완만한 탑다운 | 29px · 11색 | 머리 윗면과 양 어깨를 보여 준다. 밝은 카키 상체와 긴 실루엣의 균형이 좋다. 야간의 바지와 신발은 대비가 약하다. | [PNG](sprites/explorer-b.png) · [인게임](captures/iphone14-b.png) |
| C · 높은 탑다운 | 27px · 12색 | 머리 윗면과 배낭의 노출이 가장 크고 몸통이 읽히기 쉽다. 넓은 어깨와 짧아진 하체로 참고 이미지의 가느다란 비례가 약해진다. | [PNG](sprites/explorer-c.png) · [인게임](captures/iphone14-c.png) |

- 같은 `art-pilot` 시드, 주간·야간 `(25008, 25989)`, 수관 검증 `(25008, 25947)`에서 캡처했다. iPhone 14 WebKit 에뮬레이션 750×340 CSS px, 확대율 1.0. Pixel 7 Chromium 에뮬레이션 863×360 CSS px, DPR 2.625에서 기존 카메라의 정수 스케일 반올림에 따라 약 1.143 CSS px/world px. 기기별로 기준판과 시안을 같은 배율로 비교했다. [iPhone 14 기준판](captures/iphone14-current.png) · [이전 시범판](captures/iphone14-previous-pilot.png) · [Pixel 7 기준판](captures/pixel7-current.png) · [Pixel 7 B안](captures/pixel7-b.png)
- 나무 크롭 중 불투명 표본 83×87을 66×70으로 최근접 축소해 수관 간 틈을 확보했다. 뿌리의 붉은 기를 낮췄다. 현재도 같은 수관 모양이 반복되고 그늘에서 탐사대원의 하체가 약하다. 3종 이상의 수관 실루엣과 야간 대비 테스트가 필요하다. [B안 야간](captures/iphone14-b-night.png) · [B안 수관](captures/iphone14-b-canopy.png)
- 테스트 프로그램이 Phaser의 기존 타일 인덱스·카메라·Y 깊이·HUD를 사용해 위 화면을 렌더링했다. 시안에서 숲 바닥 슬롯 6개에 출처의 32px 타일 4종을 매핑하고 나무·수풀·돌 텍스처를 적용했다. 수관 검증에서 원본 알파 0.35가 적용됐고, 테스트 회차 저장에서 위치·방향·설정이 일치했다. [캡처 측정값](captures/capture-data.json)
- 숲 바닥 4종의 모든 조합에서 맞닿는 변의 평균 RGB 거리는 최댓값 2.06, 타일 내부 인접 픽셀 평균은 4.40이었다. 같은 숲 타일끼리의 검증이며, 숲과 개활지·물가 사이에는 별도 연결 자산과 인접 지형 매핑이 필요하다.

## 적용 설계와 추가 자산

- `src/presentation/render.ts`에서 승인 아틀라스와 프레임 메타데이터를 읽고, 논리 지형을 샘플링해 연결 가장자리의 시각 프레임만 선택한다. 경계는 인접 청크의 `world.terrain`을 읽어 정하므로 방문 순서와 무관하다. 시각 변형 수를 추가해도 월드 시드, 생성 또는 충돌 규칙은 유지한다.
- 나무 앵커의 깊이는 밑동 Y, 플레이어의 깊이는 발 Y다. 조합 화면의 나무 앵커 `(30, 67)`은 기존 나무 `(36, 57)`과 다르다. 나무가 커지면 현재 고정 수관 범위 `±30`, `-47..+3`과 청크 여백 `72px`을 다시 검토한다. 이번 화면은 실제 수관 한 지점의 페이드 결과를 확인했다.
- 별도 자산 변환 스크립트와 `public/art/`에 결과 아틀라스 및 출처를 배치하면 기존 `build.mjs`가 복사·해시·서비스 워커 사전 캐시를 처리한다. 선택적 비교 모드를 제품에 남길 경우 `src/app/main.ts`의 진입 점을 검토한다. 회귀 검증은 `tests/e2e/art.spec.mjs`에서 기존 방향·걷기, 청크, 오프라인·저장 동작을 다룬다.
- 다음 제작 순서는 32px 숲·개활지·진흙·물가 연결 타일, 나무·수풀 변형과 그림자, 8방향 이동 프레임이다. 그다음 구현된 붉은·노란 열매, 나뭇가지, 높은 바위, 폐허, 모닥불·쉼터, 구조 표식, 드롭 순으로 채운다. 머리·옷·장비는 같은 발 앵커와 논리 격자를 기준으로 개별 편집할 수 있다. 조합 엔진은 확정 이후 필요에 맞춰 판단한다.

## 재현과 크레딧

`node art/direction/build-assets.mjs`로 PNG 및 프레임 JSON을, `node art/direction/capture.mjs`로 캡처를 만든다. 현재 `dist/`와 프로젝트의 Playwright Chromium·WebKit이 필요하다. 검증 스크립트는 로컬 브라우저에서 모듈을 주입하며 일반 빌드 파일을 쓰지 않는다. 실기기 Safari·Chrome, 신규 아틀라스의 제품 PWA 배포, 전체 이동 애니메이션은 이번 시범 범위 밖이다.

환경 원본 **32x32 (and 16x16) RPG Tiles—Forest and some Interior Tiles**, Stephen Challener (Redshrike) 및 Open Surge 팀, Gaurav Munjal 커미션, OpenGameArt.org 게시. 소스 `dark_forest.png`에서 잘라 흰 매트를 제거하고, 지면·식생·암석의 색과 대비를 조정했으며 나무를 최근접 축소했다. 조합 캡처의 환경 그림에도 같은 출처와 CC BY 3.0이 적용된다. [원본](https://opengameart.org/content/32x32-rpg-tiles-forest-and-some-interior-tiles) · [Open Surge 팀](http://opensnc.sourceforge.net) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
