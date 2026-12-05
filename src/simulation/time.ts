// Pure time decomposition. Formatting/wording stays in UI code.
import { STEPS_PER_SECOND, type State } from './simulation.js';
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
export type Duration = { days: number; hours: number; minutes: number };
export function duration(ms: number): Duration {
  return { days: Math.floor(ms / DAY), hours: Math.floor(ms % DAY / HOUR), minutes: Math.floor(ms % HOUR / MINUTE) };
}
/** World calendar: day 1 is the day the run starts on, so it rolls over at midnight, not after 24 h of survival. */
export function worldClock(s: State) {
  return clockAt(s, s.elapsedMs);
}
/** World clock at any game time of this run (e.g. an announced deadline). */
export function clockAt(s: State, elapsedMs: number) {
  const total = s.config.startMinuteOfDay * MINUTE + elapsedMs;
  return { day: Math.floor(total / DAY) + 1, hour: Math.floor(total % DAY / HOUR), minute: Math.floor(total % HOUR / MINUTE), hourOfDay: total % DAY / HOUR };
}
export const survivalTime = (s: State) => duration(s.elapsedMs);
/** Active real play time in ms (game running; menus and pause excluded). For the end-of-run report. */
export const playTimeMs = (s: State) => Math.round(s.activeTicks * 1000 / STEPS_PER_SECOND);
