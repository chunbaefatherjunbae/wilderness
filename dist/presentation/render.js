import { EDGE_TERRAINS, forestEdge } from './woodland.js';
import * as Phaser from 'phaser';
import { TILE, CHUNK, CHUNKS, isRemoved } from '../world/world.js';
import { random } from '../core/rng.js';
import { FACILITIES, PERCEPTION, SMALL_THINGS } from '../content/content.js';
import { cameraOrigin, targetZoom, viewFor } from './camera.js';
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
// Extra tree shapes drawn in code (1x, scaled like atlas trees). Anchor: trunk base.
const TREE_SHAPES = {
    palm: { w: 64, h: 80, ax: 30, ay: 77 },
    slender: { w: 44, h: 84, ax: 22, ay: 80 },
};
function palmSprite(v) {
    const { w, h } = TREE_SHAPES.palm, k = 'palm' + v, lean = v % 2 ? -1 : 1;
    return bitmap(w, h, c => {
        px(c, '#1c2c21', 22, 75, 18, 5);
        let top = { x: 30, y: 24 };
        for (let y = 76; y > 24; y--) {
            const x = 30 + Math.round(lean * ((76 - y) / 52) ** 2 * 7);
            px(c, (y >> 2) % 2 ? '#7a6644' : '#5f4f35', x - 1, y, 4, 1);
            px(c, '#9a8460', x, y, 1, 1);
            top = { x: x + 1, y };
        }
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2 + random(k, i, 'a') * .4, len = 20 + random(k, i, 'l') * 8;
            for (let t = 2; t < len; t++) {
                const x = top.x + Math.cos(a) * t, y = top.y + Math.sin(a) * t * .55 + (t / len) ** 2 * 10;
                px(c, ['#2a4830', '#355735', '#46663d'][i % 3], x, y, 2, 2);
                if (t % 2 && t < len - 2)
                    px(c, '#56784a', x + Math.sin(a) * 2, y + 2, 1, 2);
            }
        }
        px(c, '#4d3f2a', top.x - 2, top.y - 1, 4, 3);
    });
}
function slenderSprite(v) {
    const { w, h } = TREE_SHAPES.slender, k = 'slender' + v;
    return bitmap(w, h, c => {
        px(c, '#1c2c21', 13, 77, 18, 5);
        px(c, '#5f5139', 20, 36, 5, 44);
        px(c, '#857250', 21, 44, 1, 30);
        const blobs = Array.from({ length: 34 }, (_, i) => ({ x: 22 + (random(k, i, 'x') - .5) * 26, y: 26 + (random(k, i, 'y') - .5) * 42, r: 5 + Math.floor(random(k, i, 'r') * 7) }));
        for (const { x, y, r } of blobs)
            px(c, '#122017', x - r / 2 - 1, y - r / 2 + 1, r + 5, r + 2); // dark rim, like the atlas trees
        blobs.forEach(({ x, y, r }, i) => {
            px(c, ['#1a2f22', '#213b29', '#2a4830', '#355735'][i % 4], x - r / 2, y - r / 2, r + 3, r);
            px(c, ['#2c4a30', '#3a5c38'][i % 2], x - r / 2 + 1, y - r / 2 - 1, r, 2);
        });
        for (let i = 0; i < 18; i++)
            px(c, ['#4a6a3e', '#577648'][i % 2], 10 + random(k, 'lx', i) * 24, 8 + random(k, 'ly', i) * 38, 2, 2);
    });
}
/** Visual-only tree look from the entity id: shape, mirror, tint (never touches world rules). */
function treeLook(e) {
    const r = random('tree-look', e.id), m = random('tree-mirror', e.id) < .5;
    const shape = r < .18 ? 'palm' : r < .32 ? 'slender' : undefined;
    const tint = [0xffffff, 0xeef5e6, 0xdde8d6, 0xfff6e8][Math.floor(random('tree-tint', e.id) * 4)];
    return { shape, mirror: m, tint };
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
const VARIANTS = 6;
const PILOT = 'art-pilot', WOODLAND = 'woodland';
const TILE_COLUMNS = TERRAINS.length * VARIANTS;
const edgeIndex = (terrain, mask) => TILE_COLUMNS + EDGE_TERRAINS.indexOf(terrain) * 15 + mask - 1;
// The 24×36 explorer is drawn at 2× (whole pixels stay crisp) so it reads larger than bushes and props (user review 2026-12-06).
const PERSON_SCALE = 2;
// Scale baseline (2026-12-06): trees share the explorer's 2x pixel size and stand ~2.4x their height (sparse: world v5).
const TREE_SCALE = 2;
// Points on the explorer's body relative to the feet (2x sprite, ~56 px tall): feet, waist, head.
/** Eases an alpha toward shown (1) or hidden (0) a little each frame. */
const fade = (a, shown) => { const t = shown ? 1 : 0, n = a + (t - a) * .25; return Math.abs(t - n) < .02 ? t : n; };
const BODY = [[-6, -6], [6, -6], [0, -28], [0, -50]];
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
    shade = document.createElement('div');
    /** Darkens what the explorer is not facing (visual only; perception rules are unchanged). */
    cone = document.createElement('div');
    /** Rain streaks (CSS animation; visual only). */
    rainEl = document.createElement('div');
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
        this.forestTiles = [0, 1, 2, 3].every(v => this.woodland?.has(`forest:${v}`));
        const floor = frame(PILOT_FLOOR, TILE, TILE);
        this.pilotTree = !!frame(PILOT_TREE, 72, 72);
        this.pilotPerson = !!frame(PILOT_PERSON, 24, 36);
        const strip = bitmap(TILE * TILE_COLUMNS, TILE * (this.forestTiles ? 3 : 1), c => {
            TERRAINS.forEach((t, ti) => {
                for (let v = 0; v < VARIANTS; v++) {
                    const x = (ti * VARIANTS + v) * TILE;
                    const source = t === 'forest' && this.forestTiles ? this.woodland.get(`forest:${v % 4}`)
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
            const forest = c.getImageData(0, 0, TILE, TILE);
            for (const terrain of EDGE_TERRAINS) {
                const ground = c.getImageData(TERRAINS.indexOf(terrain) * VARIANTS * TILE, 0, TILE, TILE);
                for (let mask = 1; mask < 16; mask++) {
                    const edge = new ImageData(new Uint8ClampedArray(forest.data), TILE, TILE);
                    for (let y = 0; y < TILE; y++)
                        for (let x = 0; x < TILE; x++) {
                            const distances = [y, TILE - 1 - x, TILE - 1 - y, x];
                            const distance = Math.min(...distances.filter((_, side) => mask & (1 << side)));
                            const reach = 3 + (x * 11 + y * 7) % 4;
                            if (distance >= reach)
                                continue;
                            const i = (y * TILE + x) * 4;
                            edge.data.set(ground.data.subarray(i, i + 4), i);
                        }
                    const index = edgeIndex(terrain, mask);
                    c.putImageData(edge, (index % TILE_COLUMNS) * TILE, Math.floor(index / TILE_COLUMNS) * TILE);
                }
            }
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
                const edge = this.forestTiles && terrain === 'forest' ? forestEdge(world, x, y) : undefined;
                row.push(edge ? edgeIndex(edge.terrain, edge.mask) :
                    TERRAINS.indexOf(terrain) * VARIANTS + Math.floor(random(world.seed, 'tile', x, y) * VARIANTS));
            }
            data.push(row);
        }
        const map = scene.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
        map.createLayer(0, map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0), cx * span, cy * span).setDepth(-1);
        const ims = new Map();
        const small = [];
        for (const e of world.chunk(cx, cy)) {
            const tree = e.kind === 'tree', look = tree ? treeLook(e) : undefined;
            const key = look?.shape ? `${look.shape}${e.variant % 2}` : `entity:${e.kind}${e.variant}`;
            const pilot = this.pilotTree && key === PILOT_TREE;
            // The atlas stone is a tile-sized boulder; a pick-up stone uses the small code sprite (scale review 2026-12-06).
            const artKey = e.kind !== 'stone' && this.woodland?.has(key) ? key : undefined;
            const art = artKey ? this.woodland.get(artKey) : undefined;
            if (!pilot && !art && !scene.textures.exists(key))
                scene.textures.addCanvas(key, look?.shape === 'palm' ? palmSprite(e.variant % 2) : look?.shape === 'slender' ? slenderSprite(e.variant % 2) : sprite(e));
            const k = tree ? TREE_SCALE : 1, shape = look?.shape && TREE_SHAPES[look.shape];
            const w = art ? art.width : shape ? shape.w : tree ? 72 : 48;
            let ax = art ? art.pivotX * art.width : shape ? shape.ax : tree ? 36 : 24;
            const ay = (art ? art.pivotY * art.height : shape ? shape.ay : tree ? 57 : 30) * k;
            if (look?.mirror)
                ax = w - ax; // flipX mirrors around the frame, so the trunk anchor mirrors too
            ax *= k;
            const image = scene.add.image(Math.round(e.x - ax), Math.round(e.y - ay), art ? WOODLAND : pilot ? PILOT : key, art ? artKey : pilot ? key : undefined);
            if (look)
                image.setFlipX(look.mirror).setTint(look.tint);
            if (SMALL_THINGS.includes(e.kind))
                small.push([e, image.setAlpha(0)]);
            ims.set(e.id, image.setOrigin(0).setScale(k).setDepth(e.y).setVisible(!isRemoved(removed, e)));
        }
        this.loaded.set(cy * CHUNKS + cx, { key: `${cx},${cy}`, map, ims, small });
    }
    /** Is the image's own pixel at world point (x, y) visible? Handles scale and flipX. */
    opaqueAt(im, x, y) {
        let lx = Math.floor((x - im.x) / im.scaleX), ly = Math.floor((y - im.y) / im.scaleY);
        const f = im.frame;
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
        const span = TILE * CHUNK, pad = 72 * TREE_SCALE; // tree sprites reach up to 57 px above / 36 px beside their anchor, times TREE_SCALE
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
        const origin = cameraOrigin(view, p.x, p.y);
        const target = lockedTarget ? sim.targetById(lockedTarget) : sim.target();
        const span = Math.max(this.w, this.h) / view.zoom;
        const fires = sim.placedNear(p.x, p.y, span).filter(q => sim.lit(q)).map(q => ({ x: Math.round((q.x - origin.x) * view.zoom), y: Math.round((q.y - origin.y) * view.zoom) }));
        this.shadeFor(s, p, origin, sim.night(), fires, sim.torch());
        const sky = sim.weather();
        if (this.rainEl.dataset.sky !== sky)
            this.rainEl.dataset.sky = sky;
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
            for (const e of world.nearby(p.x, p.y, 80 * TREE_SCALE)) {
                if (e.kind !== 'tree')
                    continue;
                const im = this.image(e);
                if (!im)
                    continue;
                // Only when leaves are actually drawn over the explorer's body (not the frame's transparent margin).
                const hidesPlayer = p.y < e.y + 3 && BODY.some(([dx, dy]) => this.opaqueAt(im, p.x + dx, p.y + dy));
                if (hidesPlayer)
                    this.faded.push(im.setAlpha(.35));
            }
            const pose = `person:${s.facing}:${walking ? Math.floor(frame / 130) % 2 : 0}`;
            const pilot = this.pilotPerson && !walking && pose === PILOT_PERSON;
            const woodlandPose = walking ? pose : `person:${s.facing}:idle`;
            const woodland = this.woodland?.has(woodlandPose);
            this.player.setTexture(woodland ? WOODLAND : pilot ? PILOT : pose, woodland ? woodlandPose : pilot ? pose : undefined)
                .setOrigin(0).setScale(PERSON_SCALE).setPosition(Math.round(p.x - 12 * PERSON_SCALE), Math.round(p.y - 31 * PERSON_SCALE)).setDepth(p.y);
            this.syncPlaced(sim);
            const site = s.rescue.phase === 'window' ? sim.site() : undefined;
            this.marker?.setVisible(!!site);
            if (site)
                this.marker?.setPosition(Math.round(site.x - 24), Math.round(site.y - 30)).setDepth(site.y);
            this.ring.setVisible(!!target);
            if (target)
                this.ring.setPosition(target.x, target.y + 4);
        }
        return { view, origin, target, rebuilt };
    }
    syncPlaced(sim) {
        const scene = this.scene, s = sim.state, seen = new Set();
        const look = { branch: 'branch', stone: 'stone', fruit_red: 'fruit_red', fruit_yellow: 'fruit_yellow', sharp_stone: 'pile', compass: 'pile', knife: 'pile', field_guide: 'pile', first_aid_kit: 'pile', bottle: 'pile', bottle_raw: 'pile', bottle_boiled: 'pile', backpack: 'pile', fruit_red_dried: 'pile', fruit_yellow_dried: 'pile', rope: 'pile', forage_kit: 'pile', bandage: 'pile', gloves: 'pile', boots: 'pile', fiber: 'pile', cordage: 'pile', flashlight: 'pile', matches: 'pile' };
        for (const c of this.loaded.values())
            for (const p of s.placed[c.key] ?? []) {
                seen.add(p.id);
                const kind = p.kind === 'pile' ? look[p.item] : p.kind, variant = p.kind === 'campfire' && sim.lit(p) ? 1 : 0, key = `placed:${kind}${variant}`;
                if (!scene.textures.exists(key))
                    scene.textures.addCanvas(key, sprite({ id: key, kind, x: 0, y: 0, radius: 0, variant }));
                const im = this.placed.get(p.id) ?? scene.add.image(0, 0, key).setOrigin(0);
                if (SMALL_THINGS.includes(p.kind))
                    im.setAlpha(fade(im.alpha, sim.sees(p.x, p.y)));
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
            this.shade.style.background = `radial-gradient(circle at ${px}px ${py}px, rgba(14,23,16,0) 90px, rgba(14,23,16,.27) ${outer}px)`;
            this.setMask(this.shade, '', false);
        }
        // Facing cone: ~100° clear ahead with soft 25° edges, darker behind; a small circle around the feet stays clear.
        // facing 0 = east, steps of 45° clockwise (screen y down); CSS conic 0deg = up, clockwise.
        const ahead = s.facing * 45 + 90, dark = night ? 'rgba(4,10,19,.5)' : 'rgba(10,18,12,.42)';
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
