import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { explorers, frame, palette } from './explorers.mjs';

const local = name => new URL(name, import.meta.url);
const source = (await readFile(local('source/redshrike-dark.png'))).toString('base64');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async ({ source, explorers, frame, palette }) => {
    const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    if (image.width !== 256 || image.height !== 608) throw new Error('Unexpected Redshrike sheet size');
    const sheet = canvas(image.width, image.height).getContext('2d');
    sheet.drawImage(image, 0, 0);
    const files = {}, metadata = {};
    function add(name, ctx, anchor, extra = {}) {
      const { width, height } = ctx.canvas;
      files[name] = ctx.canvas.toDataURL('image/png');
      metadata[name] = { width, height, anchor, ...extra };
    }

    for (const [name, design] of Object.entries(explorers)) {
      const ctx = canvas(frame.width, frame.height).getContext('2d');
      const rows = design.rows.trim().split('\n');
      if (rows.length + design.top !== frame.foot[1]) throw new Error(`${name}: incorrect sole row`);
      const used = new Set();
      let ink = 0;
      rows.forEach((row, y) => {
        if (row.length > 16) throw new Error(`${name}: row too wide`);
        [...row].forEach((pixel, x) => {
          if (pixel === '.') return;
          if (!palette[pixel]) throw new Error(`${name}: unknown color ${pixel}`);
          ctx.fillStyle = palette[pixel];
          ctx.fillRect(5 + x, design.top + y, 1, 1);
          used.add(pixel);
          ink++;
        });
      });
      const sole = ctx.getImageData(0, frame.foot[1] - 1, frame.width, 1).data;
      if (!sole.slice(0, frame.foot[0] * 4).some((v, i) => i % 4 === 3 && v === 255) ||
          !sole.slice(frame.foot[0] * 4).some((v, i) => i % 4 === 3 && v === 255)) {
        throw new Error(`${name}: the soles must straddle the foot anchor`);
      }
      add(`explorer-${name}`, ctx, frame.foot, { heightOnScreen: rows.length, colors: used.size, opaquePixels: ink });
    }

    const floor = sheet.getImageData(0, 544, 64, 64);
    const averages = [0, 1, 2].map(c => floor.data.filter((_, i) => i % 4 === c).reduce((a, b) => a + b, 0) / 4096);
    const midtone = [61, 73, 46];
    for (let variant = 0; variant < 4; variant++) {
      const tile = sheet.getImageData((variant % 2) * 32, 544 + Math.floor(variant / 2) * 32, 32, 32);
      const original = tile.data.slice();
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const i = (y * 32 + x) * 4;
        if (original[i + 3] !== 255) throw new Error('Floor tile must cover the tile');
        // All variants converge to a similar midtone on their immediate edges.
        const edge = Math.min(x, 31 - x, y, 31 - y);
        const contrast = edge === 0 ? .11 : edge === 1 ? .31 : .52;
        for (let c = 0; c < 3; c++) tile.data[i + c] = midtone[c] + (original[i + c] - averages[c]) * contrast;
      }
      const ctx = canvas(32, 32).getContext('2d');
      ctx.putImageData(tile, 0, 0);
      add(`floor-${variant}`, ctx, [0, 0]);
    }

    for (const { name, crop, foot, output } of [
      { name: 'tree', crop: [134, 25, 83, 87], foot: [172, 108], output: [66, 70] },
      { name: 'bush', crop: [224, 192, 32, 34], foot: [240, 217] },
      { name: 'stone', crop: [224, 32, 32, 32], foot: [240, 54] },
    ]) {
      const [x, y, w, h] = crop;
      const data = sheet.getImageData(x, y, w, h);
      const lift = [19, 20, 17];
      for (let i = 0; i < data.data.length; i += 4) {
        const p = data.data;
        if (p[i] === 255 && p[i + 1] === 255 && p[i + 2] === 255) p.fill(0, i, i + 4);
        else if (name === 'tree' && p[i] > p[i + 1] * 1.13) {
          // Quiet the warm roots so the khaki shirt wins at gameplay scale.
          p[i] = p[i] * .78 + 10;
          p[i + 1] = p[i + 1] * .82 + 18;
          p[i + 2] = p[i + 2] * .88 + 21;
        } else for (let c = 0; c < 3; c++) p[i + c] = p[i + c] * .88 + lift[c];
      }
      const ctx = canvas(w, h).getContext('2d');
      ctx.putImageData(data, 0, 0);
      if (output) {
        const scaled = canvas(...output).getContext('2d');
        scaled.imageSmoothingEnabled = false;
        scaled.drawImage(ctx.canvas, 0, 0, ...output);
        add(name, scaled, [Math.round((foot[0] - x) * output[0] / w), Math.round((foot[1] - y) * output[1] / h)], { sourceCrop: crop });
      } else add(name, ctx, [foot[0] - x, foot[1] - y], { sourceCrop: crop });
    }
    return { files, metadata };
  }, { source, explorers, frame, palette });
  await mkdir(local('sprites/'), { recursive: true });
  await Promise.all(Object.entries(result.files).map(([name, uri]) =>
    writeFile(local(`sprites/${name}.png`), Buffer.from(uri.split(',')[1], 'base64'))));
  await writeFile(local('sprites/frames.json'), JSON.stringify(result.metadata, null, 2) + '\n');
  console.log(result.metadata);
} finally {
  await browser.close();
}
