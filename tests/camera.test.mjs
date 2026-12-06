import test from 'node:test';
import assert from 'node:assert/strict';
import { viewFor, cameraOrigin, toScreen, targetZoom } from '../dist/presentation/camera.js';
import { WORLD } from '../dist/world/world.js';

test('every device pixel ratio maps art pixels to whole device pixels', () => {
  for (const dpr of [1, 1.5, 2, 2.625, 3, 3.5, 4.5]) for (const h of [320, 390, 430, 800]) {
    const v = viewFor(844, h, dpr, targetZoom(h)), k = Math.max(1, Math.round(dpr));
    assert.ok(Number.isInteger(v.ppu) && v.ppu >= 1, `ppu ${dpr}`);
    const devicePxPerArtPx = v.zoom * dpr;
    assert.ok(Math.abs(devicePxPerArtPx - v.ppu * k) < 1e-9, `dpr ${dpr}: ${devicePxPerArtPx} device px per art px`);
    assert.ok(Math.abs(v.backingWidth * k - 844 * dpr) <= k, 'backing px x k ~= device px');
    assert.ok(v.zoom >= 1.3 && v.zoom <= 3, `zoom ${v.zoom} for dpr ${dpr}`); // Option A art: 2-2.4x camera
  }
});

test('backing store costs about one pixel per CSS pixel, not per device pixel', () => {
  const v = viewFor(844, 390, 3, 1);
  assert.deepEqual([v.backingWidth, v.backingHeight, v.ppu, v.zoom], [844, 390, 1, 1]);
  const p7 = viewFor(863, 360, 2.625, 1);
  assert.equal(p7.ppu, 1);
  assert.ok(Math.abs(p7.zoom - 3 / 2.625) < 1e-9, 'Pixel 7: 1.14 CSS px per world px, crisp 3x device px');
});

test('camera follows, clamps to the world, snaps to backing pixels; toScreen inverts it', () => {
  const v = viewFor(844, 390, 2, 1);
  // 844x390 at dpr 2, zoom 1: ppu 1 (each backing px = 2 device px), view 844x390 world units, snapped to whole units.
  assert.deepEqual(cameraOrigin(v, 1000.3, 1000.7), { x: 578, y: 806 });
  assert.deepEqual(cameraOrigin(v, 5, 5), { x: 0, y: 0 });
  const edge = cameraOrigin(v, WORLD - 1, WORLD - 1);
  assert.deepEqual(edge, { x: WORLD - v.worldWidth, y: WORLD - v.worldHeight });
  // At the world edge the player is not at screen centre; overlays must use toScreen, not the centre.
  const p = toScreen(v, edge, WORLD - 1, WORLD - 1);
  assert.ok(p.x > 844 * .9 && p.y > 390 * .9);
  assert.deepEqual(toScreen(v, { x: 10, y: 20 }, 10, 20), { x: 0, y: 0 });
});
