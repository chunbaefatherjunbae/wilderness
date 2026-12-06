// Builds public/art/woodland.png/json from the owner-made Option A sprites (art/source/option_a, unified 1x density), the SpriteCook temporary art (art/source/spritecook)
// plus sprites derived from them here: the explorer's 8 directions and walking frames (from the SpriteCook sheet),
// tree/bush/item variants, fruit shrubs and the non-forest ground tiles. Run: node art/direction/build-wilderness.mjs
import { readFile, writeFile, readdir, copyFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const src = new URL('../source/option_a/', import.meta.url);
const out = new URL('../../public/art/', import.meta.url);
const anchors = JSON.parse(await readFile(new URL('anchors.json', src), 'utf8')).assets;
const images = {};
for (const f of await readdir(src)) if (f.endsWith('.png')) images[f.replace('.png', '')] = (await readFile(new URL(f, src))).toString('base64');
// SpriteCook-generated temporary art (art/ASSETS.md): tree, palm, wreck, boar, the lying/sitting mate.
const cook = new URL('../source/spritecook/', import.meta.url);
for (const f of ['tree', 'palm', 'wreck', 'boar', 'mate-lying', 'mate-sitting', 'player-sheet']) images['cook_' + f.replace('-', '_')] = (await readFile(new URL(f + '.png', cook))).toString('base64');

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const { png, atlas } = await page.evaluate(async ({ images, anchors }) => {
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
    // Ground recolour: luminance -> ramp (keeps the seamless texture of the source tile).
    const lum = (r, g, b) => .3 * r + .59 * g + .11 * b;
    const ramp = (img, colors, lo, hi) => shade(img, (r, g, b) => { const t = Math.max(0, Math.min(.999, (lum(r, g, b) - lo) / (hi - lo))); return hex(colors[Math.floor(t * colors.length)]).slice(0, 3); });
    const crop = (img, x0, y0, w, h) => { const o = blank(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(o, x, y, px(img, x0 + x, y0 + y)); return o; };

    const frames = {}, sheet = canvas(1024, 512).getContext('2d');
    let cx = 0, cy = 0, rowH = 0;
    function add(key, img, anchor) {
      if (cx + img.width > 1024) { cx = 0; cy += rowH + 1; rowH = 0; }
      sheet.putImageData(img, cx, cy);
      frames[key] = { frame: { x: cx, y: cy, w: img.width, h: img.height }, rotated: false, trimmed: false,
        sourceSize: { w: img.width, h: img.height }, spriteSourceSize: { x: 0, y: 0, w: img.width, h: img.height },
        pivot: { x: anchor[0] / img.width, y: anchor[1] / img.height } };
      cx += img.width + 1; rowH = Math.max(rowH, img.height);
    }
    const A = name => anchors[name + '.png'].anchor;
    // Ground contact of a generated sprite: centre of the lowest opaque row.
    const foot = img => { for (let y = img.height - 1; y >= 0; y--) { const xs = []; for (let x = 0; x < img.width; x++) if (px(img, x, y)[3]) xs.push(x); if (xs.length) return [Math.round((xs[0] + xs[xs.length - 1]) / 2), y]; } };
    // The generated art is brighter and more saturated than the owner's forest: pull it toward grey and darker (outlines stay black).
    const mute = (k = .82, grey = .3) => img => shade(img, (r, g, b) => { const l = lum(r, g, b); return [r, g, b].map(v => clamp((v + (l - v) * grey) * k)); });

    // Ground: quadrant q = (x % 2) + (y % 2) * 2 of the 64px seamless tiles; set 0-3 from floor 01, 4-7 from floor 02.
    const quads = ['q00', 'q01', 'q10', 'q11'];
    const forest = [...quads.map(q => src[`tile_forest_01_32_${q}`]), ...quads.map(q => src[`tile_forest_02_32_${q}`])];
    let lo = 255, hi = 0;
    for (const t of forest) for (let i = 0; i < t.data.length; i += 4) { const l = lum(t.data[i], t.data[i + 1], t.data[i + 2]); lo = Math.min(lo, l); hi = Math.max(hi, l); }
    const grounds = {
      forest: null,
      clearing: ['#4b5a2f', '#5d6d37', '#6f7f42', '#83924f', '#97a35d'],
      water: ['#1f3b48', '#21404d', '#244452', '#284a58', '#2e5262'],
      ford: ['#34544f', '#375953', '#3b5e57', '#41655d', '#4a6f66'],
      mud: ['#2b241a', '#372e21', '#43392a', '#514535', '#5f5240'],
      rock: ['#383b36', '#474b44', '#575b52', '#686c61', '#7b7f72'],
      ridge: ['#353f30', '#45503d', '#56614b', '#68735a', '#7b856b'],
      sea: ['#183246', '#1a3549', '#1c384d', '#203d52', '#26455a'],
      sand: ['#a39270', '#a89775', '#ae9c7a', '#b4a27f', '#bca986'],
    };
    for (const [t, colors] of Object.entries(grounds)) forest.forEach((tile, i) => add(`tile:${t}:${i}`, colors ? ramp(tile, colors, lo, hi) : tile, [0, 0]));

    // Trees: the SpriteCook broadleaf (user OK 2026-12-06 to replace the owner's) plus three recoloured variants (the renderer also mirrors and tints per tree).
    const tree = mute()(src.cook_tree), ta = foot(tree);
    [x => x, tint(-6, -4, -6, .92), tint(10, 6, -8), tint(-4, 2, 6, .96)].forEach((f, v) => add(`entity:tree${v}`, f(tree), ta));
    const palm = mute(.85, .35)(src.cook_palm), pa = foot(palm);
    [x => x, mirror, tint(-6, -4, -6, .92), img => mirror(tint(8, 6, -6)(img))].forEach((f, v) => add(`entity:palm${v}`, f(palm), v % 2 ? [palm.width - 1 - pa[0], pa[1]] : pa));
    add('entity:wreck', mute(.85, .2)(src.cook_wreck), [48, 60]);
    add('animal:boar', src.cook_boar, [16, 18]);
    add('mate:down', src.cook_mate_lying, [20, 14]);
    add('mate:sit', src.cook_mate_sitting, [12, 27]); // the lowest row is one boot only
    const fern = src.bush_fiber_01, fa = A('bush_fiber_01');
    [x => x, img => mirror(tint(4, 6, -2)(img)), tint(-5, -3, -4, .94), img => mirror(img)].forEach((f, v) =>
      add(`entity:bush${v}`, f(fern), v % 2 ? [fern.width - 1 - fa[0], fa[1]] : fa));
    // Fruit shrubs: the lower part of the fern (a shorter shrub) with berries on leaf pixels.
    const shrub = tint(-8, -10, -6, .9)(crop(fern, 0, 10, 36, 26));
    for (const [kind, c1, c2] of [['fruit_red', '#b5523f', '#e48a70'], ['fruit_yellow', '#d6b443', '#f3e08a']]) for (let v = 0; v < 4; v++) {
      const img = v % 2 ? mirror(shrub) : shade(shrub, (r, g, b) => [r, g, b]);
      let seed = (v + 1) * (kind === 'fruit_red' ? 7 : 13), placed = 0;
      for (let n = 0; n < 200 && placed < 9; n++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        const x = 6 + seed % 24, y = 3 + (seed >> 8) % 16;
        if (!px(img, x, y)[3] || !px(img, x + 1, y + 1)[3]) continue;
        set(img, x, y, hex(c1)); set(img, x + 1, y, hex(c1)); set(img, x, y + 1, hex(c1)); set(img, x + 1, y + 1, hex(c1)); set(img, x, y, hex(c2));
        placed++;
      }
      add(`entity:${kind}${v}`, img, [v % 2 ? 36 - 1 - fa[0] : fa[0], 24]);
    }
    const stone = src.item_stone_01, sa = A('item_stone_01'), twig = src.item_twig_01, wa = A('item_twig_01');
    [x => x, mirror, tint(-8, -8, -6), img => mirror(tint(6, 6, 4)(img))].forEach((f, v) => add(`entity:stone${v}`, f(stone), v % 2 ? [stone.width - 1 - sa[0], sa[1]] : sa));
    [x => x, mirror, tint(-10, -8, -6), img => mirror(tint(8, 6, 2)(img))].forEach((f, v) => add(`entity:branch${v}`, f(twig), v % 2 ? [twig.width - 1 - wa[0], wa[1]] : wa));

    // Explorer: the SpriteCook four-view sheet (front, right, back, left), cut apart and brought down to the world's
    // density (the figure about PERSON_H px tall, like the owner's 24x36 explorer). Directions: 0 E, 1 SE, 2 S, 3 SW,
    // 4 W, 5 NW, 6 N, 7 NE (screen y down); diagonals reuse front/back.
    const PERSON_H = 36, cut = src.cook_player_sheet, spans = [];
    for (let x = 0, x0 = -1; x <= cut.width; x++) {
      let any = false;
      for (let y = 0; x < cut.width && y < cut.height && !any; y++) any = px(cut, x, y)[3] > 0;
      if (any && x0 < 0) x0 = x;
      if (!any && x0 >= 0) { spans.push([x0, x]); x0 = -1; }
    }
    if (spans.length !== 4) throw new Error(`player sheet: expected 4 figures, found ${spans.length}`);
    const figs = spans.map(([a, b]) => {
      let y0 = cut.height, y1 = 0;
      for (let y = 0; y < cut.height; y++) for (let x = a; x < b; x++) if (px(cut, x, y)[3]) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return crop(cut, a, y0, b - a, y1 - y0 + 1);
    });
    // The darkest colour of the sheet is its outline.
    let outline = [255, 255, 255];
    for (let i = 0; i < cut.data.length; i += 4) if (cut.data[i + 3] && lum(cut.data[i], cut.data[i + 1], cut.data[i + 2]) < lum(...outline)) outline = [...cut.data.slice(i, i + 3)];
    const k = PERSON_H / Math.max(...figs.map(f => f.height));
    // Downscale by majority: each output pixel takes the most common colour under it (keeps the sheet's own colours),
    // solid when most of it is covered; then the silhouette edge is re-inked so the small figure stays crisp.
    const shrink = img => {
      const w = Math.round(img.width * k), h = Math.round(img.height * k), o = blank(w, h);
      for (let oy = 0; oy < h; oy++) for (let ox = 0; ox < w; ox++) {
        const votes = new Map();
        let a = 0, n = 0;
        for (let y = Math.floor(oy / k); y < Math.min(img.height, Math.ceil((oy + 1) / k)); y++) for (let x = Math.floor(ox / k); x < Math.min(img.width, Math.ceil((ox + 1) / k)); x++) {
          const c = px(img, x, y); n++;
          if (!c[3]) continue;
          a++;
          const key = c.slice(0, 3).join();
          votes.set(key, (votes.get(key) ?? 0) + (lum(c[0], c[1], c[2]) < lum(...outline) + 12 ? .6 : 1)); // interior colours win ties over the outline
        }
        if (a / n >= .45) set(o, ox, oy, [...[...votes].sort((p, q) => q[1] - p[1])[0][0].split(',').map(Number), 255]);
      }
      const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && px(o, x, y)[3];
      const edge = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y) && (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1))) edge.push([x, y]);
      for (const [x, y] of edge) set(o, x, y, [...outline, 255]);
      return o;
    };
    const W = Math.max(...figs.map(f => Math.round(f.width * k))) + 2, H = PERSON_H + 2;
    // Into a common frame, feet on row H - 2, centred; walking lifts one leg (the lower third, one side) by a pixel.
    const framed = (img, lift) => {
      const o = blank(W, H), x0 = Math.floor((W - img.width) / 2), y0 = H - 1 - img.height, cx = Math.floor(img.width / 2), legs = Math.floor(img.height * .68);
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
        const c = px(img, x, y);
        if (!c[3]) continue;
        const up = lift && y >= legs && (lift < 0 ? x < cx : x >= cx) ? 1 : 0;
        set(o, x0 + x, y0 + y - up, c);
      }
      return o;
    };
    const views = figs.map(shrink), anchor = [Math.floor(W / 2), H - 2];
    const [front, right, back, left] = views.map(v => [framed(v, 0), framed(v, -1), framed(v, 1)]);
    const byDir = [right, front, front, front, left, back, back, back];
    for (let d = 0; d < 8; d++) ['idle', '0', '1'].forEach((pose, i) => add(`person:${d}:${pose}`, byDir[d][i], anchor));
    if (cy + rowH > 512) throw new Error(`atlas overflow: ${cy + rowH}px > 512`);
    return { png: sheet.canvas.toDataURL(), atlas: { frames, meta: { image: 'woodland.png', size: { w: 1024, h: 512 } } } };
  }, { images, anchors });
  await writeFile(new URL('woodland.png', out), Buffer.from(png.split(',')[1], 'base64'));
  await copyFile(new URL('tile_forest_01_64.png', src), new URL('floor.png', out)); // title-screen backdrop (style.css)
  await writeFile(new URL('woodland.json', out), JSON.stringify(atlas, null, 2) + '\n');
  console.log(Object.keys(atlas.frames).length, 'frames, sheet height', atlas.meta.size.h);
} finally {
  await browser.close();
}
