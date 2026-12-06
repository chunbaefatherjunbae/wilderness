import { expect } from '@playwright/test';

/** Open home and wait until storage is connected (new-run button usable). */
export async function openHome(page) {
  await page.goto('./');
  await expect(page.locator('#offlineNote')).not.toHaveText(/연결 중/);
}
export async function startRun(page, seed = 'harvest') {
  await openHome(page);
  await page.locator('#seed').fill(seed);
  await page.getByRole('button', { name: '새 탐사', exact: true }).click();
  await chooseProfession(page);
  await expect(page.locator('#hud')).toBeVisible();
  await waitSaved(page);
}
/** On the profession screen: optionally pick one by label, then start with the default allocation. */
export async function chooseProfession(page, label) {
  if (label) await page.getByRole('button', { name: label, exact: true }).click();
  await page.getByRole('button', { name: '다음: 능력 배분', exact: true }).click();
  await page.getByRole('button', { name: '다음: 특성', exact: true }).click();
  await page.getByRole('button', { name: '이 캐릭터로 시작', exact: true }).click();
}
/** Items in the bag (starting gear is random per run, so tests compare against this). */
export const itemCount = async page => Number(await page.locator('#count').innerText());
export async function resumeRun(page) {
  await page.getByRole('button', { name: '이어서 탐사', exact: true }).click();
  await expect(page.locator('#hud')).toBeVisible();
}
export const waitSaved = page => expect(page.locator('#saveStatus')).toHaveText('저장됨');
/** Pause via the HUD button; pausing triggers a save. */
export async function pauseAndSave(page) {
  await page.locator('#pause').click();
  await expect(page.getByRole('heading', { name: '일시정지' })).toBeVisible();
  await waitSaved(page);
}
export const panelText = page => page.locator('#panel').innerText();

/** Direct access to the game's IndexedDB stores for seeding and assertions (separate connection, current DB version). */
export function idb(page, op, key, value, storeName = 'saves') {
  return page.evaluate(([op, key, value, storeName]) => new Promise((resolve, reject) => {
    const open = indexedDB.open('wilderness-p0');
    open.onsuccess = () => {
      const t = open.result.transaction(storeName, op === 'get' || op === 'keys' ? 'readonly' : 'readwrite'), store = t.objectStore(storeName);
      const r = op === 'get' ? store.get(key) : op === 'keys' ? store.getAllKeys() : op === 'clear' ? store.clear() : store.put(value, key);
      t.oncomplete = () => { open.result.close(); resolve(r.result ?? null); };
      t.onerror = () => reject(String(t.error));
    };
    open.onerror = () => reject(String(open.error));
  }), [op, key, value, storeName]);
}
/** Replace the whole store with one active record, then reload to home so the app reads it. */
export async function seedActive(page, record) {
  await openHome(page);
  await idb(page, 'clear');
  await idb(page, 'clear', null, null, 'ledger');
  await idb(page, 'put', 'active', record);
  await openHome(page);
}
export async function archives(page) {
  const keys = await idb(page, 'keys');
  return Promise.all(keys.filter(k => String(k).startsWith('archive:')).map(k => idb(page, 'get', k)));
}
/** Fail the test on any uncaught page error. */
export function trackErrors(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e) + (e.stack ? `\n${e.stack}` : '')));
  return () => expect(errors).toEqual([]);
}
