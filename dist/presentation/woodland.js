export const EDGE_TERRAINS = ['water', 'ford', 'mud', 'clearing'];
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** Visual selection only. The world can read the adjacent tile even before its chunk loads. */
export function forestEdge(world, x, y) {
    const neighbors = SIDES.map(([dx, dy]) => world.terrain(x + dx, y + dy));
    for (const terrain of EDGE_TERRAINS) {
        const mask = neighbors.reduce((mask, neighbor, side) => mask | (neighbor === terrain ? 1 << side : 0), 0);
        if (mask)
            return { terrain, mask };
    }
}
