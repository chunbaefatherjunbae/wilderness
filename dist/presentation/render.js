import * as Phaser from 'phaser';
import { TILE, SIZE, CHUNK } from '../world/world.js';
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
const TERRAINS = ['forest', 'clearing', 'water', 'ford', 'mud', 'rock', 'ridge'];
const VARIANTS = 6;
function ringBitmap() {
    return bitmap(36, 20, c => {
        c.strokeStyle = '#dce7bc';
        c.lineWidth = 1;
        c.setLineDash([3, 3]);
        c.beginPath();
        c.ellipse(18, 10, 17, 9, 0, 0, Math.PI * 2);
        c.stroke();
    });
}
/**
 * Phaser 3 renderer (WebGL, Canvas fallback). Same contract as the former Canvas2D renderer: it only reads
 * simulation state; DOM input, HUD and saves stay outside. Camera math lives in camera.ts.
 * Phaser owns the frame loop (onFrame); the game's fixed-step simulation runs inside it, before rendering.
 */
export class Renderer {
    canvas;
    view = viewFor(1, 1, 1, 1);
    game;
    scene;
    built;
    map;
    images = new Map();
    /** Entity images per chunk; only chunks around the camera are on the display list (Phaser does not cull plain images). */
    chunks = [];
    shown = new Set();
    faded = [];
    player;
    ring;
    shade = document.createElement('div');
    shadeKey = '';
    w = 1;
    h = 1;
    constructor(canvas) {
        this.canvas = canvas;
        const self = this;
        this.shade.id = 'shade';
        canvas.after(this.shade);
        this.game = new Phaser.Game({
            // Phaser needs an explicit type with a supplied canvas; probe on a scratch canvas so ours stays unclaimed.
            type: document.createElement('canvas').getContext('webgl') ? Phaser.WEBGL : Phaser.CANVAS, canvas, parent: null, width: 1, height: 1, backgroundColor: '#263a29',
            pixelArt: true, roundPixels: true, banner: false, audio: { noAudio: true },
            // Input stays in the DOM (independent pointer IDs for joystick/action); Phaser must not capture touches.
            input: { keyboard: false, mouse: false, touch: false, gamepad: false },
            scale: { mode: Phaser.Scale.NONE },
            scene: { key: 'world', create() { self.ready(this); } }
        });
    }
    /** Called once per display frame, before Phaser renders it. */
    onFrame(cb) {
        this.game.events.on(Phaser.Core.Events.PRE_STEP, () => cb(performance.now()));
    }
    ready(scene) {
        this.scene = scene;
        const strip = bitmap(TILE * TERRAINS.length * VARIANTS, TILE, c => TERRAINS.forEach((t, ti) => {
            for (let v = 0; v < VARIANTS; v++)
                c.drawImage(tile(t, v), (ti * VARIANTS + v) * TILE, 0);
        }));
        scene.textures.addCanvas('tiles', strip);
        scene.textures.addCanvas('ring', ringBitmap());
        for (let f = 0; f < 8; f++)
            for (let w = 0; w < 2; w++)
                scene.textures.addCanvas(`person:${f}:${w}`, person(f, w));
        this.ring = scene.add.image(0, 0, 'ring').setDepth(1).setVisible(false);
        this.player = scene.add.image(0, 0, 'person:2:0').setOrigin(0);
        scene.cameras.main.setOrigin(0, 0);
        this.resize();
    }
    resize() {
        const r = this.canvas.getBoundingClientRect();
        this.w = Math.max(1, Math.round(r.width));
        this.h = Math.max(1, Math.round(r.height));
        this.view = viewFor(this.w, this.h, devicePixelRatio, targetZoom(this.h));
        if (!this.scene)
            return;
        this.game.scale.resize(this.view.backingWidth, this.view.backingHeight);
        this.scene.cameras.main.setSize(this.view.backingWidth, this.view.backingHeight).setZoom(this.view.ppu);
    }
    /** Map + all entities of one world. shortcut: every entity image is created up front (~7k here); stream per chunk if worlds grow. */
    build(world) {
        const scene = this.scene;
        this.map?.destroy();
        for (const im of this.images.values())
            im.destroy();
        this.images.clear();
        this.chunks = [];
        this.shown.clear();
        this.faded = [];
        const data = [];
        for (let y = 0; y < SIZE; y++) {
            const row = [];
            for (let x = 0; x < SIZE; x++)
                row.push(TERRAINS.indexOf(world.terrain(x, y)) * VARIANTS + Math.floor(random(world.seed, 'tile', x, y) * VARIANTS));
            data.push(row);
        }
        this.map = scene.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
        this.map.createLayer(0, this.map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0), 0, 0);
        for (let cy = 0; cy < SIZE / CHUNK; cy++)
            for (let cx = 0; cx < SIZE / CHUNK; cx++) {
                const list = [];
                for (const e of world.chunk(cx, cy)) {
                    const key = `entity:${e.kind}${e.variant}`;
                    if (!scene.textures.exists(key))
                        scene.textures.addCanvas(key, sprite(e));
                    const tree = e.kind === 'tree';
                    const im = scene.add.image(Math.round(e.x - (tree ? 36 : 24)), Math.round(e.y - (tree ? 57 : 30)), key).setOrigin(0).setDepth(e.y);
                    im.removeFromDisplayList(); // culled until its chunk is near the camera (keeps depth sorting small)
                    this.images.set(e.id, im);
                    list.push({ id: e.id, im });
                }
                this.chunks.push(list);
            }
        this.built = world;
    }
    /** Updates the scene for this frame and returns the camera used, so DOM overlays can be placed with camera.toScreen. */
    /** `at`: render position of the character, interpolated between simulation steps (visual only; defaults to the sim state). */
    draw(sim, walking, frame, lockedTarget, at) {
        const { world, state: s } = sim, view = this.view, p = at ?? s;
        const origin = cameraOrigin(view, p.x, p.y);
        const target = lockedTarget ? sim.targetById(lockedTarget) : sim.target();
        this.shadeFor(s, p, origin);
        let rebuilt = false;
        if (this.scene && this.player && this.ring) {
            if (this.built !== world) {
                this.build(world);
                rebuilt = true;
            }
            this.scene.cameras.main.setScroll(origin.x, origin.y);
            this.cull(origin, s.collected);
            for (const id in s.collected)
                this.images.get(id)?.setVisible(false);
            for (const im of this.faded)
                im.setAlpha(1);
            this.faded = [];
            // Canopy hiding the character is made see-through (ART_GUIDE A03 layer 4).
            for (const e of world.nearby(p.x, p.y, 64)) {
                if (e.kind !== 'tree' || !(Math.abs(e.x - p.x) < 30 && p.y > e.y - 47 && p.y < e.y + 3))
                    continue;
                const im = this.images.get(e.id);
                if (im)
                    this.faded.push(im.setAlpha(.35));
            }
            this.player.setTexture(`person:${s.facing}:${walking ? Math.floor(frame / 130) % 2 : 0}`).setPosition(Math.round(p.x - 12), Math.round(p.y - 31)).setDepth(p.y);
            this.ring.setVisible(!!target);
            if (target)
                this.ring.setPosition(target.x, target.y + 4);
        }
        return { view, origin, target, rebuilt };
    }
    cull(origin, collected) {
        const span = TILE * CHUNK, pad = 72; // sprites reach up to 57 px above / 36 px beside their anchor
        const x0 = Math.max(0, Math.floor((origin.x - pad) / span)), x1 = Math.min(SIZE / CHUNK - 1, Math.floor((origin.x + this.view.worldWidth + pad) / span));
        const y0 = Math.max(0, Math.floor((origin.y - pad) / span)), y1 = Math.min(SIZE / CHUNK - 1, Math.floor((origin.y + this.view.worldHeight + pad) / span));
        const want = new Set();
        for (let cy = y0; cy <= y1; cy++)
            for (let cx = x0; cx <= x1; cx++)
                want.add(cy * (SIZE / CHUNK) + cx);
        for (const i of this.shown)
            if (!want.has(i))
                for (const { im } of this.chunks[i])
                    im.removeFromDisplayList();
        for (const i of want)
            if (!this.shown.has(i))
                for (const { id, im } of this.chunks[i])
                    im.addToDisplayList().setVisible(!collected[id]);
        this.shown = want;
    }
    /** Day/night vignette as a DOM layer (screen space), restyled only when it changes. */
    shadeFor(s, p, origin) {
        const hour = worldClock(s).hourOfDay, night = hour < 6 || hour >= 19;
        const px = Math.round((p.x - origin.x) * this.view.zoom), py = Math.round((p.y - origin.y) * this.view.zoom);
        const key = `${night}|${px}|${py}|${this.w}|${this.h}`;
        if (key === this.shadeKey)
            return;
        this.shadeKey = key;
        const outer = Math.round(Math.max(this.w, this.h) * .67);
        this.shade.style.background = night
            ? `radial-gradient(circle at ${px}px ${py}px, rgba(7,15,25,.22) 35px, rgba(4,10,19,.79) ${outer}px)`
            : `radial-gradient(circle at ${px}px ${py}px, rgba(14,23,16,0) 90px, rgba(14,23,16,.27) ${outer}px)`;
    }
}
