export const TILE = 32, CHUNK = 16, SIZE = 128, WORLD = SIZE * TILE, STEP = 1 / 30, VERSION = 1;
export function hash(seed, ...keys) {
    let h = 2166136261;
    for (const c of JSON.stringify([seed, ...keys])) {
        h ^= c.charCodeAt(0);
        h = Math.imul(h, 16777619);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x7feb352d);
    h ^= h >>> 15;
    h = Math.imul(h, 0x846ca68b);
    return (h ^ (h >>> 16)) >>> 0;
}
export function random(seed, ...keys) {
    return hash(seed, ...keys) / 4294967296;
}
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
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
export function newState(world) {
    return { version: VERSION, seed: world.seed, ...world.start, seconds: 8 * 3600, distance: 0, collected: {}, bag: {}, revision: 0, facing: 4 };
}
export const LABELS = { tree: '나무', bush: '수풀', stone: '돌', branch: '나뭇가지', fruit: '미확인 열매', camp: '버려진 야영지', water: '강물' };
export class Simulation {
    world;
    state;
    constructor(world, state) {
        this.world = world;
        this.state = state;
    }
    tick(dx, dy, dt = STEP) {
        if (![dx, dy, dt].every(Number.isFinite) || dt <= 0 || dt > .1)
            return;
        const len = Math.hypot(dx, dy);
        if (len > 1) {
            dx /= len;
            dy /= len;
        }
        const s = this.state;
        const speed = 82 * (this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) === 'mud' ? .62 : 1);
        if (len > .05) {
            const ox = s.x, oy = s.y;
            const x = s.x + dx * speed * dt, y = s.y + dy * speed * dt;
            if (!this.world.blocked(x, s.y, s.collected))
                s.x = x;
            if (!this.world.blocked(s.x, y, s.collected))
                s.y = y;
            s.distance += Math.hypot(s.x - ox, s.y - oy);
            s.facing = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
        }
        s.seconds += dt * 72;
    }
    targets() {
        const s = this.state;
        return this.world.nearby(s.x, s.y, 76).filter(e => !s.collected[e.id] && dist(s, e) < 52 && e.kind !== 'tree' && e.kind !== 'bush');
    }
    target() {
        return this.targets().sort((a, b) => dist(this.state, a) - dist(this.state, b) || a.id.localeCompare(b.id))[0];
    }
    targetById(id) {
        return this.targets().find(e => e.id === id);
    }
    interact(id, action) {
        const e = this.targetById(id);
        if (!e)
            return '대상이 범위를 벗어났다.';
        if (action === 'inspect')
            return { fruit: '종류를 알 수 없는 열매다.', branch: '지면에 떨어진 마른 가지다.', stone: '손에 들 수 있는 돌이다.', camp: '버려진 야영지다. 시설 기능은 아직 구현 전이다.', water: '흐르는 강물이다. 수질은 확인되지 않았다.' }[e.kind] || LABELS[e.kind];
        if (!['stone', 'branch', 'fruit'].includes(e.kind))
            return '이 대상은 조사만 가능하다.';
        this.state.collected[e.id] = true;
        this.state.bag[e.kind] = (this.state.bag[e.kind] || 0) + 1;
        return `${LABELS[e.kind]} 획득`;
    }
}
function record(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}
export function validState(v) {
    if (!record(v))
        return false;
    const s = v;
    return s.version === VERSION && typeof s.seed === 'string' && s.seed.length > 0 && s.seed.length <= 80 && [s.x, s.y, s.seconds, s.distance, s.revision, s.facing].every(Number.isFinite) && s.x >= 0 && s.x < WORLD && s.y >= 0 && s.y < WORLD && s.seconds >= 28800 && s.distance >= 0 && Number.isInteger(s.revision) && s.revision >= 0 && Number.isInteger(s.facing) && s.facing >= 0 && s.facing < 8 && record(s.collected) && Object.entries(s.collected).every(([id, x]) => x === true && (/^(starter:[0-2]|\d+:\d+:(branch|fruit|stone))$/).test(id)) && record(s.bag) && Object.entries(s.bag).every(([k, n]) => ['branch', 'fruit', 'stone'].includes(k) && Number.isInteger(n) && n >= 0);
}
