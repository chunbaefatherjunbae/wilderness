// Bag limits, drop/pickup and crafting through the real UI (TEST_PLAN P1-07/P1-08).
import { test, expect } from '@playwright/test';
import { resumeRun, idb, seedActive, trackErrors } from './helpers.mjs';
import { World } from '../../dist/world/world.js';
import { Simulation, newState } from '../../dist/simulation/simulation.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';

const world = new World('items-e2e');
const record = current => ({ schemaVersion: SCHEMA_VERSION, current: { ...current, revision: 1 } });
const piles = async page => Object.values((await idb(page, 'get', 'active')).current.placed).flat();

let noErrors;
test.beforeEach(({ page }) => {
  noErrors = trackErrors(page);
});
test.afterEach(() => noErrors());

test('drop one item from the bag, see it in the world, pick it back up', async ({ page }) => {
  const s = newState(world, 'e2e-drop');
  s.bag = { stone: 2 };
  await seedActive(page, record(s));
  await resumeRun(page);
  await page.locator('#bag').click();
  await expect(page.locator('#panel')).toContainText('돌 2개');
  await page.getByRole('button', { name: '내려놓기', exact: true }).click();
  await expect(page.locator('#panel')).toContainText('돌 1개');
  await page.getByRole('button', { name: '닫기' }).click();
  await expect(page.locator('#target')).toHaveText('돌 1개');
  await expect(page.locator('#action')).toHaveText('줍기');
  await page.locator('#action').click();
  await expect(page.locator('#toast')).toHaveText('돌 1개 획득');
  await expect(page.locator('#count')).toHaveText('2');
  await expect.poll(() => piles(page)).toEqual([]);
});

test('craft: blocked recipes say why; a campfire gets built where the player stands', async ({ page }, info) => {
  const s = newState(world, 'e2e-craft');
  // Lighting needs dry weather (rules v27): start the run in a dry daytime 3 h block.
  s.config.startMinuteOfDay = [6, 9, 12, 15].map(h => h * 60).find(m => { s.config.startMinuteOfDay = m; return !new Simulation(world, s).raining(); });
  s.bag = { branch: 6, stone: 3, matches: 1 };
  await seedActive(page, record(s));
  await resumeRun(page);
  await page.locator('#bag').click();
  await page.getByRole('button', { name: '제작' }).click();
  await expect(page.locator('#panel')).toContainText('재료가 모자란다: 나무 재료 2개');
  const rows = page.locator('#panel .row');
  await rows.filter({ hasText: '모닥불' }).getByRole('button', { name: '만들기' }).click();
  await expect(page.locator('#action')).toHaveText('중단');
  // 20 game minutes ≈ 17 s real at the 20-minute day.
  await expect(page.locator('#toast')).toHaveText('모닥불을 만들었다.', { timeout: 25_000 });
  // Built fires are laid, not lit (rules v26): light it with the match.
  await expect(page.locator('#action')).toHaveText('불 붙이기');
  await page.locator('#action').click();
  await expect(page.locator('#toast')).toHaveText('불이 붙었다.', { timeout: 10_000 });
  await expect(page.locator('#action')).toHaveText('땔감 넣기');
  await page.screenshot({ path: info.outputPath('campfire.png') });
  await expect.poll(async () => (await piles(page)).map(p => p.kind)).toEqual(['campfire']);
  expect((await idb(page, 'get', 'active')).current.bag).toEqual({ branch: 1 });
});

test('wear and take off gear from the bag; worn gear is listed first and saved', async ({ page }) => {
  const s = newState(world, 'e2e-wear');
  s.bag = { gloves: 1 };
  s.worn = {};
  await seedActive(page, record(s));
  await resumeRun(page);
  await page.locator('#bag').click();
  await page.locator('#panel .row').filter({ hasText: '작업 장갑' }).getByRole('button', { name: '착용', exact: true }).click();
  await expect(page.locator('#toast')).toHaveText('작업 장갑을 착용했다.');
  await expect(page.locator('#panel .row').first()).toContainText('작업 장갑 (착용)');
  await expect.poll(async () => (await idb(page, 'get', 'active')).current.worn).toEqual({ hands: 'gloves' });
  await page.getByRole('button', { name: '벗기', exact: true }).click();
  await expect(page.locator('#panel')).toContainText('작업 장갑 1개');
  await page.getByRole('button', { name: '닫기' }).click();
  await expect.poll(async () => (await idb(page, 'get', 'active')).current.bag).toEqual({ gloves: 1 });
});

test('by a palm with nothing else in reach, the action button climbs it', async ({ page }) => {
  const s = newState(world, 'e2e-palm'), sim = new Simulation(world, s);
  s.config.startMinuteOfDay = 10 * 60;
  const palm = world.nearby(s.x, s.y, 200_000).filter(e => e.kind === 'palm').find(p => {
    Object.assign(s, { x: p.x, y: p.y + 20 });
    return sim.palmNear()?.id === p.id && !sim.target();
  });
  expect(palm).toBeTruthy();
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('#action')).toHaveText('야자 오르기');
  await page.locator('#action').click();
  await expect(page.locator('#toast')).toContainText('야자나무를 오르는 중');
  await expect(page.locator('#action')).toHaveText('중단');
});
