import { GENERATOR_VERSION, TILE, CHUNK, chunkKeyAt, dist, isRemoved } from '../world/world.js';
import { BASECAMP, CARRY, ENTITIES, PERCEPTION, SMALL_THINGS, FACILITIES, ITEMS, PICKUP_MS, POISON, RECIPES, RESCUE_CONFIRM_MS, SKILL_TIME_STEP, SPOIL, STOKE_MS, IGNITE, WEATHER, STORM_WARN_MS, WET, BOAR, BOAR_NIGHT, NIGHT_RAID, BRANCH_FALL, LIGHTNING, FOG, DIFFICULTY, LEECH, COOK_MS, FLOOD, DRIFT, WRECK, RADIO, FISH, TIDE, COCONUT, MOSQUITO, TURTLE, MONKEY, SNAKE, MATE, BOTTLE, BOTTLE_Q_MS, bottleId, CHILL, HEAT, GEAR, BANDAGE, WEAR, FLASHLIGHT, TORCH, TAG_LABEL, TREAT, TRIP, WATER_RISK, obj } from '../content/content.js';
import { add, hasTool, load, noRoom, overloaded, pickInputs, room, take } from './inventory.js';
import { random } from '../core/rng.js';
import { DEATH_CAUSE, MAX, START, critical, drain, levels, speedFactor, symptoms, worsened } from './body.js';
import { schedule, takeDue } from '../core/events.js';
import { ATTR, PROFESSIONS, allocationProblem, baseAttributes, finalAttribute } from '../content/professions.js';
import { addInjury, bleeding, festering, healInjuries, hurt, INFECT, injurySymptoms, walkFactor, workFactor, INJURY, PART_LABEL } from './injury.js';
import { TRAITS, traitProblem } from '../content/traits.js';
import { VOICE } from '../content/voice.js';
import { VIEWPOINT_REVEAL, WALK_REVEAL, cellOf, emptyMap, explored, reveal } from './map.js';
/** Fixed simulation step: 30 steps per real second while the game runs. */
export const STEPS_PER_SECOND = 30, STEP = 1 / STEPS_PER_SECOND;
/** Integer game milliseconds advanced per step: 86,400,000 ms / (dayMinutes * 60 s * 30 steps). */
export function gameMsPerStep(dayMinutes) {
    const ms = 86_400_000 / (dayMinutes * 60 * STEPS_PER_SECOND);
    if (!Number.isInteger(ms))
        throw Error(`하루 ${dayMinutes}분은 정수 tick으로 표현할 수 없음`);
    return ms;
}
/** Bump when action/physiology/time rules change results for the same inputs. v2: timed actions + event queue. v3: rescue state machine. v4: physiology, eat/drink, rest/sleep. v5: carrying limits, drop/pickup, crafting, facilities. v6: professions (skills, knowledge, gear), food poisoning, first aid, bearings. v7: explored map, viewpoints, tripping/sprain. v8: attributes (carry, drain, trip, work time, identification), free skill points. v9: traits. v10: injuries by body part (sprain/cut/bruise, bleeding, slower walking/handwork). v11: untreated water risk, fill/boil. v12: expedition camp search. v13: backpack storage. v14: perception (dark reach, smoke cue). v15: branch bed. v16: perishable fruit, drying. v17: wound infection. v18: profession gear effects (rope, forage kit, bandage). v19: worn gear slots (pack works worn, gloves, boots). v20: fibre from bushes (cutting tool), cordage. v21: tool wear (sharp stones break). v22: flashlight. v23: fruit regrows. v24: pick-up stones no longer block walking. v25: night reach fades with distance from a lit fire; small things are seen (and targeted) only ahead and in light. v26: fires must be lit (match or bow drill). v27: weather (rain/storm: fires, wetness). v28: catching rain. v29: chill (wet at night/storm), hypothermia. v30: danger also stops long (compressed) work. v31: a nearly full body drinks half a bottle. v32: leeches, boars (charge, hunting with a spear), raw meat and cooking; the rescue confirm is never compressed. v33: fords swell after storms. v34: rain gear. v35: monkeys raid food piles, caches guard them. v36: snake bites when gathering in bushes. v37: an injured expedition mate (aid, death, belongings). v38: boar signs before an encounter. v39: storms wash things up on fords and beaches. v40: AIR scenario (start by the crash wreck, hurt; wreck search); hunt skill and tracking knowledge. v41: MIL special mode (no timer until a radio call from high ground). v42: fishing. v43: bottles fill and drink in quarters (drink only what the body needs); rain is caught by an installed collector, not a held bottle. v54: tides; clams dug at low tide. v55: climbing palms for coconuts. v56: mosquito fever by water at night. v57: storm waves take piles left on the beach. v58: hard starts with a bruised leg. v59: lightning on high ground in a storm. v60: stars give the bearing on a clear night (navigation 1+). v61: crows circle over the dead mate. v62: fishing from the beach. v63: torches (a burning one keeps boars off). v64: sea turtles lay eggs on the beach at night. v65: sleeping at the water's edge at high tide soaks you. v66: fish traps. */
export const RULES_VERSION = 66;
/** Bump when item/entity definitions (ids, meaning) change. v2: typed item ids (fruit -> fruit_unknown), POI kinds. v3: food/drink values. v4: sharp stone, recipes, facilities. v5: two fruit species, starting gear, professions. v6: bottles (empty/raw/boiled). v7: expedition camp, its loot table. v8: backpack. v9: branch bed. v10: perishable fruit, dried fruit. v11: rope, forage kit, bandage. v12: wear slots, gloves, boots. v13: fibre, cordage, bush gathering. v14: sharp stone break chance. v15: flashlight. v16: fruit regrowth time. v17: matches, ignition. v18: weather odds, wetness. v19: rain catch time; boiled bottle reads as clean water. v20: chill rates. v21: half bottles. v22: palm, survey-facility landmarks (setting). v23: spear, meat, boar, leech values. v24: flood time. v25: poncho, leaf cape, jungle hat. v26: cache, monkey odds. v27: snake odds. v28: expedition mate. v29: boar sign distance. v30: storm wash-up (DRIFT). v31: radio, fishing line, fish. v32: bottle quarters, rain collector. v33: clams, tide. v34: coconut. v35: torch. v36: turtle egg. v37: fish trap. */
export const CONTENT_VERSION = 37;
/** Only the 20-minute day is implemented and validated (GDD G03; fixed for P1, decision 2026-12-05). */
export const SUPPORTED_DAY_MINUTES = [20];
/** Base walking speed, world px per real second (P0 movement model). */
export const WALK_SPEED = 82;
const HOUR = 3_600_000;
/** EXP rescue (GDD G02 [합의]): request accepted at start, 168 game h wait, then a 72 game h window. */
export const RESCUE_WAIT_MS = 168 * HOUR, RESCUE_WINDOW_MS = 72 * HOUR;
/** [임시] Site choice: base-character walk from where the player stands when the window opens (decide/tune in P1 testing). */
export const SITE_MIN_MS = 2 * HOUR, SITE_MAX_MS = 12 * HOUR;
/** Rest and sleep run with compressed time (GDD G03, TDD T03). */
export const COMPRESSED = ['rest', 'sleep'];
/** Work this long or longer also runs with compressed time (GDD: 장시간 작업 압축) [임시]. */
export const LONG_ACTION_MS = 600_000;
// The rescue confirm stays real time: the last minutes of a run are meant to be felt, and can be called off.
export const compressed = (a) => !!a && (COMPRESSED.includes(a.kind) || (a.kind !== 'signal' && a.endMs - a.startMs >= LONG_ACTION_MS));
/** Largest single physiology step while compressed: one game minute (keeps linear-threshold error small). */
const CHUNK_MS = 60_000;
/** Run identity, not game randomness. getRandomValues also works on insecure LAN http, unlike randomUUID. */
export function newRunId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
}
export function newConfig(seed, runId = newRunId(), professionId = 'guide', character) {
    const p = PROFESSIONS[professionId], c = character ?? { attributes: baseAttributes(), skills: p.skills };
    const why = allocationProblem(professionId, c.attributes, c.skills) || traitProblem(c.traits ?? []);
    if (why)
        throw Error('캐릭터 배분 오류: ' + why);
    return { runId, seed, generatorVersion: GENERATOR_VERSION, rulesVersion: RULES_VERSION, contentVersion: CONTENT_VERSION, dayMinutes: 20, startMinuteOfDay: 8 * 60, scenarioId: p.scenario, professionId, skills: { ...c.skills }, attributes: { ...c.attributes }, traits: [...(c.traits ?? [])], difficulty: c.difficulty ?? 'normal', ...(c.hideSite ? { hideSite: true } : {}) };
}
/**
 * Starting gear (spec §6): one roll per candidate on the run's game RNG (seed + runId + index), so the result never
 * depends on roll order or reloads. Label-only candidates (items not in this build) are never given.
 */
export function startingGear(c) {
    const bag = {};
    PROFESSIONS[c.professionId].gear.forEach((g, i) => {
        if (g.item && random(c.seed, c.runId, 'gear', i) < g.chance)
            add(bag, g.item, g.n ?? 1);
    });
    return bag;
}
/** [임시] The rescue craft over the site is heard this far while the window is open. */
const RESCUE_HEAR_TILES = 40;
const TRAP_WATER = ['water', 'ford', 'sea'];
const DIRECTIONS = ['동쪽', '북동쪽', '북쪽', '북서쪽', '서쪽', '남서쪽', '남쪽', '남동쪽'];
export function newState(world, runId, professionId = 'guide', character) {
    const openMs = RESCUE_WAIT_MS, closeMs = openMs + RESCUE_WINDOW_MS;
    // Window open/close are queued once at start (seq 1, 2): the close beats any action completing at the same ms.
    const config = newConfig(world.seed, runId, professionId, character), mil = config.scenarioId === 'MIL';
    // MIL: no timer until the radio call is accepted (GDD G02); its events are queued then.
    const events = mil ? [] : [{ at: openMs, seq: 1, type: 'rescueOpen' }, { at: closeMs, seq: 2, type: 'rescueClose' }];
    const c = cellOf(world.start.x, world.start.y), bag = startingGear(config);
    // Starting gear that is worn goes on the body (one per slot).
    const worn = {};
    for (const k of Object.keys(bag)) {
        const slot = ITEMS[k].wear;
        if (slot && !worn[slot]) {
            worn[slot] = k;
            take(bag, k, 1);
        }
    }
    const ages = Object.fromEntries(Object.keys(bag).filter(k => ITEMS[k].spoilMs).map(k => [k, Array(bag[k]).fill(0)]));
    const air = config.scenarioId === 'AIR' ? airStart(world, config) : undefined;
    const bruise = DIFFICULTY[config.difficulty ?? 'normal'].startBruise ? [hurt(random(config.seed, config.runId, 'startBruise') < .5 ? 'legL' : 'legR', 'bruise')] : [];
    return {
        config, lifecycle: 'active', rescue: mil ? { phase: 'unrequested', requestMs: 0, openMs: 0, closeMs: 0, siteId: null } : { phase: 'waiting', requestMs: 0, openMs, closeMs, siteId: null }, outcome: null, body: { ...START, water: DIFFICULTY[config.difficulty ?? 'normal'].startWaterH * 3_600_000 }, injuries: air?.injuries ?? bruise, campLooted: false, campNoticed: !!air,
        ...(air?.at ?? world.start), elapsedMs: 0, activeTicks: 0, distance: 0, removed: {}, placed: {}, bag, ages, worn, battery: FLASHLIGHT.batteryMs, wet: 0, chill: 0, regrowAt: {}, animals: [], culled: {}, mate: 'unheard', action: null, events, nextSeq: 3, revision: 0, facing: 4, map: reveal(emptyMap(), c.cx, c.cy, WALK_REVEAL)
    };
}
/** AIR (P4 기본안): wake a few tiles from the wreck (first open spot around it), with one crash injury (run RNG). */
function airStart(world, c) {
    const w = world.baseCamp, r = WRECK.startTiles * TILE;
    const at = w && [2, 1, 3, 0, 4, 5, 6, 7].map(d => ({ x: Math.round(w.x + Math.cos(d * Math.PI / 4) * r), y: Math.round(w.y + Math.sin(d * Math.PI / 4) * r) }))
        .find(p => !world.blocked(p.x, p.y, {}) && world.reachable(Math.floor(p.x / TILE), Math.floor(p.y / TILE)));
    const parts = Object.keys(PART_LABEL), part = parts[Math.floor(random(c.seed, c.runId, 'crash', 'part') * parts.length)];
    const kind = random(c.seed, c.runId, 'crash', 'kind') < WRECK.cut ? 'cut' : 'bruise';
    return { at: at ?? world.start, injuries: [hurt(part, kind)] };
}
export class Simulation {
    world;
    state;
    msPerStep;
    constructor(world, state) {
        this.world = world;
        this.state = state;
        if (world.seed !== state.config.seed)
            throw Error('월드 시드와 회차 설정 불일치');
        this.msPerStep = gameMsPerStep(state.config.dayMinutes);
    }
    /** Advance exactly one fixed step; returns messages for the player. Callers accumulate real time; never call while paused. */
    tick(dx, dy) {
        if (!Number.isFinite(dx) || !Number.isFinite(dy) || this.state.lifecycle !== 'active')
            return [];
        const messages = [];
        const dt = STEP;
        const len = Math.hypot(dx, dy);
        if (len > 1) {
            dx /= len;
            dy /= len;
        }
        const s = this.state, moving = len > .05;
        this.follow(dt);
        if (moving) {
            // Moving cancels the running action (GDD G09: input release/cancel stops work immediately).
            if (s.action)
                messages.push(this.cancel());
            const speed = WALK_SPEED * Math.max(.4, speedFactor(s.body) * walkFactor(s.injuries)) * (overloaded(s.bag, this.limits()) ? .75 : 1) * (this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) === 'mud' ? .62 : 1);
            const ox = s.x, oy = s.y;
            const x = s.x + dx * speed * dt, y = s.y + dy * speed * dt;
            if (!this.stopped(s, x, s.y))
                s.x = x;
            if (!this.stopped(s, s.x, y))
                s.y = y;
            if (s.x === ox && s.y === oy && this.floodWarn !== Math.floor(s.elapsedMs / 600_000) && this.swollen(s, x, y)) {
                this.floodWarn = Math.floor(s.elapsedMs / 600_000);
                messages.push('물이 불어 여울을 건널 수 없다. 물이 빠질 때까지 기다려야 한다.');
            }
            s.distance += Math.hypot(s.x - ox, s.y - oy);
            s.facing = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
        }
        s.activeTicks++;
        const minute = Math.floor(s.elapsedMs / 60_000);
        messages.push(...this.step(this.msPerStep, !moving ? 'idle' : overloaded(s.bag, this.limits()) ? 'haul' : 'walk'));
        if (moving && s.lifecycle === 'active') {
            const c = cellOf(s.x, s.y), key = c.cy * 1024 + c.cx;
            if (key !== this.cell) {
                this.cell = key;
                s.map = reveal(s.map, c.cx, c.cy, WALK_REVEAL);
            }
            if (Math.floor(s.elapsedMs / 60_000) !== minute)
                messages.push(...this.trip(), ...this.smoke(), ...this.leech(), ...this.groan(), ...this.crows(), ...this.signs());
        }
        if (s.lifecycle === 'active') {
            if (Math.floor(s.elapsedMs / 60_000) !== minute)
                this.populate();
            messages.push(...this.boars(dt));
        }
        return messages;
    }
    /** Last 10-game-minute slot the flood notice was shown (not saved: only spaces out a message). */
    floodWarn = -1;
    /** [임시] Fords swell in a storm and until FLOOD.afterMs after it (the weather schedule is fixed by the seed). */
    flooded(atMs = this.state.elapsedMs) {
        return this.weather(atMs) === 'storm' || this.weather(atMs - FLOOD.afterMs) === 'storm';
    }
    /** Moving from `from` to (x, y) would wade into a swollen ford (one already in the water may wade out). */
    swollen(from, x, y) {
        const at = (px, py) => this.world.terrain(Math.floor(px / TILE), Math.floor(py / TILE));
        return at(x, y) === 'ford' && at(from.x, from.y) !== 'ford' && this.flooded();
    }
    stopped(from, x, y) {
        return this.world.blocked(x, y, this.state.removed) || this.swollen(from, x, y);
    }
    /** Boar home of a chunk, fixed by the world seed (forest, mud or clearing on the main landmass, away from the start). */
    boarHome(cx, cy) {
        if (random(this.world.seed, 'boarHome', cx, cy) >= BOAR.chance)
            return undefined;
        const tx = cx * CHUNK + CHUNK / 2, ty = cy * CHUNK + CHUNK / 2, home = { x: (tx + .5) * TILE, y: (ty + .5) * TILE };
        if (!['forest', 'mud', 'clearing'].includes(this.world.terrain(tx, ty)) || !this.world.reachable(tx, ty) || dist(home, this.world.start) < 24 * TILE)
            return undefined;
        return home;
    }
    /** Track boars whose homes are near; forget far ones (one chunk of slack so they do not flicker). Each game minute. */
    populate() {
        const s = this.state, span = TILE * CHUNK, pcx = Math.floor(s.x / span), pcy = Math.floor(s.y / span), R = BOAR.activeChunks;
        for (const [id, until] of Object.entries(s.culled))
            if (until <= s.elapsedMs)
                delete s.culled[id];
        s.animals = s.animals.filter(a => Math.max(Math.abs(Math.floor(a.hx / span) - pcx), Math.abs(Math.floor(a.hy / span) - pcy)) <= R + 1);
        for (let cy = pcy - R; cy <= pcy + R; cy++)
            for (let cx = pcx - R; cx <= pcx + R; cx++) {
                const id = `boar:${cx}:${cy}`;
                if (s.animals.some(a => a.id === id) || s.culled[id])
                    continue;
                const home = this.boarHome(cx, cy);
                // Never appears in plain sight: a boar shows up at its home only while the player is not standing by it.
                if (home && dist(s, home) > BOAR.calmTiles * TILE)
                    s.animals.push({ id, kind: 'boar', ...home, hx: home.x, hy: home.y, mode: 'wander', dir: 0, untilMs: s.elapsedMs });
            }
    }
    /**
     * [임시] The tended mate walks after the explorer (a little faster, so it catches up) and stops two tiles short.
     * shortcut: no path finding; when stuck far behind (> MATE.followLeapTiles) it steps out of the trees onto the explorer's
     * spot, so it never gets lost. Upgrade to path finding if that shows.
     */
    follow(dt) {
        const s = this.state, m = s.mate === 'helped' ? s.mateAt : undefined;
        if (!m)
            return;
        const d = dist(s, m);
        if (d <= MATE.followTiles * TILE)
            return;
        const dir = Math.atan2(s.y - m.y, s.x - m.x), step = WALK_SPEED * MATE.followSpeed * dt, x = m.x + Math.cos(dir) * step, y = m.y + Math.sin(dir) * step;
        const ox = m.x, oy = m.y;
        if (!this.stopped(m, x, m.y))
            m.x = x;
        if (!this.stopped(m, m.x, y))
            m.y = y;
        if (m.x === ox && m.y === oy && d > MATE.followLeapTiles * TILE) {
            m.x = s.x;
            m.y = s.y;
        } // the explorer's own spot is always walkable
    }
    moveAnimal(a, dir, len) {
        const x = a.x + Math.cos(dir) * len, y = a.y + Math.sin(dir) * len;
        if (this.stopped(a, x, y))
            return false;
        a.x = x;
        a.y = y;
        return true;
    }
    /**
     * [임시] Boar behaviour, every fixed step (real seconds `dt`): wander near home; a player within alertTiles gets a warning;
     * coming closer (or lingering) brings a charge; a hit hurts a leg, then it runs off. A lit fire near the player keeps it away.
     */
    boars(dt) {
        const s = this.state, out = [], now = s.elapsedMs, seed = s.config.seed, run = s.config.runId;
        const safe = this.placedNear(s.x, s.y, FACILITIES.campfire.radiusTiles * TILE).some(p => this.lit(p)) || this.flame(); // a flame in hand keeps them off too
        const flee = (a) => { a.mode = 'flee'; a.untilMs = now + BOAR.fleeMs; };
        const k = this.night() ? BOAR_NIGHT : 1, alertR = BOAR.alertTiles * k * TILE, chargeR = BOAR.chargeTiles * k * TILE;
        for (const a of s.animals) {
            const d = dist(s, a), toward = Math.atan2(s.y - a.y, s.x - a.x);
            if (a.mode === 'wander') {
                if (d < alertR && !safe) {
                    a.mode = 'alert';
                    a.untilMs = now + BOAR.alertMs;
                    out.push('멧돼지가 콧김을 내뿜으며 이쪽을 노려본다. 물러나는 게 좋겠다.');
                    this.see('boar');
                    continue;
                }
                if (now >= a.untilMs) {
                    a.dir = Math.hypot(a.x - a.hx, a.y - a.hy) > BOAR.rangeTiles * TILE ? Math.atan2(a.hy - a.y, a.hx - a.x) : random(seed, run, 'boarDir', a.id, now) * Math.PI * 2;
                    a.untilMs = now + 144_000 + Math.floor(random(seed, run, 'boarWalk', a.id, now) * 216_000);
                }
                if (!this.moveAnimal(a, a.dir, BOAR.wanderSpeed * dt))
                    a.untilMs = now;
            }
            else if (a.mode === 'alert') {
                if (safe)
                    flee(a);
                else if (d < chargeR || (now >= a.untilMs && d < alertR)) {
                    a.mode = 'charge';
                    a.untilMs = now + BOAR.chargeMs;
                    out.push('멧돼지가 달려든다!');
                }
                else if (d > BOAR.calmTiles * TILE || now >= a.untilMs) {
                    a.mode = 'wander';
                    a.untilMs = now;
                }
            }
            else if (a.mode === 'charge') {
                if (d < 20) {
                    out.push(this.gored(a));
                    flee(a);
                }
                else if (now >= a.untilMs || safe)
                    flee(a);
                else
                    this.moveAnimal(a, toward, BOAR.chargeSpeed * dt);
            }
            else if (now >= a.untilMs) {
                a.mode = 'wander';
                a.untilMs = now;
            }
            else
                this.moveAnimal(a, toward + Math.PI, BOAR.fleeSpeed * dt);
        }
        return out;
    }
    /** A charging boar hits: a bruised (or torn) leg, one roll per hit (run RNG). Any work is interrupted. */
    gored(a) {
        const s = this.state, r = random(s.config.seed, s.config.runId, 'gore', a.id, s.elapsedMs);
        const part = random(s.config.seed, s.config.runId, 'goreSide', a.id, s.elapsedMs) < .5 ? 'legL' : 'legR', kind = r < BOAR.bruise ? 'bruise' : 'cut';
        s.injuries = addInjury(s.injuries, hurt(part, kind, kind === 'cut' && this.dirty()));
        if (s.action)
            this.cancel();
        return kind === 'bruise' ? `멧돼지에게 받혀 ${PART_LABEL[part]}에 멍이 들었다.` : `멧돼지 엄니에 ${PART_LABEL[part]}이 찢겼다.`;
    }
    /** [임시] Leeches in mud and fords: one roll per game minute walked there (run RNG); boots halve it. */
    leech() {
        const s = this.state, t = this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)), minute = Math.floor(s.elapsedMs / 60_000);
        if (t !== 'mud' && t !== 'ford')
            return [];
        if (random(s.config.seed, s.config.runId, 'leech', minute) >= LEECH.chance * this.threat() * (s.worn.feet ? LEECH.boots : 1))
            return [];
        const part = random(s.config.seed, s.config.runId, 'leechLeg', minute) < .5 ? 'legL' : 'legR';
        s.injuries = addInjury(s.injuries, { ...hurt(part, 'cut', this.dirty()), healMs: LEECH.healMs, bleedMs: LEECH.bleedMs });
        this.see('leech');
        return [`${PART_LABEL[part]}에 거머리가 붙어 피를 빨았다. 떼어 냈지만 피가 잘 멎지 않는다.`];
    }
    /** Last map cell revealed by walking (not saved: revealing is idempotent). */
    cell = -1;
    /** Dark: night hours and no lit campfire nearby (TRIP). */
    dark() {
        return this.unlit() && !this.torch();
    }
    /** Night away from a lit fire (before any flashlight). */
    unlit() {
        const s = this.state;
        if (!this.night())
            return false;
        return !this.placedNear(s.x, s.y, FACILITIES.campfire.radiusTiles * TILE).some(p => p.kind === 'campfire' && this.lit(p));
    }
    /** A light in hand is on: dark around, awake (resting or sleeping puts it out), and a flashlight with battery or a torch kept dry. */
    torch() {
        return !(this.state.action && COMPRESSED.includes(this.state.action.kind)) && this.unlit() && (this.flashlightOn() || this.torchOn());
    }
    flashlightOn() {
        return !!this.state.bag.flashlight && this.state.battery > 0;
    }
    /** A torch is burning in hand (not the flashlight). */
    flame() {
        return this.torch() && !this.flashlightOn();
    }
    /** The flashlight is used first; a torch burns only when there is none (rain puts it out). */
    torchOn() {
        return !this.flashlightOn() && !!this.state.bag.torch_wood && !this.raining();
    }
    /** Reach within which things can be told apart and used: shorter in the dark, perception and traits adjust it. */
    /** Morning fog: early hours after rain in the night before, while the sky is not raining now. */
    foggy(atMs = this.state.elapsedMs) {
        const c = this.state.config, hour = Math.floor((c.startMinuteOfDay + Math.floor(atMs / 60_000)) % 1440 / 60);
        if (hour < FOG.from || hour >= FOG.to || this.raining(atMs))
            return false;
        for (let t = atMs - FOG.lookbackMs; t < atMs; t += WEATHER.blockMs)
            if (t >= 0 && this.raining(t))
                return true;
        return false;
    }
    reach() {
        if (!this.dark())
            return Math.round(PERCEPTION.reach * (this.foggy() ? FOG.reach : 1));
        const dark = Math.max(12, (PERCEPTION.darkReach + PERCEPTION.perDark * (this.attr('PER') - ATTR.base)) * this.trait('darkSight'));
        return Math.round(dark + (PERCEPTION.reach - dark) * this.glow());
    }
    /** Weather at a game time (default now): fixed per 3 h block by the world seed; afternoons rain more. */
    weather(atMs = this.state.elapsedMs) {
        const c = this.state.config, abs = c.startMinuteOfDay * 60_000 + atMs, block = Math.floor(abs / WEATHER.blockMs);
        const hour = Math.floor(block * WEATHER.blockMs / 3_600_000) % 24, odds = WEATHER.odds[hour >= 12 && hour < 18 ? 'afternoon' : 'day'];
        let r = random(c.seed, 'weather', block), i = 0;
        while (i < 3 && r >= odds[i])
            r -= odds[i++];
        return ['clear', 'cloudy', 'rain', 'storm'][i];
    }
    raining(atMs) {
        const w = this.weather(atMs);
        return w === 'rain' || w === 'storm';
    }
    /** A shelter stands over (x, y) within `tiles`. */
    roofed(x, y, tiles) {
        return this.placedNear(x, y, tiles * TILE).some(p => p.kind === 'shelter' && dist({ x, y }, p) <= tiles * TILE);
    }
    /** A storm just ended: maybe leave a few things on a ford/beach tile near the explorer (once per storm, run RNG). */
    washUp() {
        const s = this.state, key = Math.floor(s.elapsedMs / WEATHER.blockMs), roll = (what, i = 0) => random(s.config.seed, s.config.runId, 'drift', what, key, i);
        if (roll('chance') >= DRIFT.chance)
            return [];
        const cx = Math.floor(s.x / TILE), cy = Math.floor(s.y / TILE), spots = [];
        for (let ty = cy - DRIFT.tiles; ty <= cy + DRIFT.tiles; ty++)
            for (let tx = cx - DRIFT.tiles; tx <= cx + DRIFT.tiles; tx++) {
                const x = (tx + .5) * TILE, y = (ty + .5) * TILE;
                if (['ford', 'sand'].includes(this.world.terrain(tx, ty)) && !this.world.blocked(x, y, s.removed) && dist(s, { x, y }) > 2 * TILE)
                    spots.push({ x, y });
            }
        if (!spots.length)
            return [];
        const at = spots[Math.floor(roll('spot') * spots.length)];
        let n = 0;
        DRIFT.loot.forEach((l, i) => {
            if (roll('loot', i) >= l.chance)
                return;
            this.addPlaced({ id: `pile:${s.nextSeq++}`, kind: 'pile', x: Math.round(at.x + (n % 2) * 10 - 5), y: Math.round(at.y + Math.floor(n / 2) * 8 - 4), item: l.item, n: l.n ?? 1 });
            n++;
        });
        return n ? ['불어난 물이 무언가를 물가로 실어 온 것 같다.'] : [];
    }
    /** [임시] A storm's waves take whatever was left lying on the beach by the sea (TIDE.seaTiles). */
    surge() {
        const s = this.state, gone = Object.values(s.placed).flat().filter(p => p.kind === 'pile' && this.shore(p.x, p.y));
        gone.forEach(p => this.removePlaced(p));
        return gone.some(p => dist(s, p) < 12 * TILE) ? ['파도가 모래밭까지 밀려와 내려놓은 물건을 쓸어 갔다.'] : [];
    }
    /** One step of weather: announce changes, burn or drown open fires, wet or dry the explorer. */
    rain(before, ms) {
        const s = this.state, now = this.weather(), out = [];
        if (now !== before)
            out.push({ clear: '하늘이 개었다.', cloudy: '구름이 몰려왔다.', rain: '비가 내리기 시작했다.', storm: '폭우가 쏟아진다.' }[now]);
        if (before === 'storm' && now !== 'storm')
            out.push(...this.washUp());
        if (now === 'storm' && before !== 'storm')
            out.push(...this.surge());
        if (now === 'rain' || now === 'storm')
            for (const list of Object.values(s.placed))
                for (const p of list) {
                    if (p.kind !== 'campfire' || !this.lit(p) || this.roofed(p.x, p.y, WEATHER.fireShelterTiles))
                        continue;
                    p.fuelUntilMs = now === 'storm' ? s.elapsedMs : p.fuelUntilMs - ms; // rain: burns twice as fast
                    if (!this.lit(p) && dist(s, p) < 8 * TILE)
                        out.push(now === 'storm' ? '폭우에 모닥불이 꺼졌다.' : '비에 모닥불이 꺼졌다.');
                }
        if (now === 'rain' || now === 'storm')
            for (const list of Object.values(s.placed))
                for (const p of list) {
                    const c = FACILITIES.collector; // shortcut: catches under a shelter too; add a roof check if shelters ever block it
                    if (p.kind === 'collector')
                        p.rainMs = Math.min(c.capQ * c.rainMsPerQ, p.rainMs + ms * (now === 'storm' ? 2 : 1));
                }
        const was = s.wet, wetting = (now === 'rain' || now === 'storm') && !this.roofed(s.x, s.y, FACILITIES.shelter.radiusTiles);
        const byFire = this.placedNear(s.x, s.y, FACILITIES.campfire.radiusTiles * TILE).some(p => this.lit(p));
        const shed = Object.values(s.worn).reduce((f, id) => f * (1 - (ITEMS[id].rainproof ?? 0)), 1); // rain gear
        s.wet = Math.round(Math.min(WET.maxMs, Math.max(0, s.wet + (wetting ? ms * (now === 'storm' ? WET.stormRate : 1) * shed : -ms * (byFire ? WET.fireDryRate : WET.dryRate)))));
        if (s.wet === WET.maxMs && was < WET.maxMs)
            out.push('흠뻑 젖었다.');
        if (!s.wet && was)
            out.push('옷이 다 말랐다.');
        const cold0 = s.chill, cooling = s.wet >= WET.maxMs / 2 && (this.night() || now === 'storm') && !byFire;
        const roof = this.roofed(s.x, s.y, FACILITIES.shelter.radiusTiles) ? CHILL.shelterRate : 1;
        s.chill = Math.round(Math.min(CHILL.maxMs, Math.max(0, s.chill + (cooling ? ms * (s.wet / WET.maxMs) * (now === 'storm' ? CHILL.stormRate : 1) * roof : -ms * (byFire ? CHILL.fireWarmRate : CHILL.warmRate)))));
        if (s.chill >= CHILL.maxMs / 2 && cold0 < CHILL.maxMs / 2)
            out.push('몸이 덜덜 떨린다. 마르고 따뜻한 곳이 필요하다.');
        if (s.chill === CHILL.maxMs && cold0 < CHILL.maxMs) {
            out.push('체온이 위험하게 떨어졌다. 불을 피우거나 쉼터로 가야 한다.');
            if (compressed(s.action))
                this.cancel(); // danger wakes the sleeper / stops long work
        }
        if (!s.chill && cold0)
            out.push('몸이 따뜻해졌다.');
        return out;
    }
    /** In the midday sun: clear sky, 10–16 h, outside the forest shade and any roof (water drains HEAT.water times faster). */
    sunlit() {
        const s = this.state, hour = Math.floor((s.config.startMinuteOfDay + Math.floor(s.elapsedMs / 60_000)) % 1440 / 60);
        return hour >= HEAT.from && hour < HEAT.to && this.weather() === 'clear' && !HEAT.shade.includes(this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE))) && !this.sheltered();
    }
    /** Night hours (before any light source). */
    night() {
        const s = this.state, hour = Math.floor((s.config.startMinuteOfDay + Math.floor(s.elapsedMs / 60_000)) % 1440 / 60);
        return !(hour >= TRIP.nightTo && hour < TRIP.nightFrom);
    }
    /** Can the explorer see a small thing at (x, y)? Ahead within the cone and in light (day, flashlight, firelight, close by). */
    sees(x, y) {
        const s = this.state, d = Math.hypot(x - s.x, y - s.y);
        if (d <= PERCEPTION.near)
            return true;
        const off = Math.abs(((Math.atan2(y - s.y, x - s.x) * 180 / Math.PI - s.facing * 45) % 360 + 540) % 360 - 180);
        if (off > PERCEPTION.coneDeg / 2)
            return false;
        if (this.foggy() && d > PERCEPTION.torchSee)
            return false; // fog: small things vanish a few steps out
        if (!this.night() || d <= (this.torch() ? PERCEPTION.torchSee : PERCEPTION.nightSee))
            return true;
        const r = FACILITIES.campfire.radiusTiles * TILE;
        return this.placedNear(x, y, r * 1.5).some(p => this.lit(p) && dist({ x, y }, p) <= r * 1.5);
    }
    /** Fading firelight outside a lit fire's full radius: 1 at the radius, 0 at twice the radius (night only matters). */
    glow() {
        const s = this.state, r = FACILITIES.campfire.radiusTiles * TILE;
        let g = 0;
        for (const p of this.placedNear(s.x, s.y, 2 * r))
            if (this.lit(p))
                g = Math.max(g, Math.min(1, 2 - dist(s, p) / r));
        return g;
    }
    /** Indirect cue (GDD G07): smoke from the attacked camp, noticed once when close enough; perception widens it. */
    /** Where the injured mate lies: fixed by the world seed (reachable forest or clearing, MATE.min..maxTiles from the start). */
    mateSpot() {
        if (this.state.mate === 'helped' && this.state.mateAt)
            return this.state.mateAt;
        if (this.mateAt !== undefined)
            return this.mateAt ?? undefined;
        this.mateAt = null;
        const sx = this.world.start.x / TILE, sy = this.world.start.y / TILE;
        for (let i = 0; i < 300 && !this.mateAt; i++) {
            const a = random(this.world.seed, 'mateAngle', i) * Math.PI * 2, r = MATE.minTiles + random(this.world.seed, 'mateDist', i) * (MATE.maxTiles - MATE.minTiles);
            const x = Math.floor(sx + Math.cos(a) * r), y = Math.floor(sy + Math.sin(a) * r);
            if (this.world.reachable(x, y) && ['forest', 'clearing'].includes(this.world.terrain(x, y)) && !this.world.blocked((x + .5) * TILE, (y + .5) * TILE, {})
                && !this.world.nearby((x + .5) * TILE, (y + .5) * TILE, 3 * TILE).some(e => (e.kind === 'tree' || e.kind === 'palm') && Math.hypot(e.x - (x + .5) * TILE, e.y - (y + .5) * TILE) < 3 * TILE)) // in the open: not hidden under a canopy
                this.mateAt = { x: (x + .5) * TILE, y: (y + .5) * TILE };
        }
        return this.mateAt ?? undefined;
    }
    mateAt;
    /** Boars already read from their signs this session (not saved: a repeat after reloading only repeats a hint). */
    signed = new Set();
    /** Encounter chain, step 1: tracks and rooted soil warn of a boar before it notices you (once per boar, walking). */
    signs() {
        const s = this.state, near = s.animals.find(a => !this.signed.has(a.id) && a.mode === 'wander' && dist(s, a) <= BOAR.signTiles * (this.knows('tracking') || this.knows('zoology') ? BOAR.trackSigns : 1) * TILE && dist(s, a) > BOAR.alertTiles * TILE);
        if (!near)
            return [];
        this.signed.add(near.id);
        this.see('boar');
        return ['멧돼지 발자국과 파헤친 흙이 보인다. 가까이에 멧돼지가 있다.'];
    }
    /**
     * What the explorer can hear now and where it comes from (read-only: presentation plays it and marks it on screen, so
     * it also reads with the sound off). Boars grunt within twice the alert range or while alert/charging; the living
     * mate groans within MATE.hearTiles.
     */
    sounds() {
        const s = this.state, out = [];
        const site = s.rescue.phase === 'window' ? this.site() : undefined;
        if (site && dist(s, site) <= RESCUE_HEAR_TILES * TILE && dist(s, site) > 2 * TILE)
            out.push({ id: 'rotor', kind: 'rotor', x: site.x, y: site.y }); // the rescue craft circling the site
        if (this.mosquitoes())
            out.push({ id: 'mosquito', kind: 'mosquito', x: s.x + 20, y: s.y - 24 }); // right by the ear
        for (const a of s.animals)
            if (a.mode === 'charge' || a.mode === 'alert' || (a.mode === 'wander' && dist(s, a) <= BOAR.alertTiles * 2 * TILE))
                out.push({ id: a.id, kind: a.mode === 'charge' ? 'charge' : 'boar', x: a.x, y: a.y });
        const m = this.mateSpot();
        if (m && (s.mate === 'unheard' || s.mate === 'heard') && dist(s, m) <= MATE.hearTiles * TILE)
            out.push({ id: 'mate', kind: 'mate', x: m.x, y: m.y });
        return out;
    }
    /** A groan carries through the trees once you are within MATE.hearTiles of the living mate. */
    groan() {
        const s = this.state, m = this.mateSpot();
        if (!m || s.mate !== 'unheard' || dist(s, m) > MATE.hearTiles * TILE)
            return [];
        s.mate = 'heard';
        return ['어디선가 사람의 신음 소리가 들린다. 흩어진 동료일지도 모른다.'];
    }
    /** [임시] Over the dead mate, crows circle in daylight: seen from MATE.crowTiles, once per run (the codex mark). */
    crows() {
        const s = this.state, m = this.mateSpot();
        if (s.mate !== 'dead' || !m || this.night() || s.seen?.includes('crow') || dist(s, m) > MATE.crowTiles * TILE)
            return [];
        this.see('crow');
        const dx = m.x - s.x, dy = m.y - s.y, dir = DIRECTIONS[(Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) + 8) % 8];
        return [`${dir} 하늘에 까마귀 떼가 맴돈다. 무언가 쓰러져 있는 것 같다.`];
    }
    /** Give `list` (bag first, the rest at your feet: never lost); returns the labels. */
    hand(list) {
        const s = this.state;
        return list.map(({ item, n }) => {
            const k = Math.min(n, room(s.bag, item, this.limits()));
            if (k)
                this.gain(item, k);
            if (n > k)
                this.put(item, n - k);
            return `${ITEMS[item].label} ${n}`;
        });
    }
    smoke() {
        const s = this.state, c = this.world.baseCamp;
        if (!c || s.campNoticed || s.campLooted)
            return [];
        if (this.foggy() || dist(s, c) > (PERCEPTION.smokeTiles + PERCEPTION.perSmoke * (this.attr('PER') - ATTR.base)) * TILE)
            return [];
        s.campNoticed = true;
        return ['바람에 탄 냄새가 실려 온다. 습격당한 야영지가 가까운 것 같다.'];
    }
    /** One roll per walked game minute on rough ground (run RNG keyed by the minute: same run, same result). */
    trip() {
        const s = this.state;
        if (!TRIP.terrains.includes(this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE))))
            return [];
        const p = this.threat() * (this.dark() ? TRIP.dark : TRIP.day) * Math.max(0, 1 - TRIP.perSurvival * this.skill('survival')) * this.less('AGI') * this.trait('trip') * (this.dark() ? this.trait('tripDark') : 1) * (s.worn.feet ? WEAR.bootTrip : 1);
        if (random(s.config.seed, s.config.runId, 'trip', Math.floor(s.elapsedMs / 60_000)) >= p)
            return [];
        // What the fall does: a sprained ankle, a bruised leg, or a hand cut on landing (one roll per fall, run RNG).
        const minute = Math.floor(s.elapsedMs / 60_000), r = random(s.config.seed, s.config.runId, 'tripHurt', minute), left = random(s.config.seed, s.config.runId, 'tripSide', minute) < .5;
        const [part, kind] = r < .5 ? [left ? 'footL' : 'footR', 'sprain'] : r < .8 ? [left ? 'legL' : 'legR', 'bruise'] : [left ? 'handL' : 'handR', 'cut'];
        s.injuries = addInjury(s.injuries, hurt(part, kind, this.dirty()));
        return [kind === 'sprain' ? `발을 헛디뎌 ${PART_LABEL[part]}을 삐었다.` : kind === 'bruise' ? `넘어져 ${PART_LABEL[part]}에 멍이 들었다.` : `넘어지며 짚은 ${PART_LABEL[part]}을 베였다.`];
    }
    /**
     * Compressed time for rest/sleep and long work (TDD T03): spends up to `budgetMs` game ms in steps of at most one game minute,
     * cut at the next queued event, so events land on their exact time and the result does not depend on how the
     * budget was split across frames. Returns messages and the unspent budget. Stops when the action ends.
     */
    compress(budgetMs) {
        const s = this.state, messages = [];
        while (s.lifecycle === 'active' && s.action && compressed(s.action)) {
            const chunk = Math.min(CHUNK_MS, s.events[0].at - s.elapsedMs);
            if (chunk > budgetMs)
                break;
            budgetMs -= chunk;
            messages.push(...this.step(chunk, s.action.kind === 'sleep' ? 'sleep' : s.action.kind === 'rest' ? 'rest' : 'idle'));
        }
        return { messages, left: budgetMs };
    }
    /** Advance game time by `ms` in `mode`: body first (death beats anything due at the same time), then due events. */
    step(ms, mode) {
        const s = this.state, messages = [], before = levels(s.body);
        const sky = this.weather();
        s.elapsedMs += ms;
        const hourAt = (t) => Math.floor((s.config.startMinuteOfDay + Math.floor(t / 60_000)) / 60);
        if (hourAt(s.elapsedMs) !== hourAt(s.elapsedMs - ms) && hourAt(s.elapsedMs) % 24 === TRIP.nightFrom)
            messages.push('해가 진다. 밤에는 멧돼지가 예민해지고 뱀과 발 헛디딤이 잦다. 불 곁이 안전하다.', ...(this.mosquitoes() ? ['물가에서 모기가 앵앵거린다. 모닥불 연기 곁이면 덜 문다.'] : []), `“${VOICE[s.config.professionId].night}”`);
        if (hourAt(s.elapsedMs) !== hourAt(s.elapsedMs - ms) && hourAt(s.elapsedMs) % 24 === TRIP.nightTo && s.elapsedMs > ms)
            messages.push('날이 밝았다.', `“${VOICE[s.config.professionId].dawn}”`);
        if (sky !== 'storm' && this.weather(s.elapsedMs + STORM_WARN_MS) === 'storm' && this.weather(s.elapsedMs - ms + STORM_WARN_MS) !== 'storm')
            messages.push('하늘이 검게 내려앉고 바람이 거세진다. 한 시간 안에 폭우가 온다. 쉼터와 불을 챙기고 높은 곳에서는 내려가야 한다.', `“${VOICE[s.config.professionId].storm}”`);
        if (this.lowTide() && !this.lowTide(s.elapsedMs - ms) && this.shore())
            messages.push('물이 빠지기 시작했다. 모래밭에서 조개를 캘 수 있다.');
        messages.push(...this.rain(sky, ms));
        if (Math.floor(s.elapsedMs / 3_600_000) !== Math.floor((s.elapsedMs - ms) / 3_600_000))
            messages.push(...this.monkeys(), ...this.raid(mode), ...this.branchFall(), ...this.lightning(), ...this.bites(), ...this.turtle(), ...this.floodTide(mode), ...this.traps());
        if ((s.mate === 'unheard' || s.mate === 'heard') && s.elapsedMs >= MATE.lastsMs)
            s.mate = 'dead'; // unfound in time: no news reaches the player
        for (const [key, at] of Object.entries(s.regrowAt))
            if (at <= s.elapsedMs) {
                const [chunk, id] = key.split('|');
                delete s.regrowAt[key];
                delete s.removed[chunk][id];
                if (!Object.keys(s.removed[chunk]).length)
                    delete s.removed[chunk];
            }
        if (this.torch() && this.flashlightOn()) {
            s.battery = Math.max(0, s.battery - ms);
            if (!s.battery)
                messages.push('손전등 배터리가 다 됐다.');
        }
        else if (this.torch()) {
            if (s.torchMs === undefined)
                messages.push('어두워 횃불에 불을 붙였다.');
            s.torchMs = (s.torchMs ?? TORCH.burnMs) - ms;
            if (s.torchMs <= 0) {
                this.lose('torch_wood', 1);
                if (s.bag.torch_wood)
                    s.torchMs = TORCH.burnMs;
                else
                    delete s.torchMs;
                messages.push(s.bag.torch_wood ? '횃불이 다 타서 새 횃불에 옮겨 붙였다.' : '횃불이 다 탔다.');
            }
        }
        const bled = bleeding(s.injuries), fever = festering(s.injuries);
        s.body = drain(s.body, ms, mode, mode === 'rest' || mode === 'sleep' ? this.restQuality() : 1, this.factors(bled, fever > 0));
        if (s.body.health === 0)
            return [this.end('dead', DEATH_CAUSE[critical(s.body) ?? (bled ? 'bleed' : fever ? 'fever' : s.chill >= CHILL.maxMs ? 'cold' : 'water')])];
        if (s.injuries.length) {
            s.injuries = healInjuries(s.injuries, ms, mode === 'walk' || mode === 'haul');
            if (bled && !bleeding(s.injuries))
                messages.push('상처의 피가 멎었다.');
            if (festering(s.injuries) > fever) {
                messages.push('상처가 곪아 열이 오른다. 응급처치로 소독해야 한다.');
                if (compressed(s.action))
                    this.cancel(); // danger wakes the sleeper / stops long work
            }
        }
        const worse = worsened(before, levels(s.body));
        messages.push(...worse);
        // Danger wakes the sleeper (GDD G05/G09): a symptom reaching a severe level interrupts rest/sleep.
        if (compressed(s.action) && Object.values(levels(s.body)).some((l, i) => l >= 2 && l > Object.values(before)[i])) {
            const sleeping = COMPRESSED.includes(s.action.kind);
            this.cancel();
            messages.push(`${sleeping ? '잠에서 깼다' : '작업을 멈췄다'}: ${worse[worse.length - 1]}`);
        }
        if (compressed(s.action) && s.animals.some(a => dist(s, a) < BOAR.alertTiles * TILE)) {
            const sleeping = COMPRESSED.includes(s.action.kind);
            this.cancel();
            messages.push(sleeping ? '가까이서 멧돼지 소리가 나 잠에서 깼다.' : '멧돼지가 가까이 있어 작업을 멈췄다.');
        }
        for (const event of takeDue(s.events, s.elapsedMs)) {
            if (s.lifecycle !== 'active')
                break;
            messages.push(...this.handle(event));
        }
        return messages.filter(Boolean);
    }
    handle(event) {
        const s = this.state, a = s.action, r = s.rescue;
        if (event.type === 'rescueOpen') {
            if (r.phase !== 'waiting')
                return []; // never twice
            r.phase = 'window';
            r.siteId = this.pickSite();
            const site = this.site();
            if (compressed(s.action))
                this.cancel(); // the notice wakes the player
            return [site ? `구조 통보: ${site.clue}` : '구조 통보: 접근 가능한 구조 지점을 찾지 못했다.', ...(site ? [`“${VOICE[s.config.professionId].rescue}”`] : [])];
        }
        if (event.type === 'poison') {
            // Delayed onset (GDD G05): stacks with earlier meals up to the cap. Danger wakes a sleeper via step().
            s.body = { ...s.body, sick: Math.min(MAX.sick, s.body.sick + Math.round(POISON.sickMs * this.trait('sickMs'))) };
            return ['배가 아프고 메스껍다.'];
        }
        if (event.type === 'fever') {
            s.body = { ...s.body, sick: Math.min(MAX.sick, s.body.sick + Math.round(MOSQUITO.sickMs * this.trait('sickMs'))) };
            this.see('mosquito');
            return ['모기 물린 자리가 부어오르고 열이 오른다. 오한이 든다.'];
        }
        if (event.type === 'waterborne') {
            s.body = { ...s.body, sick: Math.min(MAX.sick, s.body.sick + Math.round(WATER_RISK.sickMs * this.trait('sickMs'))) };
            return ['배가 꾸르륵거리고 속이 뒤틀린다.'];
        }
        if (event.type === 'rescueClose') {
            if (r.phase !== 'window')
                return [];
            return [this.end('failed', '구조 가능 시간이 끝나 구조대가 철수했다.')];
        }
        if (!a || a.seq !== event.seq)
            return [];
        s.action = null;
        if (a.kind === 'signal') {
            // Reaching here means completion < closeMs: at exactly closeMs the close event (lower seq) already ended the run.
            if (r.phase === 'window' && a.target === r.siteId)
                return [this.end('rescued', '구조 지점에서 구조대와 만났다.' + ({ helped: ' 돌봐 준 동료의 위치를 알려 함께 구조되었다.', dead: ' 흩어진 동료 한 명은 끝내 살아서 만나지 못했다.', looted: ' 숨진 동료의 소식을 구조대에 전했다.', unheard: '', heard: ' 신음 소리가 들리던 동료의 위치를 구조대에 알렸다.' })[s.mate])];
            return ['구조 확인에 실패했다.'];
        }
        if (a.kind === 'rest' || a.kind === 'sleep')
            return [a.kind === 'sleep' ? '잠에서 깼다.' : '휴식을 마쳤다.'];
        if (a.kind === 'eat') {
            const food = ITEMS[a.target]?.food;
            // Consumed only on completion (G09: cancelling keeps the item).
            if (!food || !s.bag[a.target])
                return ['먹을 것이 없다.'];
            const def = ITEMS[a.target], bad = this.spoiled(def.id, this.lose(def.id, 1, true)?.[0]) || def.tags.includes('raw'); // raw meat: like spoiled food
            const b = BOTTLE[def.id];
            if (b) {
                // Drink only the quarters the body needs (at least one); the rest stays in the bottle.
                const q = Math.min(b.q, Math.max(1, Math.ceil((MAX.water - s.body.water) / BOTTLE_Q_MS)));
                add(s.bag, bottleId(b.q - q, b.clean), 1);
                s.body = { ...s.body, water: Math.min(MAX.water, s.body.water + q * BOTTLE_Q_MS) };
                if (food.raw)
                    this.waterRisk(a.seq);
                return [b.q - q ? `물을 마셨다. 물병에 ${(b.q - q) * 25}% 남았다.` : '물병을 비웠다.'];
            }
            s.body = { ...s.body, energy: Math.min(MAX.energy, s.body.energy + Math.round(food.energyMs * (bad ? SPOIL.energy : 1))), water: Math.min(MAX.water, s.body.water + food.waterMs) };
            if ((def.from ?? def.id) === this.toxicFruit() || (bad && random(s.config.seed, s.config.runId, 'spoil', a.seq) < SPOIL.sickChance)) {
                // Decided now and queued (saved), never re-rolled: onset time from the run RNG keyed by this meal's seq.
                const span = POISON.onsetMaxMs - POISON.onsetMinMs, at = s.elapsedMs + POISON.onsetMinMs + Math.floor(random(s.config.seed, s.config.runId, 'poison', a.seq) * span / 60_000) * 60_000;
                schedule(s.events, { at, seq: s.nextSeq++, type: 'poison' });
            }
            return [bad ? `상한 ${obj(def.label)} 먹었다. 맛이 이상하다.` : `${obj(def.label)} 먹었다.`];
        }
        if (a.kind === 'drink') {
            const e = this.entity(a.target), drink = e && ENTITIES[e.kind].drink;
            if (!drink)
                return ['물가가 멀어졌다.'];
            s.body = { ...s.body, water: Math.min(MAX.water, s.body.water + drink.waterMs) };
            this.waterRisk(a.seq, this.flooded());
            return [this.flooded() ? '물을 마셨다. 폭우 뒤라 흙탕물이다. 끓여 마시는 게 안전하다.' : '물을 마셨다.'];
        }
        if (a.kind === 'pickup') {
            const p = this.placedById(a.target);
            if (!p || p.kind !== 'pile')
                return ['대상이 사라졌다.'];
            const n = Math.min(p.n, room(s.bag, p.item, this.limits()));
            if (!n)
                return [noRoom(s.bag, p.item, 1, this.limits())];
            this.gain(p.item, n, p.ages?.splice(p.ages.length - n)); // the freshest come along first
            p.n -= n;
            if (!p.n)
                this.removePlaced(p);
            return [`${ITEMS[p.item].label} ${n}개 획득` + (p.n ? ' (일부는 들 수 없어 남겼다)' : '')];
        }
        if (a.kind === 'stoke') {
            const p = this.placedById(a.target), fuel = pickInputs(s.bag, [{ tag: 'fuel', n: 1 }]);
            if (!p || p.kind !== 'campfire')
                return ['대상이 사라졌다.'];
            if (!fuel)
                return ['땔감이 없다.'];
            for (const [id, n] of fuel)
                this.lose(id, n);
            const f = FACILITIES.campfire;
            if (!this.lit(p))
                return ['불이 꺼져 있다. 먼저 불을 붙여야 한다.'];
            p.fuelUntilMs = Math.min(p.fuelUntilMs + f.stokeMs, s.elapsedMs + f.maxFuelMs);
            return ['불에 땔감을 넣었다.'];
        }
        if (a.kind === 'ignite') {
            const p = this.placedById(a.target), why = p?.kind === 'campfire' ? this.cannotIgnite(p) : '대상이 사라졌다.';
            if (why || p?.kind !== 'campfire')
                return [why || '대상이 사라졌다.'];
            if (s.bag.matches)
                this.lose('matches', 1);
            else if (random(s.config.seed, s.config.runId, 'ignite', a.seq) >= this.drillChance())
                return ['활비비를 돌렸지만 불씨가 살지 않았다.'];
            if (!p.ready)
                for (const [id, n] of pickInputs(s.bag, [{ tag: 'fuel', n: 1 }]))
                    this.lose(id, n);
            p.fuelUntilMs = s.elapsedMs + (p.ready ? FACILITIES.campfire.burnMs : FACILITIES.campfire.stokeMs);
            delete p.ready;
            return ['불이 붙었다.'];
        }
        if (a.kind === 'craft')
            return [this.finishCraft(a.target)];
        if (a.kind === 'fish') {
            const p = Math.min(FISH.max, FISH.base + FISH.perHunt * this.skill('hunt') + (this.knows('aquatic') ? FISH.aquatic : 0));
            if (random(s.config.seed, s.config.runId, 'fish', a.seq) >= p)
                return ['한참 기다렸지만 아무것도 물지 않았다.'];
            if (room(s.bag, 'fish_raw', this.limits()))
                this.gain('fish_raw', 1);
            else
                this.put('fish_raw', 1);
            this.see('fish');
            return ['물고기를 낚았다. 불에 구워 먹어야 한다.'];
        }
        if (a.kind === 'climb') {
            if (!this.world.nearby(s.x, s.y, COCONUT.reach * 2).some(e => e.id === a.target && dist(s, e) < COCONUT.reach * 2))
                return ['야자나무에서 멀어졌다.'];
            const p = COCONUT.fall * this.less('AGI') * (this.raining() || this.dark() ? 2 : 1);
            if (random(s.config.seed, s.config.runId, 'climb', a.seq) < p) {
                const part = random(s.config.seed, s.config.runId, 'climbSide', a.seq) < .5 ? 'legL' : 'legR';
                s.injuries = addInjury(s.injuries, hurt(part, 'bruise'));
                return [`야자나무에서 미끄러져 ${PART_LABEL[part]}에 멍이 들었다.`];
            }
            for (let i = 0; i < COCONUT.n; i++)
                if (room(s.bag, 'coconut', this.limits()))
                    this.gain('coconut', 1);
                else
                    this.put('coconut', 1);
            s.culled[a.target] = s.elapsedMs + COCONUT.regrowMs;
            return [`코코넛 ${COCONUT.n}개를 땄다. 속의 물도 마실 수 있다.`];
        }
        if (a.kind === 'clam') {
            if (!this.lowTide())
                return ['물이 들어와 더 캘 수 없었다.'];
            const n = 1 + Math.floor(random(s.config.seed, s.config.runId, 'clam', a.seq) * TIDE.max);
            for (let i = 0; i < n; i++)
                if (room(s.bag, 'clam_raw', this.limits()))
                    this.gain('clam_raw', 1);
                else
                    this.put('clam_raw', 1);
            this.see('clam');
            return [`조개 ${n}개를 캤다. 불에 구워 먹어야 한다.`];
        }
        if (a.kind === 'radio') {
            if (r.phase !== 'unrequested')
                return ['구조 요청은 이미 접수됐다.'];
            if (!s.bag.radio || !this.highGround())
                return ['신호가 끊겼다.'];
            return [this.acceptCall()];
        }
        if (a.kind === 'aid') {
            if (s.mate !== 'unheard' && s.mate !== 'heard')
                return ['돌볼 사람이 없다.'];
            const used = s.bag.bandage ? 'bandage' : s.bag.first_aid_kit ? 'first_aid_kit' : undefined;
            if (!used)
                return ['붕대나 응급처치 키트가 없다.'];
            this.lose(used, 1);
            s.mate = 'helped';
            const m = this.mateSpot(), c = cellOf(m.x, m.y);
            s.mateAt = { ...m };
            s.map = reveal(s.map, c.cx, c.cy, MATE.revealCells);
            return [`동료의 상처를 돌봤다. 동료가 이 일대의 지형과 물길을 알려 주어 지도에 그렸다. 가진 것을 나눠 주었다: ${this.hand(MATE.gift).join(', ')}.`];
        }
        if (a.kind === 'search' && a.target === 'mate') {
            if (s.mate !== 'dead')
                return ['챙길 것이 없다.'];
            s.mate = 'looted';
            return [`동료의 소지품을 챙겼다: ${this.hand(MATE.belongings).join(', ')}.`];
        }
        if (a.kind === 'search') {
            if (s.campLooted)
                return ['이미 뒤진 곳이다.'];
            s.campLooted = true;
            const found = [];
            const air = s.config.scenarioId === 'AIR';
            (air ? WRECK.loot : BASECAMP.loot).forEach((l, i) => {
                if (random(s.config.seed, s.config.runId, 'camp', i) >= l.chance)
                    return;
                const n = l.n ?? 1, k = Math.min(n, room(s.bag, l.item, this.limits()));
                if (k)
                    this.gain(l.item, k);
                if (n > k)
                    this.put(l.item, n - k); // no room: left at your feet, never lost
                found.push(ITEMS[l.item].label);
            });
            return [found.length ? `${air ? '잔해' : '야영지'}를 뒤져 찾았다: ${found.join(', ')}.` : '쓸 만한 것이 남아 있지 않았다.'];
        }
        if (a.kind === 'fill') {
            const item = a.target, b = BOTTLE[item], c = this.collectorNear();
            if (!b || b.q >= 4 || !s.bag[item])
                return ['채울 물병이 없다.']; // also an old save's held-up rain catch ('rain')
            if (!c && !this.waterNear())
                return ['물가가 멀어졌다.'];
            take(s.bag, item, 1);
            if (c) {
                // Rain water is clean; topping up a raw bottle keeps it raw.
                const q = Math.min(4 - b.q, Math.floor(c.rainMs / FACILITIES.collector.rainMsPerQ));
                c.rainMs -= q * FACILITIES.collector.rainMsPerQ;
                add(s.bag, bottleId(b.q + q, b.clean), 1);
                return [`빗물을 담았다. 물병 ${(b.q + q) * 25}%.`];
            }
            add(s.bag, bottleId(4, false), 1);
            return ['물병을 가득 채웠다. 끓이지 않으면 탈이 날 수 있다.'];
        }
        if (a.kind === 'boil') {
            const fire = this.placedNear(s.x, s.y, 52).find(p => p.id === a.target);
            const raw = this.rawBottle();
            if (!raw)
                return ['끓일 물이 없다.'];
            if (!fire || !this.lit(fire))
                return ['불이 꺼져 물을 끓이지 못했다.'];
            take(s.bag, raw, 1);
            add(s.bag, bottleId(BOTTLE[raw].q, true), 1);
            return ['물을 끓였다. 이제 안심하고 마실 수 있다.'];
        }
        if (a.kind === 'dry') {
            const item = a.target, dried = ITEMS[item]?.dried;
            const meat = ITEMS[item]?.tags.includes('meat');
            if (!dried || !this.freshCount(item))
                return [meat ? '구울 고기가 없다.' : '말릴 열매가 없다.'];
            if (!this.fireNear())
                return [meat ? '불이 꺼져 고기를 굽지 못했다.' : '불이 꺼져 열매를 말리지 못했다.'];
            this.lose(item, 1, true);
            this.gain(dried, 1);
            if (meat)
                return [`${dried === 'fish_cooked' ? '생선' : dried === 'clam_cooked' ? '조개' : '고기'}을 구웠다. 날것보다 안전하고 오래간다.`.replace('고기을', '고기를')];
            return [`${obj(ITEMS[dried].label.replace(/^말린 /, ''))} 말렸다. 이제 상하지 않는다.`];
        }
        if (a.kind === 'hunt') {
            const boar = s.animals.find(x => x.id === a.target);
            if (!boar || dist(s, boar) > BOAR.huntTiles * TILE)
                return ['멧돼지가 창이 닿지 않는 곳으로 물러났다.'];
            const p = Math.min(.9, (BOAR.huntBase + BOAR.huntPerSurvival * this.skill('survival') + BOAR.huntPerHunt * this.skill('hunt')) * this.more('AGI'));
            if (random(s.config.seed, s.config.runId, 'hunt', a.seq) >= p) {
                boar.mode = 'charge';
                boar.untilMs = s.elapsedMs + BOAR.chargeMs;
                return ['창이 빗나갔다. 멧돼지가 달려든다!'];
            }
            s.animals = s.animals.filter(x => x !== boar);
            s.culled[boar.id] = s.elapsedMs + BOAR.cullMs;
            const k = Math.min(BOAR.meat, room(s.bag, 'meat_raw', this.limits()));
            if (k)
                this.gain('meat_raw', k);
            if (k < BOAR.meat)
                this.put('meat_raw', BOAR.meat - k);
            return [`멧돼지를 잡았다. 날고기 ${BOAR.meat}덩이를 얻었다.${k < BOAR.meat ? ' 가방이 차서 일부는 발밑에 두었다.' : ''} 불에 구워 먹어야 한다.`];
        }
        if (a.kind === 'bandage') {
            if (!s.bag.bandage)
                return ['붕대가 없다.'];
            if (!s.injuries.some(i => i.kind === 'cut'))
                return ['붕대를 감을 상처가 없다.'];
            this.lose('bandage', 1);
            // Cuts only: stops bleeding, cleans (no infection), shortens healing like first aid; illness is untouched.
            const keep = 1 - TREAT.base - TREAT.perLevel * this.skill('medical');
            s.injuries = s.injuries.map(i => i.kind !== 'cut' ? i : { ...i, bleedMs: 0, dirtyMs: 0, infected: false, healMs: Math.max(60_000, Math.round(i.healMs * keep)) });
            return ['상처를 깨끗이 하고 붕대를 감았다.'];
        }
        if (a.kind === 'treat') {
            if (!s.bag.first_aid_kit)
                return ['응급처치 키트가 없다.'];
            if (!s.body.sick && !s.injuries.length)
                return ['이미 증상이 가라앉았다.'];
            take(s.bag, 'first_aid_kit', 1);
            // Treatment shortens illness and injury, never cures outright (GDD G05); skill raises the effect.
            const keep = 1 - TREAT.base - TREAT.perLevel * this.skill('medical');
            const bled = bleeding(s.injuries);
            s.body = { ...s.body, sick: Math.round(s.body.sick * keep) };
            // Dressing stops bleeding and shortens healing (never below one game minute: a wound is never cured instantly).
            // Dressing also cleans: a pending infection is gone and a festering wound stops festering.
            const fevered = festering(s.injuries);
            s.injuries = s.injuries.map(i => ({ ...i, bleedMs: 0, dirtyMs: 0, infected: false, healMs: Math.max(60_000, Math.round(i.healMs * keep)) }));
            return [bled ? '응급처치로 피를 멎게 했다. 상처가 조금 나아질 것 같다.' : fevered ? '곪은 상처를 소독했다. 열이 내릴 것 같다.' : '응급처치를 마쳤다. 증상이 조금 나아질 것 같다.'];
        }
        const e = this.entity(a.target);
        const def = e && ENTITIES[e.kind].collect;
        if (!e || !def || isRemoved(s.removed, e))
            return ['대상이 사라졌다.'];
        const full = noRoom(s.bag, def.item, 1, this.limits());
        if (full)
            return [full]; // the thing stays in the world
        (s.removed[chunkKeyAt(e.x, e.y)] ??= {})[e.id] = true;
        if (def.regrowMs)
            s.regrowAt[`${chunkKeyAt(e.x, e.y)}|${e.id}`] = s.elapsedMs + def.regrowMs;
        this.gain(def.item, 1);
        return [`${ITEMS[def.item].label} 획득` + (def.tool ? this.useTool(def.tool, a.seq) : ''), ...(e.kind === 'bush' || e.kind === 'fruit_red' || e.kind === 'fruit_yellow' ? this.snake(a.seq) : [])];
    }
    /** [임시] A snake in the bush bites the gathering hand: one roll per gathering (run RNG, keyed by the action). */
    snake(seq) {
        const s = this.state;
        if (random(s.config.seed, s.config.runId, 'snake', seq) >= SNAKE.chance * this.threat() * (this.night() ? SNAKE.night : 1) * (s.worn.hands ? SNAKE.gloves : 1))
            return [];
        const part = random(s.config.seed, s.config.runId, 'snakeHand', seq) < .5 ? 'handL' : 'handR';
        s.injuries = addInjury(s.injuries, hurt(part, 'cut', this.dirty()));
        s.body = { ...s.body, sick: Math.min(MAX.sick, s.body.sick + SNAKE.sickMs) };
        this.see('snake');
        return [`덤불 속 뱀에게 ${PART_LABEL[part]}을 물렸다. 독이 퍼져 몸이 무겁다.`];
    }
    /** Terminal transition (TDD T06): one outcome, no further commands, time or events. */
    end(kind, cause) {
        const s = this.state;
        s.lifecycle = 'ended';
        s.outcome = { kind, atMs: s.elapsedMs, cause };
        s.rescue.phase = 'over';
        s.action = null;
        s.events = [];
        return cause;
    }
    /** Character skill level 0..3 (fixed in the run config). */
    skill(id) {
        return this.state.config.skills[id] ?? 0;
    }
    /** Final attribute 1..10 (chosen + profession bonus, fixed in the run config). */
    attr(a) {
        return finalAttribute(this.state.config.professionId, this.state.config.attributes, a);
    }
    /** [임시] ±ATTR.step per point away from the base: more() grows with the attribute, less() shrinks. */
    more(a) {
        return 1 + ATTR.step * (this.attr(a) - ATTR.base);
    }
    less(a) {
        return 1 - ATTR.step * (this.attr(a) - ATTR.base);
    }
    /** Untreated water: decided now from the run RNG keyed by this drink's seq and queued (saved), never re-rolled. */
    // shortcut: only drinking straight from the water is muddy; bottles keep no record of when they were filled.
    waterRisk(seq, muddy = false) {
        const s = this.state, p = WATER_RISK.chance * (muddy ? WATER_RISK.muddy : 1) * Math.max(0, 1 - WATER_RISK.perSurvival * this.skill('survival'));
        if (random(s.config.seed, s.config.runId, 'water', seq) >= p)
            return;
        const span = WATER_RISK.onsetMaxMs - WATER_RISK.onsetMinMs;
        schedule(s.events, { at: s.elapsedMs + WATER_RISK.onsetMinMs + Math.floor(random(s.config.seed, s.config.runId, 'waterOnset', seq) * span / 60_000) * 60_000, seq: s.nextSeq++, type: 'waterborne' });
    }
    /** What the character remembers about the expedition camp: direction from where they woke; distance with navigation. */
    campHint() {
        const s = this.state, c = this.world.baseCamp;
        if (!c || s.config.scenarioId === 'AIR')
            return ''; // AIR wakes beside the wreck
        const from = this.world.start, dx = c.x - from.x, dy = c.y - from.y;
        const dir = DIRECTIONS[(Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) + 8) % 8];
        const far = this.skill('navigation') >= 2 || this.knows('terrain') ? `, 걸어서 약 ${Math.max(1, Math.round(Math.hypot(dx, dy) / WALK_SPEED * STEPS_PER_SECOND * this.msPerStep / 3_600_000))}시간` : '';
        return `깨어난 곳에서 대략 ${dir}${far}` + (s.campLooted ? ' (이미 뒤졌다)' : s.campNoticed ? ' · 근처에서 탄 냄새를 맡았다' : '');
    }
    /** A drinkable source within reach (same reach as targets). */
    waterNear() {
        return this.targets().some(e => !!ENTITIES[e.kind].drink);
    }
    /** Low tide at `at` (the phase is fixed by the world seed). */
    lowTide(at = this.state.elapsedMs) {
        return (at + random(this.state.config.seed, 'tide') * TIDE.periodMs) % TIDE.periodMs < TIDE.lowMs;
    }
    /** Game ms until the next low tide starts (0 while it is low). */
    untilLowTide() {
        const t = this.state.elapsedMs, phase = (t + random(this.state.config.seed, 'tide') * TIDE.periodMs) % TIDE.periodMs;
        return phase < TIDE.lowMs ? 0 : Math.ceil(TIDE.periodMs - phase);
    }
    /** The nearest palm in reach (for climbing). */
    palmNear() {
        const s = this.state;
        return this.world.nearby(s.x, s.y, COCONUT.reach).filter(e => e.kind === 'palm' && dist(s, e) < COCONUT.reach).sort((a, b) => dist(s, a) - dist(s, b))[0];
    }
    /** Standing on sand with the sea within TIDE.seaTiles. */
    shore(x = this.state.x, y = this.state.y) {
        return this.world.terrain(Math.floor(x / TILE), Math.floor(y / TILE)) === 'sand' && this.nearTerrain(['sea'], TIDE.seaTiles, x, y);
    }
    /** One of `kinds` within `r` tiles of (x, y), the explorer by default. */
    nearTerrain(kinds, r, x = this.state.x, y = this.state.y) {
        const cx = Math.floor(x / TILE), cy = Math.floor(y / TILE);
        for (let ty = cy - r; ty <= cy + r; ty++)
            for (let tx = cx - r; tx <= cx + r; tx++)
                if (kinds.includes(this.world.terrain(tx, ty)))
                    return true;
        return false;
    }
    /** Mosquitoes would bite here now: night, by mud or fresh water, no lit fire close by. */
    mosquitoes() {
        const s = this.state;
        return this.night() && this.nearTerrain(MOSQUITO.terrains, MOSQUITO.tiles) && !this.placedNear(s.x, s.y, MOSQUITO.fireTiles * TILE).some(p => p.kind === 'campfire' && this.lit(p));
    }
    /** [임시] Asleep right at the water's edge (1 tile from the sea) at high tide: the tide soaks you and wakes you. */
    floodTide(mode) {
        const s = this.state;
        if (mode !== 'sleep' || this.lowTide() || !this.shore() || !this.nearTerrain(['sea'], 1))
            return [];
        s.wet = WET.maxMs;
        this.cancel();
        return ['밀물이 발밑까지 차올라 흠뻑 젖은 채 잠이 깼다. 물가에서 조금 떨어져 자야 한다.'];
    }
    /** Each game hour every trap by the water may catch a fish, left as a pile beside it (run RNG keyed by trap and hour). */
    traps() {
        const s = this.state, hour = Math.floor(s.elapsedMs / 3_600_000), f = FACILITIES.trap, out = [];
        for (const p of Object.values(s.placed).flat()) {
            if (p.kind !== 'trap' || !this.nearTerrain(TRAP_WATER, 1, p.x, p.y) || random(s.config.seed, s.config.runId, 'trap', p.id, hour) >= f.chance)
                continue;
            const pile = this.placedNear(p.x, p.y + 12, 6).find((q) => q.kind === 'pile' && q.item === 'fish_raw');
            if (pile && pile.n >= f.maxPile)
                continue;
            if (pile) {
                pile.n++;
                pile.ages = [...(pile.ages ?? []), s.elapsedMs];
            }
            else
                this.addPlaced({ id: `pile:${s.nextSeq++}`, kind: 'pile', x: p.x, y: p.y + 12, item: 'fish_raw', n: 1, ages: [s.elapsedMs] });
            if (dist(s, p) < 10 * TILE)
                out.push('통발에 물고기가 걸렸다.');
        }
        return out;
    }
    /** A night hour on the beach: a sea turtle may come up and lay eggs a few steps away (run RNG). */
    turtle() {
        const s = this.state;
        if (!this.night() || !this.shore() || random(s.config.seed, s.config.runId, 'turtle', Math.floor(s.elapsedMs / 3_600_000)) >= TURTLE.chance)
            return [];
        const at = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([dx, dy]) => ({ x: s.x + dx * TILE, y: s.y + dy * TILE })).find(p => this.shore(p.x, p.y) && !this.world.blocked(p.x, p.y, s.removed));
        if (!at)
            return [];
        this.addPlaced({ id: `pile:${s.nextSeq++}`, kind: 'pile', x: Math.round(at.x), y: Math.round(at.y), item: 'turtle_egg', n: TURTLE.n, ages: Array(TURTLE.n).fill(s.elapsedMs) });
        this.see('turtle');
        return ['어둠 속에서 바다거북이 모래밭으로 올라와 알을 낳고 돌아갔다.'];
    }
    /** A night hour among mosquitoes: maybe a fever, decided now and queued (saved), never re-rolled. */
    bites() {
        const s = this.state;
        if (!this.mosquitoes() || random(s.config.seed, s.config.runId, 'mosquito', Math.floor(s.elapsedMs / 3_600_000)) >= MOSQUITO.chance * this.threat())
            return [];
        const seq = s.nextSeq++, span = MOSQUITO.onsetMaxMs - MOSQUITO.onsetMinMs;
        schedule(s.events, { at: s.elapsedMs + MOSQUITO.onsetMinMs + Math.floor(random(s.config.seed, s.config.runId, 'feverOnset', seq) * span / 60_000) * 60_000, seq, type: 'fever' });
        return [];
    }
    /** A lit campfire within reach, for boiling. */
    fireNear() {
        const s = this.state;
        return this.placedNear(s.x, s.y, 52).find(p => p.kind === 'campfire' && this.lit(p));
    }
    /** [임시] Knapping a sharp stone may cut the holding hand: 15%, crafting -20%/level, dexterity ±5%/point. */
    knapCut(id) {
        const s = this.state;
        if (id !== 'sharp_stone')
            return '';
        const p = .15 * Math.max(0, 1 - .2 * this.skill('crafting')) * this.less('DEX') * (s.worn.hands ? WEAR.gloveCut : 1);
        if (random(s.config.seed, s.config.runId, 'knapCut', s.elapsedMs) >= p)
            return '';
        s.injuries = addInjury(s.injuries, hurt('handL', 'cut', this.dirty()));
        return ' 돌을 깨다 왼손을 베였다.';
    }
    /** Use a tool of `tag` once: the sturdiest carried one is used; a breakable one may break (run RNG keyed by `key`). */
    useTool(tag, key) {
        const s = this.state, item = Object.keys(s.bag).filter(k => ITEMS[k].tags.includes(tag)).sort((a, b) => (ITEMS[a].breakChance ?? 0) - (ITEMS[b].breakChance ?? 0) || a.localeCompare(b))[0];
        const p = item && ITEMS[item].breakChance;
        if (!p || random(s.config.seed, s.config.runId, 'toolBreak', key) >= p)
            return '';
        this.lose(item, 1);
        return ` 쓰던 ${ITEMS[item].label}${(ITEMS[item].label.charCodeAt(ITEMS[item].label.length - 1) - 0xac00) % 28 ? '이' : '가'} 부서졌다.`;
    }
    /** Whether a new cut will fester unless dressed (one roll per game ms of the injury, run RNG). */
    dirty() {
        const s = this.state;
        return random(s.config.seed, s.config.runId, 'infect', s.elapsedMs) < INFECT.chance * Math.max(0, 1 - INFECT.perSurvival * this.skill('survival'));
    }
    /** What the character feels now: injuries first when bleeding or festering (news that must not be missed), then the body. */
    symptoms() {
        const hurts = injurySymptoms(this.state.injuries), bleed = bleeding(this.state.injuries) || festering(this.state.injuries) > 0;
        const s = this.state, wet = [...(s.chill >= CHILL.maxMs ? ['저체온'] : s.chill >= CHILL.maxMs / 2 ? ['오한'] : []), ...(s.wet >= WET.maxMs / 2 ? ['젖음'] : [])];
        return bleed ? [...hurts, ...symptoms(this.state.body), ...wet] : [...symptoms(this.state.body).slice(0, 1), ...hurts, ...symptoms(this.state.body).slice(1), ...wet];
    }
    /** Product of the character's trait multipliers for one rule hook (1 when no trait touches it). */
    trait(e) {
        return this.state.config.traits.reduce((f, id) => f * (TRAITS[id].effect[e] ?? 1), 1);
    }
    /** Carry limits for this character: strength scales the mass limits, not the bag volume. */
    limits(worn = this.state.worn) {
        // Worn gear: a worn pack adds bag room; worn mass is carried too, so it takes from the mass limits of the bag.
        const f = this.more('STR'), pack = worn.back ? ITEMS[worn.back].pack : undefined, wornG = this.wornMass(worn);
        return { volumeMl: CARRY.volumeMl + (pack?.volumeMl ?? 0), comfortG: Math.max(0, Math.round((CARRY.comfortG + (pack?.comfortG ?? 0)) * f) - wornG + this.mateShare()), maxG: Math.max(0, Math.round(CARRY.maxG * f) - wornG) };
    }
    /** Weight the tended mate walking beside you carries for you (comfort only). */
    mateShare() {
        const s = this.state;
        return s.mate === 'helped' && s.mateAt && dist(s, s.mateAt) <= MATE.shareTiles * TILE ? MATE.shareG : 0;
    }
    wornMass(worn = this.state.worn) {
        return Object.values(worn).reduce((g, k) => g + ITEMS[k].massG, 0);
    }
    /** Put on an item from the bag (instant). A taken slot must be emptied first. */
    wear(item) {
        const s = this.state, slot = ITEMS[item]?.wear;
        if (s.lifecycle !== 'active' || !slot)
            return '';
        if (s.action)
            return '작업 중에는 갈아입을 수 없다.';
        if (!s.bag[item])
            return '가지고 있지 않다.';
        if (s.worn[slot])
            return `먼저 ${obj(ITEMS[s.worn[slot]].label)} 벗어야 한다.`;
        this.lose(item, 1);
        s.worn[slot] = item;
        return `${obj(ITEMS[item].label)} 착용했다.`;
    }
    /** Take off worn gear into the bag (instant); refused when the bag could not hold it - and, for a pack, the rest. */
    unwear(slot) {
        const s = this.state, item = s.worn[slot];
        if (s.lifecycle !== 'active' || !item)
            return '';
        if (s.action)
            return '작업 중에는 갈아입을 수 없다.';
        const after = { ...s.worn };
        delete after[slot];
        if (noRoom(s.bag, item, 1, this.limits(after)))
            return ITEMS[item].pack ? '배낭을 벗으려면 먼저 짐을 줄여야 한다.' : '가방에 넣을 자리가 없다.';
        s.worn = after;
        this.gain(item, 1);
        return `${obj(ITEMS[item].label)} 벗어 가방에 넣었다.`;
    }
    knows(k) {
        return PROFESSIONS[this.state.config.professionId].knowledge.includes(k);
    }
    /** Work time shortened by the matching skill (shared rule for every action, not per profession). */
    skilled(ms, id) {
        return Math.round(ms * (1 - SKILL_TIME_STEP * (id ? this.skill(id) : 0)) * workFactor(this.state.injuries));
    }
    /** The fruit species that makes you ill in this world (game RNG on the seed: same world, same plants). */
    toxicFruit() {
        return random(this.state.config.seed, 'toxicFruit') < .5 ? 'fruit_red' : 'fruit_yellow';
    }
    /**
     * What the character can tell about a food (GDD G05: knowledge decides, never certainty). Botany 90%, a field guide
     * +50% (cap 97%), one fixed roll per run and species, so looking again never changes the answer.
     */
    foodNote(item) {
        const s = this.state;
        if (!ITEMS[item]?.tags.includes('fruit'))
            return '';
        item = ITEMS[item].from ?? item; // a dried fruit is still its species
        const base = (this.knows('botany') ? .9 : 0) + (s.bag.field_guide ? .5 : 0);
        if (!base)
            return ''; // perception sharpens knowledge, never replaces it
        const chance = Math.min(.97, base + ATTR.step * (this.attr('PER') - ATTR.base));
        if (random(s.config.seed, s.config.runId, 'identify', item) >= chance)
            return '어떤 열매인지 확신할 수 없다.';
        return item === this.toxicFruit() ? '먹으면 탈이 나는 열매다.' : '먹어도 괜찮은 열매다.';
    }
    /** Medical diagnosis of the current illness, for characters with the knowledge (others only feel the symptoms). */
    diagnosis() {
        const { sick } = this.state.body;
        if (!this.knows('diagnosis'))
            return '';
        return [sick ? `몸에 탈이 났다(먹은 것·물·모기). 약 ${Math.ceil(sick / 3_600_000)}시간 뒤 가라앉을 것 같다.` : '',
            ...this.state.injuries.map(i => `${PART_LABEL[i.part]} ${INJURY[i.kind].label}${i.bleedMs ? '(출혈 중)' : ''}${i.infected ? '(곪음)' : i.dirtyMs ? '(소독하지 않으면 곪는다)' : ''}: 약 ${Math.ceil(i.healMs / 3_600_000)}시간이면 낫는다.`)].filter(Boolean).join(' ');
    }
    /** Can the character place themself on their own map (GDD G08: equipment/knowledge rule)? */
    knowsPosition() {
        return !!this.state.bag.compass || this.knows('terrain') || this.skill('navigation') >= 1;
    }
    /**
     * Rescue-site guidance beyond the terrain clue (GDD G02: equipment and skill expand it): direction with a compass or
     * terrain knowledge, plus a straight-line walking estimate with navigation 2+. Measured from where the player stands.
     */
    bearing() {
        const s = this.state, site = this.site();
        // [임시] Without a compass, a clear night sky gives the direction to someone with some navigation.
        const stars = !s.bag.compass && !this.knows('terrain') && this.starsOut() && this.skill('navigation') >= 1;
        if (!site || !(s.bag.compass || this.knows('terrain') || stars))
            return '';
        if (stars)
            return `${this.bearingTo(site)} (별을 보고)`;
        return this.bearingTo(site);
    }
    /** A clear night sky (no clouds, no fog). */
    starsOut() {
        return this.night() && this.weather() === 'clear' && !this.foggy();
    }
    bearingTo(site) {
        const s = this.state;
        const dx = site.x - s.x, dy = site.y - s.y, d = Math.hypot(dx, dy);
        if (d < TILE * 2)
            return '바로 근처';
        const dir = DIRECTIONS[(Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) + 8) % 8];
        if (this.skill('navigation') < 2)
            return dir;
        const hours = d / WALK_SPEED * STEPS_PER_SECOND * this.msPerStep / 3_600_000;
        return `${dir}, 직선으로 걸어 약 ${Math.max(1, Math.round(hours))}시간`;
    }
    /**
     * Developer skip: advance `ms` game time through the normal step (body, events, endings), in game-minute chunks.
     * keepBody refills the body each chunk (a marked test shortcut, not a game rule). Stops early on an ending or the rescue notice.
     */
    devSkip(ms, keepBody = false) {
        const s = this.state, messages = [], phase = s.rescue.phase;
        if (s.lifecycle !== 'active')
            return messages;
        s.dev = true;
        for (let left = ms; left > 0 && s.lifecycle === 'active' && s.rescue.phase === phase;) {
            if (keepBody) {
                s.body = { ...MAX, sick: 0 };
                s.injuries = [];
            }
            const chunk = Math.min(CHUNK_MS, left);
            left -= chunk;
            messages.push(...this.step(chunk, 'idle'));
        }
        return messages;
    }
    /** Developer: have the radio call accepted here and now (MIL), as if made from high ground. */
    devRadio() {
        const s = this.state;
        if (s.rescue.phase !== 'unrequested')
            return '구조 요청은 이미 접수됐다.';
        return this.acceptCall();
    }
    /** The radio call is accepted: the wait and the window start now and are queued once (a later call changes nothing). */
    acceptCall() {
        const s = this.state, r = s.rescue;
        Object.assign(r, { phase: 'waiting', requestMs: s.elapsedMs, openMs: s.elapsedMs + RADIO.waitMs, closeMs: s.elapsedMs + RADIO.waitMs + RESCUE_WINDOW_MS });
        // Open before close for the same reason as at a normal start (close beats a later action at the same ms).
        schedule(s.events, { at: r.openMs, seq: s.nextSeq++, type: 'rescueOpen' });
        schedule(s.events, { at: r.closeMs, seq: s.nextSeq++, type: 'rescueClose' });
        return `구조 요청이 접수됐다. ${Math.round(RADIO.waitMs / HOUR)}시간 뒤에 구조 지점을 알려 주겠다고 한다.`;
    }
    /** Developer: stand on a walkable tile next to the announced rescue site. */
    devToSite() {
        const s = this.state, site = this.site();
        if (s.lifecycle !== 'active' || !site)
            return '아직 구조 지점이 없어.';
        for (let r = 1; r < 8; r++)
            for (let a = 0; a < 8; a++) {
                const x = site.x + Math.cos(a * Math.PI / 4) * r * TILE / 2, y = site.y + Math.sin(a * Math.PI / 4) * r * TILE / 2;
                if (!this.world.blocked(x, y, s.removed)) {
                    if (s.action)
                        this.cancel();
                    s.dev = true;
                    s.x = x;
                    s.y = y;
                    return '구조 지점으로 이동했어.';
                }
            }
        return '구조 지점 주변에 설 곳이 없어.';
    }
    /** Developer: refill the body. */
    devHeal() {
        if (this.state.lifecycle !== 'active')
            return '';
        this.state.dev = true;
        this.state.body = { ...MAX, sick: 0 };
        this.state.injuries = [];
        return '몸 상태를 회복했어.';
    }
    /** Developer: add `n` of an item, never past the carrying limits. */
    devGive(item, n) {
        const s = this.state, k = Math.min(n, room(s.bag, item, this.limits()));
        if (s.lifecycle !== 'active')
            return '';
        if (!k)
            return noRoom(s.bag, item, 1, this.limits());
        s.dev = true;
        this.gain(item, k);
        return `${ITEMS[item].label} ${k}개 추가`;
    }
    /** Player gives up the run (GDD: 포기). */
    abandon() {
        return this.state.lifecycle === 'active' ? this.end('abandoned', '탐사를 포기했다.') : '';
    }
    /** Announced rescue site, if any. */
    site() {
        const id = this.state.rescue.siteId;
        return id ? this.world.rescueSites.find(r => r.id === id) : undefined;
    }
    /**
     * Choose the site when the window opens: candidates the base character can walk to in SITE_MIN..SITE_MAX from here,
     * picked with the run's fixed game RNG (seed + runId; independent of chunk/save order). If none fall in the band,
     * the candidate closest to it. Current injury/load is deliberately not considered (GDD G02).
     */
    pickSite() {
        const s = this.state, msPerTile = Math.round(TILE / WALK_SPEED * STEPS_PER_SECOND * this.msPerStep);
        const times = [...this.world.walkTimes(s.x, s.y, msPerTile)].sort((a, b) => a[0].localeCompare(b[0]));
        if (!times.length)
            return null; // unreachable by construction: candidates are on the start landmass the player cannot leave
        const band = times.filter(([, t]) => t >= SITE_MIN_MS && t <= SITE_MAX_MS);
        if (band.length)
            return band[Math.floor(random(s.config.seed, s.config.runId, 'rescueSite') * band.length)][0];
        const off = (t) => t < SITE_MIN_MS ? SITE_MIN_MS - t : t - SITE_MAX_MS;
        return times.reduce((best, x) => off(x[1]) < off(best[1]) ? x : best)[0];
    }
    entity(id) {
        const s = this.state;
        return this.world.nearby(s.x, s.y, TILE * CHUNK).find(e => e.id === id);
    }
    /** Queue a timed action (one at a time, result on completion via the event queue). */
    start(kind, target, durationMs, message) {
        const s = this.state;
        if (s.action)
            return '이미 다른 작업 중이다.';
        const seq = s.nextSeq++;
        s.action = { seq, kind, target, startMs: s.elapsedMs, endMs: s.elapsedMs + durationMs };
        schedule(s.events, { at: s.action.endMs, seq, type: 'actionDone' });
        return message;
    }
    /** Start a timed action that needs no world target: eat an item from the bag, rest/sleep for `hours`, or craft. */
    beginSelf(kind, arg) {
        const s = this.state;
        if (s.lifecycle !== 'active')
            return '';
        if (kind === 'climb') {
            const palm = this.palmNear();
            if (!palm)
                return '야자나무 곁에서 오를 수 있다.';
            if ((s.culled[palm.id] ?? 0) > s.elapsedMs)
                return '이 나무의 열매는 이미 땄다. 며칠 지나야 다시 열린다.';
            return this.start('climb', palm.id, COCONUT.climbMs, '야자나무를 오르는 중…');
        }
        if (kind === 'clam') {
            if (!this.shore())
                return '바다에 닿은 모래밭에서 조개를 캘 수 있다.';
            return this.lowTide() ? this.start('clam', '', TIDE.digMs, '모래를 파 조개를 찾는 중…') : '물이 차 있다. 썰물 때 캘 수 있다.';
        }
        if (kind === 'fish') {
            if (!s.bag.fishing_line)
                return '낚싯줄이 없다.';
            return this.waterNear() || this.shore() ? this.start('fish', '', FISH.ms, '낚시하는 중…') : '물가나 바닷가 모래밭에서 낚시할 수 있다.';
        }
        if (kind === 'radio') {
            if (!s.bag.radio)
                return '무전기가 없다.';
            if (s.rescue.phase !== 'unrequested')
                return '구조 요청은 이미 접수됐다. 다시 보내도 기다리는 시간은 그대로다.';
            if (!this.highGround())
                return '여기서는 신호가 닿지 않는다. 능선이나 높은 바위 곁으로 가야 한다.';
            return this.start('radio', '', RADIO.callMs, '무전으로 구조를 요청하는 중…');
        }
        if (kind === 'dry') {
            const item = ITEMS[arg];
            if (!item?.dried || !s.bag[item.id])
                return '말릴 열매가 없다.';
            if (!this.freshCount(item.id))
                return '상한 열매는 말릴 수 없다.';
            const meat = item.tags.includes('meat');
            return this.fireNear() ? this.start('dry', item.id, Math.round(this.skilled(meat ? COOK_MS : SPOIL.dryMs, 'cooking') * this.less('DEX')), `${obj(item.label)} ${meat ? '굽는' : '말리는'} 중…`) : `불이 붙은 모닥불 가까이에서 ${meat ? '구울' : '말릴'} 수 있다.`;
        }
        if (kind === 'fill') {
            const b = BOTTLE[arg];
            if (!b || !s.bag[arg])
                return '채울 물병이 없다.';
            if (b.q >= 4)
                return '물병이 가득 차 있다.';
            if (this.collectorNear())
                return this.start('fill', arg, WATER_RISK.fillMs, '빗물을 담는 중…');
            return this.waterNear() ? this.start('fill', arg, WATER_RISK.fillMs, '물병에 물을 담는 중…') : '물가나 물이 고인 빗물 받이 가까이에서 담을 수 있다.';
        }
        if (kind === 'boil') {
            const fire = this.fireNear();
            if (!this.rawBottle())
                return '끓일 물이 없다.';
            return fire ? this.start('boil', fire.id, WATER_RISK.boilMs, '물을 끓이는 중…') : '불이 붙은 모닥불 가까이에서 끓일 수 있다.';
        }
        if (kind === 'eat') {
            const item = ITEMS[arg];
            if (!item?.food || !s.bag[arg])
                return '먹을 것이 없다.';
            return this.start('eat', item.id, item.food.durationMs, item.food.energyMs ? `${item.label} 먹는 중…` : '물을 마시는 중…');
        }
        if (kind === 'craft') {
            const r = RECIPES[arg], why = r ? this.craftProblem(r.id) : '';
            if (!r)
                return '';
            const cord = r.skill === 'building' && hasTool(s.bag, 'cord') ? GEAR.cord : 1;
            return why || this.start('craft', r.id, Math.round(this.skilled(r.durationMs, r.skill) * this.less('DEX') * cord), `${r.label} 만드는 중…`);
        }
        if (kind === 'bandage') {
            if (!s.bag.bandage)
                return '붕대가 없다.';
            if (!s.injuries.some(i => i.kind === 'cut'))
                return '붕대를 감을 상처가 없다.';
            return this.start('bandage', '', Math.round(this.skilled(BANDAGE.durationMs, 'medical') * this.less('DEX')), '상처에 붕대를 감는 중…');
        }
        if (kind === 'treat') {
            if (!s.bag.first_aid_kit)
                return '응급처치 키트가 없다.';
            if (!s.body.sick && !s.injuries.length)
                return '지금은 치료할 증상이 없다.';
            return this.start('treat', '', Math.round(this.skilled(TREAT.durationMs, 'medical') * this.less('DEX')), '응급처치 중…');
        }
        const hours = Number(arg);
        if (!(Number.isInteger(hours) && hours >= 1 && hours <= 12))
            return '';
        return this.start(kind, '', hours * 3_600_000, kind === 'sleep' ? '잠드는 중…' : '쉬는 중…');
    }
    /** Start an action on a nearby target. Inspect is instant; the rest are timed actions resolved by the event queue. */
    begin(id, kind) {
        const s = this.state, e = this.targetById(id);
        if (s.lifecycle !== 'active')
            return '';
        if (!e)
            return '대상이 범위를 벗어났다.';
        const def = ENTITIES[e.kind];
        this.see(e.kind === 'basecamp' && s.config.scenarioId === 'AIR' ? 'wreck' : e.kind);
        if (kind === 'inspect' && e.kind === 'viewpoint') {
            const c = cellOf(e.x, e.y), before = s.map;
            s.map = reveal(s.map, c.cx, c.cy, VIEWPOINT_REVEAL);
            return before === s.map ? `${def.inspect} 이미 살펴본 곳이다.` : '높은 곳에 올라 주변 지형을 살펴 지도에 그렸다.';
        }
        if (kind === 'inspect' && e.kind === 'basecamp' && s.config.scenarioId === 'AIR')
            return WRECK.inspect + (s.campLooted ? ' 이미 뒤졌다.' : '');
        if (kind === 'inspect')
            return this.describe(e.id) || [def.inspect, def.collect ? this.foodNote(def.collect.item) : ''].filter(Boolean).join(' ');
        if (kind === 'drink')
            return def.drink ? this.start('drink', e.id, def.drink.durationMs, '물을 마시는 중…') : '여기서는 마실 수 없다.';
        if (kind === 'aid')
            return e.kind !== 'mate' || (s.mate !== 'unheard' && s.mate !== 'heard') ? '돌볼 사람이 없다.' : !(s.bag.bandage || s.bag.first_aid_kit) ? '붕대나 응급처치 키트가 있어야 돌볼 수 있다.' : this.start('aid', 'mate', this.skilled(MATE.aidMs, 'medical'), '동료의 상처를 돌보는 중…');
        if (kind === 'search' && e.kind === 'mate')
            return s.mate === 'dead' ? this.start('search', 'mate', PICKUP_MS * 4, '동료의 소지품을 챙기는 중…') : '챙길 것이 없다.';
        if (kind === 'search')
            return e.kind !== 'basecamp' ? '여기서는 뒤질 것이 없다.' : s.campLooted ? '이미 뒤진 곳이다.' : this.start('search', e.id, this.skilled(BASECAMP.searchMs), s.config.scenarioId === 'AIR' ? '잔해를 뒤지는 중…' : '야영지를 뒤지는 중…');
        if (kind === 'hunt')
            return e.kind !== 'boar' ? '사냥할 수 없다.' : !s.bag.spear ? '창이 있어야 사냥할 수 있다.' : this.start('hunt', e.id, BOAR.huntMs, '창을 겨누는 중…');
        if (kind === 'signal')
            return e.kind === 'rescue' ? this.start('signal', e.id, RESCUE_CONFIRM_MS, '구조 신호를 보내는 중…') : '여기서는 구조를 확인할 수 없다.';
        if (kind === 'pickup') {
            const p = this.placedById(e.id);
            if (!p || p.kind !== 'pile')
                return '주울 수 없다.';
            return room(s.bag, p.item, this.limits()) ? this.start('pickup', p.id, PICKUP_MS, `${ITEMS[p.item].label} 줍는 중…`) : noRoom(s.bag, p.item, 1, this.limits());
        }
        if (kind === 'ignite') {
            const p = this.placedById(e.id);
            if (p?.kind !== 'campfire')
                return '불을 피울 곳이 아니다.';
            const why = this.cannotIgnite(p);
            if (why)
                return why;
            return s.bag.matches ? this.start('ignite', p.id, IGNITE.matchMs, '성냥으로 불을 붙이는 중…') : this.start('ignite', p.id, IGNITE.drillMs, '활비비로 불씨를 만드는 중…');
        }
        if (kind === 'stoke') {
            if (e.kind !== 'campfire')
                return '불이 없다.';
            const fire = this.placedById(e.id);
            if (fire?.kind === 'campfire' && !this.lit(fire))
                return '불이 꺼져 있다. 먼저 불을 붙여야 한다.';
            return pickInputs(s.bag, [{ tag: 'fuel', n: 1 }]) ? this.start('stoke', e.id, STOKE_MS, '땔감을 넣는 중…') : '땔감이 없다.';
        }
        if (!def.collect)
            return '이 대상은 조사만 가능하다.';
        if (def.collect.tool && !hasTool(s.bag, def.collect.tool))
            return `${TAG_LABEL[def.collect.tool]}가 필요하다.`;
        const full = noRoom(s.bag, def.collect.item, 1, this.limits());
        return full || this.start('collect', e.id, Math.round(this.skilled(def.collect.durationMs, def.collect.skill) * (hasTool(s.bag, 'forage_tool') ? GEAR.forage : 1)), def.collect.tool ? `${obj(def.label)} 베는 중…` : `${def.label} 줍는 중…`);
    }
    /** Why a recipe cannot start here and now, or '' (GDD G09: show whether and why an action is possible). */
    craftProblem(id) {
        const s = this.state, r = RECIPES[id];
        const short = r.inputs.map(({ tag, n }) => {
            const have = Object.keys(s.bag).filter(k => ITEMS[k].tags.includes(tag)).reduce((a, k) => a + (s.bag[k] ?? 0), 0);
            return have < n ? `${TAG_LABEL[tag]} ${n - have}개` : '';
        }).filter(Boolean);
        // Tag inputs may overlap (a branch is both wood and fuel): the combined pick decides.
        if (short.length || !pickInputs(s.bag, r.inputs))
            return `재료가 모자란다: ${short.join(', ') || '재료 조합'}`;
        const tool = r.tools.find(t => !hasTool(s.bag, t));
        if (tool)
            return `${TAG_LABEL[tool]}가 필요하다.`;
        if ('facility' in r.make)
            return this.placeProblem(r.make.facility);
        return '';
    }
    /** Facilities go one step ahead of the player (facing direction), so the character never stands inside one. */
    placeSpot() {
        const s = this.state, a = s.facing * Math.PI / 4;
        return { x: Math.round(s.x + Math.cos(a) * 26), y: Math.round(s.y + Math.sin(a) * 26) };
    }
    /** Open dry ground in front, clear of obstacles, water and other facilities. */
    placeProblem(kind) {
        const at = this.placeSpot(), t = this.world.terrain(Math.floor(at.x / TILE), Math.floor(at.y / TILE));
        if (!['forest', 'clearing', 'ridge', 'sand'].includes(t) || this.world.blocked(at.x, at.y, this.state.removed))
            return '앞이 막혀 있다. 마른 평지를 바라보고 만들어야 한다.';
        if (kind === 'trap' && !this.nearTerrain(TRAP_WATER, 1, at.x, at.y))
            return '물가 바로 옆을 바라보고 놓아야 한다.';
        if (this.placedNear(at.x, at.y, TILE * 2).some(p => p.kind !== 'pile'))
            return '다른 시설과 너무 가깝다.';
        return '';
    }
    finishCraft(id) {
        const s = this.state, r = RECIPES[id], why = r && this.craftProblem(id);
        if (!r || why)
            return why || '만들 수 없다.';
        // Inputs are consumed only now (cancelling keeps them).
        for (const [item, n] of pickInputs(s.bag, r.inputs))
            this.lose(item, n);
        const worn = r.tools.map(t => this.useTool(t, s.nextSeq++)).join('');
        if ('item' in r.make) {
            if (noRoom(s.bag, r.make.item, 1, this.limits())) {
                this.put(r.make.item, 1);
                return `${obj(r.label)} 만들었다. 들 자리가 없어 발밑에 두었다.`;
            }
            this.gain(r.make.item, 1);
            return `${obj(r.label)} 만들었다.` + this.knapCut(id) + worn;
        }
        const kind = r.make.facility, seq = s.nextSeq++, at = this.placeSpot();
        this.addPlaced(kind === 'campfire' ? { id: `campfire:${seq}`, kind, ...at, fuelUntilMs: s.elapsedMs, ready: true } : kind === 'collector' ? { id: `collector:${seq}`, kind, ...at, rainMs: 0 } : { id: `${kind}:${seq}`, kind, ...at });
        return `${obj(r.label)} 만들었다.` + worn;
    }
    /** Drop `n` of `item` from the bag where the player stands (instant, GDD G06: stays in the world). */
    drop(item, n) {
        const s = this.state;
        if (s.lifecycle !== 'active' || !(Number.isInteger(n) && n > 0) || !(item in ITEMS))
            return '';
        if (s.action)
            return '작업 중에는 내려놓을 수 없다.';
        if ((s.bag[item] ?? 0) < n)
            return '그만큼 가지고 있지 않다.';
        this.put(item, n, this.lose(item, n)); // the oldest go first
        return `${ITEMS[item].label} ${n}개를 내려놓았다.`;
    }
    /** Place items at the player's feet, merging into an own pile of the same item nearby (never duplicates or loses items). */
    put(item, n, ages = this.fresh(item, n)) {
        const s = this.state, near = this.placedNear(s.x, s.y, 24).find((p) => p.kind === 'pile' && p.item === item);
        if (near) {
            near.n += n;
            if (ages)
                near.ages = [...near.ages, ...ages].sort((a, b) => a - b);
        }
        else
            this.addPlaced({ id: `pile:${s.nextSeq++}`, kind: 'pile', x: s.x, y: s.y, item, n, ...(ages ? { ages } : {}) });
    }
    /** Gathered-now ages for `n` new units of a perishable item (undefined for items that keep). */
    fresh(item, n) {
        return ITEMS[item].spoilMs ? Array(n).fill(this.state.elapsedMs) : undefined;
    }
    /** Add to the bag; perishable units keep their gathered-at times (State.ages stays one entry per unit). */
    gain(item, n, ages = this.fresh(item, n)) {
        const s = this.state;
        add(s.bag, item, n);
        if (ITEMS[item].spoilMs)
            s.ages[item] = [...(s.ages[item] ?? []), ...ages].sort((a, b) => a - b);
    }
    /** Remove from the bag (callers check the count): the oldest units, or the freshest with `newest`. Returns their ages (undefined for items that keep). */
    lose(item, n, newest = false) {
        const s = this.state, list = s.ages[item];
        take(s.bag, item, n);
        if (!list)
            return undefined;
        const out = newest ? list.splice(list.length - n) : list.splice(0, n);
        if (!list.length)
            delete s.ages[item];
        return out;
    }
    /** A unit gathered at `at` has spoiled by now. */
    spoiled(item, at) {
        const ms = ITEMS[item].spoilMs;
        return !!ms && at !== undefined && this.state.elapsedMs - at >= ms;
    }
    /** Units of `item` in the bag that have not spoiled (all of them for items that keep). */
    freshCount(item) {
        const list = this.state.ages[item];
        return list ? list.filter(at => !this.spoiled(item, at)).length : this.state.bag[item] ?? 0;
    }
    /** Bag note on freshness: spoiled count, or when the next unit spoils (game hours, rounded up). */
    freshNote(item) {
        const list = this.state.ages[item], ms = ITEMS[item].spoilMs;
        if (!list || !ms)
            return ITEMS[item].from ? '말린 열매. 상하지 않는다.' : '';
        const bad = list.length - this.freshCount(item);
        if (bad)
            return bad === list.length ? '상했다. 먹으면 탈이 날 수 있다.' : `${bad}개 상함. 먹을 때는 싱싱한 것부터 먹는다.`;
        return `약 ${Math.ceil((list[0] + ms - this.state.elapsedMs) / 3_600_000)}시간 뒤 상하기 시작한다.`;
    }
    /** [임시] Monkeys raid food left on the ground: each game hour, one roll per unguarded food pile (run RNG); one unit goes. */
    /** Storm in the forest without a roof: a branch may come down on you (run RNG, one roll per game hour). */
    branchFall() {
        const s = this.state, hour = Math.floor(s.elapsedMs / 3_600_000);
        if (this.weather() !== 'storm' || this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) !== 'forest' || this.sheltered())
            return [];
        if (random(s.config.seed, s.config.runId, 'branch', hour) >= BRANCH_FALL.chance * this.threat())
            return [];
        const part = BRANCH_FALL.parts[Math.floor(random(s.config.seed, s.config.runId, 'branchPart', hour) * BRANCH_FALL.parts.length)];
        s.injuries = addInjury(s.injuries, hurt(part, 'bruise', false));
        if (compressed(s.action))
            this.cancel(); // woken / work stopped
        return [`폭우에 부러진 나뭇가지가 떨어져 ${PART_LABEL[part]}을(를) 때렸다. 폭우 때는 숲을 벗어나거나 쉼터 아래로.`];
    }
    /** A storm on high ground: lightning may strike close (run RNG, one roll per game hour). */
    lightning() {
        const s = this.state, hour = Math.floor(s.elapsedMs / 3_600_000);
        if (this.weather() !== 'storm' || !this.highGround())
            return [];
        if (random(s.config.seed, s.config.runId, 'lightning', hour) >= LIGHTNING.chance * this.threat())
            return [];
        const part = LIGHTNING.parts[Math.floor(random(s.config.seed, s.config.runId, 'lightningPart', hour) * LIGHTNING.parts.length)];
        s.injuries = addInjury(s.injuries, hurt(part, 'bruise', false));
        if (s.action)
            this.cancel();
        return [`바로 곁에 번개가 떨어져 몸이 내동댕이쳐졌다. ${PART_LABEL[part]}에 멍이 들었다. 폭우 때는 높은 곳에서 내려가야 한다.`];
    }
    /** Asleep in the dark with no fire: a boar may root through the camp (run RNG, one roll per game hour). */
    raid(mode) {
        const s = this.state;
        if (mode !== 'sleep' || !this.night() || this.restBoosts().includes('campfire'))
            return [];
        if (random(s.config.seed, s.config.runId, 'raid', Math.floor(s.elapsedMs / 3_600_000)) >= NIGHT_RAID.chance * this.threat())
            return [];
        const food = Object.keys(s.bag).filter(k => ITEMS[k].tags.includes('food'));
        const item = food[Math.floor(random(s.config.seed, s.config.runId, 'raidItem', s.elapsedMs) * food.length)];
        if (item)
            this.lose(item, 1, true);
        this.see('boar');
        this.cancel(); // woken
        return [item ? `어둠 속에서 멧돼지가 가방을 헤집어 ${ITEMS[item].label} 하나를 물고 달아났다. 불을 피워 두면 다가오지 않는다.` : '어둠 속에서 무언가 야영지를 헤집는 소리에 잠이 깼다. 불을 피워 두면 다가오지 않는다.'];
    }
    monkeys() {
        const s = this.state, hour = Math.floor(s.elapsedMs / 3_600_000), out = [];
        for (const p of Object.values(s.placed).flat()) {
            if (p.kind !== 'pile' || !ITEMS[p.item].tags.includes('food'))
                continue;
            if (this.placedNear(p.x, p.y, FACILITIES.cache.radiusTiles * TILE).some(c => c.kind === 'cache'))
                continue;
            if (random(s.config.seed, s.config.runId, 'monkey', p.id, hour) >= MONKEY.chance)
                continue;
            p.n--;
            p.ages?.pop(); // the freshest goes
            if (!p.n)
                this.removePlaced(p);
            this.see('monkey');
            out.push(`${dist(s, p) < 10 * TILE ? '원숭이 무리가 내려놓은' : '원숭이들이 두고 온'} ${ITEMS[p.item].label} 하나를 채 갔다. 보관함 곁에 두면 안전하다.`);
        }
        return out;
    }
    addPlaced(p) {
        (this.state.placed[chunkKeyAt(p.x, p.y)] ??= []).push(p);
    }
    removePlaced(p) {
        const key = chunkKeyAt(p.x, p.y), list = this.state.placed[key].filter(q => q !== p);
        if (list.length)
            this.state.placed[key] = list;
        else
            delete this.state.placed[key];
    }
    /** Placed things within `r` px (only the chunks that can hold them). */
    placedNear(x, y, r) {
        const span = TILE * CHUNK, out = [];
        for (let cy = Math.floor((y - r) / span); cy <= Math.floor((y + r) / span); cy++)
            for (let cx = Math.floor((x - r) / span); cx <= Math.floor((x + r) / span); cx++)
                for (const p of this.state.placed[`${cx},${cy}`] ?? [])
                    if (Math.hypot(p.x - x, p.y - y) <= r)
                        out.push(p);
        return out;
    }
    placedById(id) {
        return this.placedNear(this.state.x, this.state.y, TILE * CHUNK).find(p => p.id === id);
    }
    lit(p) {
        return p.kind === 'campfire' && p.fuelUntilMs > this.state.elapsedMs;
    }
    /** Sleep/rest quality from facilities nearby (shelter around you, a lit fire within reach). */
    /** The run's difficulty preset (runs from before presets play as 'normal'). */
    difficulty() {
        return DIFFICULTY[this.state.config.difficulty ?? 'normal'];
    }
    threat() {
        return this.difficulty().threat;
    }
    /** Body drain multipliers from attributes, traits, wetness and chill (the same ones every step uses). */
    factors(bleeding = false, fever = false) {
        const s = this.state;
        return { move: this.less('END'), damage: this.less('CON'), recover: this.more('WIL') * this.trait('recover') * (1 - WET.recover * s.wet / WET.maxMs), water: this.trait('water') * this.difficulty().drain * (this.sunlit() ? HEAT.water : 1), energy: this.trait('energy') * this.difficulty().drain * (1 + WET.energy * s.wet / WET.maxMs + CHILL.energy * s.chill / CHILL.maxMs), bleeding, fever, cold: s.chill >= CHILL.maxMs };
    }
    /**
     * Game hours until water and food run out and the body gives in to fatigue, while on the move (the body rules' own
     * walking drain, so it never disagrees with them). Running out starts the loss of health that kills.
     */
    hoursLeft() {
        const b = this.state.body, step = 600_000, n = drain({ ...b, sick: Math.min(b.sick, step) }, step, 'walk', 1, this.factors());
        const left = (have, used) => have <= 0 ? 0 : used > 0 ? have / used * step / 3_600_000 : Infinity;
        return { water: left(b.water, b.water - n.water), energy: left(b.energy, b.energy - n.energy), fatigue: left(MAX.fatigue - b.fatigue, n.fatigue - b.fatigue) };
    }
    restQuality() {
        return this.restBoosts().reduce((q, f) => q * FACILITIES[f].sleepQuality, 1);
    }
    /** Facilities improving rest right where the player stands (the same checks restQuality multiplies). */
    restBoosts() {
        const s = this.state, near = (k) => this.placedNear(s.x, s.y, FACILITIES[k].radiusTiles * TILE).some(p => k === 'campfire' ? this.lit(p) : p.kind === k);
        return ['shelter', 'bed', 'campfire'].filter(near);
    }
    /** Under a shelter's roof: rain does not wet, chill is halved. */
    sheltered() {
        return this.roofed(this.state.x, this.state.y, FACILITIES.shelter.radiusTiles);
    }
    /** Codex (GDD G10): remember a kind of thing met in this run (kept in the save; the records screen unions all runs). */
    see(id) {
        const seen = this.state.seen ??= [];
        if (!seen.includes(id))
            seen.push(id);
    }
    /** Radio reach (MIL): standing on a ridge, or beside a viewpoint rock. */
    highGround() {
        const s = this.state;
        return this.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) === 'ridge'
            || this.world.pois.some(p => p.kind === 'viewpoint' && dist(s, p) <= RADIO.viewpointTiles * TILE);
    }
    /** The scenario's name for a world thing (AIR: the camp is the crash wreck, the mate a fellow passenger). */
    label(kind) {
        if (this.state.config.scenarioId === 'AIR' && kind === 'basecamp')
            return WRECK.label;
        if (this.state.config.scenarioId === 'AIR' && kind === 'mate')
            return WRECK.mateLabel;
        return ENTITIES[kind].label;
    }
    get crew() { return this.state.config.scenarioId === 'AIR' ? '동승자' : '탐사대 동료'; }
    /** Run-state description for placed things (inspect), words not numbers. */
    describe(id) {
        if (id === 'mate')
            return ({ unheard: `다리를 다쳐 쓰러진 ${this.crew}다. 붕대나 응급처치 키트로 돌봐 줄 수 있다.`, heard: `다리를 다쳐 쓰러진 ${this.crew}다. 붕대나 응급처치 키트로 돌봐 줄 수 있다.`, helped: '상처를 돌봐 준 동료가 기운을 차리고 뒤따라 걷는다. 곁에 있으면 짐을 나눠 든다. 구조가 오면 함께 나갈 것이다.', dead: '늦었다. 동료는 이미 숨져 있다. 소지품이 곁에 남아 있다.', looted: '숨진 동료다. 소지품은 이미 챙겼다.' })[this.state.mate];
        const p = this.placedById(id);
        if (!p)
            return '';
        if (p.kind === 'pile')
            return `내려놓은 ${ITEMS[p.item].label} ${p.n}개.`;
        if (p.kind === 'collector') {
            const q = Math.floor(p.rainMs / FACILITIES.collector.rainMsPerQ);
            return `${ENTITIES.collector.inspect} ${q ? `물병 ${q * 25}%만큼 고여 있다. 가방에서 물병에 담을 수 있다.` : '아직 고인 물이 없다. 비가 오면 찬다.'}`;
        }
        if (p.kind !== 'campfire')
            return ENTITIES[p.kind].inspect;
        const left = p.fuelUntilMs - this.state.elapsedMs;
        if (left > 0)
            return left < 2 * HOUR ? '불이 약해지고 있다.' : '불이 잘 타고 있다.';
        const how = this.state.bag.matches ? '성냥으로 붙일 수 있다.' : hasTool(this.state.bag, 'cord') ? `성냥이 없어 활비비로 불씨를 만들어야 한다(성공 ${Math.round(this.drillChance() * 100)}% 정도).` : '불을 붙일 성냥이나 활비비에 쓸 끈이 없다.';
        return (p.ready ? '장작을 쌓아 두었다. ' : '불이 꺼져 있다. 땔감 하나를 넣고 다시 붙여야 한다. ') + how;
    }
    /** Why this fire cannot be lit now ('' if it can): already burning, no fuel for a dead fire, nothing to light it with. */
    cannotIgnite(p) {
        const bag = this.state.bag;
        if (this.lit(p))
            return '이미 타고 있다.';
        if (this.raining() && !this.roofed(p.x, p.y, WEATHER.fireShelterTiles))
            return '비 때문에 불이 붙지 않는다. 쉼터 곁이라면 붙일 수 있다.';
        if (!p.ready && !pickInputs(bag, [{ tag: 'fuel', n: 1 }]))
            return '다시 피울 땔감이 없다.';
        if (!bag.matches && !hasTool(bag, 'cord'))
            return '불을 붙일 성냥이나 활비비에 쓸 끈이 없다.';
        return '';
    }
    /** Bow drill success chance: outdoor survival helps. */
    drillChance() {
        return Math.min(1, IGNITE.drillBase + IGNITE.drillPerSurvival * this.skill('survival'));
    }
    load() {
        return load(this.state.bag);
    }
    /** Cancel the running action: game time already spent stays spent, nothing is gained. */
    /** The raw-water bottle boiling takes: the fullest first. */
    rawBottle() {
        return Object.keys(BOTTLE).filter(k => !BOTTLE[k].clean && this.state.bag[k]).sort((a, b) => BOTTLE[b].q - BOTTLE[a].q)[0];
    }
    /** A rain collector in reach holding at least a quarter bottle. */
    collectorNear() {
        return this.placedNear(this.state.x, this.state.y, 52).find((p) => p.kind === 'collector' && p.rainMs >= FACILITIES.collector.rainMsPerQ);
    }
    cancel() {
        const s = this.state, a = s.action;
        if (!a)
            return '';
        s.action = null;
        s.events = s.events.filter(e => !(e.type === 'actionDone' && e.seq === a.seq));
        return '작업을 중단했다.';
    }
    /** 0..1 progress of the running action, for the UI. */
    progress() {
        const a = this.state.action;
        return a ? Math.min(1, (this.state.elapsedMs - a.startMs) / (a.endMs - a.startMs)) : 0;
    }
    /** Default action for a target: confirm rescue at the site, pick up, drink, feed a fire, otherwise inspect. */
    primary(e) {
        if (e.kind === 'rescue')
            return 'signal';
        if (e.kind === 'shelter' || e.kind === 'bed')
            return 'rest'; // the UI opens the rest choices (rest/sleep happen where you stand)
        if (e.kind === 'pile')
            return 'pickup';
        if (e.kind === 'boar')
            return this.state.bag.spear ? 'hunt' : 'inspect';
        if (e.kind === 'mate')
            return this.state.mate === 'dead' ? 'search' : (this.state.mate === 'unheard' || this.state.mate === 'heard') && (this.state.bag.bandage || this.state.bag.first_aid_kit) ? 'aid' : 'inspect';
        if (e.kind === 'basecamp')
            return this.state.campLooted ? 'inspect' : 'search';
        if (e.kind === 'campfire') {
            const p = this.placedById(e.id);
            if (p?.kind === 'campfire' && !this.lit(p))
                return this.cannotIgnite(p) ? 'inspect' : 'ignite';
            return pickInputs(this.state.bag, [{ tag: 'fuel', n: 1 }]) ? 'stoke' : 'inspect';
        }
        return ENTITIES[e.kind].collect ? 'collect' : ENTITIES[e.kind].drink ? 'drink' : 'inspect';
    }
    targets() {
        const s = this.state, site = s.rescue.phase === 'window' ? this.site() : undefined;
        const r = this.reach(), list = this.world.nearby(s.x, s.y, r + 24).filter(e => !isRemoved(s.removed, e) && dist(s, e) < r && e.kind !== 'tree' && e.kind !== 'palm' && (!SMALL_THINGS.includes(e.kind) || this.sees(e.x, e.y)) && (e.kind !== 'bush' || hasTool(s.bag, 'cutting'))); // bushes only matter with a blade
        const m = this.mateSpot();
        if (m && dist(s, m) < r && s.mate !== 'helped')
            list.push({ id: 'mate', kind: 'mate', x: m.x, y: m.y, radius: 0, variant: 0 });
        for (const a of s.animals)
            if (dist(s, a) < r)
                list.push({ id: a.id, kind: 'boar', x: a.x, y: a.y, radius: 0, variant: 0 });
        if (site && dist(s, site) < 52)
            list.push({ id: site.id, kind: 'rescue', x: site.x, y: site.y, radius: 0, variant: 0 });
        // A lit fire is its own light: always within the normal reach. The rescue site is marked (beacon) and keeps it too.
        for (const p of this.placedNear(s.x, s.y, 52))
            if ((dist(s, p) < r && (!SMALL_THINGS.includes(p.kind) || this.sees(p.x, p.y))) || (p.kind === 'campfire' && this.lit(p)))
                list.push({ id: p.id, kind: p.kind, x: p.x, y: p.y, radius: 0, variant: 0 });
        return list;
    }
    target() {
        const a = this.state.action;
        if (a)
            return this.targetById(a.target);
        // The announced rescue site outranks nearby pickups, so the action button cannot hide it.
        return this.targets().sort((a, b) => +(b.kind === 'rescue') - +(a.kind === 'rescue') || dist(this.state, a) - dist(this.state, b) || a.id.localeCompare(b.id))[0];
    }
    /**
     * What the character can mark on their own map: facilities they built (they were there) and the expedition camp
     * once its spot has been explored or searched. Nothing is shown that the character has not seen.
     */
    mapMarks() {
        const s = this.state, camp = this.world.baseCamp;
        const marks = Object.values(s.placed).flat().filter(p => p.kind !== 'pile').map(p => ({ x: p.x, y: p.y, kind: 'facility' }));
        if (camp && (s.campLooted || explored(s.map, cellOf(camp.x, camp.y).cx, cellOf(camp.x, camp.y).cy)))
            marks.push({ x: camp.x, y: camp.y, kind: 'basecamp' });
        return marks;
    }
    targetById(id) {
        return this.targets().find(e => e.id === id);
    }
}
