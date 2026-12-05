// Local review only. Intercepts the game modules in isolated Playwright contexts.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices, webkit } from '@playwright/test';
import { pauseAndSave, idb, resumeRun, seedActive } from '../../tests/e2e/helpers.mjs';
import { World } from '../../dist/world/world.js';
import { newState } from '../../dist/simulation/simulation.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';
import { targetZoom, viewFor } from '../../dist/presentation/camera.js';
import { explorers } from './explorers.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const dist = resolve(root, '../../dist');
const captures = resolve(root, 'captures');
await mkdir(captures, { recursive: true });
const files = JSON.parse(await readFile(resolve(root, 'sprites/frames.json'), 'utf8'));
const sprites = Object.fromEntries(await Promise.all(Object.keys(files).map(async name => {
  const bytes = await readFile(resolve(root, `sprites/${name}.png`));
  return [name, `data:image/png;base64,${bytes.toString('base64')}`];
})));
const render = await readFile(resolve(dist, 'presentation/render.js'), 'utf8');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json' };
const host = 'http://wilderness-review.test/';
const seedWorld = new World('art-pilot');

function mountReview(Renderer, sprites, files, candidate) {
  const { ready, load, draw } = Renderer.prototype;
  Renderer.prototype.ready = function (scene) {
    ready.call(this, scene);
    const tiles = scene.textures.get('tiles');
    // Forest is the first group of six slots in the current renderer.
    for (let slot = 0; slot < 6; slot++) tiles.context.drawImage(sprites[`floor-${slot % 4}`], slot * 32, 0);
    tiles.refresh();
    for (const name of ['tree', 'bush', 'stone', candidate]) {
      const sprite = sprites[name];
      const canvas = Object.assign(document.createElement('canvas'), { width: sprite.width, height: sprite.height });
      canvas.getContext('2d').drawImage(sprite, 0, 0);
      scene.textures.addCanvas(`review:${name}`, canvas);
    }
  };
  Renderer.prototype.load = function (world, cx, cy, removed) {
    load.call(this, world, cx, cy, removed);
    for (const entity of world.chunk(cx, cy)) {
      if (!['tree', 'bush', 'stone'].includes(entity.kind)) continue;
      const [x, y] = files[entity.kind].anchor;
      this.image(entity).setTexture(`review:${entity.kind}`).setPosition(entity.x - x, entity.y - y);
    }
  };
  Renderer.prototype.draw = function (sim, walking, time, target, at) {
    const result = draw.call(this, sim, walking, time, target, at);
    if (!this.player || walking || sim.state.facing !== 2) return result;
    this.player.setTexture(`review:${candidate}`);
    const tree = sim.world.nearby(25008, 25968, 1).find(e => e.id === '781:811:tree');
    const image = this.image(tree);
    window.directionReview = {
      zoom: result.view.zoom, ppu: result.view.ppu, texture: this.player.texture.key,
      foot: [this.player.x + 12, this.player.y + 31], depth: this.player.depth, treeAlpha: image?.alpha,
      treeTexture: image?.texture.key, treeFoot: [image?.x + files.tree.anchor[0], image?.y + files.tree.anchor[1]],
    };
    return result;
  };
}

function reviewModule(candidate) {
  return `${render}
const reviewSprites = Object.fromEntries(await Promise.all(Object.entries(${JSON.stringify(sprites)}).map(async ([key, uri]) => {
  const image = new Image(); image.src = uri; await image.decode(); return [key, image];
})));
(${mountReview.toString()})(Renderer, reviewSprites, ${JSON.stringify(files)}, ${JSON.stringify(candidate)});
`;
}

async function capture(browser, device, platform, { name, candidate, night = false, behind = false, pilot = false }) {
  const context = await browser.newContext({ ...devices[device], baseURL: host, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(`${host}**`, async route => {
      const url = new URL(route.request().url());
      if (candidate && url.pathname === '/presentation/render.js') {
        return route.fulfill({ contentType: types['.js'], body: reviewModule(candidate) });
      }
      const path = resolve(dist, `.${url.pathname === '/' ? '/index.html' : url.pathname}`);
      if (!path.startsWith(dist + sep)) return route.abort();
      try {
        return await route.fulfill({ body: await readFile(path), contentType: types[extname(path)] ?? 'application/octet-stream' });
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return route.fulfill({ status: 404, body: 'File missing' });
      }
    });
    const state = { ...newState(seedWorld, 'mixed-art-review'), x: 25008, y: behind ? 25947 : 25989, facing: 2, revision: 1 };
    if (night) state.config.startMinuteOfDay = 21 * 60;
    assert.equal(seedWorld.blocked(state.x, state.y, {}), false);
    await seedActive(page, { schemaVersion: SCHEMA_VERSION, current: state });
    await page.goto(pilot ? './?art=pilot' : './?art=classic');
    await resumeRun(page);
    await page.waitForFunction(() => document.querySelector('#shade')?.style.background.includes('radial-gradient'));
    if (candidate) await page.waitForFunction(() => window.directionReview);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { width, height, dpr } = await page.locator('#world').evaluate(canvas => ({
      width: canvas.clientWidth, height: canvas.clientHeight, dpr: devicePixelRatio,
    }));
    const { zoom, ppu } = viewFor(width, height, dpr, targetZoom(height));
    const probe = await page.evaluate(() => window.directionReview);
    if (candidate) assert.deepEqual(probe, {
      zoom, ppu, texture: `review:${candidate}`, foot: [state.x, state.y], depth: state.y,
      treeAlpha: behind ? .35 : 1, treeTexture: 'review:tree', treeFoot: [25008, 25968],
    });
    const filename = `${platform}-${name}.png`;
    await page.screenshot({ path: resolve(captures, filename), scale: 'css' });
    await pauseAndSave(page);
    const saved = (await idb(page, 'get', 'active')).current;
    assert.deepEqual([saved.x, saved.y, saved.facing, saved.config], [state.x, state.y, state.facing, state.config]);
    assert.deepEqual(errors, []);
    return { filename, viewport: page.viewportSize(), x: state.x, y: state.y, hour: night ? 21 : 8, dpr, zoom, ppu, ...probe };
  } finally {
    await context.close();
  }
}

const samples = [
  [webkit, 'iPhone 14 landscape', 'iphone14', [
    { name: 'current' }, { name: 'previous-pilot', pilot: true },
    ...Object.keys(explorers).map(id => ({ name: id, candidate: `explorer-${id}` })),
    { name: 'b-night', candidate: 'explorer-b', night: true }, { name: 'b-canopy', candidate: 'explorer-b', behind: true },
  ]],
  [chromium, 'Pixel 7 landscape', 'pixel7', [{ name: 'current' }, { name: 'b', candidate: 'explorer-b' }]],
];
const report = [];
for (const [engine, device, platform, shots] of samples) {
  const browser = await engine.launch();
  try {
    for (const shot of shots) report.push(await capture(browser, device, platform, shot));
  } finally {
    await browser.close();
  }
}
await writeFile(resolve(captures, 'capture-data.json'), JSON.stringify(report, null, 2) + '\n');
console.table(report.map(({ filename, viewport, x, y, zoom }) => ({ filename, ...viewport, x, y, zoom })));

const browser = await chromium.launch();
try {
  const board = await browser.newPage({ viewport: { width: 768, height: 468 }, deviceScaleFactor: 1 });
  await board.setContent(`<!doctype html><html lang="ko"><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;background:#19211b;color:#e6e8dd;font:15px system-ui;padding:24px}h1{font-size:22px;margin:0 0 18px}main{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}section{border:1px solid #526051;background:#243126;padding:13px}h2{font-size:15px;margin:0 0 4px;font-weight:650}p{font-size:12px;color:#bac4b2;margin:0 0 10px}img{image-rendering:pixelated;display:block}figure{margin:0;display:grid;place-items:center;background:#384530}.large{width:168px;height:252px}.actual{display:flex;align-items:center;gap:10px;margin-top:9px;font-size:12px;color:#d1d8c8}
  </style><h1>탐사대원 정지 포즈</h1><main>${Object.entries(explorers).map(([id, d]) => {
    const sprite = sprites[`explorer-${id}`];
    const meta = files[`explorer-${id}`];
    return `<section><h2>${id.toUpperCase()} · ${d.title}</h2><p>24 × 36 px · ${meta.colors}색</p><figure><img class="large" src="${sprite}" width="168" height="252" alt="7배 확대"></figure><div class="actual"><img src="${sprite}" width="24" height="36" alt="실제 크기">실제 게임 크기 · 1×</div></section>`;
  }).join('')}</main></html>`);
  await board.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
  await board.screenshot({ path: resolve(captures, 'explorers-comparison.png') });
} finally {
  await browser.close();
}
