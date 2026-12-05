// Explored-area map (GDD G08: the map is drawn by exploring). One bit per cell of CELL x CELL tiles, kept in the
// save as a fixed-length base64 string (2 KB of bits -> 2732 chars), so it is small, JSON-safe and easy to validate.
import { SIZE, TILE } from '../world/world.js';

/** [임시] One map cell = 8 x 8 tiles; walking reveals the 3 x 3 cells around you (about one screen). */
export const CELL = 8, CELLS = SIZE / CELL, WALK_REVEAL = 1, VIEWPOINT_REVEAL = 5;
const BYTES = CELLS * CELLS / 8;
export const MAP_LENGTH = Math.ceil(BYTES / 3) * 4;

const decode = (m: string) => Uint8Array.from(atob(m), c => c.charCodeAt(0));
const encode = (b: Uint8Array) => btoa(String.fromCharCode(...b));
export const emptyMap = () => encode(new Uint8Array(BYTES));
export const cellOf = (x: number, y: number) => ({ cx: Math.floor(x / TILE / CELL), cy: Math.floor(y / TILE / CELL) });
export function explored(map: string, cx: number, cy: number) {
  if (cx < 0 || cy < 0 || cx >= CELLS || cy >= CELLS) return false;
  const i = cy * CELLS + cx;
  return (decode(map)[i >> 3] & (1 << (i & 7))) !== 0;
}
/** All explored cells, decoded once (for drawing). */
export function exploredCells(map: string): boolean[] {
  const b = decode(map);
  return Array.from({ length: CELLS * CELLS }, (_, i) => (b[i >> 3] & (1 << (i & 7))) !== 0);
}
/** Mark the square of radius `r` cells around (cx, cy); returns the same string when nothing new was revealed. */
export function reveal(map: string, cx: number, cy: number, r: number) {
  const b = decode(map);
  let changed = false;
  for (let y = Math.max(0, cy - r); y <= Math.min(CELLS - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(CELLS - 1, cx + r); x++) {
    const i = y * CELLS + x, bit = 1 << (i & 7);
    if (!(b[i >> 3] & bit)) {
      b[i >> 3] |= bit;
      changed = true;
    }
  }
  return changed ? encode(b) : map;
}
export function validMap(m: unknown) {
  if (typeof m !== 'string' || m.length !== MAP_LENGTH || !/^[A-Za-z0-9+/]*={0,2}$/.test(m)) return false;
  try {
    return decode(m).length === BYTES;
  } catch {
    return false;
  }
}
