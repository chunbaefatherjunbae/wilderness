// Symptoms, eating, sleeping with compressed time, and death through the real UI (TEST_PLAN P1-02/05/06).
import { test, expect } from '@playwright/test';
import { resumeRun, idb, seedActive, startRun, trackErrors } from './helpers.mjs';
import { World } from '../../dist/world/world.js';
import { newState } from '../../dist/simulation/simulation.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';

const H = 3_600_000, world = new World('survival-e2e');
const record = current => ({ schemaVersion: SCHEMA_VERSION, current: { ...current, revision: 1 } });

let noErrors;
test.beforeEach(({ page }) => {
  noErrors = trackErrors(page);
});
test.afterEach(() => noErrors());

test('symptoms show as words in the HUD and the status panel, never numbers', async ({ page }) => {
  const s = newState(world, 'e2e-sym');
  s.body = { ...s.body, water: 10 * H };
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('#symptoms')).toContainText('심한 갈증');
  await page.locator('#journal').click();
  await expect(page.locator('#panel')).toContainText('몸 상태');
  await expect(page.locator('#panel')).toContainText('심한 갈증');
});

test('sleep 4 h: time races, the player wakes at the chosen time, fatigue symptom clears', async ({ page }) => {
  const s = newState(world, 'e2e-sleep');
  s.body = { ...s.body, fatigue: 17 * H, water: 70 * H, energy: 230 * H };
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('#symptoms')).toContainText('심한 피로');
  await page.locator('#rest').click();
  await page.getByRole('button', { name: '잠 4시간', exact: true }).click();
  await expect(page.locator('#sleeping')).toBeVisible();
  await expect(page.locator('#action')).toHaveText('중단');
  await expect(page.locator('#toast')).toContainText('잠에서 깼다.', { timeout: 10_000 }); // may share the toast with same-moment news (rain)
  await expect(page.locator('#time')).toHaveText(/^12:0\d$/);
  await expect(page.locator('#sleeping')).toBeHidden();
  await expect(page.locator('#symptoms')).not.toContainText('피로');
});

test('eat from the bag: takes time, then the item is gone and saved', async ({ page }) => {
  const s = newState(world, 'e2e-eat');
  s.bag = { fruit_red: 1 };
  s.ages = { fruit_red: [0] };
  await seedActive(page, record(s));
  await resumeRun(page);
  await page.locator('#bag').click();
  await page.locator('#panel .row').filter({ hasText: '붉은 열매' }).getByRole('button', { name: '먹기', exact: true }).click();
  await expect(page.locator('#action')).toHaveText('중단');
  await expect(page.locator('#toast')).toHaveText('붉은 열매를 먹었다.', { timeout: 10_000 });
  await expect(page.locator('#count')).toHaveText('0');
  await expect.poll(async () => (await idb(page, 'get', 'active')).current.bag).toEqual({});
});

test('death ends the run with a report and a permanent record', async ({ page }) => {
  const s = newState(world, 'e2e-death');
  s.body = { ...s.body, water: 0, health: 40 * 2400 }; // 10 steps from collapse
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.getByRole('heading', { name: '사망' })).toBeVisible();
  await expect(page.locator('#panel')).toContainText('탈수');
  expect((await idb(page, 'get', 'e2e-death', null, 'ledger')).outcome.kind).toBe('dead');
});

test('a fresh run shows starting symptoms and the 쉬기 button', async ({ page }) => {
  await startRun(page, 'fresh-body');
  await expect(page.locator('#rest')).toBeVisible();
  await expect(page.locator('#symptoms')).toBeVisible();
});

test('a shelter: the action button opens the rest choices, which name the effect; the HUD says "쉼터 안"', async ({ page }) => {
  const { chunkKeyAt } = await import('../../dist/world/world.js');
  const s = newState(world, 'e2e-shelter');
  const p = { id: `shelter:${s.nextSeq++}`, kind: 'shelter', x: s.x + 20, y: s.y };
  s.facing = 0;
  s.placed = { [chunkKeyAt(p.x, p.y)]: [p] };
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('#terrain')).toContainText('쉼터 안');
  await expect(page.locator('#action')).toHaveText('쉬기');
  await page.locator('#action').click();
  await expect(page.locator('#panel')).toContainText('간이 쉼터(회복 1.4배)');
  await expect(page.getByRole('button', { name: '잠 4시간', exact: true })).toBeVisible();
});
