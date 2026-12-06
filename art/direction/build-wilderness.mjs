// Builds public/art/woodland.png/json from the owner-made Part 1 pack (art/source/owner_part1: explorer 8 directions,
// 9 terrains + transition overlays, trees, bushes, props, facilities, effects) plus the Gemini batch 1 art for what it
// does not cover (art/source/gemini_batch1: wreck, boar, facilities, item piles, climb/dig poses, small effects). Also copies the pack's UI icons and
// rain/storm overlay frames to public/art/ui and public/art/fx. Run: node art/direction/build-wilderness.mjs
import { readFile, writeFile, readdir, copyFile, mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const pack = new URL('../source/owner_part1/', import.meta.url);
const out = new URL('../../public/art/', import.meta.url);
const anchors = JSON.parse(await readFile(new URL('anchors.json', pack), 'utf8')).assets;
const images = {};
// Pack files by base name (unique across its folders), e.g. images.tree_palm_01, images.tile_forest_01_64.
for (const dir of ['characters/explorer_8dir', 'nature/trees', 'nature/bushes', 'props', 'facilities', 'effects', 'tiles/transitions_32px'])
  for (const f of await readdir(new URL(dir + '/', pack))) if (f.endsWith('.png')) images[f.replace('.png', '')] = (await readFile(new URL(`${dir}/${f}`, pack))).toString('base64');
for (const f of await readdir(new URL('tiles/64px_seamless/', pack))) images[f.replace('.png', '_64')] = (await readFile(new URL('tiles/64px_seamless/' + f, pack))).toString('base64');
const anchorOf = {};
for (const [k, v] of Object.entries(anchors)) if (v.anchor) anchorOf[k.split('/').pop().replace('.png', '')] = v.anchor;
// Owner character pack A-v3 (2026-12-06): one look per profession (8 dirs x idle/2 walk), explorer action poses, the companion.
const chars = new URL('../source/owner_chars_a3/', import.meta.url);
for (const [k, v] of Object.entries(JSON.parse(await readFile(new URL('anchors.json', chars), 'utf8')).assets)) {
  const name = 'c3_' + k.split('/').pop().replace('.png', '');
  images[name] = (await readFile(new URL(k, chars))).toString('base64');
  anchorOf[name] = v.anchor;
}
// Gemini batch 1 (2026-12-07, art/ASSETS.md): facilities, wreck, 4-way boar, item piles, climb/dig poses, torch flame, crows, mosquitoes.
const gem = new URL('../source/gemini_batch1/', import.meta.url);
for (const f of await readdir(gem)) if (f.endsWith('.png')) images['g_' + f.replace('.png', '')] = (await readFile(new URL(f, gem))).toString('base64');
await mkdir(new URL('ui/', out), { recursive: true });
await mkdir(new URL('fx/', out), { recursive: true });
for (const f of await readdir(new URL('ui_icons_12px/', pack))) if (f.endsWith('.png')) await copyFile(new URL('ui_icons_12px/' + f, pack), new URL('ui/' + f.replace('ui_', ''), out));
for (const f of ['rain_01', 'rain_02', 'rain_03', 'storm_01', 'storm_02', 'storm_03']) await copyFile(new URL(`effects/fx_${f}.png`, pack), new URL(`fx/${f}.png`, out));

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const { png, atlas } = await page.evaluate(async ({ images, anchorOf }) => {
    const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
    const src = {};
    for (const [k, data] of Object.entries(images)) {
      const im = new Image();
      im.src = 'data:image/png;base64,' + data;
      await im.decode();
      const c = canvas(im.width, im.height).getContext('2d');
      c.drawImage(im, 0, 0);
      src[k] = c.getImageData(0, 0, im.width, im.height);
    }
    const blank = (w, h) => new ImageData(w, h);
    const px = (img, x, y) => { const i = (y * img.width + x) * 4; return img.data.slice(i, i + 4); };
    const set = (img, x, y, c) => { if (x < 0 || y < 0 || x >= img.width || y >= img.height) return; img.data.set(c, (y * img.width + x) * 4); };
    const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
    const mirror = img => { const o = blank(img.width, img.height); for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) set(o, img.width - 1 - x, y, px(img, x, y)); return o; };
    // Colour shift on opaque pixels only (keeps the 0/255 alpha rule).
    const shade = (img, f) => { const o = blank(img.width, img.height); o.data.set(img.data); for (let i = 0; i < o.data.length; i += 4) if (o.data[i + 3]) { const [r, g, b] = f(o.data[i], o.data[i + 1], o.data[i + 2]); o.data[i] = r; o.data[i + 1] = g; o.data[i + 2] = b; } return o; };
    const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
    const tint = (dr, dg, db, k = 1) => img => shade(img, (r, g, b) => [clamp(r * k + dr), clamp(g * k + dg), clamp(b * k + db)]);
    const lum = (r, g, b) => .3 * r + .59 * g + .11 * b;
    const crop = (img, x0, y0, w, h) => { const o = blank(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(o, x, y, px(img, x0 + x, y0 + y)); return o; };

    const frames = {}, sheet = canvas(1024, 1024).getContext('2d');
    let cx = 0, cy = 0, rowH = 0;
    function add(key, img, anchor) {
      if (cx + img.width > 1024) { cx = 0; cy += rowH + 1; rowH = 0; }
      sheet.putImageData(img, cx, cy);
      frames[key] = { frame: { x: cx, y: cy, w: img.width, h: img.height }, rotated: false, trimmed: false,
        sourceSize: { w: img.width, h: img.height }, spriteSourceSize: { x: 0, y: 0, w: img.width, h: img.height },
        pivot: { x: anchor[0] / img.width, y: anchor[1] / img.height } };
      cx += img.width + 1; rowH = Math.max(rowH, img.height);
    }
    const A = name => anchorOf[name];
    // The generated art is brighter and more saturated than the owner's: pull it toward grey and darker.
    const mute = (k = .82, grey = .3) => img => shade(img, (r, g, b) => { const l = lum(r, g, b); return [r, g, b].map(v => clamp((v + (l - v) * grey) * k)); });
    // Mirrored copy keeps the ground contact under the same pixel.
    const flip = (name, f = x => x) => [f(mirror(src[name])), [src[name].width - 1 - A(name)[0], A(name)[1]]];
    const keep = (name, f = x => x) => [f(src[name]), A(name)];
    const four = (key, list) => list.forEach(([img, anchor], v) => add(`${key}${v}`, img, anchor));

    // Ground: quadrant q = (x % 2) + (y % 2) * 2 of the 64px seamless tiles; set 0-3 from tile 01, 4-7 from tile 02.
    const GROUND = { forest: 'forest', clearing: 'clearing', water: 'water', ford: 'shallow', mud: 'mud', rock: 'rock', ridge: 'ridge', sea: 'ocean', sand: 'sand' };
    for (const [t, name] of Object.entries(GROUND)) ['01', '02'].forEach((n, set) => [0, 1, 2, 3].forEach(q =>
      add(`tile:${t}:${set * 4 + q}`, crop(src[`tile_${name}_${n}_64`], (q % 2) * 32, Math.floor(q / 2) * 32, 32, 32), [0, 0])));
    // Transition overlays (transparent fringe of the neighbouring terrain), composed onto edge tiles by the renderer.
    for (const set of ['forest_edge', 'water_shore', 'mud_edge', 'coastline_sand'])
      for (const piece of ['edge_N', 'edge_E', 'edge_S', 'edge_W', 'corner_out_NE', 'corner_out_SE', 'corner_out_SW', 'corner_out_NW'])
        add(`edge:${set}:${piece}`, src[`trans_${set}_${piece}`], [0, 0]);

    // Trees: three broadleaf and one tall tree; palms both ways (the renderer also mirrors and tints per tree).
    four('entity:tree', [keep('tree_broadleaf_01'), keep('tree_broadleaf_02'), keep('tree_broadleaf_03'), keep('tree_tall_01')]);
    four('entity:palm', [keep('tree_palm_01'), keep('tree_palm_02'), flip('tree_palm_01'), flip('tree_palm_02')]);
    four('entity:bush', [keep('bush_fiber_01'), keep('bush_fiber_02'), keep('bush_fiber_03'), flip('bush_fiber_01')]);
    four('entity:fruit_red', [keep('bush_berry_red'), flip('bush_berry_red'), keep('bush_berry_red', tint(-5, -3, -4, .94)), flip('bush_berry_red', tint(-5, -3, -4, .94))]);
    four('entity:fruit_yellow', [keep('bush_berry_yellow'), flip('bush_berry_yellow'), keep('bush_berry_yellow', tint(-5, -3, -4, .94)), flip('bush_berry_yellow', tint(-5, -3, -4, .94))]);
    four('entity:stone', [keep('item_stone_01'), keep('item_stone_02'), flip('item_stone_01'), flip('item_stone_02')]);
    four('entity:branch', [keep('item_twig_01'), keep('item_twig_02'), flip('item_twig_01'), flip('item_twig_02')]);
    // Facilities and landmarks. Campfire: 0 laid/out, 1-3 burning frames (the renderer cycles them).
    four('entity:campfire', [keep('campfire_off'), keep('campfire_lit_01'), keep('campfire_lit_02'), keep('campfire_lit_03')]);
    four('entity:ruin', [keep('ruins_01'), keep('ruins_02'), flip('ruins_01'), flip('ruins_02')]);
    for (const [key, name] of [['shelter', 'shelter'], ['bed', 'branch_bed'], ['rescue', 'rescue_signal'], ['camp', 'abandoned_camp'], ['basecamp', 'expedition_camp'], ['viewpoint', 'overlook_rock'], ['pile', 'prop_dropped_pile']])
      add(`entity:${key}0`, src[name], A(name));
    // Ground contact of Gemini art: middle of the lowest opaque row.
    const foot = img => { for (let y = img.height - 1; y >= 0; y--) for (let x = 0; x < img.width; x++) if (px(img, x, y)[3]) return [Math.floor(img.width / 2), y]; return [img.width >> 1, img.height - 1]; };
    const g = (key, name, anchor) => add(key, src['g_' + name], anchor ?? foot(src['g_' + name]));
    g('entity:wreck', 'wreck');
    g('entity:trap0', 'trap'); g('entity:cache0', 'cache'); g('entity:collector0', 'collector_empty'); g('entity:collector1', 'collector_full');
    for (const k of ['fish', 'clam', 'coconut', 'turtle_egg', 'meat', 'bottle', 'torch', 'fiber', 'cordage']) g(`entity:pile_${k}0`, `pile_${k}`);
    // Boar: 4 directions x walk/charge x 2 frames; animal:boar stays as the fallback key.
    for (const d of ['down', 'left', 'right', 'up']) for (const pose of ['walk', 'charge']) for (const n of [0, 1]) g(`animal:boar:${d}:${pose}:${n}`, `boar_${d}_${pose}${n}`);
    add('animal:boar', src.g_boar_right_walk0, foot(src.g_boar_right_walk0));
    for (const act of ['climb', 'dig']) for (const side of ['left', 'right']) for (const n of [0, 1]) g(`act:${act}:${side}:${n}`, `act_${act}_${side}_${n}`);
    for (const n of [0, 1, 2]) {
      g(`fx:torch_${n}`, `torch_flame_${n}`);
      g(`fx:crow_${n}`, `crow_${n}`, [16, 8]);
      g(`fx:mosquito_${n}`, `mosquito_${n}`, [4, 4]);
    }
    for (const side of ['left', 'right']) {
      add(`mate:down:${side}`, src[`c3_companion_lie_${side}`], A(`c3_companion_lie_${side}`));
    }
    // Effects (translucent RGBA): anchored at their centre unless noted.
    const mid = img => [Math.floor(img.width / 2), Math.floor(img.height / 2)];
    for (const name of ['smoke_01', 'smoke_02', 'smoke_03', 'smoke_04', 'spark_01', 'spark_02', 'spark_03', 'spark_04', 'splash_01', 'splash_02', 'splash_03',
      'zzz_01', 'zzz_02', 'zzz_03', 'blood_01', 'blood_02', 'footprint_pair', 'sparkle_01', 'sparkle_02', 'sparkle_03', 'light_campfire'])
      add(`fx:${name}`, src['fx_' + name], mid(src['fx_' + name]));
    add('fx:alert', src.fx_alert_exclamation, [6, 15]);
    // Explorer: 8 directions x idle + two walking frames. Directions: 0 E, 1 SE, 2 S, 3 SW, 4 W, 5 NW, 6 N, 7 NE.
    ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'].forEach((dir, d) =>
      [['idle', 'idle'], ['0', 'walk_01'], ['1', 'walk_02']].forEach(([pose, f]) => add(`person:${d}:${pose}`, src[`explorer_${dir}_${f}`], A(`explorer_${dir}_${f}`))));
    // Profession looks (pack folder 'fisherman' is the game's 'fisher') and the explorer's action poses (left/right, 2 frames).
    for (const [job, file] of [['guide'], ['botanist'], ['zoologist'], ['medic'], ['carpenter'], ['cook'], ['fisher', 'fisherman'], ['hunter'], ['athlete'], ['unemployed'], ['soldier']].map(([j, f]) => [j, f ?? j]))
      ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'].forEach((dir, d) =>
        [['idle', 'idle'], ['0', 'walk_01'], ['1', 'walk_02']].forEach(([pose, f]) => add(`job:${job}:${d}:${pose}`, src[`c3_${file}_${f}_${dir}`], A(`c3_${file}_${f}_${dir}`))));
    ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'].forEach((dir, d) =>
      [['idle', 'idle'], ['0', 'walk_01'], ['1', 'walk_02']].forEach(([pose, f]) => add(`mate:${d}:${pose}`, src[`c3_companion_${f}_${dir}`], A(`c3_companion_${f}_${dir}`))));
    for (const act of ['gather', 'fish', 'rest', 'sleep', 'injured', 'drink', 'carry_walk']) for (const side of ['left', 'right']) for (const n of [0, 1])
      add(`act:${act}:${side}:${n}`, src[`c3_explorer_${act}_0${n + 1}_${side}`], A(`c3_explorer_${act}_0${n + 1}_${side}`));
    const used = cy + rowH;
    if (used > 1024) throw new Error(`atlas overflow: ${used}px > 1024`);
    const H = Math.ceil(used / 64) * 64, cut = canvas(1024, H).getContext('2d');
    cut.drawImage(sheet.canvas, 0, 0);
    return { png: cut.canvas.toDataURL(), atlas: { frames, meta: { image: 'woodland.png', size: { w: 1024, h: H } } } };
  }, { images, anchorOf });
  await writeFile(new URL('woodland.png', out), Buffer.from(png.split(',')[1], 'base64'));
  await copyFile(new URL('tiles/64px_seamless/tile_forest_01.png', pack), new URL('floor.png', out)); // title-screen backdrop (style.css)
  await writeFile(new URL('woodland.json', out), JSON.stringify(atlas, null, 2) + '\n');
  console.log(Object.keys(atlas.frames).length, 'frames, sheet height', atlas.meta.size.h);
} finally {
  await browser.close();
}
