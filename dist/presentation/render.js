import { TILE, SIZE } from '../world/world.js';
import { random } from '../core/rng.js';
import { worldClock } from '../simulation/time.js';
import { cameraOrigin, targetZoom, viewFor } from './camera.js';
const tileColors = { forest: ['#364b32', '#40573a', '#30452f', '#536043'], clearing: ['#66704a', '#747d53', '#555f40', '#8a8257'], water: ['#426e70', '#527e7c', '#365e62', '#608d85'], ford: ['#6c8575', '#81927a', '#566f64', '#a5a58b'], mud: ['#62634a', '#74735a', '#51543c', '#848064'], rock: ['#6a7064', '#7a8072', '#555e54', '#92968a'], ridge: ['#727b5c', '#87906d', '#646d50', '#a1a186'] };
function bitmap(w, h, paint) {
    const a = document.createElement('canvas');
    a.width = w;
    a.height = h;
    paint(a.getContext('2d'));
    return a;
}
function px(c, color, x, y, w, h) {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
const tiles = new Map(), sprites = new Map();
function tile(t, v) {
    const k = t + v;
    if (tiles.has(k))
        return tiles.get(k);
    const a = bitmap(32, 32, c => {
        const p = tileColors[t];
        px(c, p[0], 0, 0, 32, 32);
        for (let i = 0; i < 36; i++) {
            const x = Math.floor(random(k, i, 'x') * 32), y = Math.floor(random(k, i, 'y') * 32);
            px(c, p[1 + i % 3], x, y, t === 'water' ? 4 + i % 5 : 1 + i % 4, 1 + i % 2);
        }
        if (t === 'forest' || t === 'clearing') {
            for (let i = 0; i < 5; i++) {
                const x = Math.floor(random(k, 'grass', i) * 30), y = Math.floor(random(k, 'gy', i) * 29);
                px(c, p[2], x, y, 1, 3);
                px(c, p[1], x + 1, y - 1, 1, 2);
            }
        }
    });
    tiles.set(k, a);
    return a;
}
function treeSprite(v) {
    return bitmap(72, 72, c => {
        const k = 'tree' + v;
        px(c, '#1c2c21', 28, 46, 19, 13);
        px(c, '#66573d', 33, 33, 7, 28);
        px(c, '#8b7755', 34, 40, 2, 16);
        for (let i = 0; i < 44; i++) {
            const x = 36 + (random(k, i, 'x') - .5) * 52, y = 29 + (random(k, i, 'y') - .5) * 40;
            const r = 6 + Math.floor(random(k, i, 'r') * 10);
            px(c, ['#203a28', '#2a4830', '#355735', '#46663d', '#56784a'][i % 5], x - r / 2, y - r / 2, r + 5, r);
            px(c, ['#314e32', '#42653e', '#58794a'][i % 3], x - r / 2 + 2, y - r / 2 - 2, r, 4);
        }
        for (let i = 0; i < 42; i++)
            px(c, ['#557245', '#698657', '#3e5d38'][i % 3], 14 + random(k, 'leafx', i) * 43, 12 + random(k, 'leafy', i) * 34, 2, 2);
    });
}
function sprite(e) {
    const k = e.kind + e.variant;
    if (sprites.has(k))
        return sprites.get(k);
    let a;
    if (e.kind === 'tree')
        a = treeSprite(e.variant);
    else
        a = bitmap(48, 40, c => {
            const p = (col, x, y, w, h) => px(c, col, x, y, w, h);
            switch (e.kind) {
                case 'bush':
                    for (let i = 0; i < 20; i++) {
                        const x = 7 + random(k, i, 'x') * 30, y = 13 + random(k, i, 'y') * 17;
                        p(['#223d2b', '#385838', '#64804a'][i % 3], x, y, 7, 5);
                    }
                    break;
                case 'stone':
                    p('#2d392e', 15, 25, 21, 7);
                    p('#687367', 15, 19, 21, 10);
                    p('#919989', 19, 16, 12, 7);
                    p('#b4b8a3', 20, 16, 7, 2);
                    break;
                case 'branch':
                    p('#292e20', 11, 28, 24, 3);
                    for (let i = 0; i < 19; i++)
                        p(i % 3 ? '#ab8a57' : '#6e563a', 13 + i, 26 - Math.floor(i / 3), 4, 3);
                    p('#b99a68', 22, 19, 3, 6);
                    break;
                case 'fruit':
                    for (let i = 0; i < 8; i++) {
                        const x = 12 + i * 3, y = 24 - (i % 3) * 3;
                        p('#3b6039', x, y - 4, 5, 5);
                        p('#bb7756', x, y, 3, 3);
                        p('#e29c70', x, y, 1, 1);
                    }
                    break;
                case 'camp':
                    p('#2b362a', 5, 29, 38, 6);
                    p('#746548', 7, 12, 34, 19);
                    for (let i = 0; i < 16; i++)
                        p('#a2a485', 8 + i, 12 + Math.floor(i / 2), 20 - i, 2);
                    p('#3f4a36', 21, 23, 10, 8);
                    p('#89634d', 2, 30, 9, 5);
                    break;
                case 'water':
                    p('#a7bab0', 13, 26, 21, 2);
                    p('#7b9c92', 17, 22, 14, 1);
                    break;
            }
        });
    sprites.set(k, a);
    return a;
}
const people = new Map();
function person(facing, walk) {
    const key = `${facing}:${walk}`;
    if (people.has(key))
        return people.get(key);
    const a = bitmap(24, 36, c => {
        const p = (col, x, y, w, h) => px(c, col, x, y, w, h);
        const side = [0, 1, 7].includes(facing) ? 1 : [3, 4, 5].includes(facing) ? -1 : 0;
        const back = [5, 6, 7].includes(facing);
        p('#17241c', 5, 31, 15, 3);
        p('#4b5040', 8, 23, 4, 9 - (walk % 2) * 2);
        p('#343f34', 13, 23, 4, 7 + (walk % 2) * 2);
        p('#282d27', 7, 30 - (walk % 2) * 2, 5, 3);
        p('#282d27', 13, 30 + (walk % 2) * 1, 5, 3);
        p('#3b4f3b', 7, 12, 11, 13);
        p('#69765a', 9, 13, 7, 11);
        p('#4c6046', 4, 13 + (walk % 2) * 2, 4, 10);
        p('#4c6046', 17, 13 - (walk % 2) * 2, 3, 10);
        p('#ad977c', 5, 22 + (walk % 2) * 2, 3, 3);
        p('#ad977c', 17, 22 - (walk % 2) * 2, 3, 3);
        p('#b7a184', 9 + side, 5, 8, 8);
        p('#474f3a', 8 + side, 3, 10, 5);
        p('#687357', 7 + side, 7, 12, 2);
        if (back)
            p('#74674d', 7, 13, 11, 11);
        else if (side)
            p('#73654d', side > 0 ? 6 : 15, 13, 5, 10);
        p('#343e32', 11, 13, 2, 9);
    });
    people.set(key, a);
    return a;
}
export class Renderer {
    canvas;
    c;
    w = 0;
    h = 0;
    view = viewFor(1, 1, 1, 1);
    tileSeed = '';
    variants = new Map();
    constructor(canvas) {
        this.canvas = canvas;
        this.c = canvas.getContext('2d', { alpha: false });
        this.resize();
    }
    resize() {
        const r = this.canvas.getBoundingClientRect();
        this.w = Math.max(1, Math.round(r.width));
        this.h = Math.max(1, Math.round(r.height));
        this.view = viewFor(this.w, this.h, devicePixelRatio, targetZoom(this.h));
        this.canvas.width = this.view.backingWidth;
        this.canvas.height = this.view.backingHeight;
    }
    /** Draws one frame and returns the camera used, so DOM overlays can be placed with camera.toScreen. */
    draw(sim, walking, frame, lockedTarget) {
        const { world, state: s } = sim, c = this.c;
        const view = this.view, ppu = view.ppu, vw = view.worldWidth, vh = view.worldHeight;
        const origin = cameraOrigin(view, s.x, s.y), ox = origin.x, oy = origin.y;
        c.setTransform(ppu, 0, 0, ppu, -ox * ppu, -oy * ppu);
        c.imageSmoothingEnabled = false;
        if (this.tileSeed !== world.seed) {
            this.variants.clear();
            this.tileSeed = world.seed;
        }
        for (let y = Math.floor(oy / TILE); y <= Math.ceil((oy + vh) / TILE); y++)
            for (let x = Math.floor(ox / TILE); x <= Math.ceil((ox + vw) / TILE); x++) {
                const k = y * SIZE + x;
                let v = this.variants.get(k);
                if (v === undefined) {
                    v = Math.floor(random(world.seed, 'tile', x, y) * 6);
                    this.variants.set(k, v);
                }
                c.drawImage(tile(world.terrain(x, y), v), x * TILE, y * TILE);
            }
        const objects = world.nearby(ox + vw / 2, oy + vh / 2, Math.max(vw, vh) / 2 + 100).filter(e => !s.collected[e.id] && e.x > ox - 70 && e.x < ox + vw + 70 && e.y > oy - 70 && e.y < oy + vh + 70);
        const target = lockedTarget ? sim.targetById(lockedTarget) : sim.target();
        if (target) {
            c.strokeStyle = '#dce7bc';
            c.lineWidth = 1;
            c.setLineDash([3, 3]);
            c.beginPath();
            c.ellipse(target.x, target.y + 4, 17, 9, 0, 0, Math.PI * 2);
            c.stroke();
            c.setLineDash([]);
        }
        const all = [...objects.map(e => ({ y: e.y, e })), { y: s.y, e: null }].sort((a, b) => a.y - b.y);
        for (const { e } of all) {
            if (!e) {
                c.drawImage(person(s.facing, walking ? Math.floor(frame / 130) % 2 : 0), Math.round(s.x - 12), Math.round(s.y - 31));
                continue;
            }
            const im = sprite(e);
            if (e.kind === 'tree') {
                const obscures = Math.abs(e.x - s.x) < 30 && s.y > e.y - 47 && s.y < e.y + 3;
                c.globalAlpha = obscures ? .35 : 1;
                c.drawImage(im, Math.round(e.x - 36), Math.round(e.y - 57));
                c.globalAlpha = 1;
            }
            else
                c.drawImage(im, Math.round(e.x - 24), Math.round(e.y - 30));
        }
        // Vignette in CSS-px terms (same look as before), drawn in backing px.
        const css = view.backingWidth / this.w;
        c.setTransform(css, 0, 0, css, 0, 0);
        const hour = worldClock(s).hourOfDay;
        const night = hour < 6 || hour >= 19;
        const px = (s.x - ox) * view.zoom, py = (s.y - oy) * view.zoom, w = this.w, h = this.h;
        const gradient = c.createRadialGradient(px, py, night ? 35 : 90, px, py, Math.max(w, h) * .67);
        gradient.addColorStop(0, night ? 'rgba(7,15,25,.22)' : 'rgba(14,23,16,0)');
        gradient.addColorStop(1, night ? 'rgba(4,10,19,.79)' : 'rgba(14,23,16,.27)');
        c.fillStyle = gradient;
        c.fillRect(0, 0, w, h);
        return { view, origin, target };
    }
}
