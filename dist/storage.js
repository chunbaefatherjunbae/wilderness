import { validState } from './core.js';
export async function openStore() {
    return new Promise((resolve, reject) => {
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
export async function readSave(db) {
    return new Promise((resolve, reject) => {
        const t = db.transaction('saves', 'readonly'), r = t.objectStore('saves').get('active');
        r.onsuccess = () => {
            const raw = r.result;
            if (raw === undefined) {
                resolve(undefined);
                return;
            }
            if (validState(raw?.current)) {
                resolve({ current: raw.current, previous: validState(raw.previous) ? raw.previous : undefined });
                return;
            }
            if (validState(raw?.previous)) {
                resolve({ current: raw.previous });
                return;
            }
            reject(Error('정상 저장 데이터를 찾지 못함'));
        };
        r.onerror = () => reject(r.error);
    });
}
export async function writeSave(db, state, expected) {
    if (!validState(state))
        throw Error('유효하지 않은 저장 상태');
    return new Promise((resolve, reject) => {
        const t = db.transaction('saves', 'readwrite'), store = t.objectStore('saves'), r = store.get('active');
        let problem;
        let revision = 0;
        const copy = structuredClone(state);
        r.onsuccess = () => {
            const raw = r.result;
            const prior = validState(raw?.current) ? raw.current : validState(raw?.previous) ? raw.previous : undefined;
            if (expected !== (prior?.revision ?? null)) {
                problem = Error('저장 충돌: 다른 탭에서 변경됨. 새로고침 필요');
                t.abort();
                return;
            }
            revision = (prior?.revision ?? 0) + 1;
            copy.revision = revision;
            store.put({ current: copy, previous: prior }, 'active');
        };
        t.oncomplete = () => resolve(revision);
        t.onabort = () => reject(problem || t.error || Error('저장 중단'));
        t.onerror = () => reject(t.error || Error('저장 오류'));
    });
}
