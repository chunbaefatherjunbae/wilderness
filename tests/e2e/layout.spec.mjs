// P0-02 / ART_GUIDE A04-A05 layout checks, run once per landscape device preset (see playwright.config.mjs).
// Emulated viewports with zero safe-area insets: real notch/home-indicator insets need real devices.
import { test, expect } from '@playwright/test';
import { openHome, startRun, seedActive, resumeRun } from './helpers.mjs';
import { World } from '../../dist/world/world.js';
import { newState } from '../../dist/simulation/simulation.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';

const inside = (b, v) => b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width + .5 && b.y + b.height <= v.height + .5;
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('play HUD: controls inside the viewport, not overlapping, touch targets >= 44 px', async ({ page, viewport }, info) => {
  await startRun(page);
  // One synchronous read of every box: under parallel load the app may auto-pause (long frame gap) and hide the controls
  // between separate reads, which is correct app behaviour, not a layout fault.
  const sels = ['#hud .clock', '#hud .topright', '#joystick', '#actionGroup', '#bottom', '#pause', '#action', '#bag', '#journal', '#mapButton'];
  const all = await page.evaluate(list => list.map(selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { selector, x: r.x, y: r.y, width: r.width, height: r.height }; }), sels);
  await page.screenshot({ path: info.outputPath('play.png') });
  const parts = all.slice(0, 5);
  for (const b of parts) expect.soft(inside(b, viewport), `${b.selector} inside ${viewport.width}x${viewport.height}`).toBe(true);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++)
    expect.soft(overlap(parts[i], parts[j]), `${parts[i].selector} overlaps ${parts[j].selector}`).toBe(false);
  for (const b of all.filter(b => ['#pause', '#action', '#bag', '#journal', '#mapButton', '#joystick'].includes(b.selector)))
    expect.soft(Math.min(b.width, b.height), `${b.selector} touch target`).toBeGreaterThanOrEqual(44);
});

// Visible = inside the viewport and not clipped by the scrolling panel (WebKit and Blink place sticky footers differently).
const shown = async (page, b, viewport) => {
  const bb = await b.boundingBox(), pb = await page.locator('#sheet').boundingBox();
  return inside(bb, viewport) && bb.x >= pb.x && bb.y >= pb.y && bb.x + bb.width <= pb.x + pb.width + .5 && bb.y + bb.height <= pb.y + pb.height + .5;
};
test('panels: every button is fully visible without scrolling (list panels: the pinned footer)', async ({ page, viewport }, info) => {
  const check = async (name, footerOnly = false) => {
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    for (const b of await page.locator(footerOnly ? '#foot button' : '#sheet button').all())
      expect.soft(await shown(page, b, viewport), `${name}: "${await b.innerText()}" visible in ${viewport.width}x${viewport.height}`).toBe(true);
  };
  await openHome(page);
  await check('home');
  await page.getByRole('button', { name: '새 탐사', exact: true }).click();
  await page.getByRole('button', { name: '탐사대 의료진', exact: true }).click();
  await check('profession');
  await page.getByRole('button', { name: '다음: 능력 배분', exact: true }).click();
  await page.getByRole('button', { name: '야외 생존 기초', exact: true }).click();
  await check('allocate');
  await page.getByRole('button', { name: '다음: 특성', exact: true }).click();
  await page.getByRole('button', { name: '깊은 잠 −1', exact: true }).click();
  await check('traits');
  await startRun(page);
  await page.locator('#journal').click();
  await page.getByRole('button', { name: '지도', exact: true }).click();
  await check('map');
  await expect.soft(page.locator('#map'), 'map canvas inside the viewport').toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: '닫기' }).click();
  for (const [open, name, close] of [['#journal', 'status', '닫기'], ['#bag', 'bag', '닫기']]) {
    await page.locator(open).click();
    await check(name, name === 'bag');
    await page.getByRole('button', { name: close }).click();
  }
  await page.locator('#bag').click();
  await page.getByRole('button', { name: '제작' }).click();
  await check('craft', true);
  await page.getByRole('button', { name: '닫기' }).click();
  await page.locator('#pause').click();
  await check('pause');
  await page.getByRole('button', { name: '생존 수칙', exact: true }).click();
  await expect(page.locator('#panel')).toContainText('썰물');
  await check('rules', true);
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: '설정' }).click();
  await check('settings');
  await page.getByRole('button', { name: '켜기', exact: true }).click();
  await page.getByRole('button', { name: '돌아가기' }).click();
  await check('pause-dev');
  await page.getByRole('button', { name: '개발자', exact: true }).click();
  await check('dev');
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: '탐사 포기', exact: true }).click();
  await check('give-up');
  await page.getByRole('button', { name: '포기', exact: true }).click();
  await expect(page.getByRole('heading', { name: '탐사 포기' })).toBeVisible();
  await check('report');
});

test('full bag: footer buttons stay on screen while the list scrolls; tapping outside closes', async ({ page, viewport }, info) => {
  const s = newState(new World('layout-bag'), 'e2e-full-bag');
  s.bag = { branch: 3, stone: 3, fruit_red: 2, fruit_yellow: 2, sharp_stone: 1, compass: 1, knife: 1, field_guide: 1, first_aid_kit: 1, bottle: 1, bottle_raw: 1, bottle_boiled: 1, backpack: 1, fruit_red_dried: 2 };
  s.ages = { fruit_red: [0, 0], fruit_yellow: [0, 0] };
  await seedActive(page, { schemaVersion: SCHEMA_VERSION, current: { ...s, revision: 1 } });
  await resumeRun(page);
  await page.locator('#bag').click();
  await page.screenshot({ path: info.outputPath('bag-full.png') });
  const footer = () => ['제작', '닫기'].map(name => page.getByRole('button', { name, exact: true }));
  for (const b of footer()) expect.soft(await shown(page, b, viewport), `"${await b.innerText()}" before scrolling`).toBe(true);
  await page.locator('#panel').evaluate(p => p.scrollTo(0, p.scrollHeight));
  for (const b of footer()) expect.soft(await shown(page, b, viewport), `"${await b.innerText()}" after scrolling`).toBe(true);
  expect(await page.locator('#panel').evaluate(p => p.scrollWidth <= p.clientWidth), 'no sideways scrolling').toBe(true);
  await page.mouse.click(4, viewport.height / 2); // overlay padding, outside the panel
  await expect(page.locator('#overlay')).toBeHidden();
  await expect(page.locator('#controls')).toBeVisible();
  // Rotation-locked phone held sideways: the game is drawn turned 90° inside a portrait viewport.
  const turned = { width: viewport.height, height: viewport.width };
  await page.setViewportSize(turned);
  await expect(page.locator('html')).toHaveClass(/turn/);
  await page.locator('#bag').click();
  await page.screenshot({ path: info.outputPath('bag-turned.png') });
  for (const b of footer()) expect.soft(await shown(page, b, turned), `"${await b.innerText()}" turned`).toBe(true);
});
