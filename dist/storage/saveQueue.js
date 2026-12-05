/** Serialize immutable snapshots. A failure stops later writes until a fresh session. */
export class SaveQueue {
    revision;
    commit;
    tail = Promise.resolve();
    error;
    failed = false;
    queued = 0;
    constructor(revision, commit) {
        this.revision = revision;
        this.commit = commit;
    }
    get busy() {
        return this.queued > 0;
    }
    /**
     * Explicit retry after a failure (terminal commit, TDD T08). Safe because a failed IndexedDB transaction
     * leaves the revision unchanged; if it did land after all, the revision check reports a conflict instead.
     */
    retry(state) {
        this.failed = false;
        this.error = undefined;
        return this.enqueue(state);
    }
    enqueue(state) {
        const snapshot = structuredClone(state);
        this.queued++;
        const next = this.tail.then(async () => {
            if (this.failed)
                throw this.error;
            try {
                const revision = await this.commit(snapshot, this.revision);
                this.revision = revision;
                snapshot.revision = revision;
                return snapshot;
            }
            catch (e) {
                this.failed = true;
                this.error = e;
                throw e;
            }
        });
        this.tail = next.catch(() => undefined);
        return next.finally(() => {
            this.queued--;
        });
    }
}
