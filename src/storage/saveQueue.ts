import type { State } from '../simulation/simulation.js';

export type Commit = (state: State, expected: number | null) => Promise<number>;

/** Serialize immutable snapshots. A failure stops later writes until a fresh session. */
export class SaveQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private error: unknown;
  private failed = false;
  private queued = 0;
  constructor(private revision: number | null, private readonly commit: Commit) {
  }
  get busy() {
    return this.queued > 0;
  }
  enqueue(state: State): Promise<State> {
    const snapshot = structuredClone(state);
    this.queued++;
    const next = this.tail.then(async () => {
      if (this.failed) throw this.error;
      try {
        const revision = await this.commit(snapshot, this.revision);
        this.revision = revision;
        snapshot.revision = revision;
        return snapshot;
      } catch (e) {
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
