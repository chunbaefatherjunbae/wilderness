import { hash, random } from '../core/rng.js';
/** Bump when terrain/entity generation output changes for the same seed. Saved runs from another version cannot resume. */
export const GENERATOR_VERSION = 1;
export const TILE = 32, CHUNK = 16, SIZE = 128, WORLD = SIZE * TILE;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function noise(seed, x, y, scale) {
    const a = Math.floor(x / scale), b = Math.floor(y / scale);
    let u = x / scale - a, v = y / scale - b;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const r = (i, j) => random(seed, 'macro', scale, i, j);
    return (r(a, b) * (1 - u) + r(a + 1, b) * u) * (1 - v) + (r(a, b + 1) * (1 - u) + r(a + 1, b + 1) * u) * v;
}
export class World {
    seed;
    cache = new Map();
    terrainCache = new Map();
    phase;
    bridgeRows;
    camp;
    start;
    sites;
    constructor(seed) {
        this.seed = seed;
        this.phase = random(seed, 'river') * 6.28;
        this.bridgeRows = [24, 64, 104].map((y, i) => y + Math.floor(random(seed, 'ford', i) * 9) - 4);
        let p;
        for (let i = 0; i < 500; i++) {
            const x = 8 + Math.floor(random(seed, 'spawnx', i) * (SIZE - 16)), y = 8 + Math.floor(random(seed, 'spawny', i) * (SIZE - 16));
            if (this.terrain(x, y) === 'clearing' && this.terrain(x + 1, y) !== 'water') {
                p = { x: (x + .5) * TILE, y: (y + .5) * TILE };
                break;
            }
        }
        if (!p) {
            outer: for (let y = 8; y < SIZE - 8; y++)
                for (let x = 8; x < SIZE - 8; x++)
                    if (this.terrain(x, y) === 'clearing') {
                        p = { x: (x + .5) * TILE, y: (y + .5) * TILE };
                        break outer;
                    }
        }
        if (!p)
            throw Error('유효 시작 지점 없음');
        this.start = p;
        const candidates = this.reachableSites();
        if (candidates.length < 2)
            throw Error('연결된 개활지 부족');
        this.sites = candidates.slice(0, 4);
        this.camp = candidates[candidates.length - 1];
    }
    river(y) {
        return 64 + Math.sin(y * .071 + this.phase) * 15 + Math.sin(y * .16 + this.phase) * 4;
    }
    terrain(x, y) {
        if (x < 1 || y < 1 || x >= SIZE - 1 || y >= SIZE - 1)
            return 'rock';
        const key = y * SIZE + x;
        const hit = this.terrainCache.get(key);
        if (hit)
            return hit;
        const t = this.computeTerrain(x, y);
        this.terrainCache.set(key, t);
        return t;
    }
    computeTerrain(x, y) {
        if (x < 1 || y < 1 || x >= SIZE - 1 || y >= SIZE - 1)
            return 'rock';
        const d = Math.abs(x - this.river(y));
        if (d < 2.7)
            return this.bridgeRows.some(r => Math.abs(y - r) <= 1) ? 'ford' : 'water';
        if (d < 4.6)
            return 'mud';
        const a = noise(this.seed, x, y, 18), b = noise(this.seed, x, y, 7);
        if (a > .76 && b > .48)
            return 'ridge';
        if (a > .67 || b > .83)
            return 'clearing';
        if (a < .23 && b < .35)
            return 'mud';
        return 'forest';
    }
    walkable(x, y) {
        return !['rock', 'water'].includes(this.terrain(x, y));
    }
    reachableSites() {
        const sx = Math.floor(this.start.x / TILE), sy = Math.floor(this.start.y / TILE);
        const visited = new Uint8Array(SIZE * SIZE), queue = [sy * SIZE + sx], sites = [];
        visited[queue[0]] = 1;
        for (let q = 0; q < queue.length; q++) {
            const n = queue[q], x = n % SIZE, y = Math.floor(n / SIZE);
            if (this.terrain(x, y) === 'clearing' && Math.hypot(x - sx, y - sy) > 12 && random(this.seed, 'site', x, y) < .025)
                sites.push({ x: (x + .5) * TILE, y: (y + .5) * TILE });
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = x + dx, ny = y + dy, i = ny * SIZE + nx;
                if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && !visited[i] && this.walkable(nx, ny)) {
                    visited[i] = 1;
                    queue.push(i);
                }
            }
        }
        return sites.sort((a, b) => hash(this.seed, 'siteOrder', a.x, a.y) - hash(this.seed, 'siteOrder', b.x, b.y));
    }
    chunk(cx, cy) {
        if (cx < 0 || cy < 0 || cx >= SIZE / CHUNK || cy >= SIZE / CHUNK)
            return [];
        const key = `${cx},${cy}`;
        const hit = this.cache.get(key);
        if (hit)
            return hit;
        const list = [];
        for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++)
            for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
                const type = this.terrain(x, y), r = random(this.seed, 'entity', x, y);
                const p = { x: (x + .5) * TILE, y: (y + .5) * TILE };
                let kind;
                if (type === 'forest')
                    kind = r < .27 ? 'tree' : r < .34 ? 'bush' : r < .39 ? 'branch' : r < .42 ? 'fruit' : r < .445 ? 'stone' : undefined;
                else if (type === 'clearing' || type === 'ridge' || type === 'mud')
                    kind = r < .035 ? 'stone' : r < .07 ? 'branch' : r < .095 ? 'fruit' : undefined;
                if (dist(p, this.start) < 95 && (kind === 'tree' || kind === 'stone'))
                    kind = undefined;
                if ((dist(p, this.camp) < 55 || this.sites.some(site => dist(p, site) < 32)) && (kind === 'tree' || kind === 'stone'))
                    kind = undefined;
                if (dist(p, this.start) < 1)
                    kind = undefined;
                if (kind)
                    list.push({ id: `${x}:${y}:${kind}`, kind, ...p, radius: kind === 'tree' ? 9 : kind === 'stone' ? 8 : 0, variant: hash(this.seed, 'visual', x, y) % 4 });
                if (type === 'mud' && Math.abs(x - this.river(y)) < 3.8 && r < .13)
                    list.push({ id: `${x}:${y}:water`, kind: 'water', ...p, radius: 0, variant: 0 });
            }
        // Deterministic nearby resources for the technical test, not final balancing.
        const offsets = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].filter(([dx, dy]) => this.walkable(Math.floor(this.start.x / TILE) + dx, Math.floor(this.start.y / TILE) + dy));
        for (const [i, k] of ['branch', 'fruit', 'stone'].entries()) {
            const [dx, dy] = offsets[i] ?? [0, 0];
            const p = { x: this.start.x + dx * TILE, y: this.start.y + dy * TILE };
            if (Math.floor(p.x / (TILE * CHUNK)) === cx && Math.floor(p.y / (TILE * CHUNK)) === cy)
                list.push({ id: `starter:${i}`, kind: k, ...p, radius: 0, variant: i });
        }
        if (Math.floor(this.camp.x / (TILE * CHUNK)) === cx && Math.floor(this.camp.y / (TILE * CHUNK)) === cy)
            list.push({ id: 'camp', kind: 'camp', ...this.camp, radius: 0, variant: 0 });
        this.cache.set(key, list);
        return list;
    }
    nearby(x, y, r) {
        const a = [];
        for (let cy = Math.floor((y - r) / (TILE * CHUNK)); cy <= Math.floor((y + r) / (TILE * CHUNK)); cy++)
            for (let cx = Math.floor((x - r) / (TILE * CHUNK)); cx <= Math.floor((x + r) / (TILE * CHUNK)); cx++)
                a.push(...this.chunk(cx, cy));
        return a;
    }
    prune(x, y) {
        const cx = Math.floor(x / (CHUNK * TILE)), cy = Math.floor(y / (CHUNK * TILE));
        for (const k of this.cache.keys()) {
            const [a, b] = k.split(',').map(Number);
            if (Math.abs(a - cx) > 2 || Math.abs(b - cy) > 2)
                this.cache.delete(k);
        }
    }
    blocked(x, y, removed) {
        if (!Number.isFinite(x) || !Number.isFinite(y))
            return true;
        const r = 6;
        for (const dx of [-r, r])
            for (const dy of [-r, r])
                if (!this.walkable(Math.floor((x + dx) / TILE), Math.floor((y + dy) / TILE)))
                    return true;
        return this.nearby(x, y, 24).some(e => e.radius > 0 && !removed[e.id] && Math.hypot(x - e.x, y - e.y) < e.radius + r);
    }
}
