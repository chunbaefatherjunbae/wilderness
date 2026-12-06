# AI 생성 자산 기록

생성일은 2026-12-06(KST)이다. OpenAI Codex의 내장 ImageGen 도구를 사용했다. 호출 결과에 모델 ID와 버전이 표시되지 않아 세부 모델은 미확인이다. 네 건 모두 텍스트 프롬프트만 입력했다.

| 원본 | 원본 규격 | 최종 PNG | 후처리 |
|---|---:|---|---|
| [forest-floor.png](raw/forest-floor.png) | 1254×1254 | [32×32](review/forest-floor.png) | 최근접 샘플링, 양쪽 가장자리 2픽셀 보정, 숲 중간값과 저대비 7색 팔레트, 불투명 1024픽셀 |
| [rainforest-tree.png](raw/rainforest-tree.png) | 1263×1246 | [72×72](review/rainforest-tree.png) | 알파 임계치로 외곽 정리, 원본에서 마젠타 33픽셀 검출·제거, 66×55 영역에 최근접 배치, 15색 팔레트, 앵커 (36, 57) |
| [explorer-front.png](raw/explorer-front.png) | 1024×1536 | — | 첫 생성본. 정면 시점이 강해 재생성 |
| [explorer-front-refined.png](raw/explorer-front-refined.png) | 1024×1536 | [24×36](review/explorer-front.png) | 알파 임계치로 외곽 정리, 14×29 영역에 최근접 배치, 카키 셔츠 명도 보정, 12색 팔레트, 앵커 (12, 31) |

2026-12-06 OpenAI 공개 약관의 콘텐츠 소유권 조항과 공유 정책을 확인했다. 적용 법률이 허용하는 범위에서 OpenAI와 사용자 사이의 출력물 권리는 사용자에게 귀속된다. 세 자산은 외부 참조 이미지 없이 생성했고 이 기록에 AI 생성 사실을 표시했다. 별도 CC·MIT 라이선스 부여나 제3자 권리 확인은 수행하지 않았다. [OpenAI 이용약관](https://openai.com/policies/terms-of-use/#content) · [공유 및 공개 정책](https://openai.com/policies/sharing-publication-policy/)

## 실제 생성 프롬프트

### forest-floor.png

`transparent_background`는 `false`.

> Original production-ready hard-edged pixel-art game asset for a realistic, humid tropical rainforest survival simulation. Orthographic overhead camera, looking down enough to see the tops of heads and tree crowns but with a slight screen-facing tilt for upright subjects. Muted natural forest olive, deep wet greens, dark earthen umber, warm grey and khaki. Soft upper-left lighting, short controlled dark accents, no cast shadow beyond the subject. Flat indexable color clusters, strong stair-step edges, purposeful pixels on one coarse square grid, no antialiasing, no gradients, no dithering noise, no pure black outlines, no writing, no framing, no photo, no isometric projection, no fantasy styling. Render enlarged with crisp nearest-neighbor pixel edges. Generate exactly one opaque, perfectly square, edge-to-edge seamless repeating 32 × 32 logic-pixel tile of damp jungle ground, vertically viewed. Weathered olive-brown damp soil, dull fine moss and tiny scattered dull brown leaf litter. Broad quiet low-contrast texture, dark subdued olive-brown average, intentionally faint features, even value distribution across the entire square. Match opposite edges for repetition both axes. No dominant clumps, no landmarks, no roots, no big leaves, no centered composition, no border, no transparency.

### rainforest-tree.png

`transparent_background`는 `true`.

> Original production-ready hard-edged pixel-art game asset for a realistic, humid tropical rainforest survival simulation. Orthographic overhead camera, looking down enough to see the tops of heads and tree crowns but with a slight screen-facing tilt for upright subjects. Muted natural forest olive, deep wet greens, dark earthen umber, warm grey and khaki. Soft upper-left lighting, short controlled dark accents, no cast shadow beyond the subject. Flat indexable color clusters, strong stair-step edges, purposeful pixels on one coarse square grid, no antialiasing, no gradients, no dithering noise, no pure black outlines, no writing, no framing, no photo, no isometric projection, no fantasy styling. Render enlarged with crisp nearest-neighbor pixel edges. Generate exactly one isolated original tropical broadleaf rainforest tree sprite on transparent background, sized to survive as a 72 × 72 sprite. Show the broad irregular crown from above, overlapping asymmetrical rounded leaf masses in dark greens and a few restrained olive highlights, a small tree trunk and buttress roots visible below the canopy at bottom center. Compact crown spanning about 63 logic pixels wide and 46 high, narrower rooted base, no surrounding ground or shadows beyond the tree, central trunk foot easy to identify. Use 10 to 16 distinct colors and clusters of leaf shapes readable at final size. The tree is a single sprite.

### explorer-front.png

`transparent_background`는 `true`.

> Original production-ready hard-edged pixel-art game asset for a realistic, humid tropical rainforest survival simulation. Orthographic overhead camera, looking down enough to see the tops of heads and tree crowns but with a slight screen-facing tilt for upright subjects. Muted natural forest olive, deep wet greens, dark earthen umber, warm grey and khaki. Soft upper-left lighting, short controlled dark accents, no cast shadow beyond the subject. Flat indexable color clusters, strong stair-step edges, purposeful pixels on one coarse square grid, no antialiasing, no gradients, no dithering noise, no pure black outlines, no writing, no framing, no photo, no isometric projection, no fantasy styling. Render enlarged with crisp nearest-neighbor pixel edges. Generate exactly one full-body standing front-facing civilian rainforest expedition member sprite, down-camera/south-facing, arms at sides, feet planted symmetrically, transparent background. Readable at 24 × 36 logic pixels with an opaque figure about 16 pixels wide and 30 tall; adult with realistically small head, long legs, distinct boot shapes and no bulky shoulders. Slight overhead view reveals head top and shoulders and still shows face, front of torso and both feet. Worn medium-light khaki field shirt, dark warm grey long trousers, dark hiking boots, understated olive small backpack peeking behind shoulders and muted straps. Clear warm skin and shirt values stand out against dark moss. No weapon, no military equipment, no inventory, no badge, no shadow, no additional pose. Use about 12 deliberate colors.

### explorer-front-refined.png

`transparent_background`는 `true`.

> Generate one isolated original SPRITE for a pixel-art rainforest survival game, of a realistic adult civilian field explorer standing at rest facing screen-down (south). IMPORTANT: orthographic TOP-DOWN three-quarter view looking downward at roughly a 55-degree depression angle, show substantially more top of short dark hair and shoulders/backpack than face, foreshorten the torso/legs naturally. Absolutely no eye-level portrait and no stylized big head; use realistically small head clustered within 4–5 logic pixels, narrow build, open space between planted hiking boots, arms at sides. Single 24 × 36 logical pixel frame, character around 14 pixels wide and 30 tall, rendered enlarged as strict flat pixel clusters with hard stepped edges, roughly 12 colors. Medium-light dusty khaki short-sleeved shirt, dark brown-grey trousers and boots, small olive backpack behind the shoulders, warm subdued skin. Soft upper-left lighting. Clear silhouette at 1×, transparent background, no gradients, no highlights outside the silhouette, no glow, no halo, no cast shadow, no other objects, no text, no weapon. The whole figure is visible.

## 캐릭터 완성 묶음 A-v3 (소유자 제작, 2026-12-06, 현재 사용)
- `art/source/owner_chars_a3/`: 직업 11종 전용 모습(8방향 × 정지·걷기 2), 탐험가 행동 7종(채집·낚시·휴식·수면·부상·마시기·짐 나르기, 좌우 2프레임), 동료(누움·앉음 좌우; 8방향 이동은 아직 미사용). 24×36, 바닥 기준점은 `anchors.json`.
- 게임: 플레이어는 고른 직업 모습, 행동 중에는 탐험가 행동 자세(직업별 행동 자세가 생기기 전까지 [임시]). SpriteCook 동료 누움/앉음은 이 묶음으로 교체.

## Part 1 핵심 묶음 (소유자 제작, 2026-12-06, 현재 사용)

[art/source/owner_part1](source/owner_part1)의 185장(탐사대원 8방향 서기·걷기 24×36, 지형 9종 32/64px 무늬 타일과 경계 덮개 48장, 나무 6·수풀 5·소품 5, 시설·지형지물 12종, 효과 30장, 12×12 UI 아이콘 16장, 미리보기 2장, `anchors.json`)은 프로젝트 소유자가 직접 만든 그림이다(사용자 확인 2026-12-06, "내가 만들었어"). [build-wilderness.mjs](direction/build-wilderness.mjs)가 아틀라스(`public/art/woodland.png/json`)로 묶고, UI 아이콘은 `public/art/ui`, 비·폭우 프레임은 `public/art/fx`로 복사한다. 파생은 좌우 반전과 열매 덤불의 약한 색 변형뿐. 쓰지 않는 것: 32px 무늬 타일(64px 타일의 사분면을 씀), 경계 덮개의 안쪽 모서리(corner_in, 두 변 조합으로 대신), 밤 어둠·손전등 빛(기존 시야 그림자가 규칙과 맞물려 있어 유지), 발자국·반짝임(붙일 자리 미정).

## Option A (소유자 제작, 2026-12-06, 이제 쓰지 않음)

[art/source/option_a](source/option_a)의 16장(캐릭터 앞·뒤 24×36, 활엽수 84×94, 섬유 수풀 36×36, 돌 10×8, 나뭇가지 22×10, 숲 바닥 64×64 2종과 32×32 사분면)은 프로젝트 소유자가 직접 만든 그림이다(사용자 확인 2026-12-06). 기준점·충돌 힌트는 같은 폴더의 `anchors.json`.
[build-wilderness.mjs](direction/build-wilderness.mjs)가 이 그림으로 `public/art/woodland.png/json`을 만들고, 없는 그림을 같은 팔레트·픽셀 크기로 파생한다: 캐릭터 옆모습(픽셀 배치)·걷기 프레임(다리 1px 들기)·대각선(앞·뒤 재사용)·좌우 반전, 나무·수풀·돌·나뭇가지 색 변형, 열매 덤불(섬유 수풀 아래쪽 + 열매), 숲 외 지형 바닥(숲 바닥 명도→색 램프). 파생 그림은 임시이며 소유자 그림이 오면 교체한다.

## Gemini 1차 그림 (2026-12-07)

프로젝트 소유자가 Google Gemini로 [art/NEEDED.md](NEEDED.md) 규격에 맞춰 만든 102장. 원본은 [art/source/gemini_batch1](source/gemini_batch1)(미리보기 `previews/`).
아틀라스에 쓰는 것: 추락 잔해, 멧돼지 4방향 × 걷기·돌진 2프레임, 통발, 빗물 받이(빈 것/찬 것), 보관함, 물건 더미 9종, 오르기·캐기 자세, 손 횃불 불꽃, 까마귀, 모기. 기준점은 가장 아래 불투명 행 가운데(빌드 스크립트 `foot()`).
아직 안 쓰는 것: 나무·야자(소유자 그림 유지), 직업 공통 행동 자세 중 소유자 그림이 있는 것, 원숭이·바다거북·뱀(화면 표시 기능 없음), 젖은 모래 타일(물때 화면 표시 없음), 아이콘 12×12(가방이 글자 목록).
**약관**: Gemini 생성물 이용 조건은 소유자 계정의 Google 약관을 따른다. 법률 검토는 하지 않았다(미확인).
SpriteCook 잔해·멧돼지는 이 묶음으로 교체되어 아틀라스에서 빠졌다(원본은 보관).

## SpriteCook 임시 그림 (2026-12-06, 잔해·멧돼지는 2026-12-07 Gemini로 교체)

SpriteCook MCP(무료 요금제 계정)로 텍스트 프롬프트만 넣어 생성했다(참조 이미지 없음). 원본은 [art/source/spritecook](source/spritecook), asset_id·sha12는 같은 폴더 `spritecook-assets.json`. 크레딧 40 전부 사용(6×6 + 2 + 2).

| 파일 | 모델 | 크기 | 아틀라스 키 | 후처리(`build-wilderness.mjs`) |
|---|---|---:|---|---|
| tree.png | gpt-image-2 low | 100×100 | `entity:tree0-3` (소유자 나무 대체, 사용자 승인) | `mute()` 채도·명도 낮춤 + 기존 색 변형 3종, 기준점 = 가장 아래 행 중앙 |
| palm.png | pixel-engine-image-v1 | 72×72 | `entity:palm0-3` | `mute(.85,.35)`, 반전·색 변형 |
| wreck.png | pixel-engine-image-v1 | 96×80 | `entity:wreck` | `mute(.85,.2)`, 기준점 (48, 60). 1차본(풀밭 바닥 포함)은 버림 |
| boar.png | pixel-engine-image-v1 | 32×20 | `animal:boar` | 없음, 기준점 (16, 18) |
| mate-lying.png | pixel-engine-image-v1 | 40×20 | `mate:down` | 없음, 기준점 (20, 14) |
| mate-sitting.png | pixel-engine-image-v1 | 24×28 | `mate:sit` (치료 후) | 없음, 기준점 (12, 27) |
| player-sheet.png | gpt-image-2 low | 254×144 (4방향 한 줄) | `person:0-7:idle/0/1` (소유자 탐사대원 대체, 사용자 승인) | 빈 열로 4명 분리 → 키 36px로 다수결 축소(원본 색 유지) → 외곽 다시 칠함 → 18×38 프레임, 걷기는 다리 아래 1/3 한쪽을 1px 들기. 대각선은 앞/뒤 재사용 |

**약관 확인(2026-12-06)**: [SpriteCook Terms](https://spritecook.ai/terms)(시행 2026-11-12) 6조는 생성물을 "use, reproduce, and distribute" 할 수 있다고 허용한다. [요금 페이지](https://www.spritecook.ai/pricing) FAQ: 모든 요금제(무료 포함)에서 상업적 이용 가능, 크레딧 표기 불필요. 주의: 약관은 소유권을 명시하지 않고, 결과물이 고유하거나 비침해임을 보증하지 않으며(12조), 7조는 일반 사용을 넘는 대량 다운로드를 금지한다 — 그래서 게임에 쓰는 6장만 저장소에 둔다. 모델 제공사(OpenAI 등) 정책도 적용된다(8조). 법률 검토는 하지 않았다.

**알려진 차이**: SpriteCook 그림은 검은 외곽선이 있고 소유자 그림(탐사대원·수풀·돌)은 없다. 앉은 동료는 머리가 탐사대원보다 크다. 해안 모래 경계 타일은 크레딧 부족으로 미교체. 플레이어 얼굴은 축소로 뭉개짐(임시). 소유자 그림(수풀·돌·나뭇가지)은 외곽선이 없어 화풍 차이가 남음.
