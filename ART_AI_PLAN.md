# AI 생성 그래픽 계획 — 2026-12-06

결정: 인게임 그래픽은 AI 생성으로 준비한다(사용자, 2026-12-06). 기준은 ART_GUIDE A01(정밀 픽셀아트, 저채도 자연색, 과장 없는 인체 비율)과 A02(타일 32px, 투명 PNG 아틀라스).

## AI 그림을 그대로 못 쓰는 이유와 대응
| 문제 | 대응 |
|---|---|
| 픽셀 격자가 들쭉날쭉하고 경계가 흐림(진짜 픽셀아트가 아님) | 크게 생성 → 처리 스크립트로 목표 크기에 맞춰 최근접 축소 + 팔레트 고정 |
| 배경이 투명하지 않음 | 단색 배경(#FF00FF)으로 생성 요청 → 스크립트가 투명 처리 |
| 그림마다 스타일·색이 다름 | 모든 프롬프트에 같은 스타일 문구, 첫 결과물을 참조 이미지로 계속 사용, 팔레트 고정 |
| 타일 이음새가 맞지 않음 | "seamless tileable" 요청 + 스크립트가 3×3 반복 미리보기로 이음새 확인 |
| 8방향 걷기 애니메이션 일관성이 낮음 | 처음엔 4방향(좌우는 반전) 정지+걷기 2프레임으로 시작, 임시 대체임을 표시(A02). 8방향은 스타일 확정 후 |

## 진행 순서
1. **시범 세트 생성(사용자)**: 아래 목록을 생성해 `art/raw/`에 넣는다. 사용한 도구·날짜·프롬프트를 `art/ASSETS.md`에 기록(라이선스/약관 확인 포함 — AGENTS.md 규칙).
2. **처리 스크립트(개발)**: `art/raw` → 크기 맞춤·팔레트·투명 처리 → `public/art/` 아틀라스 PNG + JSON(이름/기준점/프레임). 개발 전용 도구라 게임 번들에는 포함하지 않는다. 의존성 추가가 필요하면 먼저 승인.
3. **렌더러 교체(개발)**: `render.ts`의 코드 그림(sprite/person/tile 함수)을 아틀라스 로드로 바꾼다. 그림 이름을 지금의 키(`entity:<kind><variant>`, `person:<facing>:<walk>`, 지형 순서 `TERRAINS`)에 맞춰 하나씩 교체 가능하게. 없는 그림은 기존 코드 그림으로 대체.
4. **iPhone 14 확인**: 시작 지점 한 화면을 실기기에서 보고 스타일 확정 → 나머지 대량 생성.

## 시범 세트 (1차)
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
