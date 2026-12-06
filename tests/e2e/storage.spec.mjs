// Real IndexedDB in the browser: save format v9, P0 archiving, recovery, offline restore.
import { GENERATOR_VERSION } from '../../dist/world/world.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';
import { RULES_VERSION, CONTENT_VERSION } from '../../dist/simulation/simulation.js';
import { test, expect } from '@playwright/test';
import { openHome, startRun, resumeRun, pauseAndSave, panelText, idb, seedActive, archives, trackErrors, chooseProfession, itemCount } from './helpers.mjs';

// Shapes written by P0 builds: v1 (flat) and v3 (integer clock). P1 does not migrate them.
const p0v1 = { current: { version: 1, seed: 'harvest', x: 100, y: 100, seconds: 30000, distance: 5, collected: {}, bag: { fruit: 2 }, revision: 7, facing: 4 } };
const p0v3 = { schemaVersion: 3, current: { config: { runId: 'abc123', seed: 'harvest', generatorVersion: 1, rulesVersion: 1, contentVersion: 1, dayMinutes: 20, startMinuteOfDay: 480 }, x: 100, y: 100, elapsedMs: 0, activeTicks: 0, distance: 0, collected: {}, bag: {}, revision: 1, facing: 4 } };
const resumeButtons = page => page.getByRole('button', { name: '이어서 탐사', exact: true });
const newRunButton = page => page.getByRole('button', { name: '새 탐사', exact: true });

let noErrors;
test.beforeEach(({ page }) => {
  noErrors = trackErrors(page);
});
test.afterEach(() => noErrors());

test('new run is saved as schema v9 with run config, integer time, rescue schedule', async ({ page }) => {
  await startRun(page);
  await page.waitForTimeout(300);
  await pauseAndSave(page);
  const rec = await idb(page, 'get', 'active');
  expect(rec.schemaVersion).toBe(SCHEMA_VERSION);
  expect(rec.current.config).toMatchObject({ seed: 'harvest', generatorVersion: GENERATOR_VERSION, rulesVersion: RULES_VERSION, contentVersion: CONTENT_VERSION, dayMinutes: 20, startMinuteOfDay: 480, scenarioId: 'EXP', professionId: 'guide' });
  expect(rec.current.config.runId).toMatch(/^[0-9a-f]{24}$/);
  expect(rec.current).toMatchObject({ lifecycle: 'active', outcome: null, removed: {}, placed: {}, action: null, rescue: { phase: 'waiting', openMs: 168 * 3.6e6, closeMs: 240 * 3.6e6, siteId: null } });
  expect(rec.current.events.map(e => e.type)).toEqual(['rescueOpen', 'rescueClose']);
  expect(rec.current.activeTicks).toBeGreaterThan(0);
  expect(rec.current.elapsedMs).toBe(rec.current.activeTicks * 2400);
});

test('reload restores inventory, world deltas and position', async ({ page }) => {
  await startRun(page);
  const base = await itemCount(page);
  await page.locator('#action').click();
  await expect(page.locator('#count')).toHaveText(String(base + 1));
  await pauseAndSave(page);
  const saved = (await idb(page, 'get', 'active')).current;
  expect(Object.keys(saved.removed)).toHaveLength(1);
  await openHome(page);
  await resumeRun(page);
  await expect(page.locator('#count')).toHaveText(String(base + 1));
  await pauseAndSave(page);
  const after = (await idb(page, 'get', 'active')).current;
  expect([after.x, after.y, after.config.runId, after.removed]).toEqual([saved.x, saved.y, saved.config.runId, saved.removed]);
});

for (const [name, raw] of [['v1', p0v1], ['v3', p0v3]]) test(`P0 ${name} save: explained, not resumable, archived when a new run starts`, async ({ page }) => {
  await seedActive(page, raw);
  expect(await panelText(page)).toContain('P0 기술 테스트');
  await expect(resumeButtons(page)).toHaveCount(0);
  await newRunButton(page).click();
  await page.getByRole('button', { name: '진행', exact: true }).click();
  await chooseProfession(page);
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#saveStatus')).toHaveText('저장됨');
  expect((await idb(page, 'get', 'active')).schemaVersion).toBe(SCHEMA_VERSION);
  expect(await archives(page)).toEqual([raw]);
});

test('corrupt save does not block a new run and is archived, not deleted', async ({ page }) => {
  const corrupt = { schemaVersion: SCHEMA_VERSION, current: { broken: true } };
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
  await chooseProfession(page);
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#saveStatus')).toHaveText('저장됨');
  await expect(page.locator('#saveStatus')).toBeHidden();
  expect((await idb(page, 'get', 'active')).current.revision).toBe(1);
  expect(await archives(page)).toEqual([corrupt]);
});

test('save from a newer build is refused with an explanation', async ({ page }) => {
  await seedActive(page, { schemaVersion: SCHEMA_VERSION + 1, current: {} });
  expect(await panelText(page)).toContain('더 새로운 버전');
  await expect(resumeButtons(page)).toHaveCount(0);
  await expect(newRunButton(page)).toBeEnabled();
});

test('recovers the previous revision when the latest one is damaged', async ({ page }) => {
  await startRun(page);
  await pauseAndSave(page);
  const good = (await idb(page, 'get', 'active')).current;
  await idb(page, 'put', 'active', { schemaVersion: SCHEMA_VERSION, current: { ...good, revision: good.revision + 1, x: -1 }, previous: good });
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

test('backup: export the active save to a file and import it back (the replaced save is archived)', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'file download/chooser covered once');
  await startRun(page, 'backup');
  await pauseAndSave(page);
  await page.getByRole('button', { name: '메인으로', exact: true }).click();
  const saved = await idb(page, 'get', 'active');
  await page.getByRole('button', { name: '설정', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '내보내기', exact: true }).click()]);
  const file = info.outputPath('backup.json');
  await download.saveAs(file);
  expect(JSON.parse(await (await import('node:fs/promises')).readFile(file, 'utf8'))).toEqual(saved);
  await idb(page, 'delete', 'active');
  await page.reload();
  await expect(resumeButtons(page)).toHaveCount(0);
  await page.getByRole('button', { name: '설정', exact: true }).click();
  page.once('dialog', d => d.accept());
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '가져오기', exact: true }).click()]);
  await chooser.setFiles(file);
  await expect(resumeButtons(page)).toHaveCount(1);
  expect((await idb(page, 'get', 'active')).current.config.runId).toBe(saved.current.config.runId);
});

test('records screen opens from home and shows stats and achievements (empty ledger)', async ({ page }) => {
  await openHome(page);
  await page.getByRole('button', { name: '기록', exact: true }).click();
  await expect(page.getByRole('heading', { name: '기록' })).toBeVisible();
  await expect(page.locator('#panel')).toContainText('끝난 회차');
  await expect(page.locator('#panel')).toContainText('업적 0/11');
  await expect(page.locator('#panel')).toContainText('도감 0/20');
  await page.getByRole('button', { name: '돌아가기', exact: true }).click();
  await expect(page.getByRole('button', { name: '새 탐사', exact: true })).toBeVisible();
});
