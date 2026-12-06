// P0-02 / ART_GUIDE A04-A05 layout checks, run once per landscape device preset (see playwright.config.mjs).
// Emulated viewports with zero safe-area insets: real notch/home-indicator insets need real devices.
import { test, expect } from '@playwright/test';
import { openHome, startRun, seedActive, resumeRun } from './helpers.mjs';
import { World } from '../../dist/world/world.js';
import { newState } from '../../dist/simulation/simulation.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';

const box = async (page, selector) => ({ selector, ...(await page.locator(selector).boundingBox()) });
const inside = (b, v) => b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width + .5 && b.y + b.height <= v.height + .5;
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('play HUD: controls inside the viewport, not overlapping, touch targets >= 44 px', async ({ page, viewport }, info) => {
  await startRun(page);
  const parts = await Promise.all(['#hud .clock', '#hud .topright', '#joystick', '#actionGroup', '#bottom'].map(s => box(page, s)));
  await page.screenshot({ path: info.outputPath('play.png') });
  for (const b of parts) expect.soft(inside(b, viewport), `${b.selector} inside ${viewport.width}x${viewport.height}`).toBe(true);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++)
    expect.soft(overlap(parts[i], parts[j]), `${parts[i].selector} overlaps ${parts[j].selector}`).toBe(false);
  for (const s of ['#pause', '#action', '#bag', '#journal', '#joystick']) {
    const b = await box(page, s);
    expect.soft(Math.min(b.width, b.height), `${s} touch target`).toBeGreaterThanOrEqual(44);
  }
});

test('panels: every button is fully visible without scrolling', async ({ page, viewport }, info) => {
  const check = async name => {
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    for (const b of await page.locator('#panel button').all()) {
      const bb = await b.boundingBox();
      expect.soft(inside(bb, viewport), `${name}: "${await b.innerText()}" inside ${viewport.width}x${viewport.height}`).toBe(true);
    }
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
    await check(name);
    await page.getByRole('button', { name: close }).click();
  }
  await page.locator('#bag').click();
  await page.getByRole('button', { name: '제작' }).click();
  await check('craft');
  await page.getByRole('button', { name: '닫기' }).click();
  await page.locator('#pause').click();
  await check('pause');
  await page.getByRole('button', { name: '설정' }).click();
  await check('settings');
  await page.getByRole('button', { name: '켜기' }).click();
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
  s.bag = { branch: 3, stone: 3, fruit_red: 2, fruit_yellow: 2, sharp_stone: 1, compass: 1, knife: 1, field_guide: 1, first_aid_kit: 1, bottle: 1, bottle_raw: 1, bottle_boiled: 1, backpack: 1 };
  await seedActive(page, { schemaVersion: SCHEMA_VERSION, current: { ...s, revision: 1 } });
  await resumeRun(page);
  await page.locator('#bag').click();
  await page.screenshot({ path: info.outputPath('bag-full.png') });
  for (const name of ['제작', '닫기']) {
    const bb = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect.soft(inside(bb, viewport), `"${name}" inside ${viewport.width}x${viewport.height}`).toBe(true);
  }
  await page.locator('#panel').evaluate(p => p.scrollTo(0, p.scrollHeight));
  await expect(page.getByRole('button', { name: '닫기', exact: true })).toBeInViewport({ ratio: 1 });
  await page.mouse.click(4, viewport.height / 2); // overlay padding, outside the panel
  await expect(page.locator('#overlay')).toBeHidden();
  await expect(page.locator('#controls')).toBeVisible();
});
