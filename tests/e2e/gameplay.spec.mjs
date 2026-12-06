// Input, menus, time freezing and time UI in a real browser (replaces tests/browser_test.py).
import { test, expect } from '@playwright/test';
import { startRun, pauseAndSave, panelText, idb, trackErrors, itemCount } from './helpers.mjs';

let noErrors, base;
test.beforeEach(async ({ page }) => {
  noErrors = trackErrors(page);
  await startRun(page);
  base = await itemCount(page);
});
test.afterEach(() => noErrors());

const center = async locator => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const savedState = async page => (await idb(page, 'get', 'active')).current;

test('tap starts a timed pickup that completes once; bag lists it with totals', async ({ page }) => {
  await expect(page.locator('#target')).toBeVisible();
  await page.locator('#action').tap();
  await expect(page.locator('#action')).toHaveText('중단');
  await expect(page.locator('#count')).toHaveText(String(base + 1));
  await expect(page.locator('#action')).not.toHaveText('중단');
  await page.waitForTimeout(500);
  await expect(page.locator('#count')).toHaveText(String(base + 1));
  await page.locator('#bag').tap();
  await expect(page.getByRole('heading', { name: '가방' })).toBeVisible();
  const text = await panelText(page);
  expect(text).toContain('1개');
  expect(text).toMatch(/무게 · 부피 \(임시 수치\)\s+[\d.]+ kg · [\d.]+ \/ (8\.0|15\.0) L/); // 15 L with a starting backpack (worn)
});

test('tapping again or moving cancels the pickup: nothing gained', async ({ page }) => {
  await page.locator('#action').tap();
  await expect(page.locator('#action')).toHaveText('중단');
  await page.locator('#action').tap();
  await expect(page.locator('#toast')).toHaveText('작업을 중단했다.');
  await page.locator('#action').tap();
  await expect(page.locator('#action')).toHaveText('중단');
  await page.keyboard.down('d');
  await expect(page.locator('#toast')).toHaveText('작업을 중단했다.');
  await page.keyboard.up('d');
  await page.waitForTimeout(1500);
  await expect(page.locator('#count')).toHaveText(String(base));
});

test('long press opens the action menu without also performing the default action', async ({ page }) => {
  const c = await center(page.locator('#action'));
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.waitForTimeout(550);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: '조사하기' })).toBeVisible();
  await page.getByRole('button', { name: '취소' }).click();
  await expect(page.locator('#count')).toHaveText(String(base));
});

test('joystick held + short action tap: both independent touches take effect', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP touch injection is Chromium-only');
  const before = await savedState(page);
  const cdp = await context.newCDPSession(page);
  const j = await page.locator('#joystick').boundingBox(), a = await center(page.locator('#action'));
  const move = { x: j.x + j.width * .85, y: j.y + j.height * .5, id: 1 }, act = { ...a, id: 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [move] });
  await page.waitForTimeout(250);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [move, act] });
  // CDP cannot lift one finger alone (touchEnd ends all), so both lift before the 400 ms long press.
  await page.waitForTimeout(150);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(150);
  // Both registered: the joystick moved the character and the tap started a pickup (it starts on release, when both
  // fingers lifted together, so nothing cancels it and it completes).
  await expect(page.locator('#count')).toHaveText(String(base + 1));
  await pauseAndSave(page);
  const after = await savedState(page);
  expect(after.distance).toBeGreaterThan(before.distance);
});

test('keyboard moves on desktop; Esc pauses', async ({ page }) => {
  const before = await savedState(page);
  await page.keyboard.down('d');
  await page.waitForTimeout(400);
  await page.keyboard.up('d');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: '일시정지' })).toBeVisible();
  await expect(page.locator('#saveStatus')).toHaveText('저장됨');
  expect((await savedState(page)).distance).toBeGreaterThan(before.distance);
});

test('portrait viewport turns the game to landscape; time runs and the joystick follows the turn', async ({ page, viewport }) => {
  await page.setViewportSize({ width: viewport.height, height: viewport.width });
  await expect(page.locator('html')).toHaveClass(/turn/);
  // Turned game is still a landscape box, and the backing store follows it (no stretched world).
  await expect.poll(() => page.locator('#world').evaluate(c => c.clientWidth > c.clientHeight && Math.abs(c.width / c.height - c.clientWidth / c.clientHeight) < .02)).toBe(true);
  const t = await page.locator('#time').innerText();
  await expect.poll(() => page.locator('#time').innerText(), { timeout: 3000 }).not.toBe(t);
  const drag = async () => {
    await pauseAndSave(page);
    const before = await savedState(page);
    await page.getByRole('button', { name: '계속하기' }).click();
    const c = await center(page.locator('#joystick'));
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x, c.y + 40, { steps: 4 }); // screen down
    await page.waitForTimeout(500);
    await page.mouse.up();
    await pauseAndSave(page);
    const after = await savedState(page);
    return { dx: after.x - before.x, dy: after.y - before.y };
  };
  // Turned 90° clockwise: screen down is the game's right.
  let m = await drag();
  expect(m.dx).toBeGreaterThan(5);
  expect(Math.abs(m.dy)).toBeLessThan(m.dx / 2);
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '뒤집기' }).click();
  await expect(page.locator('html')).toHaveClass(/flip/);
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: '계속하기' }).click();
  m = await drag();
  expect(m.dx).toBeLessThan(-5);
  await page.setViewportSize(viewport);
  await expect(page.locator('html')).not.toHaveClass(/turn/);
  await expect.poll(() => page.locator('#world').evaluate(c => Math.abs(c.width / c.height - c.clientWidth / c.clientHeight) < .02)).toBe(true);
});

test('menus freeze game time', async ({ page }) => {
  await pauseAndSave(page);
  const paused = (await savedState(page)).elapsedMs;
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: '메인으로' }).click();
  await expect(page.getByRole('button', { name: '이어서 탐사' })).toBeVisible();
  expect((await savedState(page)).elapsedMs).toBe(paused);
});

test('time UI: HUD world clock, survival duration in status, time mode in settings', async ({ page }) => {
  await expect(page.locator('#day')).toHaveText('DAY 01');
  await expect(page.locator('#time')).toHaveText(/^08:0\d$/);
  await page.locator('#journal').click();
  const status = await panelText(page);
  expect(status).toContain('생존 현황');
  expect(status).toMatch(/생존 시간\s+0일 0시간 \d+분/);
  expect(status).not.toMatch(/게임 경과|시간 설정|구조 (타이머|까지)/);
  await page.getByRole('button', { name: '닫기' }).click();
  await page.locator('#pause').click();
  await page.getByRole('button', { name: '설정' }).click();
  expect(await panelText(page)).toMatch(/시간 배율 \(이 회차\)\s+하루 20분/);
});
