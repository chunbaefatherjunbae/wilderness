// Real IndexedDB in the browser: save format v3, migration, archiving, recovery, offline restore.
import { test, expect } from '@playwright/test';
import { World } from '../../dist/world/world.js';
import { openHome, startRun, resumeRun, pauseAndSave, panelText, idb, seedActive, archives, trackErrors } from './helpers.mjs';

const start = new World('harvest').start;
// Shapes written by earlier builds (v0.0.2 = v1, S2 = v2): float clock, 08:00 + 500 steps x 2.4 s.
const v1State = { version: 1, seed: 'harvest', x: start.x, y: start.y, seconds: 30000, distance: 5, collected: {}, bag: { fruit: 2 }, revision: 7, facing: 4 };
const v2State = (() => {
  const { version, seed, ...body } = v1State;
  return { ...body, config: { runId: 'abc123', seed: 'harvest', generatorVersion: 1, rulesVersion: 1, contentVersion: 1, dayMinutes: 20 } };
})();
const resumeButtons = page => page.getByRole('button', { name: '이어서 탐사', exact: true });
const newRunButton = page => page.getByRole('button', { name: '새 탐사', exact: true });

let noErrors;
test.beforeEach(({ page }) => {
  noErrors = trackErrors(page);
});
test.afterEach(() => noErrors());

test('new run is saved as schema v3 with run config and integer time', async ({ page }) => {
  await startRun(page);
  await page.waitForTimeout(300);
  await pauseAndSave(page);
  const rec = await idb(page, 'get', 'active');
  expect(rec.schemaVersion).toBe(3);
  expect(rec.current.config).toMatchObject({ seed: 'harvest', generatorVersion: 1, rulesVersion: 1, contentVersion: 1, dayMinutes: 20, startMinuteOfDay: 480 });
  expect(rec.current.config.runId).toMatch(/^[0-9a-f]{24}$/);
  expect(rec.current.activeTicks).toBeGreaterThan(0);
  expect(rec.current.elapsedMs).toBe(rec.current.activeTicks * 2400);
});

test('reload restores inventory and position', async ({ page }) => {
  await startRun(page);
  await page.locator('#action').click();
  await expect(page.locator('#count')).toHaveText('1');
  await pauseAndSave(page);
  const saved = (await idb(page, 'get', 'active')).current;
  await openHome(page);
  await resumeRun(page);
  await expect(page.locator('#count')).toHaveText('1');
  await pauseAndSave(page);
  const after = (await idb(page, 'get', 'active')).current;
  expect([after.x, after.y, after.config.runId]).toEqual([saved.x, saved.y, saved.config.runId]);
});

test('v1 save migrates, plays, and the original is archived on first save', async ({ page }) => {
  await seedActive(page, { current: v1State });
  expect(await panelText(page)).toContain('이전 형식 저장을 변환');
  await resumeRun(page);
  await expect(page.locator('#count')).toHaveText('2');
  await pauseAndSave(page);
  const rec = await idb(page, 'get', 'active');
  expect(rec.schemaVersion).toBe(3);
  expect(rec.current.revision).toBe(8);
  expect(rec.current.config.runId).toMatch(/^v1-/);
  expect(rec.current.elapsedMs).toBeGreaterThanOrEqual(1_200_000);
  expect((await archives(page)).map(a => a.current)).toEqual([v1State]);
});

test('v2 save migrates keeping its runId and shows 20 min survived', async ({ page }) => {
  await seedActive(page, { schemaVersion: 2, current: v2State });
  expect(await panelText(page)).toContain('이전 형식 저장을 변환');
  await resumeRun(page);
  await page.locator('#journal').click();
  expect(await panelText(page)).toMatch(/생존 시간\s+0일 0시간 2\d분/);
  await page.getByRole('button', { name: '닫기' }).click();
  await pauseAndSave(page);
  const rec = await idb(page, 'get', 'active');
  expect([rec.schemaVersion, rec.current.config.runId]).toEqual([3, 'abc123']);
  expect(await archives(page)).toHaveLength(1);
});

test('corrupt save does not block a new run and is archived, not deleted', async ({ page }) => {
  const corrupt = { schemaVersion: 3, current: { broken: true } };
  await seedActive(page, corrupt);
  expect(await panelText(page)).toContain('손상되어');
  await expect(resumeButtons(page)).toHaveCount(0);
  await expect(newRunButton(page)).toBeEnabled();
  // In-game confirmation (no native dialog): cancel keeps home, proceed starts the run.
  await newRunButton(page).click();
  expect(await panelText(page)).toContain('별도 보관하고');
  await page.getByRole('button', { name: '취소', exact: true }).click();
  await expect(newRunButton(page)).toBeVisible();
  await newRunButton(page).click();
  await page.getByRole('button', { name: '진행', exact: true }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#saveStatus')).toHaveText('저장됨');
  await expect(page.locator('#saveStatus')).toBeHidden();
  expect((await idb(page, 'get', 'active')).current.revision).toBe(1);
  expect(await archives(page)).toEqual([corrupt]);
});

test('save from a newer build is refused with an explanation', async ({ page }) => {
  await seedActive(page, { schemaVersion: 9, current: {} });
  expect(await panelText(page)).toContain('더 새로운 버전');
  await expect(resumeButtons(page)).toHaveCount(0);
  await expect(newRunButton(page)).toBeEnabled();
});

test('recovers the previous revision when the latest one is damaged', async ({ page }) => {
  await startRun(page);
  await pauseAndSave(page);
  const good = (await idb(page, 'get', 'active')).current;
  await idb(page, 'put', 'active', { schemaVersion: 3, current: { ...good, revision: good.revision + 1, x: -1 }, previous: good });
  await openHome(page);
  expect(await panelText(page)).toContain('직전 정상 저장');
  await resumeRun(page);
  await pauseAndSave(page);
  expect((await idb(page, 'get', 'active')).current.revision).toBe(good.revision + 1);
  expect(await archives(page)).toHaveLength(1);
});

test('offline: after the service worker is ready, the app boots and resumes without network', async ({ page, context }) => {
  await startRun(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await openHome(page);
  await resumeRun(page);
  await expect(page.locator('#hud')).toBeVisible();
});
