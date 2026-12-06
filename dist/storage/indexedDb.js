import { parseRecord, planWrite, validState } from './schema.js';
/** v2 adds 'ledger': final state of every ended run, keyed by runId (TDD T08 terminalLedger, permanent record). */
export async function openStore() {
    return new Promise((resolve, reject) => {
        const r = indexedDB.open('wilderness-p0', 2);
        r.onupgradeneeded = () => {
            for (const name of ['saves', 'ledger'])
                if (!r.result.objectStoreNames.contains(name))
                    r.result.createObjectStore(name);
        };
        r.onsuccess = () => {
            r.result.onversionchange = () => r.result.close();
            resolve(r.result);
        };
        r.onerror = () => reject(r.error);
        r.onblocked = () => reject(Error('다른 탭에서 저장소 사용 중'));
    });
}
/**
 * Rejects only on IndexedDB failure; bad data comes back as status 'unreadable' so a new run can still start.
 * A run that has a ledger entry is over: its final state wins over any older active checkpoint (no resume).
 */
export async function readSave(db) {
    return new Promise((resolve, reject) => {
        const t = db.transaction(['saves', 'ledger'], 'readonly'), r = t.objectStore('saves').get('active');
        let result = { status: 'empty' };
        r.onsuccess = () => {
            result = parseRecord(r.result);
            if (result.status !== 'ok' || result.current.lifecycle === 'ended')
                return;
            const ok = result, l = t.objectStore('ledger').get(ok.current.config.runId);
            l.onsuccess = () => {
                if (validState(l.result) && l.result.lifecycle === 'ended')
                    result = { status: 'ok', current: l.result };
            };
        };
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
    });
}
/** Every ended run in the permanent ledger (records screen). Entries that are not plain ended runs are skipped, not fatal. */
export async function readLedger(db) {
    return new Promise((resolve, reject) => {
        const r = db.transaction('ledger', 'readonly').objectStore('ledger').getAll();
        r.onsuccess = () => resolve(r.result.filter((s) => !!s && typeof s === 'object' && s.lifecycle === 'ended' && !!s.outcome && !!s.config));
        r.onerror = () => reject(r.error);
    });
}
/** The raw active record, for a backup file (checked on the way back in by importSave, never here). */
export async function readRaw(db) {
    return new Promise((resolve, reject) => {
        const r = db.transaction('saves', 'readonly').objectStore('saves').get('active');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
    });
}
/**
 * Replace the active save with a backup record after the same checks as loading. The record it replaces is kept under an
 * archive key in the same transaction, so an import never destroys data. Unreadable backups change nothing.
 */
export async function importSave(db, raw) {
    const parsed = parseRecord(raw);
    if (parsed.status !== 'ok')
        return parsed.status === 'empty' ? { status: 'unreadable', reason: '빈 백업 파일이야.' } : parsed;
    return new Promise((resolve, reject) => {
        const t = db.transaction('saves', 'readwrite'), store = t.objectStore('saves'), r = store.get('active');
        r.onsuccess = () => {
            if (r.result !== undefined)
                store.put(r.result, `archive:import:${Date.now()}`);
            store.put(raw, 'active');
        };
        t.oncomplete = () => resolve(parsed);
        t.onabort = () => reject(t.error || Error('가져오기 중단'));
        t.onerror = () => reject(t.error || Error('가져오기 오류'));
    });
}
/** One transaction: the active snapshot and, for an ended run, its ledger entry commit together or not at all. */
export async function writeSave(db, state, expected) {
    if (!validState(state))
        throw Error('유효하지 않은 저장 상태');
    return new Promise((resolve, reject) => {
        const t = db.transaction(['saves', 'ledger'], 'readwrite'), store = t.objectStore('saves'), r = store.get('active');
        let problem;
        let revision = 0;
        r.onsuccess = () => {
            const plan = planWrite(r.result, state, expected, `archive:${Date.now()}`);
            if (plan.conflict) {
                problem = Error('저장 충돌: 다른 탭에서 변경됨. 새로고침 필요');
                t.abort();
                return;
            }
            revision = plan.revision;
            for (const [key, value] of plan.puts)
                store.put(value, key);
            if (state.lifecycle === 'ended')
                t.objectStore('ledger').put({ ...structuredClone(state), revision }, state.config.runId);
        };
        t.oncomplete = () => resolve(revision);
        t.onabort = () => reject(problem || t.error || Error('저장 중단'));
        t.onerror = () => reject(t.error || Error('저장 오류'));
    });
}
