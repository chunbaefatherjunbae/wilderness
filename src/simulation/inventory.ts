// Carrying rules (GDD G06), pure. Mass and volume come from item data; limits are [임시] content values.
import { CARRY, ITEMS, type ItemId } from '../content/content.js';
export type Bag = Partial<Record<ItemId, number>>;
/** Carry limits; the character's strength scales the mass limits (Simulation.limits). */
export type Limits = typeof CARRY;
export function load(bag: Bag) {
  let massG = 0, volumeMl = 0;
  for (const [k, n] of Object.entries(bag)) {
    massG += ITEMS[k as ItemId].massG * (n ?? 0);
    volumeMl += ITEMS[k as ItemId].volumeMl * (n ?? 0);
  }
  return { massG, volumeMl };
}
export const overloaded = (bag: Bag, lim: Limits = CARRY) => load(bag).massG > lim.comfortG;
/** Why `n` more of `item` cannot be carried, or '' when it fits. */
export function noRoom(bag: Bag, item: ItemId, n = 1, lim: Limits = CARRY): string {
  const l = load(bag), d = ITEMS[item];
  if (l.volumeMl + d.volumeMl * n > lim.volumeMl) return '더 넣을 공간이 없다.';
  if (l.massG + d.massG * n > lim.maxG) return '너무 무거워 더 들 수 없다.';
  return '';
}
/** How many of `item` still fit (for picking up part of a pile). */
export function room(bag: Bag, item: ItemId, lim: Limits = CARRY): number {
  const l = load(bag), d = ITEMS[item];
  return Math.max(0, Math.min(Math.floor((lim.volumeMl - l.volumeMl) / d.volumeMl), Math.floor((lim.maxG - l.massG) / d.massG)));
}
export function add(bag: Bag, item: ItemId, n: number) {
  bag[item] = (bag[item] ?? 0) + n;
}
export function take(bag: Bag, item: ItemId, n: number) {
  const left = (bag[item] ?? 0) - n;
  if (left < 0) throw Error(`가방에 ${item} 부족`); // callers check first: never create items from nothing
  if (left) bag[item] = left; else delete bag[item];
}
/** Items consumed for tag inputs: deterministic (items in id order), or null when short. */
export function pickInputs(bag: Bag, inputs: readonly { tag: string; n: number }[]): [ItemId, number][] | null {
  const left = { ...bag }, out: [ItemId, number][] = [];
  for (const { tag, n } of inputs) {
    let need = n;
    for (const id of (Object.keys(left) as ItemId[]).sort()) {
      if (!need || !ITEMS[id].tags.includes(tag)) continue;
      const use = Math.min(need, left[id] ?? 0);
      if (!use) continue;
      left[id] = (left[id] ?? 0) - use;
      need -= use;
      out.push([id, use]);
    }
    if (need) return null;
  }
  return out;
}
export const hasTool = (bag: Bag, tag: string) => (Object.keys(bag) as ItemId[]).some(id => (bag[id] ?? 0) > 0 && ITEMS[id].tags.includes(tag));
