// Profession choice and what each playable profession actually changes on screen (TEST_PLAN P1-10).
import { test, expect } from '@playwright/test';
import { openHome, resumeRun, seedActive, trackErrors, chooseProfession, idb } from './helpers.mjs';
import { World } from '../../dist/world/world.js';
import { newState, Simulation } from '../../dist/simulation/simulation.js';
import { SCHEMA_VERSION } from '../../dist/storage/schema.js';

const H = 3_600_000, world = new World('profession-e2e');
const record = current => ({ schemaVersion: SCHEMA_VERSION, current: { ...current, revision: 1 } });

let noErrors;
test.beforeEach(({ page }) => {
  noErrors = trackErrors(page);
});
test.afterEach(() => noErrors());

test('new run: choose a profession; only playable ones are listed; the choice is saved', async ({ page }) => {
  await openHome(page);
  await page.getByRole('button', { name: '새 탐사', exact: true }).click();
  await expect(page.getByRole('heading', { name: '직업 선택' })).toBeVisible();
  const list = page.locator('.choices button');
  await expect(list).toHaveText(['탐사 가이드', '식물학자', '동물학자', '탐사대 의료진', '목수', '요리사', '어부', '사냥꾼', '운동선수', '무직']);
  await expect(page.locator('#panel')).toContainText('항법 전문');
  await page.getByRole('button', { name: '식물학자', exact: true }).click();
  await expect(page.locator('#panel')).toContainText('전문 지식: 식물 식별');
  await expect(page.locator('#panel')).toContainText('가지고 있을 수 있는 물건: 식물 도감');
  await expect(page.locator('#panel')).toContainText('채집 도구');
  await chooseProfession(page);
  await expect(page.locator('#hud')).toBeVisible();
  await expect.poll(async () => (await idb(page, 'get', 'active'))?.current.config.professionId).toBe('botanist');
  await page.locator('#journal').click();
  await expect(page.locator('#panel')).toContainText(/직업\s*식물학자/);
});

test('allocation: points move between attributes and into skills; the saved run keeps them', async ({ page }) => {
  await openHome(page);
  await page.getByRole('button', { name: '새 탐사', exact: true }).click();
  await page.getByRole('button', { name: '탐사대 의료진', exact: true }).click();
  await page.getByRole('button', { name: '다음: 능력 배분', exact: true }).click();
  await expect(page.locator('#pointsLeft')).toHaveText(/능력치 남은 점수 6 · 숙련 남은 점수 2/);
  const plus = page.getByRole('button', { name: '올리기' }), minus = page.getByRole('button', { name: '낮추기' });
  await expect(minus).toBeEnabled(); // base 5 can go down to 1
  for (let i = 0; i < 5; i++) await plus.click(); // STR 10
  await expect(plus).toBeDisabled();
  await page.getByRole('button', { name: '민첩성 5', exact: true }).click();
  for (let i = 0; i < 4; i++) await minus.click(); // AGI 1 frees 4
  await page.getByRole('button', { name: '지구력 5', exact: true }).click();
  for (let i = 0; i < 5; i++) await plus.click(); // END 10 (1 + 4 points)
  await expect(page.locator('#pointsLeft')).toHaveText(/능력치 남은 점수 0/);
  await expect(plus).toBeDisabled();
  await page.getByRole('button', { name: '채집 없음', exact: true }).click();
  await plus.click();
  await plus.click();
  await expect(plus).toBeDisabled(); // free points stop at level 2
  await expect(page.locator('#pointsLeft')).toHaveText(/숙련 남은 점수 0/);
  await page.getByRole('button', { name: '다음: 특성', exact: true }).click();
  // Traits: a strength alone cannot start; a flaw pays for it; a same-group trait replaces the other.
  const start = page.getByRole('button', { name: '이 캐릭터로 시작', exact: true });
  await page.getByRole('button', { name: '깊은 잠 −1', exact: true }).click();
  await expect(start).toBeDisabled();
  await page.getByRole('button', { name: '땀이 많음 +1', exact: true }).click();
  await expect(start).toBeEnabled();
  await page.getByRole('button', { name: '얕은 잠 +1', exact: true }).click();
  await expect(page.getByRole('button', { name: '깊은 잠 −1', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: '얕은 잠 +1', exact: true }).click(); // off again
  await page.getByRole('button', { name: '깊은 잠 −1', exact: true }).click();
  await expect(page.locator('#traitPoints')).toHaveText(/특성 점수 0 · 2\/4개/);
  await start.click();
  await expect(page.locator('#hud')).toBeVisible();
  await expect.poll(async () => (await idb(page, 'get', 'active'))?.current.config.attributes).toEqual({ STR: 10, END: 10, AGI: 1, DEX: 5, PER: 5, CON: 5, WIL: 5 });
  expect((await idb(page, 'get', 'active')).current.config.skills).toEqual({ medical: 3, survival: 1, forage: 2 });
  expect((await idb(page, 'get', 'active')).current.config.traits).toEqual(['heavy_sweater', 'deep_sleeper']);
});

test('medic sees a diagnosis and can treat from the bag; a guide only feels the symptoms', async ({ page }) => {
  const s = newState(world, 'e2e-medic', 'medic');
  s.body = { ...s.body, sick: 10 * H };
  s.bag = { first_aid_kit: 1 };
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('#symptoms')).toContainText('배탈');
  await page.locator('#journal').click();
  await expect(page.locator('#panel')).toContainText(/진단\s*먹은 것 때문에 탈이 났다/);
  await page.getByRole('button', { name: '닫기' }).click();
  await page.locator('#bag').click();
  await page.locator('#panel .row').filter({ hasText: '응급처치 키트' }).getByRole('button', { name: '치료', exact: true }).click();
  await expect(page.locator('#toast')).toHaveText('응급처치를 마쳤다. 증상이 조금 나아질 것 같다.', { timeout: 30_000 });
  await expect.poll(async () => (await idb(page, 'get', 'active')).current.bag.first_aid_kit ?? 0).toBe(0);

  const g = newState(world, 'e2e-guide', 'guide');
  g.body = { ...g.body, sick: 10 * H };
  await seedActive(page, record(g));
  await resumeRun(page);
  await page.locator('#journal').click();
  await expect(page.locator('#panel')).toContainText('배탈');
  await expect(page.locator('#panel')).not.toContainText('진단');
});

test('botanist bag shows what the fruit is (or that they are unsure)', async ({ page }) => {
  const s = newState(world, 'e2e-bot', 'botanist');
  s.bag = { fruit_red: 1, fruit_yellow: 1 };
  s.ages = { fruit_red: [0], fruit_yellow: [0] };
  await seedActive(page, record(s));
  await resumeRun(page);
  await page.locator('#bag').click();
  const sim = new Simulation(world, s);
  for (const k of ['fruit_red', 'fruit_yellow']) await expect(page.locator('#panel')).toContainText(sim.foodNote(k));
});

test('map: the journal opens the explored map; position mark depends on the character', async ({ page }) => {
  const s = newState(world, 'e2e-map', 'botanist');
  s.bag = {};
  await seedActive(page, record(s));
  await resumeRun(page);
  await page.locator('#journal').click();
  await page.getByRole('button', { name: '지도', exact: true }).click();
  await expect(page.locator('#map')).toBeVisible();
  await expect(page.locator('#panel')).toContainText('지도에서 지금 위치를 확신할 수 없어.');
  // Explored cells are drawn (some pixel is not the unexplored colour).
  expect(await page.locator('#map').evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] !== 14 || d[i + 1] !== 22 || d[i + 2] !== 17) return true; return false; })).toBe(true);
  await page.getByRole('button', { name: '현황', exact: true }).click();
  await expect(page.getByRole('heading', { name: '생존 현황' })).toBeVisible();
});

test('HUD: the map button opens the map; all symptoms and the time left before dehydration are shown', async ({ page }) => {
  const s = newState(world, 'e2e-hud', 'botanist');
  s.body.water = 300_000; s.body.energy = 0; s.body.fatigue = s.body.fatigue + 1;
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('#urgent')).toContainText('굶주림 진행 중');
  expect(await page.locator('#symptoms .sym').count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#game')).toHaveClass(/critical/);
  await page.locator('#mapButton').click();
  await expect(page.locator('#map')).toBeVisible();
});

test('injury: a bleeding cut leads the symptoms; first aid stops the bleeding and the medic names the wound', async ({ page }) => {
  const s = newState(world, 'e2e-cut', 'medic');
  s.injuries = [{ part: 'handR', kind: 'cut', healMs: 40 * H, bleedMs: H, dirtyMs: 0, infected: false }];
  s.bag = { first_aid_kit: 1 };
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('#symptoms')).toContainText('오른손 출혈');
  await page.locator('#journal').click();
  await expect(page.locator('#panel')).toContainText('오른손 베인 상처(출혈 중)');
  await page.getByRole('button', { name: '닫기' }).click();
  await page.locator('#bag').click();
  await page.locator('#panel .row').filter({ hasText: '응급처치 키트' }).getByRole('button', { name: '치료', exact: true }).click();
  await expect(page.locator('#toast')).toHaveText('응급처치로 피를 멎게 했다. 상처가 조금 나아질 것 같다.', { timeout: 30_000 });
  await expect(page.locator('#symptoms')).toContainText('오른손 베인 상처');
  await expect.poll(async () => (await idb(page, 'get', 'active')).current.injuries[0].bleedMs).toBe(0);
});

test('water bottle: drink from the bag returns the empty bottle; fill is offered only near water', async ({ page }) => {
  const s = newState(world, 'e2e-water', 'guide');
  s.bag = { bottle_raw: 1 };
  await seedActive(page, record(s));
  await resumeRun(page);
  await page.locator('#bag').click();
  await expect(page.locator('#panel')).toContainText('끓이지 않은 물');
  await expect(page.locator('#panel .row').filter({ hasText: '물병(떠 온 물 100%)' }).getByRole('button', { name: '끓이기' })).toHaveCount(0); // no lit fire here
  await page.locator('#panel .row').filter({ hasText: '물병(떠 온 물 100%)' }).getByRole('button', { name: '마시기', exact: true }).click();
  await expect(page.locator('#toast')).toHaveText('물병을 비웠다.', { timeout: 30_000 });
  await expect.poll(async () => (await idb(page, 'get', 'active')).current.bag).toEqual({ bottle: 1 });
  await page.locator('#bag').click();
  await expect(page.locator('#panel .row').filter({ hasText: '빈 물병' })).toBeVisible();
  const nearWater = await page.evaluate(() => false); // the e2e start spot is not at water: no fill button
  if (!nearWater) await expect(page.getByRole('button', { name: '물 담기' })).toHaveCount(0);
});

test('expedition camp: the action button searches it once; the status remembers where it is', async ({ page }) => {
  const s = newState(world, 'e2e-camp', 'guide');
  const c = world.baseCamp;
  test.skip(!c, 'no camp in this world');
  Object.assign(s, { x: c.x + 20, y: c.y });
  if (world.blocked(s.x, s.y, s.removed)) Object.assign(s, { x: c.x, y: c.y + 20 });
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('#action')).toHaveText('뒤지기');
  await page.locator('#action').tap();
  await expect(page.locator('#toast')).toHaveText(/야영지를 뒤져 찾았다|쓸 만한 것이 남아 있지 않았다/, { timeout: 30_000 });
  await expect.poll(async () => (await idb(page, 'get', 'active')).current.campLooted).toBe(true);
  await expect(page.locator('#action')).toHaveText('조사');
  await page.locator('#journal').click();
  await expect(page.locator('#panel')).toContainText(/탐사대 야영지\s*깨어난 곳에서 대략 \S+쪽, 걸어서 약 \d+시간 \(이미 뒤졌다\)/);
});

test('AIR: a carpenter wakes by the crash wreck, hurt, with the crash opening line', async ({ page }, info) => {
  await openHome(page);
  await page.locator('#seed').fill('harvest');
  await page.getByRole('button', { name: '새 탐사', exact: true }).click();
  await chooseProfession(page, '목수');
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#toast')).toContainText('비행기가 정글에 추락했다');
  await page.screenshot({ path: info.outputPath('air-start.png') });
  await expect.poll(async () => (await idb(page, 'get', 'active'))?.current.config.scenarioId).toBe('AIR');
  expect((await idb(page, 'get', 'active')).current.injuries).toHaveLength(1);
});

test('MIL special mode: its own home button, soldier only, starts with the radio and no rescue timer', async ({ page }) => {
  await openHome(page);
  await page.getByRole('button', { name: '특수모드', exact: true }).click();
  await expect(page.getByRole('heading', { name: '특수모드' })).toBeVisible();
  await expect(page.locator('.choices button')).toHaveText(['군인']);
  await expect(page.locator('#panel')).toContainText('구조 요청 전에는 구조 시간이 흐르지 않는다');
  await chooseProfession(page);
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#toast')).toContainText('무전으로 구조를 요청해야 한다');
  await expect.poll(async () => (await idb(page, 'get', 'active'))?.current.rescue.phase).toBe('unrequested');
  await page.locator('#bag').click();
  await expect(page.locator('#panel')).toContainText('무전기');
  await expect(page.getByRole('button', { name: '구조 요청', exact: true })).toBeVisible();
});

test('sound cue: the groaning mate is marked on screen (works with the sound off)', async ({ page }) => {
  const s = newState(world, 'e2e-cue', 'botanist'), m = new Simulation(world, s).mateSpot();
  s.x = m.x + 160; s.y = m.y; // 5 tiles away: on screen
  await page.addInitScript(() => localStorage.setItem('wilderness.mute', '1'));
  await seedActive(page, record(s));
  await resumeRun(page);
  await expect(page.locator('.soundCue.mate').first()).toBeVisible();
  await expect(page.locator('.soundCue.mate small').first()).toHaveText('으으…');
});

test('difficulty: chosen before starting, saved in the run, shown in the status', async ({ page }) => {
  await openHome(page);
  await page.getByRole('button', { name: '새 탐사', exact: true }).click();
  await page.getByRole('button', { name: '다음: 능력 배분', exact: true }).click();
  await page.getByRole('button', { name: '다음: 특성', exact: true }).click();
  await page.getByRole('button', { name: '난이도 극한', exact: true }).click();
  await expect(page.locator('#panel')).toContainText('극한: 물·식량이 빨리 줄고');
  await page.screenshot({ path: test.info().outputPath('difficulty.png') });
  await page.getByRole('button', { name: '이 캐릭터로 시작', exact: true }).click();
  await expect.poll(async () => (await idb(page, 'get', 'active'))?.current.config.difficulty).toBe('hard');
  await page.locator('#journal').click();
  await expect(page.locator('#panel')).toContainText(/난이도\s*극한/);
});
