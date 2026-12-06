// Game-time event queue (TDD T03): ordered by (at, seq); seq is a saved counter, so order never depends on frames.
/** 'poison' / 'waterborne' / 'fever': delayed illness onset (GDD G05), queued when the meal or drink completes (fever: a mosquito night). */
export type GameEvent = { at: number; seq: number; type: 'actionDone' | 'rescueOpen' | 'rescueClose' | 'poison' | 'waterborne' | 'fever' };
export function schedule(queue: GameEvent[], event: GameEvent) {
  let i = queue.length;
  while (i > 0 && (queue[i - 1].at > event.at || (queue[i - 1].at === event.at && queue[i - 1].seq > event.seq))) i--;
  queue.splice(i, 0, event);
}
/** Removes and returns every event due at or before `now`, in order. */
export function takeDue(queue: GameEvent[], now: number) {
  let n = 0;
  while (n < queue.length && queue[n].at <= now) n++;
  return queue.splice(0, n);
}
