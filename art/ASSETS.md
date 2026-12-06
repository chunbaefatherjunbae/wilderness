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

## Option A (소유자 제작, 2026-12-06)

[art/source/option_a](source/option_a)의 16장(캐릭터 앞·뒤 24×36, 활엽수 84×94, 섬유 수풀 36×36, 돌 10×8, 나뭇가지 22×10, 숲 바닥 64×64 2종과 32×32 사분면)은 프로젝트 소유자가 직접 만든 그림이다(사용자 확인 2026-12-06). 기준점·충돌 힌트는 같은 폴더의 `anchors.json`.
[build-wilderness.mjs](direction/build-wilderness.mjs)가 이 그림으로 `public/art/woodland.png/json`을 만들고, 없는 그림을 같은 팔레트·픽셀 크기로 파생한다: 캐릭터 옆모습(픽셀 배치)·걷기 프레임(다리 1px 들기)·대각선(앞·뒤 재사용)·좌우 반전, 나무·수풀·돌·나뭇가지 색 변형, 열매 덤불(섬유 수풀 아래쪽 + 열매), 숲 외 지형 바닥(숲 바닥 명도→색 램프). 파생 그림은 임시이며 소유자 그림이 오면 교체한다.
