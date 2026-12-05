// Carrying rules (GDD G06), pure. Mass and volume come from item data; limits are [임시] content values.
import { CARRY, ITEMS } from '../content/content.js';
export function load(bag) {
    let massG = 0, volumeMl = 0;
    for (const [k, n] of Object.entries(bag)) {
        massG += ITEMS[k].massG * (n ?? 0);
        volumeMl += ITEMS[k].volumeMl * (n ?? 0);
    }
    return { massG, volumeMl };
}
export const overloaded = (bag, lim = CARRY) => load(bag).massG > lim.comfortG;
/** Why `n` more of `item` cannot be carried, or '' when it fits. */
export function noRoom(bag, item, n = 1, lim = CARRY) {
    const l = load(bag), d = ITEMS[item];
    if (l.volumeMl + d.volumeMl * n > lim.volumeMl)
        return '더 넣을 공간이 없다.';
    if (l.massG + d.massG * n > lim.maxG)
        return '너무 무거워 더 들 수 없다.';
    return '';
}
/** How many of `item` still fit (for picking up part of a pile). */
export function room(bag, item, lim = CARRY) {
    const l = load(bag), d = ITEMS[item];
    return Math.max(0, Math.min(Math.floor((lim.volumeMl - l.volumeMl) / d.volumeMl), Math.floor((lim.maxG - l.massG) / d.massG)));
}
export function add(bag, item, n) {
    bag[item] = (bag[item] ?? 0) + n;
}
export function take(bag, item, n) {
    const left = (bag[item] ?? 0) - n;
    if (left < 0)
        throw Error(`가방에 ${item} 부족`); // callers check first: never create items from nothing
    if (left)
        bag[item] = left;
    else
        delete bag[item];
}
/** Items consumed for tag inputs: deterministic (items in id order), or null when short. */
export function pickInputs(bag, inputs) {
    const left = { ...bag }, out = [];
    for (const { tag, n } of inputs) {
        let need = n;
        for (const id of Object.keys(left).sort()) {
            if (!need || !ITEMS[id].tags.includes(tag))
                continue;
            const use = Math.min(need, left[id] ?? 0);
            if (!use)
                continue;
            left[id] = (left[id] ?? 0) - use;
            need -= use;
            out.push([id, use]);
        }
        if (need)
            return null;
    }
    return out;
}
export const hasTool = (bag, tag) => Object.keys(bag).some(id => (bag[id] ?? 0) > 0 && ITEMS[id].tags.includes(tag));
