import type { State } from '../simulation/simulation.js';
import { parseRecord, planWrite, validState, type Loaded } from './schema.js';
export async function openStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('wilderness-p0', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('saves');
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close();
      resolve(r.result);
    };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(Error('다른 탭에서 저장소 사용 중'));
  });
}
/** Rejects only on IndexedDB failure; bad data comes back as status 'unreadable' so a new run can still start. */
export async function readSave(db: IDBDatabase): Promise<Loaded> {
  return new Promise((resolve, reject) => {
    const t = db.transaction('saves', 'readonly'), r = t.objectStore('saves').get('active');
    r.onsuccess = () => resolve(parseRecord(r.result));
    r.onerror = () => reject(r.error);
  });
}
export async function writeSave(db: IDBDatabase, state: State, expected: number | null): Promise<number> {
  if (!validState(state)) throw Error('유효하지 않은 저장 상태');
  return new Promise((resolve, reject) => {
    const t = db.transaction('saves', 'readwrite'), store = t.objectStore('saves'), r = store.get('active');
    let problem: Error | undefined;
    let revision = 0;
    r.onsuccess = () => {
      const plan = planWrite(r.result, state, expected, `archive:${Date.now()}`);
      if (plan.conflict) {
        problem = Error('저장 충돌: 다른 탭에서 변경됨. 새로고침 필요');
        t.abort();
        return
      }
      revision = plan.revision;
      for (const [key, value] of plan.puts) store.put(value, key);
    };
    t.oncomplete = () => resolve(revision);
    t.onabort = () => reject(problem || t.error || Error('저장 중단'));
    t.onerror = () => reject(t.error || Error('저장 오류'));
  });
}
