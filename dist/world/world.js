import { hash, random } from '../core/rng.js';
/** Bump when terrain/entity generation output changes for the same seed. Saved runs from another version cannot resume. v3: two fruit species. v6: island (sea on every side), wider beaches with a few palms, rocky banks on higher river stretches. */
export const GENERATOR_VERSION = 6;
/** 1024 x 1024 tiles (P1 decision 2026-12-05): straight crossing ~8 game h at the 20-minute day. */
export const TILE = 32, CHUNK = 16, SIZE = 1024, WORLD = SIZE * TILE, CHUNKS = SIZE / CHUNK;
const TERRAINS = ['forest', 'clearing', 'water', 'ford', 'mud', 'rock', 'ridge', 'sea', 'sand'];
const T = Object.fromEntries(TERRAINS.map((t, i) => [t, i]));
const BLOCKING = new Set([T.rock, T.water, T.sea]);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const chunkKeyAt = (x, y) => `${Math.floor(x / (TILE * CHUNK))},${Math.floor(y / (TILE * CHUNK))}`;
export const isRemoved = (removed, e) => removed[chunkKeyAt(e.x, e.y)]?.[e.id] === true;
const center = (i) => ({ x: (i % SIZE + .5) * TILE, y: (Math.floor(i / SIZE) + .5) * TILE });
/** Value noise with a precomputed lattice: hashing only on lattice points keeps full-map generation fast on phones. */
function octave(seed, domain, scale) {
    const n = Math.ceil(SIZE / scale) + 2, lat = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++)
            lat[j * n + i] = random(seed, domain, scale, i, j);
    return (x, y) => {
        const fx = x / scale, fy = y / scale, a = Math.floor(fx), b = Math.floor(fy);
        let u = fx - a, v = fy - b;
        u = u * u * (3 - 2 * u);
        v = v * v * (3 - 2 * v);
        const k = b * n + a;
        return (lat[k] * (1 - u) + lat[k + 1] * u) * (1 - v) + (lat[k + n] * (1 - u) + lat[k + n + 1] * u) * v;
    };
}
const SEA = .3, RIDGE = .68, PEAK = .76, EDGE = 110;
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
/**
 * Open world generator v2 (P1 M1): finite map bounded by sea and mountain ranges (no invisible walls),
 * macro elevation/moisture, rivers traced downhill to the sea or a lake with guaranteed fords,
 * one main connected landmass for the start and points of interest. Same seed + version => same world.
 */
export class World {
    seed;
    cache = new Map();
    grid = new Uint8Array(SIZE * SIZE);
    /** Tiles reachable on foot from the start (main landmass). */
    reach = new Uint8Array(SIZE * SIZE);
    start;
    /** EXP: the expedition's own camp the character fled from (GDD G02), or undefined when no spot fits. */
    baseCamp;
    pois = [];
    rescueSites = [];
    /** Which edge (top, right, bottom, left) is sea or mountains. */
    sides;
    starters;
    constructor(seed) {
        this.seed = seed;
        const S = SIZE, grid = this.grid;
        // v6 setting (GDD 2026-12-06): a tropical island, sea on every side; mountains are interior ranges only.
        this.sides = ['sea', 'sea', 'sea', 'sea'];
        const e = new Float32Array(S * S);
        const o = [256, 128, 64, 32].map(s => octave(seed, 'elev', s)), detail = octave(seed, 'rock', 16);
        const range = octave(seed, 'range', 128), rangeMask = octave(seed, 'rangeMask', 256);
        const m1 = octave(seed, 'moist', 128), m2 = octave(seed, 'moist', 32), c1 = octave(seed, 'clear', 64), c2 = octave(seed, 'clear', 16);
        for (let y = 0; y < S; y++)
            for (let x = 0; x < S; x++) {
                let v = .5 * o[0](x, y) + .25 * o[1](x, y) + .15 * o[2](x, y) + .1 * o[3](x, y);
                // Interior mountain ranges: ridged noise, only where the large-scale mask allows (not everywhere).
                const ridge = 1 - Math.abs(2 * range(x, y) - 1), mask = Math.min(1, Math.max(0, (rangeMask(x, y) - .45) * 4));
                v += .34 * ridge ** 4 * mask;
                // Island shape: ground falls away with distance from the centre, so the coast is round and ragged, not the map frame.
                const rn = Math.hypot(x - S / 2, y - S / 2) / (S / 2);
                v -= 1.6 * Math.max(0, rn - .7) ** 1.5;
                const ds = [y, S - 1 - x, S - 1 - y, x];
                let hard = 0;
                for (let k = 0; k < 4; k++) {
                    const sea = this.sides[k] === 'sea';
                    if (ds[k] < 4)
                        hard ||= sea ? -1 : 2; // hard natural boundary: open sea or impassable range
                    else if (ds[k] < EDGE)
                        v += (sea ? -.55 : .5) * (1 - ds[k] / EDGE) ** 2;
                }
                e[y * S + x] = hard || v;
            }
        // Ocean = low ground connected to the map edge; other low ground becomes fresh lakes.
        const ocean = new Uint8Array(S * S), queue = [];
        for (let i = 0; i < S; i++)
            for (const k of [i, (S - 1) * S + i, i * S, i * S + S - 1])
                if (e[k] < SEA && !ocean[k]) {
                    ocean[k] = 1;
                    queue.push(k);
                }
        for (let q = 0; q < queue.length; q++) {
            const k = queue[q], x = k % S, y = (k - x) / S;
            for (const [dx, dy] of N8.slice(0, 4)) {
                const nx = x + dx, ny = y + dy, n = ny * S + nx;
                if (nx >= 0 && ny >= 0 && nx < S && ny < S && !ocean[n] && e[n] < SEA) {
                    ocean[n] = 1;
                    queue.push(n);
                }
            }
        }
        for (let y = 0; y < S; y++)
            for (let x = 0; x < S; x++) {
                const k = y * S + x, v = e[k];
                grid[k] = ocean[k] ? T.sea : v < SEA ? T.water : v >= 2 ? T.rock : v > PEAK ? (detail(x, y) > .42 ? T.rock : T.ridge) : v > RIDGE ? T.ridge
                    : v < .42 && .6 * m1(x, y) + .4 * m2(x, y) > .6 ? T.mud : .6 * c1(x, y) + .4 * c2(x, y) > .66 ? T.clearing : T.forest;
            }
        this.carveRivers(e, ocean);
        // Beaches: low land within 3 tiles of the ocean.
        for (let y = 3; y < S - 3; y++)
            for (let x = 3; x < S - 3; x++) {
                const k = y * S + x;
                if (e[k] >= SEA + .06 || grid[k] === T.sea || BLOCKING.has(grid[k]))
                    continue;
                outer: for (let dy = -3; dy <= 3; dy++)
                    for (let dx = -3; dx <= 3; dx++)
                        if (ocean[k + dy * S + dx]) {
                            grid[k] = T.sand;
                            break outer;
                        }
            }
        this.start = this.pickStart();
        this.starters = this.starterSpots();
        this.baseCamp = this.pickBaseCamp();
        if (this.baseCamp)
            this.pois.push({ id: 'basecamp', kind: 'basecamp', ...this.baseCamp });
        this.placePois();
        this.placeRescueSites();
    }
    /**
     * Rivers on the chunk grid. Priority-flood from the ocean gives every land cell a downstream neighbour that
     * reaches the sea, so rivers run from high ground to the coast and merge into networks; depressions on the way
     * become lakes. Fords every ~56 tiles keep land connected across rivers.
     */
    carveRivers(e, ocean) {
        const S = SIZE, M = CHUNKS, grid = this.grid, seed = this.seed;
        const me = (c) => e[(Math.floor(c / M) * CHUNK + CHUNK / 2) * S + (c % M) * CHUNK + CHUNK / 2];
        const isSea = (c) => ocean[(Math.floor(c / M) * CHUNK + CHUNK / 2) * S + (c % M) * CHUNK + CHUNK / 2] === 1;
        const filled = new Float32Array(M * M), down = new Int32Array(M * M).fill(-1), done = new Uint8Array(M * M);
        // Binary min-heap on filled height; ties broken by cell index for determinism.
        const heap = [];
        const less = (a, b) => filled[a] < filled[b] || (filled[a] === filled[b] && a < b);
        const push = (c) => {
            heap.push(c);
            for (let i = heap.length - 1; i > 0;) {
                const p = (i - 1) >> 1;
                if (!less(heap[i], heap[p]))
                    break;
                [heap[i], heap[p]] = [heap[p], heap[i]];
                i = p;
            }
        };
        const pop = () => {
            const top = heap[0], last = heap.pop();
            if (heap.length) {
                heap[0] = last;
                for (let i = 0;;) {
                    const l = 2 * i + 1, r = l + 1;
                    let m = i;
                    if (l < heap.length && less(heap[l], heap[m]))
                        m = l;
                    if (r < heap.length && less(heap[r], heap[m]))
                        m = r;
                    if (m === i)
                        break;
                    [heap[i], heap[m]] = [heap[m], heap[i]];
                    i = m;
                }
            }
            return top;
        };
        for (let c = 0; c < M * M; c++)
            if (isSea(c)) {
                filled[c] = me(c);
                done[c] = 1;
                push(c);
            }
        while (heap.length) {
            const c = pop(), cx = c % M, cy = Math.floor(c / M);
            for (const [dx, dy] of N8) {
                const nx = cx + dx, ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= M || ny >= M)
                    continue;
                const n = ny * M + nx;
                if (done[n])
                    continue;
                done[n] = 1;
                filled[n] = Math.max(me(n), filled[c]);
                down[n] = c;
                push(n);
            }
        }
        const cells = Array.from({ length: M * M }, (_, c) => c).sort((a, b) => hash(seed, 'src', a) - hash(seed, 'src', b));
        const sources = [], riverCell = new Uint8Array(M * M), lakes = [];
        const stamp = (px, py, r, paint) => {
            for (let y = Math.floor(py - r); y <= Math.ceil(py + r); y++)
                for (let x = Math.floor(px - r); x <= Math.ceil(px + r); x++) {
                    if (x < 1 || y < 1 || x >= S - 1 || y >= S - 1)
                        continue;
                    const d = Math.hypot(x - px, y - py);
                    if (d <= r)
                        paint(y * S + x, d);
                }
        };
        for (const c of cells) {
            if (sources.length >= 10)
                break;
            const v = me(c);
            if (v < .6 || isSea(c) || riverCell[c] || sources.some(s => Math.hypot(s % M - c % M, Math.floor(s / M) - Math.floor(c / M)) < 10))
                continue;
            const path = [c];
            for (let cur = c; down[cur] >= 0 && !isSea(cur) && path.length < 400;) {
                cur = down[cur];
                path.push(cur);
                if (riverCell[cur])
                    break; // joins an existing river
            }
            if (path.length < 8)
                continue;
            sources.push(c);
            for (const p of path) {
                if (!riverCell[p] && filled[p] - me(p) > .03)
                    lakes.push(p);
                riverCell[p] = 1;
            }
            const pts = path.map((p, i) => ({
                x: (p % M) * CHUNK + CHUNK / 2 + (i && i < path.length - 1 ? (random(seed, 'rjx', p) - .5) * 10 : 0),
                y: Math.floor(p / M) * CHUNK + CHUNK / 2 + (i && i < path.length - 1 ? (random(seed, 'rjy', p) - .5) * 10 : 0)
            }));
            const total = pts.length - 1;
            let walked = 0, nextFord = 20 + random(seed, 'ford0', c) * 30;
            for (let i = 0; i < total; i++) {
                const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y);
                for (let t = 0; t < len; t += 1) {
                    const px = a.x + (b.x - a.x) * t / len, py = a.y + (b.y - a.y) * t / len, w = 1.2 + 2.6 * Math.min(1, (i + t / len) / 40);
                    stamp(px, py, w + 2, (k, d) => {
                        if (ocean[k])
                            return;
                        // Banks: muddy in the lowlands, bare rock and gravel (open ground) on higher stretches.
                        if (d <= w) {
                            if (grid[k] !== T.ford)
                                grid[k] = T.water;
                        }
                        else if (grid[k] !== T.water && grid[k] !== T.ford)
                            grid[k] = e[k] > .55 ? T.ridge : T.mud;
                    });
                    if (++walked >= nextFord) {
                        nextFord += 48 + random(seed, 'ford', c, walked) * 16;
                        stamp(px, py, w + 1.5, k => { if (grid[k] === T.water && !ocean[k])
                            grid[k] = T.ford; });
                    }
                }
            }
        }
        // Depressions along rivers become lakes (a river flows through them).
        for (const c of lakes.filter((_, i) => i % 3 === 0).slice(0, 8)) {
            const px = (c % M) * CHUNK + CHUNK / 2, py = Math.floor(c / M) * CHUNK + CHUNK / 2, r = 6 + random(seed, 'lake', c) * 8, wob = octave(seed, 'lake' + c, 8);
            stamp(px, py, r + 2.5, (k, d) => {
                if (ocean[k] || grid[k] === T.ford)
                    return;
                const edge = r * (.8 + .4 * wob(k % S, Math.floor(k / S)));
                if (d <= edge)
                    grid[k] = T.water;
                else if (d <= edge + 2 && grid[k] !== T.water)
                    grid[k] = T.mud;
            });
        }
    }
    /** Random start on the main landmass (GDD G02 EXP: wake at an arbitrary point), far from the map edge. */
    pickStart() {
        let walkable = 0;
        for (let k = 0; k < this.grid.length; k++)
            if (!BLOCKING.has(this.grid[k]))
                walkable++;
        for (let attempt = 0; attempt < 60; attempt++) {
            const x = 140 + Math.floor(random(this.seed, 'startx', attempt) * (SIZE - 280)), y = 140 + Math.floor(random(this.seed, 'starty', attempt) * (SIZE - 280));
            const t = this.grid[y * SIZE + x];
            if (t !== T.forest && t !== T.clearing)
                continue;
            if (this.flood(y * SIZE + x) >= walkable * .4)
                return center(y * SIZE + x);
        }
        // Explicit failure instead of entering an unplayable world (TDD T05).
        throw Error('월드 생성 실패: 시작 가능한 큰 육지를 찾지 못함');
    }
    flood(from) {
        const S = SIZE, reach = this.reach, queue = [from];
        reach.fill(0);
        reach[from] = 1;
        for (let q = 0; q < queue.length; q++) {
            const k = queue[q], x = k % S;
            for (const n of [k + 1, k - 1, k + S, k - S]) {
                if (n < 0 || n >= S * S || reach[n] || (n === k + 1 && x === S - 1) || (n === k - 1 && x === 0) || BLOCKING.has(this.grid[n]))
                    continue;
                reach[n] = 1;
                queue.push(n);
            }
        }
        return queue.length;
    }
    /** Three nearby walkable spots for starting resources (technical-test placement, not balancing). */
    starterSpots() {
        const sx = Math.floor(this.start.x / TILE), sy = Math.floor(this.start.y / TILE);
        return [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
            .filter(([dx, dy]) => this.walkable(sx + dx, sy + dy)).slice(0, 3)
            .map(([dx, dy]) => ({ x: this.start.x + dx * TILE, y: this.start.y + dy * TILE }));
    }
    /**
     * [임시] The attacked expedition camp: 60-120 tiles from the start (about 1-2 game hours on foot), on reachable forest or
     * clearing away from water, like other points of interest. Fixed by the seed.
     */
    pickBaseCamp() {
        const sx = this.start.x / TILE, sy = this.start.y / TILE;
        for (let i = 0; i < 300; i++) {
            const a = random(this.seed, 'campAngle', i) * Math.PI * 2, r = 60 + random(this.seed, 'campDist', i) * 60;
            const x = Math.floor(sx + Math.cos(a) * r), y = Math.floor(sy + Math.sin(a) * r);
            if (x < 2 || y < 2 || x >= SIZE - 2 || y >= SIZE - 2)
                continue;
            const k = y * SIZE + x;
            if (!this.reach[k] || ![T.forest, T.clearing].includes(this.grid[k]))
                continue;
            if (N8.some(([dx, dy]) => [T.water, T.ford].includes(this.grid[k + dy * SIZE + dx])))
                continue;
            return center(k);
        }
        return undefined;
    }
    /** About one point of interest per 96x96-tile region, on the main landmass. P1 M1: inspectable landmarks only. */
    placePois() {
        const R = 96, n = Math.ceil(SIZE / R), seed = this.seed;
        for (let ry = 0; ry < n; ry++)
            for (let rx = 0; rx < n; rx++) {
                if (random(seed, 'poiRegion', rx, ry) >= .82)
                    continue;
                for (let i = 0; i < 40; i++) {
                    const x = rx * R + Math.floor(random(seed, 'poix', rx, ry, i) * R), y = ry * R + Math.floor(random(seed, 'poiy', rx, ry, i) * R);
                    if (x < 2 || y < 2 || x >= SIZE - 2 || y >= SIZE - 2)
                        continue;
                    const k = y * SIZE + x, t = this.grid[k], p = center(k);
                    if (!this.reach[k] || ![T.forest, T.clearing, T.ridge].includes(t) || dist(p, this.start) < 24 * TILE || (this.baseCamp && dist(p, this.baseCamp) < 24 * TILE))
                        continue;
                    if (N8.some(([dx, dy]) => [T.water, T.ford].includes(this.grid[k + dy * SIZE + dx])))
                        continue;
                    const kind = t === T.ridge ? 'viewpoint' : random(seed, 'poiKind', rx, ry) < .4 ? 'camp' : 'ruin';
                    this.pois.push({ id: `poi:${rx}:${ry}`, kind, ...p });
                    break;
                }
            }
    }
    /**
     * Rescue candidates: open ground (clearing or beach) on the main landmass with a clear 5x5 around it,
     * about one per 128x128 region. Too few candidates is an explicit generation failure (TDD T05).
     */
    placeRescueSites() {
        const R = 128, n = SIZE / R, seed = this.seed, third = SIZE / 3;
        for (let ry = 0; ry < n; ry++)
            for (let rx = 0; rx < n; rx++)
                for (let i = 0; i < 40; i++) {
                    const x = rx * R + Math.floor(random(seed, 'lzx', rx, ry, i) * R), y = ry * R + Math.floor(random(seed, 'lzy', rx, ry, i) * R);
                    if (x < 3 || y < 3 || x >= SIZE - 3 || y >= SIZE - 3)
                        continue;
                    const k = y * SIZE + x, t = this.grid[k];
                    if (!this.reach[k] || (t !== T.clearing && t !== T.sand))
                        continue;
                    let open = true;
                    for (let dy = -2; dy <= 2 && open; dy++)
                        for (let dx = -2; dx <= 2; dx++)
                            if (BLOCKING.has(this.grid[k + dy * SIZE + dx]) || this.grid[k + dy * SIZE + dx] === T.ford) {
                                open = false;
                                break;
                            }
                    if (!open)
                        continue;
                    const area = ['북서부', '북부', '북동부', '서부', '중앙부', '동부', '남서부', '남부', '남동부'][Math.floor(y / third) * 3 + Math.floor(x / third)];
                    this.rescueSites.push({ id: `rescue:${rx}:${ry}`, clue: `${area}의 ${t === T.sand ? '해안 모래사장' : '숲속 개활지'}`, ...center(k) });
                    break;
                }
        if (this.rescueSites.length < 8)
            throw Error('월드 생성 실패: 구조 지점 후보가 부족함');
    }
    /**
     * Base-character walking time in game ms from (x, y) to every rescue candidate (TDD T05 fairness: normal character,
     * no injury/load correction). Tile grid, 4-neighbour, mud slower; scattered trees/stones are ignored (they never
     * close a tile). 4-neighbour paths overestimate diagonals, so the real walk is never longer than this.
     */
    walkTimes(x, y, msPerTile) {
        const S = SIZE, from = Math.floor(y / TILE) * S + Math.floor(x / TILE), cost = new Int32Array(S * S).fill(-1);
        const want = new Map(this.rescueSites.map(r => [Math.floor(r.y / TILE) * S + Math.floor(r.x / TILE), r.id])), out = new Map();
        // Dial's algorithm: integer edge costs 5 (normal) / 8 (mud = 1/0.62 speed), ring of buckets.
        const buckets = Array.from({ length: 9 }, () => []);
        cost[from] = 0;
        buckets[0].push(from);
        for (let d = 0, pending = 1; pending > 0 && out.size < want.size; d++) {
            const b = buckets[d % 9];
            while (b.length) {
                const k = b.pop();
                pending--;
                if (cost[k] !== d)
                    continue;
                const id = want.get(k);
                if (id)
                    out.set(id, Math.round(d / 5 * msPerTile));
                const kx = k % S;
                for (const nb of [k + 1, k - 1, k + S, k - S]) {
                    if (nb < 0 || nb >= S * S || (nb === k + 1 && kx === S - 1) || (nb === k - 1 && kx === 0) || BLOCKING.has(this.grid[nb]))
                        continue;
                    const nd = d + (this.grid[nb] === T.mud ? 8 : 5);
                    if (cost[nb] !== -1 && cost[nb] <= nd)
                        continue;
                    cost[nb] = nd;
                    buckets[nd % 9].push(nb);
                    pending++;
                }
            }
        }
        return out;
    }
    terrain(x, y) {
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE)
            return 'rock';
        return TERRAINS[this.grid[y * SIZE + x]];
    }
    walkable(x, y) {
        return x >= 0 && y >= 0 && x < SIZE && y < SIZE && !BLOCKING.has(this.grid[y * SIZE + x]);
    }
    /** Reachable on foot from the start (main landmass). */
    reachable(x, y) {
        return x >= 0 && y >= 0 && x < SIZE && y < SIZE && this.reach[y * SIZE + x] === 1;
    }
    chunk(cx, cy) {
        if (cx < 0 || cy < 0 || cx >= CHUNKS || cy >= CHUNKS)
            return [];
        const key = `${cx},${cy}`;
        const hit = this.cache.get(key);
        if (hit)
            return hit;
        const list = [], inChunk = (p) => Math.floor(p.x / (TILE * CHUNK)) === cx && Math.floor(p.y / (TILE * CHUNK)) === cy;
        const pois = this.pois.filter(p => Math.abs(p.x - (cx + .5) * TILE * CHUNK) < TILE * CHUNK && Math.abs(p.y - (cy + .5) * TILE * CHUNK) < TILE * CHUNK);
        for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++)
            for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
                const type = this.terrain(x, y), r = random(this.seed, 'entity', x, y);
                const p = { x: (x + .5) * TILE, y: (y + .5) * TILE };
                let kind;
                if (type === 'forest')
                    kind = r < .05 ? 'tree' : r < .16 ? 'bush' : r < .21 ? 'branch' : r < .24 ? 'fruit' : r < .265 ? 'stone' : undefined;
                // v5: trees drawn 2x (scale baseline) so far fewer of them (27% -> 5%); more undergrowth; item odds unchanged.
                else if (type === 'clearing' || type === 'ridge' || type === 'mud')
                    kind = r < .035 ? 'stone' : r < .07 ? 'branch' : r < .095 ? 'fruit' : undefined;
                else if (type === 'sand')
                    kind = r < .02 ? 'stone' : r < .05 ? 'branch' : r < .07 ? 'palm' : undefined; // a few palms, not a resort beach
                if ((kind === 'tree' || kind === 'palm' || kind === 'stone') && (dist(p, this.start) < 95 || pois.some(o => dist(p, o) < 55)))
                    kind = undefined;
                // Starter resources and POIs own their tile: no generated entity underneath (fixes v1 overlap).
                if (dist(p, this.start) < 1 || this.starters.some(s => dist(p, s) < 1) || pois.some(o => dist(p, o) < 1))
                    kind = undefined;
                if (kind === 'fruit')
                    kind = random(this.seed, 'fruitSpecies', x, y) < .5 ? 'fruit_red' : 'fruit_yellow';
                if (kind)
                    list.push({ id: `${x}:${y}:${kind}`, kind, ...p, radius: kind === 'tree' || kind === 'palm' ? 9 : 0 /* a pick-up stone is ankle-high: it never blocks */, variant: hash(this.seed, 'visual', x, y) % 4 });
                else if (this.walkable(x, y) && r > .9 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => ['water', 'ford'].includes(this.terrain(x + dx, y + dy))))
                    list.push({ id: `${x}:${y}:water`, kind: 'water', ...p, radius: 0, variant: 0 });
            }
        this.starters.forEach((s, i) => { if (inChunk(s))
            list.push({ id: `starter:${i}`, kind: ['branch', random(this.seed, 'starterFruit') < .5 ? 'fruit_red' : 'fruit_yellow', 'stone'][i], ...s, radius: 0, variant: i }); });
        for (const o of pois)
            if (inChunk(o))
                list.push({ id: o.id, kind: o.kind, x: o.x, y: o.y, radius: 0, variant: hash(this.seed, 'visual', o.id) % 4 });
        this.cache.set(key, list);
        return list;
    }
    nearby(x, y, r) {
        const a = [], span = TILE * CHUNK;
        for (let cy = Math.floor((y - r) / span); cy <= Math.floor((y + r) / span); cy++)
            for (let cx = Math.floor((x - r) / span); cx <= Math.floor((x + r) / span); cx++)
                a.push(...this.chunk(cx, cy));
        return a;
    }
    prune(x, y) {
        const cx = Math.floor(x / (CHUNK * TILE)), cy = Math.floor(y / (CHUNK * TILE));
        for (const k of this.cache.keys()) {
            const [a, b] = k.split(',').map(Number);
            if (Math.abs(a - cx) > 3 || Math.abs(b - cy) > 3)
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
        return this.nearby(x, y, 24).some(e => e.radius > 0 && !isRemoved(removed, e) && Math.hypot(x - e.x, y - e.y) < e.radius + r);
    }
}
