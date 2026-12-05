import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { explorers, palette } from './explorers.mjs';

const dir = new URL('./', import.meta.url);
const output = new URL('../../public/art/', dir);
const input = JSON.parse(await readFile(new URL('sprites/frames.json', dir), 'utf8'));
const paths = ['floor-0', 'floor-1', 'floor-2', 'floor-3', 'tree', 'bush', 'stone'];
const images = await Promise.all(paths.map(async name =>
  [name, (await readFile(new URL(`sprites/${name}.png`, dir))).toString('base64')]));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const { png, atlas } = await page.evaluate(async ({ images, input, rows, palette }) => {
    const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
    const sprites = {};
    for (const [key, data] of images) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      sprites[key] = image;
    }
    const packed = canvas(512, 256).getContext('2d');
    const frames = {}, anchors = {};
    function add(key, image, x, y, anchor) {
      const { width: w, height: h } = image;
      packed.drawImage(image, x, y);
      frames[key] = { frame: { x, y, w, h }, rotated: false, trimmed: false,
        sourceSize: { w, h }, spriteSourceSize: { x: 0, y: 0, w, h }, pivot: { x: anchor[0] / w, y: anchor[1] / h } };
      anchors[key] = { x: anchor[0], y: anchor[1] };
    }
    for (let v = 0; v < 4; v++) add(`forest:${v}`, sprites[`floor-${v}`], v * 32, 0, [0, 0]);
    for (const [kind, sizes, row] of [
      ['tree', [[66,70], [61,65], [69,68], [64,72]], 36],
      ['bush', [[32,34], [28,30], [36,31], [30,35]], 114],
      ['stone', [[32,32]], 151],
    ]) {
      const source = input[kind];
      for (const [v, [w, h]] of sizes.entries()) {
        const sprite = canvas(w, h).getContext('2d');
        sprite.imageSmoothingEnabled = false;
        sprite.drawImage(sprites[kind], 0, 0, w, h);
        const pixels = sprite.getImageData(0, 0, w, h);
        const data = pixels.data;
        const tint = [0, 5, -3, 2][v];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] && data[i + 1] >= data[i]) {
            data[i] += tint;
            data[i + 1] += tint;
          }
        }
        sprite.putImageData(pixels, 0, 0);
        add(`entity:${kind}${v}`, sprite.canvas, v * 76, row,
          [Math.round(source.anchor[0] * w / source.width), Math.round(source.anchor[1] * h / source.height)]);
      }
    }

    const views = [
      ['.....HHhh..','.....Hhhhf.','.....hhfff.','......hffs.','.......fs..'],
      ['......HHh..','.....HHhhh.','.....hhffs.','......fffss','......ffss.'],
      rows.slice(0, 5),
      ['......HHh..','.....HHhhh.','.....hhhhh.','.....hhhhf.','......hhs..'],
      ['......HHh..','.....HHhhh.','.....hhhhh.','.....hhhhh.','......hhs..'],
    ];
    for (let direction = 0; direction < 8; direction++) for (const [phase, pose] of ['idle', '0', '1'].entries()) {
      const ctx = canvas(24, 36).getContext('2d');
      const mirror = direction >= 3 && direction <= 5;
      const side = direction === 0 || direction === 4;
      const back = direction >= 5;
      const head = back ? views[direction === 6 ? 4 : 3] : views[side ? 0 : direction === 2 ? 2 : 1];
      const paint = (x, y, color) => {
        ctx.fillStyle = ({ t: '#858273', T: '#69695a', u: '#49493b' })[color] ?? palette[color];
        ctx.fillRect(mirror ? 23 - x : x, y, 1, 1);
      };
      rows.forEach((line, y) => {
        const top = y < 5;
        const row = top ? head[y] : line;
        for (const [x, pixel] of [...row].entries()) {
          if (pixel === '.') continue;
          if (side && !top && x <= 3 && y > 7 && y < 14) continue;
          const leg = y >= 18;
          const right = x >= 7;
          const lifted = phase > 0 && (phase === 1) === right;
          const arm = y >= 9 && y <= 13 && (x <= 3 || x >= 10);
          const pack = back && y >= 6 && y <= 11 && x >= 5 && x <= 8;
          const color = pack ? (x === 5 || y === 6 ? 'B' : 'b') : pixel;
          paint(5 + x + (side && leg && lifted ? 1 : 0), y + 2 - (leg && lifted ? 2 : 0) + (arm && lifted ? 1 : 0), color);
        }
      });
      const index = direction * 3 + phase;
      add(`person:${direction}:${pose}`, ctx.canvas, (index % 16) * 24, 184 + Math.floor(index / 16) * 36, [12, 31]);
    }
    return { png: packed.canvas.toDataURL(), atlas: { frames, meta: { image: 'woodland.png', size: { w: 512, h: 256 }, anchors } } };
  }, { input, images, rows: explorers.b.rows.trim().split('\n'), palette });
  await mkdir(output, { recursive: true });
  await writeFile(new URL('woodland.png', output), Buffer.from(png.split(',')[1], 'base64'));
  await writeFile(new URL('woodland.json', output), JSON.stringify(atlas, null, 2) + '\n');
  await copyFile(new URL('WOODLAND-CREDITS.txt', dir), new URL('woodland-credits.txt', output));
} finally {
  await browser.close();
}
