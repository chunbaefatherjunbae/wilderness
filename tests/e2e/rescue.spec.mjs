// Rescue notice, rescue success, give-up and the permanent record, through the real UI and IndexedDB (TDD T06/T08).
import { test, expect } from '@playwright/test';
import { openHome, startRun, resumeRun, idb, seedActive, trackErrors, waitSaved, chooseProfession } from './helpers.mjs';
import { World, TILE } from '../../dist/world/world.js';
import { newState, RESCUE_WAIT_MS } from '../../dist/simulation/simulation.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';

const world = new World('rescue-e2e'), HOUR = 3_600_000;
const record = current => ({ schemaVersion: SCHEMA_VERSION, current: { ...current, revision: 1 } });
const resumeButton = page => page.getByRole('button', { name: '이어서 탐사', exact: true });

let noErrors;
test.beforeEach(({ page }) => {
  noErrors = trackErrors(page);
});
test.afterEach(() => noErrors());

test('168 h: the game pauses on the rescue notice with a terrain clue', async ({ page }) => {
  const s = newState(world, 'e2e-notice');
  s.elapsedMs = RESCUE_WAIT_MS - 24_000; // 10 steps (~0.3 s real) before the window opens
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.getByRole('heading', { name: '구조 통보' })).toBeVisible();
  await expect(page.locator('#panel')).toContainText(/구조 지점은 .+의 (해안 모래사장|숲속 개활지)/);
  await expect(page.locator('#panel')).toContainText('DAY 11 08:00');
  // newState's default profession is the guide: terrain knowledge + navigation add a direction and time estimate.
  await expect(page.locator('#panel')).toContainText(/방향\s*(동|서|남|북|북동|북서|남동|남서)쪽, 직선으로 걸어 약 \d+시간/);
  await page.getByRole('button', { name: '계속하기', exact: true }).click();
  await expect(page.locator('#hud')).toBeVisible();
  // On-screen guide to the far-away site: an arrow pinned inside the screen edge.
  await expect(page.locator('#siteArrow')).toBeVisible();
  await expect(page.locator('#siteArrow')).toBeInViewport({ ratio: 1 });
  await page.locator('#journal').click();
  await expect(page.locator('#panel')).toContainText('구조 철수');
});

/** Run in the rescue window, standing half a tile from the announced site. */
function atSite(runId) {
  const s = newState(world, runId), site = world.rescueSites[0];
  Object.assign(s, { x: site.x + TILE / 2, y: site.y, elapsedMs: RESCUE_WAIT_MS + HOUR, events: s.events.slice(1), rescue: { ...s.rescue, phase: 'window', siteId: site.id } });
  return s;
}

test('at the site the action button becomes 구조 확인; tapping starts it, tapping again cancels', async ({ page }, info) => {
  await seedActive(page, record(atSite('e2e-confirm')));
  await resumeRun(page);
  await expect(page.locator('#action')).toHaveText('구조 확인');
  await page.screenshot({ path: info.outputPath('site.png') });
  await page.locator('#action').click();
  await expect(page.locator('#action')).toHaveText('중단');
  await page.locator('#action').click();
  await expect(page.locator('#toast')).toHaveText('작업을 중단했다.');
  await expect(page.locator('#action')).toHaveText('구조 확인');
});

test('a confirm restored from a save completes as 생환, is recorded, and the run cannot resume', async ({ page }) => {
  // Saved mid-confirm, 10 steps before it completes (the full 10 game minutes would be ~8 s real).
  const s = atSite('e2e-rescue'), endMs = s.elapsedMs + 24_000;
  s.action = { seq: 3, kind: 'signal', target: s.rescue.siteId, startMs: endMs - 600_000, endMs };
  s.events = [{ at: endMs, seq: 3, type: 'actionDone' }, ...s.events];
  s.nextSeq = 4;
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.getByRole('heading', { name: '생환' })).toBeVisible();
  const ledger = await idb(page, 'get', 'e2e-rescue', null, 'ledger');
  expect(ledger).toMatchObject({ lifecycle: 'ended', outcome: { kind: 'rescued', atMs: endMs } });
  expect((await idb(page, 'get', 'active')).current.outcome.kind).toBe('rescued');
  await page.getByRole('button', { name: '메인으로', exact: true }).click();
  await expect(page.locator('#panel')).toContainText('지난 회차: 생환');
  await expect(resumeButton(page)).toHaveCount(0);
});

test('an older active checkpoint of an ended run never resumes (ledger wins)', async ({ page }) => {
  const s = newState(world, 'e2e-stale');
  await seedActive(page, record(s));
  const ended = { ...structuredClone(s), lifecycle: 'ended', outcome: { kind: 'abandoned', atMs: 0, cause: '탐사를 포기했다.' }, rescue: { ...s.rescue, phase: 'over' }, events: [], revision: 2 };
  await idb(page, 'put', 'e2e-stale', ended, 'ledger');
  await openHome(page);
  await expect(page.locator('#panel')).toContainText('지난 회차: 탐사 포기');
  await expect(resumeButton(page)).toHaveCount(0);
});

test('give up from the pause menu: confirm, report, permanent record', async ({ page }) => {
  await startRun(page, 'give-up');
  await page.locator('#pause').click();
  await page.getByRole('button', { name: '탐사 포기', exact: true }).click();
  await page.getByRole('button', { name: '취소', exact: true }).click();
  await expect(page.getByRole('heading', { name: '일시정지' })).toBeVisible();
  await page.getByRole('button', { name: '탐사 포기', exact: true }).click();
  await page.getByRole('button', { name: '포기', exact: true }).click();
  await expect(page.getByRole('heading', { name: '탐사 포기' })).toBeVisible();
  const runId = (await idb(page, 'get', 'active')).current.config.runId;
  expect((await idb(page, 'get', runId, null, 'ledger')).outcome.kind).toBe('abandoned');
  await openHome(page);
  await expect(resumeButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: '지난 결과', exact: true }).click();
  await expect(page.getByRole('heading', { name: '탐사 포기' })).toBeVisible();
  // A new run after an ended one needs no replace confirmation.
  await page.getByRole('button', { name: '메인으로', exact: true }).click();
  await page.getByRole('button', { name: '새 탐사', exact: true }).click();
  await chooseProfession(page);
  await expect(page.locator('#hud')).toBeVisible();
  await waitSaved(page);
});

test('developer mode: settings toggle, skip to the notice, jump to the site, rescue marked in the result', async ({ page }) => {
  test.setTimeout(60_000);
  await startRun(page, 'rescue-e2e');
  await page.locator('#pause').click();
  await expect(page.getByRole('button', { name: '개발자', exact: true })).toHaveCount(0); // off by default
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '켜기', exact: true }).click();
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: '개발자', exact: true }).click();
  await page.getByRole('button', { name: '구조 통보까지' }).click();
  await expect(page.getByRole('heading', { name: '구조 통보' })).toBeVisible();
  await page.getByRole('button', { name: '계속하기', exact: true }).click();
  await page.locator('#pause').click();
  await page.getByRole('button', { name: '개발자', exact: true }).click();
  await page.getByRole('button', { name: '구조 지점으로' }).click();
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByRole('button', { name: '계속하기', exact: true }).click();
  await expect(page.locator('#action')).toHaveText('구조 확인');
  await page.locator('#action').click();
  await expect(page.getByRole('heading', { name: '생환' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#panel')).toContainText(/개발자 모드\s*사용함/);
  // The setting is a device preference: still on after reload, outside any save.
  await page.reload();
  await page.getByRole('button', { name: '설정' }).click();
  await expect(page.getByRole('button', { name: '끄기', exact: true })).toBeVisible();
});

test('hardcore option: the rescue notice still names the place, but no on-screen site arrow', async ({ page }) => {
  const s = newState(world, 'e2e-hidesite');
  s.config.hideSite = true;
  s.elapsedMs = RESCUE_WAIT_MS - 24_000;
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.getByRole('heading', { name: '구조 통보' })).toBeVisible();
  await expect(page.locator('#panel')).toContainText(/구조 지점은/);
  await page.getByRole('button', { name: '계속하기', exact: true }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator('#siteArrow')).toBeHidden();
});
