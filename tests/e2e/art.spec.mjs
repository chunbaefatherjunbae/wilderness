import { resolve } from 'node:path';
import { test, expect } from '@playwright/test';
import { idb, pauseAndSave, resumeRun, seedActive, trackErrors } from './helpers.mjs';
import { CHUNK, TILE, World } from '../../dist/world/world.js';
import { newState } from '../../dist/simulation/simulation.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';
import { random } from '../../dist/core/rng.js';

const world = new World('art-pilot');
const tree = world.nearby(25008, 25968, 400).find(e => e.kind === 'tree' && e.variant === 0 && random('tree-mirror', e.id) >= .5 && !world.blocked(e.x, e.y - 21, {}) && !world.blocked(e.x, e.y + 21, {}));
const preview = './?art=pilot';
const capture = process.env.WILDERNESS_ART_CAPTURE;
const assets = ['./art/pilot.png', './art/pilot.json'];

async function show(page, { behind = false, night = false, pilot = false, woodland = false } = {}) {
  const state = newState(world, 'wilderness-art-review');
  Object.assign(state, { x: tree.x, y: tree.y + (behind ? -21 : 21), facing: 2, revision: 1 });
  if (night) state.config.startMinuteOfDay = 21 * 60;
  expect(world.blocked(state.x, state.y, {})).toBe(false);
  await seedActive(page, { schemaVersion: SCHEMA_VERSION, current: state });
  await page.goto(pilot ? preview : woodland ? './' : './?art=classic');
  await resumeRun(page);
  await rendered(page);
  return state;
}

async function rendered(page) {
  await expect(page.locator('#shade')).toHaveAttribute('style', /radial-gradient/);
  // Small things fade in over a few frames (sight); wait until they settle.
  await page.evaluate(() => new Promise(resolve => { let n = 30; const f = () => --n ? requestAnimationFrame(f) : resolve(); requestAnimationFrame(f); }));
}

function worldShot(page) {
  // Rain streaks animate: hidden like the HUD so two shots of the same world compare equal.
  return page.locator('#world').screenshot({ style: '#hud, #controls, #rain { visibility: hidden; }', scale: 'css' });
}

test('art pilot renders the selected frames and restores them offline', async ({ page, context }, info) => {
  const checkErrors = trackErrors(page);
  const baseline = await show(page);
  const original = await worldShot(page);
  if (capture === 'before') {
    for (const [scene, options] of [['day', {}], ['night', { night: true }], ['canopy', { behind: true }]]) {
      await show(page, options);
      await page.screenshot({ path: resolve(`art/review/${info.project.name}-before-${scene}.png`), scale: 'css' });
    }
    checkErrors();
    return;
  }

  const state = await show(page, { pilot: true });
  const pilot = await worldShot(page);
  expect(pilot.equals(original)).toBe(false);
  if (capture === 'after') {
    await page.screenshot({ path: resolve(`art/review/${info.project.name}-after-day.png`), scale: 'css' });
  }
  await pauseAndSave(page);
  const saved = (await idb(page, 'get', 'active')).current;
  expect(saved).toMatchObject({ x: baseline.x, y: baseline.y, facing: state.facing, config: state.config });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async files => Promise.all(files.map(file => caches.match(new URL(file, location.href)).then(r => r?.ok))), assets);
  expect(cached).toEqual([true, true]);
  await context.setOffline(true);
  await page.goto(preview);
  await resumeRun(page);
  await rendered(page);
  expect((await worldShot(page)).equals(pilot)).toBe(true);
  await context.setOffline(false);
  if (capture === 'after') {
    for (const [scene, options] of [['night', { night: true }], ['canopy', { behind: true }]]) {
      await show(page, { ...options, pilot: true });
      await page.screenshot({ path: resolve(`art/review/${info.project.name}-after-${scene}.png`), scale: 'css' });
    }
  }
  checkErrors();
});

test('art frames keep their feet, depth, canopy fade and chunk lifecycle', async ({ page }) => {
  const checkErrors = trackErrors(page);
  await page.route('**/art-renderer-test.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<script type="importmap">{"imports":{"phaser":"./vendor/phaser.js"}}</script><canvas style="width:100vw;height:100vh"></canvas>',
  }));
  await page.goto('./art-renderer-test.html');
  const snapshot = await page.evaluate(async ({ entity, span }) => {
    const [{ Renderer }, { World }, { Simulation, newState }] = await Promise.all([
      import('./presentation/render.js'), import('./world/world.js'), import('./simulation/simulation.js'),
    ]);
    const world = new World('art-pilot');
    const state = newState(world, 'art-renderer');
    const sim = new Simulation(world, state);
    const renderer = new Renderer(document.querySelector('canvas'), true);
    await new Promise(resolve => renderer.onFrame(() => { if (renderer.player) resolve(); }));
    const { x, y } = entity;
    const front = { x, y: y + 21 }, behind = { x, y: y - 21 };
    const pose = () => [renderer.player.texture.key, renderer.player.frame.name];

    state.facing = 2;
    renderer.draw(sim, false, 0, undefined, front);
    const tree = renderer.image(entity);
    const firstTexture = tree.texture;
    const floor = firstTexture.get('tile:forest:0');
    const tileSize = floor.cutWidth;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = tileSize;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(floor.source.image, floor.cutX, floor.cutY, tileSize, tileSize, 0, 0, tileSize, tileSize);
    const expected = ctx.getImageData(0, 0, tileSize, tileSize).data;
    const tiles = renderer.scene.textures.get('tiles').getSourceImage().getContext('2d');
    const selectedTile = tiles.getImageData(0, 0, tileSize, tileSize).data;
    const otherTile = tiles.getImageData(tileSize, 0, tileSize, tileSize).data;
    const frontFrame = { tree: [tree.frame.name, tree.x, tree.y, tree.depth, tree.alpha],
      player: [...pose(), renderer.player.x, renderer.player.y, renderer.player.depth] };
    renderer.draw(sim, false, 0, undefined, behind);
    const canopy = { alpha: tree.alpha, playerDepth: renderer.player.depth };
    renderer.draw(sim, false, 0, undefined, { x: tree.x + 4, y: tree.y + 6 }); // the frame's transparent top-left corner
    canopy.cornerAlpha = tree.alpha;
    // Walking along the canopy's top rim: leaves over the feet only must not blink the whole tree see-through.
    let rim = y - 120;
    while (!renderer.opaqueAt(tree, x, rim - 3)) rim++;
    renderer.draw(sim, false, 0, undefined, { x, y: rim });
    canopy.rimAlpha = tree.alpha;
    // A bush (as tall as the explorer) in front of the explorer also turns see-through.
    const bush = world.nearby(x, y, 600).find(e => e.kind === 'bush' && !world.blocked(e.x, e.y - 8, {}));
    renderer.draw(sim, false, 0, undefined, { x: bush.x, y: bush.y - 8 });
    canopy.bushAlpha = renderer.image(bush).alpha;
    renderer.draw(sim, true, 0, undefined, front);
    const walk0 = pose()[0];
    renderer.draw(sim, true, 130, undefined, front);
    const walk1 = pose()[0];
    const alphaAfter = tree.alpha;
    state.facing = 4;
    renderer.draw(sim, false, 0, undefined, front);
    const west = pose()[0];
    state.facing = 2;
    renderer.draw(sim, false, 0, undefined, { x: x + 5 * span, y });
    const unloaded = !renderer.image(entity) && !tree.active;
    renderer.draw(sim, false, 0, undefined, front);
    const returned = renderer.image(entity);
    return { frontFrame, canopy, alphaAfter, walk0, walk1, west, unloaded,
      floorMatches: expected.every((value, i) => value === selectedTile[i]),
      otherTileDiffers: expected.some((value, i) => value !== otherTile[i]),
      reused: returned !== tree && returned.texture === firstTexture, pose: pose() };
  }, { entity: tree, span: CHUNK * TILE });
  expect(snapshot).toEqual({
    frontFrame: {
      tree: ['entity:tree0', tree.x - 36, tree.y - 57, tree.y, 1], // 1 art px per world unit
      player: ['art-pilot', 'person:2:0', tree.x - 12, tree.y + 21 - 31, tree.y + 21],
    },
    canopy: { alpha: .35, playerDepth: tree.y - 21, cornerAlpha: 1, rimAlpha: 1, bushAlpha: .35 }, alphaAfter: 1,
    walk0: 'person:2:0', walk1: 'person:2:1', west: 'person:4:0',
    unloaded: true, reused: true, floorMatches: true, otherTileDiffers: true, pose: ['art-pilot', 'person:2:0'],
  });
  checkErrors();
});

test.describe('with an unavailable atlas', () => {
  test.use({ serviceWorkers: 'block' });
  test('the pilot can still play with procedural textures', async ({ page }) => {
    const checkErrors = trackErrors(page);
    await show(page);
    const original = await worldShot(page);
    let failed = false;
    await page.route('**/art/pilot.png', route => {
      failed = true;
      return route.abort();
    });
    await show(page, { pilot: true });
    expect(failed).toBe(true);
    expect((await worldShot(page)).equals(original)).toBe(true);
    checkErrors();
  });
});

test('default woodland renders, precaches its atlas and restores offline', async ({ page, context }, info) => {
  const errors = trackErrors(page);
  await show(page);
  const before = await worldShot(page);
  const state = await show(page, { woodland: true });
  const after = await worldShot(page);
  expect(after.equals(before)).toBe(false);
  if (process.env.WILDERNESS_WOODLAND_CAPTURE) {
    await page.screenshot({ path: resolve(`art/direction/captures/${info.project.name}-woodland-day.png`), scale: 'css' });
  }
  await pauseAndSave(page);
  expect((await idb(page, 'get', 'active')).current).toMatchObject({ x: state.x, y: state.y, facing: state.facing });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => Promise.all(
    ['woodland.png', 'woodland.json', 'woodland-credits.txt'].map(name =>
      caches.match(new URL(`art/${name}`, location.href)).then(r => r?.ok))
  ));
  expect(cached).toEqual([true, true, true]);
  await context.setOffline(true);
  await page.goto('./');
  await resumeRun(page);
  await rendered(page);
  expect((await worldShot(page)).equals(after)).toBe(true);
  await context.setOffline(false);
  if (process.env.WILDERNESS_WOODLAND_CAPTURE) {
    await show(page, { woodland: true, night: true });
    await page.screenshot({ path: resolve(`art/direction/captures/${info.project.name}-woodland-night.png`), scale: 'css' });
  }
  errors();
});
