import { EDGE_PIECES, EDGE_RULES, groundEdge, validEdgeMask } from './woodland.js';
import * as Phaser from 'phaser';
import { TILE, CHUNK, CHUNKS, isRemoved } from '../world/world.js';
import { random } from '../core/rng.js';
import { FACILITIES, PERCEPTION, SMALL_THINGS } from '../content/content.js';
import { cameraOrigin, targetZoom, viewFor } from './camera.js';
import { overloaded } from '../simulation/inventory.js';
import { walkFactor } from '../simulation/injury.js';
/** Owner pack A-v3 action poses for what the explorer is doing (explorer outfit for every profession until per-job poses exist). */
/** Item-specific pile art (Gemini batch 1), keyed by the item id without its state suffix. */
const PILE_ART = Object.fromEntries(['fish', 'clam', 'coconut', 'turtle_egg', 'meat', 'bottle', 'torch', 'fiber', 'cordage'].map(k => [k, `entity:pile_${k}0`]));
const ACT_POSE = { collect: 'gather', pickup: 'gather', search: 'gather', craft: 'gather', dry: 'gather', boil: 'gather', stoke: 'gather', ignite: 'gather', treat: 'gather', bandage: 'gather', aid: 'gather', fill: 'gather', fish: 'fish', clam: 'dig', climb: 'climb', rest: 'rest', sleep: 'sleep', drink: 'drink', eat: 'drink' };
const tileColors = { forest: ['#364b32', '#40573a', '#30452f', '#536043'], clearing: ['#66704a', '#747d53', '#555f40', '#8a8257'], water: ['#426e70', '#527e7c', '#365e62', '#608d85'], ford: ['#6c8575', '#81927a', '#566f64', '#a5a58b'], mud: ['#62634a', '#74735a', '#51543c', '#848064'], rock: ['#6a7064', '#7a8072', '#555e54', '#92968a'], ridge: ['#727b5c', '#87906d', '#646d50', '#a1a186'], sea: ['#2c4d63', '#33576c', '#27455a', '#3d6478'], sand: ['#a39a72', '#b0a67c', '#958c66', '#bdb38a'] };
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
            px(c, p[1 + i % 3], x, y, t === 'water' || t === 'sea' ? 4 + i % 5 : 1 + i % 4, 1 + i % 2);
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
/** Code-drawn coastal palm (no owner art yet): leaning trunk, drooping fronds; same 72 px frame and anchor as trees. */
function palmSprite(v) {
    return bitmap(72, 72, c => {
        const k = 'palm' + v, lean = v % 2 ? 1 : -1;
        px(c, '#0e161055', 29, 55, 14, 4);
        for (let i = 0; i < 34; i++)
            px(c, i % 4 ? '#7a6a4c' : '#5e5038', 35 + lean * Math.round((i / 34) ** 2 * 10), 57 - i, 4, 2);
        const top = { x: 37 + lean * 10, y: 22 };
        for (let f = 0; f < 7; f++) {
            const a = (f / 7) * Math.PI * 2 + random(k, f) * .4;
            for (let t = 0; t < 16; t++)
                px(c, ['#2a4830', '#355735', '#46663d'][f % 3], top.x + Math.cos(a) * t * 1.3, top.y + Math.sin(a) * t * .7 + (t * t) / 28, 3, 2);
        }
    });
}
/** Code-drawn boar, side view facing right, on the same pixel scale as the explorer (24x36): about knee-to-hip high. */
function boarSprite() {
    return bitmap(32, 20, c => {
        px(c, '#0e161044', 5, 17, 22, 3);
        px(c, '#3a2e24', 6, 6, 19, 9); // body
        px(c, '#2c231c', 8, 4, 14, 3); // bristly back
        px(c, '#4a3b2d', 22, 8, 7, 6); // head
        px(c, '#6d5a45', 28, 11, 3, 3); // snout
        px(c, '#d8cfb8', 27, 13, 2, 1); // tusk
        px(c, '#8a7a62', 23, 13, 5, 2); // beard
        px(c, '#111', 25, 9, 1, 1); // eye
        for (const x of [8, 11, 19, 22])
            px(c, '#241c16', x, 15, 2, 4); // legs
    });
}
/** Visual-only tree look from the entity id: mirror and tint (never touches world rules). */
function treeLook(e) {
    const m = random('tree-mirror', e.id) < .5;
    const tint = [0xffffff, 0xeef5e6, 0xdde8d6, 0xfff6e8][Math.floor(random('tree-tint', e.id) * 4)];
    return { mirror: m, tint };
}
/** Code-drawn crash wreck (AIR; temporary art): a broken light-aircraft fuselage with a torn wing, the camp layout at 2x (96x80). */
function wreckSprite() {
    return bitmap(96, 80, c => {
        const p = (col, x, y, w, h) => px(c, col, x * 2, y * 2, w * 2, h * 2);
        p('#232c22', 3, 30, 42, 6); // shadow
        p('#c9c7bd', 6, 20, 30, 10);
        p('#e2e0d6', 7, 20, 28, 3);
        p('#8f8d84', 6, 28, 30, 2); // fuselage
        p('#4f6f8a', 28, 21, 5, 3);
        p('#4f6f8a', 22, 21, 4, 3); // cabin windows
        p('#b23a2c', 6, 25, 30, 1); // stripe
        p('#a9a79d', 14, 12, 8, 9);
        p('#d4d2c8', 15, 12, 6, 2); // wing stub, bent up
        p('#2e2a26', 33, 22, 6, 7);
        p('#5a4a3a', 36, 27, 6, 3); // torn nose, crumpled
        p('#c9c7bd', 2, 17, 6, 5);
        p('#b23a2c', 2, 16, 3, 2); // tail fin
        p('#9a988f', 24, 31, 14, 3);
        p('#7a786f', 40, 31, 5, 2); // detached wing on the ground
        p('#6b5a44', 10, 31, 5, 3);
        p('#3d4c5e', 17, 32, 4, 2); // spilled luggage
    });
}
function sprite(e) {
    const k = e.kind + e.variant;
    if (sprites.has(k))
        return sprites.get(k);
    let a;
    if (e.kind === 'tree')
        a = treeSprite(e.variant);
    else if (e.kind === 'palm')
        a = palmSprite(e.variant);
    else
        a = bitmap(48, 40, c => {
            const p = (col, x, y, w, h) => px(c, col, x, y, w, h);
            switch (e.kind) {
                case 'bush':
                    for (let i = 0; i < 20; i++) {
                        const x = 7 + random(k, i, 'x') * 30, y = 13 + random(k, i, 'y') * 17;
                        p(['#223d2b', '#385838', '#64804a'][i % 3], x, y, 7, 5);
                    }
                    // Scale (2026-12-06 review): the explorer is ~29 px tall (~17 px per metre), so hand-held things stay small —
                    // a stone about a third of a tile, a branch about half the explorer's height, berries 1-2 px.
                    break;
                case 'stone':
                    {
                        const w = 10 + e.variant % 3, h = 6 + e.variant % 2, x = 24 - Math.floor(w / 2);
                        p('#2d392e', x, 30, w + 1, 2);
                        p('#687367', x, 30 - h, w, h);
                        p('#8f978a', x + 2, 30 - h, w - 4, 2);
                        p('#b4b8a3', x + 3, 30 - h, 2, 1);
                    }
                    break;
                case 'branch':
                    for (let i = 0; i < 17; i++) {
                        p('#292e20', 16 + i, 31 - Math.floor(i / 4), 2, 1);
                        p(i % 4 ? '#ab8a57' : '#6e563a', 16 + i, 29 - Math.floor(i / 4), 2, 2);
                    }
                    p('#9c8052', 25, 24, 1, 3);
                    p('#9c8052', 26, 23, 2, 1);
                    break;
                case 'fruit_red':
                case 'fruit_yellow':
                    {
                        const red = e.kind === 'fruit_red';
                        for (let i = 0; i < 16; i++)
                            p(['#2f4d30', '#3b6039', '#4d7044'][i % 3], 14 + random(k, i, 'x') * 17, 18 + random(k, i, 'y') * 10, 4, 3);
                        for (let i = 0; i < 9; i++) {
                            const x = 15 + Math.floor(random(k, i, 'bx') * 16), y = 19 + Math.floor(random(k, i, 'by') * 9);
                            p(red ? '#b5523f' : '#d6b443', x, y, 2, 2);
                            p(red ? '#e48a70' : '#f3e08a', x, y, 1, 1);
                        }
                    }
                    break;
                case 'ruin':
                    p('#2b3329', 6, 30, 36, 5);
                    p('#6f7366', 8, 18, 10, 13);
                    p('#868a7b', 9, 18, 8, 3);
                    p('#6f7366', 22, 23, 9, 8);
                    p('#5d6157', 33, 13, 8, 18);
                    p('#8d917f', 34, 13, 6, 3);
                    p('#4c6a3f', 10, 27, 6, 2);
                    p('#4c6a3f', 34, 25, 4, 2);
                    break;
                case 'viewpoint':
                    p('#2d392e', 4, 30, 40, 6);
                    p('#5f665a', 6, 14, 36, 18);
                    p('#7d8475', 10, 10, 24, 9);
                    p('#9aa08f', 14, 9, 12, 3);
                    p('#4e5549', 30, 20, 10, 10);
                    break;
                case 'camp':
                case 'basecamp':
                    p('#2b362a', 5, 29, 38, 6);
                    if (e.kind === 'basecamp') {
                        p('#b0703a', 26, 14, 18, 15);
                        p('#7a4a26', 30, 20, 9, 9);
                        p('#d9c9a0', 4, 26, 6, 4);
                        p('#5b6e8a', 33, 30, 7, 4);
                    }
                    p('#746548', 7, 12, 34, 19);
                    for (let i = 0; i < 16; i++)
                        p('#a2a485', 8 + i, 12 + Math.floor(i / 2), 20 - i, 2);
                    p('#3f4a36', 21, 23, 10, 8);
                    p('#89634d', 2, 30, 9, 5);
                    break;
                case 'pile':
                    // Chipped stone tool (other dropped items reuse their world sprite).
                    p('#2d392e', 16, 27, 16, 5);
                    p('#7d8475', 17, 20, 14, 8);
                    p('#b4b8a3', 19, 19, 9, 2);
                    p('#5d6157', 26, 22, 5, 5);
                    break;
                case 'campfire':
                    p('#2b362a', 8, 30, 32, 6);
                    for (let i = 0; i < 8; i++)
                        p(i % 2 ? '#7d8475' : '#9aa08f', 10 + (i % 4) * 7, 22 + Math.floor(i / 4) * 9, 6, 4);
                    p('#5d4a33', 15, 26, 18, 3);
                    p('#6e563a', 18, 23, 12, 3);
                    if (e.variant) {
                        p('#e07b39', 19, 13, 10, 11);
                        p('#f4a35c', 21, 10, 6, 10);
                        p('#ffe08a', 23, 15, 3, 6);
                    }
                    break;
                case 'shelter':
                    p('#22301f', 2, 33, 44, 5);
                    for (let i = 0; i < 9; i++)
                        p(i % 2 ? '#6e563a' : '#8b7755', 4 + i * 4.5, 6 + i * 2.4, 4, 30 - i * 2.4);
                    p('#3e5d38', 4, 6, 40, 4);
                    p('#557245', 8, 10, 30, 3);
                    break;
                case 'bed':
                    p('#22301f', 6, 30, 36, 5);
                    for (let i = 0; i < 6; i++)
                        p(i % 2 ? '#6e563a' : '#8b7755', 7, 20 + i * 2, 34, 2);
                    p('#557245', 9, 19, 30, 3);
                    p('#3e5d38', 12, 22, 22, 2);
                    break;
                case 'cache':
                    p('#22301f', 8, 32, 32, 4);
                    p('#6e563a', 10, 18, 28, 14);
                    for (let i = 0; i < 4; i++)
                        p('#8b7755', 10, 19 + i * 4, 28, 2);
                    p('#c9b98f', 22, 18, 3, 14); // cord
                    break;
                case 'collector':
                    // Rain catch: four stakes holding a sagging leaf basin; water shows once a quarter bottle has collected.
                    p('#22301f', 8, 32, 32, 4);
                    for (const x of [10, 36])
                        p('#6e563a', x, 16, 3, 17);
                    p('#3e5d38', 9, 16, 31, 4);
                    p('#557245', 12, 20, 25, 4);
                    p('#3e5d38', 16, 24, 17, 2);
                    if (e.variant)
                        p('#7b9c92', 14, 18, 21, 2);
                    break;
                case 'trap':
                    // Fish trap: a woven cone of sticks lashed with cord, lying at the water's edge.
                    p('#22301f', 9, 31, 30, 4);
                    p('#8b7755', 13, 20, 18, 3);
                    p('#6e563a', 11, 23, 22, 3);
                    p('#8b7755', 11, 26, 22, 3);
                    p('#6e563a', 13, 29, 18, 2);
                    for (const x of [16, 21, 26])
                        p('#5a4630', x, 20, 1, 11); // woven ribs
                    p('#2a2418', 31, 22, 5, 7);
                    p('#6e563a', 30, 21, 2, 9); // the funnel mouth
                    break;
                case 'rescue':
                    // Signal marker: pole with an orange panel and a stone ring (readable from a distance, ART_GUIDE contrast).
                    p('#2b362a', 8, 31, 32, 5);
                    for (let i = 0; i < 6; i++)
                        p('#8d917f', 9 + i * 5, 29 - (i % 2), 4, 3);
                    p('#5d4a33', 22, 2, 3, 30);
                    p('#e07b39', 25, 3, 16, 10);
                    p('#f4a35c', 25, 3, 16, 3);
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
const TERRAINS = ['forest', 'clearing', 'water', 'ford', 'mud', 'rock', 'ridge', 'sea', 'sand'];
// Ground: 8 tiles per terrain = two 64px seamless tiles split in 32px quadrants (atlas), or 8 code variants.
const VARIANTS = 8;
const PILOT = 'art-pilot', WOODLAND = 'woodland';
const TILE_COLUMNS = TERRAINS.length * VARIANTS;
// Edge tiles after the ground: 256 slots per edge rule (mask 1-255; only valid masks are drawn).
const edgeIndex = (rule, mask) => TILE_COLUMNS + rule * 256 + mask;
const EDGE_ROWS = Math.ceil(EDGE_RULES.length * 256 / TILE_COLUMNS);
// Scale baseline (Option A art, 2026-12-06): every sprite and tile is drawn at one pixel density (1 art px = 1 world
// unit); the camera zooms instead (camera.targetZoom), so nothing is scaled per sprite.
/** Eases an alpha toward shown (1) or hidden (0) a little each frame. */
const fade = (a, shown) => { const t = shown ? 1 : 0, n = a + (t - a) * .25; return Math.abs(t - n) < .02 ? t : n; };
// Points on the explorer's body relative to the feet (24×36 sprite, ~33 px tall): feet, waist, head.
// A grid over the body (feet to head) so foliage covering any part of the explorer is caught.
const BODY = [-3, 0, 3].flatMap(dx => [-3, -9, -15, -21, -27].map(dy => [dx, dy]));
const PILOT_FLOOR = 'tile:forest:0', PILOT_TREE = 'entity:tree0', PILOT_PERSON = 'person:2:0';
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
    world;
    /** Only chunks around the camera exist in the scene: ground tilemap + entity images (TDD T07). */
    /** AIR run: the expedition-camp site is drawn as the crash wreck. */
    air = false;
    loaded = new Map();
    faded = [];
    player;
    ring;
    marker;
    woodland;
    forestTiles = false;
    pilotTree = false;
    pilotPerson = false;
    /** Player-placed piles/facilities currently shown (id -> image), synced each frame for loaded chunks only. */
    placed = new Map();
    animals = new Map();
    mate;
    fx = new Map();
    mateLast;
    mateDir = 2;
    shade = document.createElement('div');
    /** Darkens what the explorer is not facing (visual only; perception rules are unchanged). */
    cone = document.createElement('div');
    /** Rain streaks (CSS animation; visual only). */
    rainEl = document.createElement('div');
    /** Fog sits above the night shade so it still reads before dawn. */
    fogEl = document.createElement('div');
    shadeKey = '';
    regrowSeen = 0;
    w = 1;
    h = 1;
    constructor(canvas, artMode = null) {
        this.canvas = canvas;
        const self = this;
        this.shade.id = 'shade';
        canvas.after(this.shade);
        this.cone.id = 'cone';
        this.shade.after(this.cone);
        this.rainEl.id = 'rain';
        canvas.after(this.rainEl);
        this.fogEl.id = 'fog';
        this.cone.after(this.fogEl);
        this.game = new Phaser.Game({
            // Phaser needs an explicit type with a supplied canvas; probe on a scratch canvas so ours stays unclaimed.
            type: document.createElement('canvas').getContext('webgl') ? Phaser.WEBGL : Phaser.CANVAS, canvas, parent: null, width: 1, height: 1, backgroundColor: '#263a29',
            pixelArt: true, roundPixels: true, banner: false, audio: { noAudio: true },
            // Input stays in the DOM (independent pointer IDs for joystick/action); Phaser must not capture touches.
            input: { keyboard: false, mouse: false, touch: false, gamepad: false },
            scale: { mode: Phaser.Scale.NONE },
            scene: {
                key: 'world',
                preload() {
                    if (artMode === true || artMode === 'pilot')
                        this.load.atlas(PILOT, 'art/pilot.png', 'art/pilot.json');
                    else if (artMode !== false && artMode !== 'classic')
                        this.load.atlas(WOODLAND, 'art/woodland.png', 'art/woodland.json');
                },
                create() { self.ready(this); }
            }
        });
    }
    /** Called once per display frame, before Phaser renders it. */
    onFrame(cb) {
        this.game.events.on(Phaser.Core.Events.PRE_STEP, () => cb(performance.now()));
    }
    ready(scene) {
        this.scene = scene;
        const atlas = scene.textures.exists(PILOT) ? scene.textures.get(PILOT) : undefined;
        const frame = (key, w, h) => {
            if (!atlas?.has(key))
                return;
            const f = atlas.get(key);
            if (!f.trimmed && !f.rotated && f.cutWidth === w && f.cutHeight === h)
                return f;
        };
        this.woodland = scene.textures.exists(WOODLAND) ? scene.textures.get(WOODLAND) : undefined;
        this.forestTiles = TERRAINS.every(t => [0, 1, 2, 3, 4, 5, 6, 7].every(v => this.woodland?.has(`tile:${t}:${v}`)));
        const floor = frame(PILOT_FLOOR, TILE, TILE);
        this.pilotTree = !!frame(PILOT_TREE, 72, 72);
        this.pilotPerson = !!frame(PILOT_PERSON, 24, 36);
        const strip = bitmap(TILE * TILE_COLUMNS, TILE * (this.forestTiles ? 1 + EDGE_ROWS : 1), c => {
            TERRAINS.forEach((t, ti) => {
                for (let v = 0; v < VARIANTS; v++) {
                    const x = (ti * VARIANTS + v) * TILE;
                    const source = this.forestTiles ? this.woodland.get(`tile:${t}:${v}`)
                        : t === 'forest' && v === 0 ? floor : undefined;
                    const image = source?.source.image;
                    if (source && image instanceof HTMLImageElement) {
                        c.drawImage(image, source.cutX, source.cutY, TILE, TILE, x, 0, TILE, TILE);
                    }
                    else
                        c.drawImage(tile(t, v), x, 0);
                }
            });
            if (!this.forestTiles)
                return;
            // Edge tiles: the terrain's first ground tile with the neighbour's fringe pieces drawn over it.
            const atlasImage = this.woodland.get('tile:forest:0').source.image;
            EDGE_RULES.forEach(({ base: terrain, set }, rule) => {
                const base = TERRAINS.indexOf(terrain) * VARIANTS * TILE;
                if (!EDGE_PIECES.every(piece => this.woodland.has(`edge:${set}:${piece}`)))
                    return;
                for (let mask = 1; mask < 256; mask++) {
                    if (!validEdgeMask(mask))
                        continue;
                    const index = edgeIndex(rule, mask), x = (index % TILE_COLUMNS) * TILE, y = Math.floor(index / TILE_COLUMNS) * TILE;
                    c.drawImage(c.canvas, base, 0, TILE, TILE, x, y, TILE, TILE);
                    EDGE_PIECES.forEach((piece, bit) => {
                        if (!(mask & (1 << bit)))
                            return;
                        const f = this.woodland.get(`edge:${set}:${piece}`);
                        c.drawImage(atlasImage, f.cutX, f.cutY, TILE, TILE, x, y, TILE, TILE);
                    });
                }
            });
        });
        scene.textures.addCanvas('tiles', strip);
        scene.textures.addCanvas('ring', ringBitmap());
        for (let f = 0; f < 8; f++)
            for (let w = 0; w < 2; w++)
                scene.textures.addCanvas(`person:${f}:${w}`, person(f, w));
        this.ring = scene.add.image(0, 0, 'ring').setDepth(1).setVisible(false);
        this.player = scene.add.image(0, 0, 'person:2:0').setOrigin(0);
        scene.textures.addCanvas('rescue', sprite({ id: 'rescue', kind: 'rescue', x: 0, y: 0, radius: 0, variant: 0 }));
        this.marker = scene.add.image(0, 0, 'rescue').setOrigin(0).setVisible(false);
        scene.cameras.main.setOrigin(0, 0);
        this.resize();
    }
    resize() {
        // Layout size, not getBoundingClientRect: the game may be turned 90° with a CSS transform.
        this.w = Math.max(1, this.canvas.clientWidth);
        this.h = Math.max(1, this.canvas.clientHeight);
        this.view = viewFor(this.w, this.h, devicePixelRatio, targetZoom(this.h));
        if (!this.scene)
            return;
        this.game.scale.resize(this.view.backingWidth, this.view.backingHeight);
        this.scene.cameras.main.setSize(this.view.backingWidth, this.view.backingHeight).setZoom(this.view.ppu);
    }
    load(world, cx, cy, removed) {
        const scene = this.scene, span = TILE * CHUNK, data = [];
        for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++) {
            const row = [];
            for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
                const terrain = world.terrain(x, y);
                const edge = this.forestTiles ? groundEdge(world, x, y) : undefined;
                // Atlas ground: the quadrant follows the tile position (seamless 64px pattern); the calmer floor 02 covers ~30% of 2×2 blocks.
                const v = this.forestTiles ? x % 2 + (y % 2) * 2 + (random(world.seed, 'tile', x >> 1, y >> 1) < .3 ? 4 : 0) : Math.floor(random(world.seed, 'tile', x, y) * VARIANTS);
                row.push(edge ? edgeIndex(edge.rule, edge.mask) : TERRAINS.indexOf(terrain) * VARIANTS + v);
            }
            data.push(row);
        }
        const map = scene.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
        // Phaser's tile culling misjudges a zoomed camera with origin (0, 0) and drops left/top tiles; 256 tiles per chunk are cheap.
        map.createLayer(0, map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0), cx * span, cy * span).setDepth(-1).setSkipCull(true);
        const ims = new Map();
        const small = [];
        for (const e of world.chunk(cx, cy)) {
            const tree = e.kind === 'tree' || e.kind === 'palm', look = tree ? treeLook(e) : undefined;
            const key = e.kind === 'basecamp' && this.air ? 'entity:wreck' : `entity:${e.kind}${e.variant}`;
            const pilot = this.pilotTree && key === PILOT_TREE;
            const artKey = this.woodland?.has(key) ? key : this.woodland?.has(`entity:${e.kind}0`) ? `entity:${e.kind}0` : undefined;
            const art = artKey ? this.woodland.get(artKey) : undefined;
            if (!pilot && !art && !scene.textures.exists(key))
                scene.textures.addCanvas(key, key === 'entity:wreck' ? wreckSprite() : sprite(e));
            const big = key === 'entity:wreck' ? 2 : 1; // the wreck is drawn at twice the camp's size
            const w = art ? art.width : tree ? 72 : 48 * big;
            let ax = art ? art.pivotX * art.width : tree ? 36 : 24 * big;
            const ay = art ? art.pivotY * art.height : tree ? 57 : 30 * big;
            // flipX mirrors around the frame centre, except frames with a custom pivot (the atlas), which Phaser mirrors around the
            // image's x (origin 0): the drawing then spans [x - w, x], so the trunk anchor ax lands at x - ax.
            if (look?.mirror)
                ax = art?.customPivot ? -ax : w - ax;
            const image = scene.add.image(Math.round(e.x - ax), Math.round(e.y - ay), art ? WOODLAND : pilot ? PILOT : key, art ? artKey : pilot ? key : undefined);
            if (look)
                image.setFlipX(look.mirror).setTint(look.tint);
            if (SMALL_THINGS.includes(e.kind))
                small.push([e, image.setAlpha(0)]);
            ims.set(e.id, image.setOrigin(0).setDepth(e.y).setVisible(!isRemoved(removed, e)));
        }
        this.loaded.set(cy * CHUNKS + cx, { key: `${cx},${cy}`, map, ims, small });
    }
    /** Is the image's own pixel at world point (x, y) visible? Handles scale and flipX. */
    opaqueAt(im, x, y) {
        let lx = Math.floor((x - im.x) / im.scaleX), ly = Math.floor((y - im.y) / im.scaleY);
        const f = im.frame;
        if (im.flipX && f.customPivot)
            lx += f.width; // drawn over [x - w, x] (see load)
        if (lx < 0 || ly < 0 || lx >= f.width || ly >= f.height)
            return false;
        if (im.flipX)
            lx = f.width - 1 - lx;
        return (this.scene.textures.getPixelAlpha(lx, ly, im.texture.key, f.name) ?? 0) > 40;
    }
    unload(i) {
        const c = this.loaded.get(i);
        c.map.destroy();
        for (const im of c.ims.values())
            im.destroy();
        this.loaded.delete(i);
    }
    /**
     * Keeps chunks around the camera loaded: anything on screen loads now, the 1-chunk margin at most 1 per frame,
     * chunks beyond 2 chunks unload (hysteresis). Returns true when this frame did heavy loading (a new world).
     */
    stream(world, origin, removed) {
        let heavy = false;
        if (this.world !== world) {
            for (const i of [...this.loaded.keys()])
                this.unload(i);
            this.world = world;
            this.faded = [];
            heavy = true;
        }
        const span = TILE * CHUNK, pad = 100; // tree sprites reach up to 92 px above / 43 px beside their anchor
        const range = (m) => ({
            x0: Math.max(0, Math.floor((origin.x - pad - m) / span)), x1: Math.min(CHUNKS - 1, Math.floor((origin.x + this.view.worldWidth + pad + m) / span)),
            y0: Math.max(0, Math.floor((origin.y - pad - m) / span)), y1: Math.min(CHUNKS - 1, Math.floor((origin.y + this.view.worldHeight + pad + m) / span))
        });
        const inside = (r, cx, cy) => cx >= r.x0 && cx <= r.x1 && cy >= r.y0 && cy <= r.y1;
        const onScreen = range(0), want = range(span), keep = range(span * 2);
        for (const i of [...this.loaded.keys()])
            if (!inside(keep, i % CHUNKS, Math.floor(i / CHUNKS)))
                this.unload(i);
        let budget = 1, loadedNow = 0;
        for (let cy = want.y0; cy <= want.y1; cy++)
            for (let cx = want.x0; cx <= want.x1; cx++) {
                if (this.loaded.has(cy * CHUNKS + cx) || (!inside(onScreen, cx, cy) && budget-- <= 0))
                    continue;
                this.load(world, cx, cy, removed);
                loadedNow++;
            }
        return heavy || loadedNow > 3;
    }
    image(e) {
        return this.loaded.get(Math.floor(e.y / (TILE * CHUNK)) * CHUNKS + Math.floor(e.x / (TILE * CHUNK)))?.ims.get(e.id);
    }
    /** Updates the scene for this frame and returns the camera used, so DOM overlays can be placed with camera.toScreen. */
    /** `at`: render position of the character, interpolated between simulation steps (visual only; defaults to the sim state). */
    draw(sim, walking, frame, lockedTarget, at) {
        const { world, state: s } = sim, view = this.view, p = at ?? s;
        const air = s.config.scenarioId === 'AIR';
        if (air !== this.air) {
            this.air = air;
            for (const i of [...this.loaded.keys()])
                this.unload(i);
        } // the site sprite follows the scenario
        const origin = cameraOrigin(view, p.x, p.y);
        const target = lockedTarget ? sim.targetById(lockedTarget) : sim.target();
        const span = Math.max(this.w, this.h) / view.zoom;
        const fires = sim.placedNear(p.x, p.y, span).filter(q => sim.lit(q)).map(q => ({ x: Math.round((q.x - origin.x) * view.zoom), y: Math.round((q.y - origin.y) * view.zoom) }));
        this.shadeFor(s, p, origin, sim.night(), fires, sim.torch());
        const sky = sim.weather(), fog = sim.foggy();
        if (this.rainEl.dataset.sky !== sky)
            this.rainEl.dataset.sky = sky;
        this.fogEl.classList.toggle('on', fog);
        let rebuilt = false;
        if (this.scene && this.player && this.ring) {
            rebuilt = this.stream(world, origin, s.removed);
            this.scene.cameras.main.setScroll(origin.x, origin.y);
            for (const c of this.loaded.values())
                for (const id in s.removed[c.key] ?? {})
                    c.ims.get(id)?.setVisible(false);
            // Regrown things come back: a full visibility pass when the regrowth list shrinks (rare).
            const regrow = Object.keys(s.regrowAt).length;
            if (regrow < this.regrowSeen)
                for (const c of this.loaded.values())
                    for (const [id, im] of c.ims)
                        im.setVisible(!s.removed[c.key]?.[id]);
            this.regrowSeen = regrow;
            // Small things fade in only where the explorer looks and there is light (sim.sees, the same rule as targeting).
            for (const c of this.loaded.values())
                for (const [e, im] of c.small)
                    im.setAlpha(Math.hypot(e.x - p.x, e.y - p.y) > span ? 0 : fade(im.alpha, sim.sees(e.x, e.y)));
            for (const im of this.faded)
                if (im.active)
                    im.setAlpha(1);
            this.faded = [];
            // Canopy hiding the character is made see-through (ART_GUIDE A03 layer 4).
            for (const e of world.nearby(p.x, p.y, 100)) {
                if (e.kind !== 'tree' && e.kind !== 'palm' && e.kind !== 'bush')
                    continue; // bushes are as tall as the explorer (Option A art)
                const im = this.image(e);
                if (!im)
                    continue;
                // Only when leaves actually cover a good part of the body (6 of 15 points; bushes are body-high, so any): feet or a trunk edge alone made the
                // whole tree blink see-through while walking along its rim (user recording 2026-12-06).
                const hidesPlayer = p.y < e.y + 3 && BODY.filter(([dx, dy]) => this.opaqueAt(im, p.x + dx, p.y + dy)).length >= (e.kind === 'bush' ? 1 : 6);
                if (hidesPlayer)
                    this.faded.push(im.setAlpha(.35));
            }
            const pose = `person:${s.facing}:${walking ? Math.floor(frame / 130) % 2 : 0}`;
            const pilot = this.pilotPerson && !walking && pose === PILOT_PERSON;
            const side = s.facing >= 3 && s.facing <= 5 ? 'left' : 'right', job = `job:${s.config.professionId}:${s.facing}:${walking ? Math.floor(frame / 130) % 2 : 'idle'}`;
            const act = s.action ? ACT_POSE[s.action.kind] : walking ? (walkFactor(s.injuries) < 1 ? 'injured' : overloaded(s.bag, sim.limits()) ? 'carry_walk' : undefined) : undefined;
            const actPose = act && `act:${act}:${side}:${Math.floor(frame / (walking ? 130 : 450)) % 2}`;
            const woodlandPose = [actPose, job, walking ? pose : `person:${s.facing}:idle`].find(k => k && this.woodland?.has(k)) ?? '';
            const woodland = !!woodlandPose;
            this.player.setTexture(woodland ? WOODLAND : pilot ? PILOT : pose, woodland ? woodlandPose : pilot ? pose : undefined).setOrigin(0);
            const f = this.player.frame, ax = woodland ? f.pivotX * f.width : 12, ay = woodland ? f.pivotY * f.height : 31;
            this.player.setPosition(Math.round(p.x - ax), Math.round(p.y - ay)).setDepth(p.y);
            this.syncPlaced(sim, frame);
            this.syncAnimals(sim, frame);
            this.effects(sim, p, walking, frame, span);
            const mate = sim.mateSpot();
            if (mate) {
                // The expedition mate: lying down (sitting up once tended), greyed when dead. Without the atlas art, the explorer figure turned on its side.
                // Tended: up on its feet, walking after the explorer (8 directions); otherwise lying, facing the explorer.
                const moved = this.mateLast ? Math.hypot(mate.x - this.mateLast.x, mate.y - this.mateLast.y) : 0;
                if (moved > .2)
                    this.mateDir = (Math.round(Math.atan2(mate.y - this.mateLast.y, mate.x - this.mateLast.x) / (Math.PI / 4)) + 8) % 8;
                this.mateLast = { ...mate };
                const up = s.mate === 'helped' && s.action?.kind !== 'sleep', pose = up ? `mate:${this.mateDir}:${moved > .2 ? Math.floor(frame / 130) % 2 : 'idle'}` : `mate:down:${s.x < mate.x ? 'left' : 'right'}`;
                const im = this.mate ??= this.scene.add.image(0, 0, WOODLAND);
                if (this.woodland?.has(pose))
                    im.setTexture(WOODLAND, pose).setOrigin(im.frame.pivotX, im.frame.pivotY).setAngle(0);
                else {
                    const woodland = this.woodland?.has('person:2:idle');
                    im.setTexture(woodland ? WOODLAND : 'person:2:0', woodland ? 'person:2:idle' : undefined).setOrigin(.5, up ? .94 : .5).setAngle(up ? 0 : -90);
                }
                im.setTint(s.mate === 'dead' || s.mate === 'looted' ? 0x8a8a80 : 0xffffff).setPosition(Math.round(mate.x), Math.round(mate.y)).setDepth(mate.y);
            }
            const site = s.rescue.phase === 'window' && !s.config.hideSite ? sim.site() : undefined;
            this.marker?.setVisible(!!site);
            if (site && this.woodland?.has('entity:rescue0')) {
                const m = this.marker.setTexture(WOODLAND, 'entity:rescue0').setOrigin(0), f = m.frame;
                m.setPosition(Math.round(site.x - f.pivotX * f.width), Math.round(site.y - f.pivotY * f.height)).setDepth(site.y);
            }
            else if (site)
                this.marker?.setPosition(Math.round(site.x - 24), Math.round(site.y - 30)).setDepth(site.y);
            this.ring.setVisible(!!target);
            if (target)
                this.ring.setPosition(target.x, target.y + 4);
        }
        return { view, origin, target, rebuilt };
    }
    /** Boars near the player (run state): one image each, moved every frame, facing where they head. */
    syncAnimals(sim, now) {
        const scene = this.scene, seen = new Set(), s = sim.state;
        const art = this.woodland?.has('animal:boar');
        if (!art && !scene.textures.exists('animal:boar'))
            scene.textures.addCanvas('animal:boar', boarSprite());
        for (const a of s.animals) {
            seen.add(a.id);
            const im = this.animals.get(a.id) ?? (art ? scene.add.image(0, 0, WOODLAND, 'animal:boar') : scene.add.image(0, 0, 'animal:boar')).setOrigin(0);
            const heading = a.mode === 'alert' || a.mode === 'charge' ? s.x - a.x : a.mode === 'flee' ? a.x - s.x : Math.cos(a.dir);
            const hy = a.mode === 'alert' || a.mode === 'charge' ? s.y - a.y : a.mode === 'flee' ? a.y - s.y : Math.sin(a.dir);
            const d = Math.abs(hy) > Math.abs(heading) ? (hy < 0 ? 'up' : 'down') : heading < 0 ? 'left' : 'right';
            const key = `animal:boar:${d}:${a.mode === 'charge' ? 'charge' : 'walk'}:${Math.floor(now / (a.mode === 'charge' ? 90 : 220)) % 2}`;
            if (art && this.woodland.has(key)) {
                const f = im.setTexture(WOODLAND, key).setFlipX(false).setOrigin(0).frame;
                this.animals.set(a.id, im.setPosition(Math.round(a.x - f.pivotX * f.width), Math.round(a.y - f.pivotY * f.height)).setDepth(a.y));
                continue;
            }
            const flip = heading < 0, shift = flip && im.frame.customPivot ? im.frame.width : 0; // atlas frames mirror around x (see load)
            this.animals.set(a.id, im.setFlipX(flip).setPosition(Math.round(a.x - 16 + shift), Math.round(a.y - 18)).setDepth(a.y));
        }
        for (const [id, im] of this.animals)
            if (!seen.has(id)) {
                im.destroy();
                this.animals.delete(id);
            }
    }
    /**
     * Translucent effects from the pack (visual only): lit fires glow, smoke and spark; Zzz over a resting explorer;
     * '!' over a boar that noticed you; splashes when walking in water; a drip of blood while bleeding.
     */
    effects(sim, p, walking, now, span) {
        const used = new Set(), s = sim.state;
        const show = (id, key, x, y, depth, alpha = 1, add = false) => {
            if (!this.woodland?.has(key))
                return;
            used.add(id);
            const im = this.fx.get(id) ?? this.scene.add.image(0, 0, WOODLAND, key).setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
            const f = im.setTexture(WOODLAND, key).frame;
            this.fx.set(id, im.setPosition(Math.round(x - f.pivotX * f.width), Math.round(y - f.pivotY * f.height)).setOrigin(0).setDepth(depth).setAlpha(alpha).setVisible(true));
        };
        const cycle = (names, ms, offset = 0) => names[Math.floor((now + offset) / ms) % names.length];
        for (const q of sim.placedNear(p.x, p.y, span)) {
            if (q.kind !== 'campfire' || !sim.lit(q))
                continue;
            const o = q.x * 7 + q.y * 13; // fires out of step with each other
            show(`glow:${q.id}`, 'fx:light_campfire', q.x, q.y - 8, 1e6, .45 + .05 * Math.sin((now + o) / 300), true);
            show(`smoke:${q.id}`, `fx:${cycle(['smoke_01', 'smoke_02', 'smoke_03', 'smoke_04'], 260, o)}`, q.x + 2, q.y - 34, q.y + 1, .75);
            show(`spark:${q.id}`, `fx:${cycle(['spark_01', 'spark_02', 'spark_03', 'spark_04'], 140, o)}`, q.x, q.y - 22, q.y + 1);
        }
        const a = s.action?.kind;
        if (a === 'rest' || a === 'sleep')
            show('zzz', `fx:${cycle(['zzz_01', 'zzz_02', 'zzz_03'], 450)}`, p.x + 9, p.y - 40, p.y + 1);
        for (const b of s.animals)
            if (b.mode === 'alert' || b.mode === 'charge')
                show(`alert:${b.id}`, 'fx:alert', b.x, b.y - 20, b.y + 1);
        const t = sim.world.terrain(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
        if (walking && (t === 'water' || t === 'ford'))
            show('splash', `fx:${cycle(['splash_01', 'splash_02', 'splash_03'], 120)}`, p.x, p.y, p.y + 1, .9);
        if (sim.flame())
            show('torch', `fx:${cycle(['torch_0', 'torch_1', 'torch_2'], 120)}`, p.x + (s.facing >= 3 && s.facing <= 5 ? -6 : 6), p.y - 18, p.y + 1);
        if (sim.mosquitoes())
            [0, 1, 2].forEach(i => show(`mosq${i}`, `fx:${cycle(['mosquito_0', 'mosquito_1', 'mosquito_2'], 60, i * 40)}`, p.x + Math.round(9 * Math.sin(now / 400 + i * 2.1)), p.y - 22 + Math.round(6 * Math.cos(now / 300 + i * 1.7)), p.y + 2, .8));
        const m = s.mate === 'dead' && !sim.night() ? sim.mateSpot() : undefined; // crows circle over a dead mate by day (visual only)
        if (m)
            [0, 1].forEach(i => show(`crow${i}`, `fx:${cycle(['crow_0', 'crow_1', 'crow_2'], 160, i * 70)}`, m.x + Math.round(22 * Math.cos(now / 1400 + i * Math.PI)), m.y - 46 + Math.round(8 * Math.sin(now / 1400 + i * Math.PI)), 1e6, .7));
        if (s.injuries.some(i => i.bleedMs > 0))
            show('blood', `fx:${cycle(['blood_01', 'blood_02'], 700)}`, p.x + 3, p.y + 1, p.y - 1, .85);
        for (const [id, im] of this.fx)
            if (!used.has(id)) {
                if (id.includes(':')) {
                    im.destroy();
                    this.fx.delete(id);
                }
                else
                    im.setVisible(false); // per-thing effects go; player ones are reused
            }
    }
    syncPlaced(sim, now) {
        const scene = this.scene, s = sim.state, seen = new Set();
        const look = { branch: 'branch', stone: 'stone', fruit_red: 'fruit_red', fruit_yellow: 'fruit_yellow', sharp_stone: 'pile', compass: 'pile', knife: 'pile', field_guide: 'pile', first_aid_kit: 'pile', bottle: 'pile', bottle_raw: 'pile', bottle_boiled: 'pile', bottle_raw_half: 'pile', bottle_boiled_half: 'pile', bottle_raw_1q: 'pile', bottle_raw_3q: 'pile', bottle_boiled_1q: 'pile', bottle_boiled_3q: 'pile', backpack: 'pile', fruit_red_dried: 'pile', fruit_yellow_dried: 'pile', rope: 'pile', forage_kit: 'pile', bandage: 'pile', gloves: 'pile', boots: 'pile', fiber: 'pile', cordage: 'pile', flashlight: 'pile', matches: 'pile', spear: 'pile', meat_raw: 'pile', meat_cooked: 'pile', poncho: 'pile', leaf_cape: 'pile', jungle_hat: 'pile', radio: 'pile', fishing_line: 'pile', fish_raw: 'pile', fish_cooked: 'pile', clam_raw: 'pile', clam_cooked: 'pile', coconut: 'pile', torch_wood: 'pile', turtle_egg: 'pile' };
        for (const c of this.loaded.values())
            for (const p of s.placed[c.key] ?? []) {
                seen.add(p.id);
                const kind = p.kind === 'pile' ? look[p.item] : p.kind, variant = (p.kind === 'campfire' && sim.lit(p)) || (p.kind === 'collector' && p.rainMs >= FACILITIES.collector.rainMsPerQ) ? 1 : 0, key = `placed:${kind}${variant}`;
                if (!scene.textures.exists(key))
                    scene.textures.addCanvas(key, sprite({ id: key, kind, x: 0, y: 0, radius: 0, variant }));
                const im = this.placed.get(p.id) ?? scene.add.image(0, 0, key).setOrigin(0);
                if (SMALL_THINGS.includes(p.kind))
                    im.setAlpha(fade(im.alpha, sim.sees(p.x, p.y)));
                // Atlas art: a burning fire cycles three frames, a full collector shows water, piles show their item where drawn.
                const own = p.kind === 'pile' && PILE_ART[p.item.replace(/_(raw|cooked|boiled|half|1q|3q|wood)/g, '')];
                const art = p.kind === 'pile' ? (kind === 'branch' || kind === 'stone' ? `entity:${kind}0` : own && this.woodland?.has(own) ? own : 'entity:pile0') : p.kind === 'campfire' ? `entity:campfire${variant ? 1 + Math.floor(now / 160) % 3 : 0}` : `entity:${p.kind}${variant}`;
                if (this.woodland?.has(art)) {
                    const f = im.setTexture(WOODLAND, art).setOrigin(0).frame; // setTexture applies the frame pivot as origin
                    this.placed.set(p.id, im.setPosition(Math.round(p.x - f.pivotX * f.width), Math.round(p.y - f.pivotY * f.height)).setDepth(p.y));
                }
                else
                    this.placed.set(p.id, im.setTexture(key).setPosition(Math.round(p.x - 24), Math.round(p.y - 30)).setDepth(p.y));
            }
        for (const [id, im] of this.placed)
            if (!seen.has(id)) {
                im.destroy();
                this.placed.delete(id);
            }
    }
    /** Day/night vignette as a DOM layer (screen space), restyled only when it changes. */
    shadeFor(s, p, origin, night, fires, torch) {
        const z = this.view.zoom, px = Math.round((p.x - origin.x) * z), py = Math.round((p.y - origin.y) * z);
        const key = `${night}|${torch}|${px}|${py}|${this.w}|${this.h}|${s.facing}|${fires.map(f => f.x + ',' + f.y).join(';')}`;
        if (key === this.shadeKey)
            return;
        this.shadeKey = key;
        const outer = Math.round(Math.max(this.w, this.h) * .67);
        if (night) {
            // Night: dark everywhere except light around the explorer (wider with a flashlight) and around each lit fire.
            // Mask layers intersect (alpha multiplies), so every light source opens its own hole.
            const see = (torch ? PERCEPTION.torchSee : PERCEPTION.nightSee) * z, r = FACILITIES.campfire.radiusTiles * TILE * z;
            const layers = [`radial-gradient(circle at ${px}px ${py}px, rgba(0,0,0,${torch ? .08 : .3}) ${Math.round(see * .45)}px, #000 ${Math.round(see * 1.25)}px)`,
                ...fires.map(f => `radial-gradient(circle at ${f.x}px ${f.y}px, rgba(0,0,0,.04) ${Math.round(r * .8)}px, #000 ${Math.round(r * 1.7)}px)`)];
            this.shade.style.background = 'rgba(4,10,19,.82)';
            this.setMask(this.shade, layers.join(', '), layers.length > 1);
        }
        else {
            this.shade.style.background = `radial-gradient(circle at ${px}px ${py}px, rgba(14,23,16,0) 120px, rgba(14,23,16,.14) ${outer}px)`;
            this.setMask(this.shade, '', false);
        }
        // Facing cone: ~100° clear ahead with soft 25° edges, darker behind; a small circle around the feet stays clear.
        // facing 0 = east, steps of 45° clockwise (screen y down); CSS conic 0deg = up, clockwise.
        const ahead = s.facing * 45 + 90, dark = night ? 'rgba(4,10,19,.5)' : 'rgba(10,18,12,.2)'; // daylight: a hint of where you look, not darkness (user review)
        this.cone.style.background = `conic-gradient(from ${ahead - 75}deg at ${px}px ${py}px, ${dark} 0deg, transparent 25deg, transparent 125deg, ${dark} 150deg)`;
        this.setMask(this.cone, `radial-gradient(circle at ${px}px ${py}px, transparent ${Math.round(PERCEPTION.near * z * 1.6)}px, #000 ${Math.round(PERCEPTION.near * z * 5)}px)`, false);
    }
    setMask(el, mask, intersect) {
        const st = el.style;
        st.maskImage = st.webkitMaskImage = mask;
        st.maskComposite = intersect ? 'intersect' : '';
        st.webkitMaskComposite = intersect ? 'source-in' : '';
    }
}
