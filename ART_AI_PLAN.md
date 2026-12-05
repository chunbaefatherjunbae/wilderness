# AI 생성 그래픽 계획 — 2026-12-06

2026-12-06 후속 결정으로 제작 방향을 **외부 환경 에셋 활용·수정, 캐릭터 직접 픽셀 제작, 부족한 오브젝트 추가 제작**으로 변경했다. UI는 현재 구현을 사용한다. 이 문서는 이전 AI 시범의 재현 기록이다. 최신 후보, 라이선스, 비교 결과와 적용 범위는 [혼합 제작 검토](art/direction/README.md)를 참고한다.

## AI 그림을 그대로 못 쓰는 이유와 대응
| 문제 | 대응 |
|---|---|
| 픽셀 격자가 들쭉날쭉하고 경계가 흐림(진짜 픽셀아트가 아님) | 크게 생성 → 처리 스크립트로 목표 크기에 맞춰 최근접 축소 + 팔레트 고정 |
| 배경이 투명하지 않음 | 단색 배경(#FF00FF)으로 생성 요청 → 스크립트가 투명 처리 |
| 그림마다 스타일·색이 다름 | 모든 프롬프트에 같은 스타일 문구, 첫 결과물을 참조 이미지로 계속 사용, 팔레트 고정 |
| 타일 이음새가 맞지 않음 | "seamless tileable" 요청 + 스크립트가 3×3 반복 미리보기로 이음새 확인 |
| 8방향 걷기 애니메이션 일관성이 낮음 | 처음엔 4방향(좌우는 반전) 정지+걷기 2프레임으로 시작, 임시 대체임을 표시(A02). 8방향은 스타일 확정 후 |

## 3종 시범 적용 — 2026-12-06

- 내장 ImageGen으로 숲 바닥 32×32, 나무 72×72, 남향 정지 24×36 프레임을 제작했다. 생성 원본과 프롬프트는 [자산 기록](art/ASSETS.md)에 있다.
- `node art/tools/build-pilot.mjs`를 실행하면 기존 Playwright Chromium으로 정리한 PNG, 3×3 반복 이미지, `public/art/pilot.png` 및 `pilot.json`을 다시 만든다. Playwright 브라우저가 없는 환경은 `npx playwright install chromium`으로 이 프로젝트의 브라우저를 설치한다.
- `npm run build` 후 로컬 게임을 `?art=pilot`로 열면 숲 타일 변형 0, 나무 변형 0, 남향 정지 포즈에 적용된다. 시작 방향은 서향이므로 실제 플레이에서는 아래로 이동한 뒤 입력을 놓으면 새 포즈를 볼 수 있다. 고정 시드와 위치로 비교하려면 `WILDERNESS_ART_CAPTURE=after npm run test:e2e -- tests/e2e/art.spec.mjs --workers=1`을 실행한다. 캡처는 `art/review/`에 저장된다.
- 다른 변형과 이동 중 프레임은 기존 렌더러를 사용한다. 다음 검토는 iPhone 14 실기기에서의 대비, 나무 크기 및 수관 차폐다. 결과와 사용자 스타일 승인을 바탕으로 확대 제작 대상을 정한다.

## 승인 후 확대 제작 후보
| 이름 | 최종 크기(px) | 내용 | 비고 |
|---|---|---|---|
| tile_forest ×4 | 32×32 | 정글 바닥(낙엽, 흙, 이끼) 변형 4개 | seamless |
| tile_clearing ×4 | 32×32 | 풀이 낮은 개활지 | seamless |
| tile_water ×4 | 32×32 | 탁한 강물 | seamless |
| tree ×4 | 72×72 | 위에서 본 정글 나무(수관+줄기 밑동) | 기준점: 줄기 아래 중앙 |
| player 4방향 × 2프레임 | 24×36 | 탐사대원(카키 셔츠, 배낭), 현실 비율 | 기준점: 발 아래 중앙 |
| fruit_red, fruit_yellow | 48×40 | 열매 달린 덤불. **작은 화면에서 색이 확실히 구분** | 독열매 규칙과 직결 |
| stone, branch | 48×40 | 바닥의 돌 / 마른 가지 | |

### 공통 스타일 문구(모든 프롬프트 앞에)
> top-down orthographic pixel art for a realistic jungle survival game, muted natural colors, low saturation, humid atmosphere, no outlines in pure black, no cute chibi proportions, crisp pixels, single object centered on a solid #FF00FF magenta background, no shadows outside the object, no text

### 예시
- 지형: `… seamless tileable 32x32 texture of jungle floor with fallen leaves, damp soil and moss, viewed from directly above`
- 캐릭터: `… expedition member in a khaki shirt and small backpack, realistic proportions, walking pose facing down (toward the camera), viewed from top-down 3/4 angle, sprite sheet of 2 walking frames side by side`
- 열매: `… low jungle bush with clusters of small bright red berries` / `… with clusters of small yellow berries`

## 기록 형식 (`art/ASSETS.md`)
| 파일 | 도구/모델 | 생성일 | 프롬프트 | 수정 내용 | 약관 확인 |
