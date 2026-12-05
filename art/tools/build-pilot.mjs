// Run from any directory with Node after npm ci and npx playwright install chromium.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const root = new URL('../../', import.meta.url);
const specs = [
  { name: 'rainforest-tree', raw: 'rainforest-tree', frame: 'entity:tree0', size: [72, 72], anchor: [36, 57], content: [66, 55], atlasX: 0 },
  { name: 'forest-floor', raw: 'forest-floor', frame: 'tile:forest:0', size: [32, 32], anchor: [0, 0], atlasX: 72 },
  { name: 'explorer-front', raw: 'explorer-front-refined', frame: 'person:2:0', size: [24, 36], anchor: [12, 31], content: [14, 29], atlasX: 104 },
];

const inputs = await Promise.all(specs.map(async spec => ({
  ...spec,
  uri: `data:image/png;base64,${(await readFile(new URL(`art/raw/${spec.raw}.png`, root))).toString('base64')}`,
})));
const browser = await chromium.launch();
let result;
try {
  const page = await browser.newPage();
  result = await page.evaluate(async inputs => {
    // A fixed palette makes colors reproducible across assets and avoids dither at seams.
    const foliage = ['1c3022', '243b27', '2d452b', '355132', '3e5a35', '4a6337', '546e3e', '617640', '708143'];
    const bark = ['393125', '493b2b', '574632', '67533a', '786143', '8e7350'];
    const cloth = ['322b24', '493e34', '695a47', '897655', 'a89268', 'c1ad7e', 'd1bd91'];
    const skin = ['80583f', 'a47753', 'be8d66'];
    const ground = ['32432d', '35472f', '384b32', '3b5035', '3e5435', '414d34', '48503a'];
    const rgb = hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    const palettes = [foliage.concat(bark), ground, cloth.concat(skin, ['43472c', '555538', '67613c'])].map(colors => colors.map(rgb));
    const alphaCutoff = 216;
    const isMagenta = (r, g, b) => r > 140 && b > 110 && Math.min(r, b) - g > 60;
    const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
    const nearest = (ctx, ...args) => {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(...args);
    };
    const distance = (a, b) => a.reduce((sum, v, c) => sum + (v - b[c]) ** 2, 0);
    function nearestColor(color, palette) {
      return palette.reduce((best, next) => distance(color, next) < distance(color, best) ? next : best);
    }

    function separate(source) {
      const ctx = source.getContext('2d');
      const { width, height } = source;
      const pixels = ctx.getImageData(0, 0, width, height);
      let left = width, right = -1, top = height, bottom = -1, keyed = 0;
      for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
        const { data } = pixels;
        const magenta = data[i + 3] > 0 && isMagenta(data[i], data[i + 1], data[i + 2]);
        if (magenta) keyed++;
        if (magenta || data[i + 3] < alphaCutoff) data.fill(0, i, i + 4);
        else {
          data[i + 3] = 255;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
      if (right < left || bottom < top) throw new Error('No opaque sprite after background removal');
      ctx.putImageData(pixels, 0, 0);
      return { crop: [left, top, right - left + 1, bottom - top + 1], keyed };
    }

    // Offset the opposite edges toward one another over two pixels. Blend before palette mapping
    // so the 32-pixel tile has no blurred or translucent pixels.
    function periodicColor(pixels, width, height, x, y) {
      const blend = (a, b, weight) => a.map((v, i) => v * (1 - weight) + b[i] * weight);
      const weight = (i, n) => [.45, .15][Math.min(i, n - i - 1)] ?? 0;
      const read = (x, y) => Array.from(pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 3));
      const across = y => blend(read(x, y), read(width - x - 1, y), weight(x, width));
      return blend(across(y), across(height - y - 1), weight(y, height));
    }

    function edgeContrast(pixels, w, h) {
      const step = (x, y, nx, ny) => Math.sqrt(distance(
        pixels.slice((y * w + x) * 4, (y * w + x) * 4 + 3),
        pixels.slice((ny * w + nx) * 4, (ny * w + nx) * 4 + 3),
      ));
      let inside = 0, seamX = 0, seamY = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (x + 1 < w) inside += step(x, y, x + 1, y);
        else seamX += step(x, y, 0, y);
        if (y + 1 < h) inside += step(x, y, x, y + 1);
        else seamY += step(x, y, x, 0);
      }
      return { seamX: seamX / h, seamY: seamY / w, inside: inside / ((w - 1) * h + (h - 1) * w) };
    }

    const atlas = canvas(128, 72);
    const frames = {}, anchors = {}, files = {}, stats = {};
    for (const [index, spec] of inputs.entries()) {
      const im = new Image();
      im.src = spec.uri;
      await im.decode();
      const source = canvas(im.width, im.height);
      source.getContext('2d').drawImage(im, 0, 0);
      const [w, h] = spec.size, [ax, ay] = spec.anchor;
      const sprite = canvas(w, h), ctx = sprite.getContext('2d');
      let keyed = 0;
      if (spec.content) {
        const [cw, ch] = spec.content;
        const mask = separate(source);
        keyed = mask.keyed;
        nearest(ctx, source, ...mask.crop, ax - cw / 2, ay - ch, cw, ch);
      } else {
        nearest(ctx, source, 0, 0, w, h);
      }
      const image = ctx.getImageData(0, 0, w, h);
      const sourcePixels = image.data.slice();
      const colors = new Set();
      let opaque = 0, left = w, right = -1, bottom = -1;
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
        const [r, g, b, a] = sourcePixels.subarray(i, i + 4);
        if (isMagenta(r, g, b) || (a !== 0 && a !== 255) || (!spec.content && a !== 255)) {
          throw new Error(`${spec.name}: unexpected alpha or magenta at ${x},${y}`);
        }
        if (!a) continue;
        let color = [r, g, b];
        if (!spec.content) {
          // Grade the sampled soil toward the existing forest midtone and lower its grain contrast.
          color = periodicColor(sourcePixels, w, h, x, y).map((v, c) => [55, 75, 50][c] + (v - [62, 54, 24][c]) * .6);
        } else if (spec.frame === 'person:2:0' && y >= 8 && y < 19 && r >= 85 && g >= r * .79 && b >= g * .6) {
          // Lift khaki on the torso for separation from dark foliage at 1×.
          color = [r + 21, g + 19, b + 12];
        }
        const mapped = nearestColor(color, palettes[index]);
        image.data.set(mapped, i);
        colors.add(mapped.join(','));
        opaque++;
        left = Math.min(left, x);
        right = Math.max(right, x);
        bottom = y;
      }
      if (colors.size < 3 || (spec.content && (left >= ax || right < ax || bottom !== ay - 1))) {
        throw new Error(`${spec.name}: palette or ground contact misses the target`);
      }
      const seam = spec.content ? undefined : edgeContrast(image.data, w, h);
      if (seam && Math.max(seam.seamX, seam.seamY) > seam.inside) throw new Error('Tile seam exceeds interior contrast');
      ctx.putImageData(image, 0, 0);
      nearest(atlas.getContext('2d'), sprite, spec.atlasX, 0);
      frames[spec.frame] = { frame: { x: spec.atlasX, y: 0, w, h }, rotated: false, trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w, h }, sourceSize: { w, h } };
      anchors[spec.frame] = { x: ax, y: ay };
      stats[spec.name] = { original: [im.width, im.height], final: spec.size, anchor: spec.anchor, opaque, colors: colors.size, keyed, seam };
      files[`${spec.name}.png`] = sprite.toDataURL();
      if (!spec.content) {
        const repeat = canvas(w * 12, h * 12), repeatCtx = repeat.getContext('2d');
        for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) nearest(repeatCtx, sprite, x * w * 4, y * h * 4, w * 4, h * 4);
        files['forest-floor-3x3.png'] = repeat.toDataURL();
      }
    }
    return { files, atlas: atlas.toDataURL(), json: { frames, meta: { image: 'pilot.png', size: { w: atlas.width, h: atlas.height }, scale: '1', anchors } }, stats };
  }, inputs);
} finally {
  await browser.close();
}

await Promise.all(['art/review/', 'public/art/'].map(path => mkdir(new URL(path, root), { recursive: true })));
const png = uri => Buffer.from(uri.split(',')[1], 'base64');
await Promise.all([
  writeFile(new URL('public/art/pilot.png', root), png(result.atlas)),
  writeFile(new URL('public/art/pilot.json', root), JSON.stringify(result.json, null, 2) + '\n'),
  ...Object.entries(result.files).map(([name, uri]) => writeFile(new URL(`art/review/${name}`, root), png(uri))),
]);
console.log(JSON.stringify(result.stats, null, 2));
