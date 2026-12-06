import type { Terrain, World } from '../world/world.js';

/**
 * Ground transitions (owner Part 1 pack): a cell of `base` terrain gets the fringe of an `over` neighbour drawn on it
 * (forest leaves over water, ford and clearing; mud over forest; beach sand over the sea). Visual only; first rule wins.
 */
export const EDGE_RULES = [
  { base: 'water', over: 'forest', set: 'water_shore' }, { base: 'ford', over: 'forest', set: 'water_shore' },
  { base: 'clearing', over: 'forest', set: 'forest_edge' }, { base: 'forest', over: 'mud', set: 'mud_edge' },
  { base: 'sea', over: 'sand', set: 'coastline_sand' }
] as const satisfies readonly { base: Terrain; over: Terrain; set: string }[];
/** Bits 0-3: N, E, S, W neighbour is `over`; bits 4-7: NE, SE, SW, NW diagonal is, when neither side next to it is. */
export const EDGE_PIECES = ['edge_N', 'edge_E', 'edge_S', 'edge_W', 'corner_out_NE', 'corner_out_SE', 'corner_out_SW', 'corner_out_NW'] as const;
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const DIAGONALS = [[1, -1], [1, 1], [-1, 1], [-1, -1]] as const;
/** A mask is used only if each diagonal bit has both neighbouring side bits clear. */
export const validEdgeMask = (m: number) => m > 0 && m < 256 && [0, 1, 2, 3].every(i => !(m & (16 << i)) || !(m & (1 << i) || m & (1 << ((i + 1) % 4))));

/** The world can read the adjacent tile even before its chunk loads. `rule`: index into EDGE_RULES. */
export function groundEdge(world: Pick<World, 'terrain'>, x: number, y: number): { rule: number; mask: number } | undefined {
  const terrain = world.terrain(x, y);
  for (let rule = 0; rule < EDGE_RULES.length; rule++) {
    const { base, over } = EDGE_RULES[rule];
    if (base !== terrain) continue;
    let mask = SIDES.reduce((m, [dx, dy], i) => m | (world.terrain(x + dx, y + dy) === over ? 1 << i : 0), 0);
    DIAGONALS.forEach(([dx, dy], i) => { if (!(mask & (1 << i)) && !(mask & (1 << ((i + 1) % 4))) && world.terrain(x + dx, y + dy) === over) mask |= 16 << i; });
    if (mask) return { rule, mask };
  }
}
