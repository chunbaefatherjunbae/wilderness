import { World, TILE } from '../world/world.js';
import { compressed, Simulation, newState, STEP, SUPPORTED_DAY_MINUTES } from '../simulation/simulation.js';
import { BOTTLE, DIFFICULTY, ENTITIES, FACILITIES, ITEMS, RECIPES, TAG_LABEL, WEATHER } from '../content/content.js';
import { VOICE } from '../content/voice.js';
import { TRAITS, TRAIT_IDS, TRAIT_MAX, traitPoints, traitProblem } from '../content/traits.js';
import { ATTR, ATTRIBUTES, ATTRIBUTE_LABEL, ATTRIBUTE_NOTE, EFFECTIVE_SKILLS, FREE_SKILL_CAP, KNOWLEDGE_LABEL, LEVEL_LABEL, PROFESSIONS, SKILL_LABEL, SKILL_NOTE, attributePointsLeft, baseAttributes, finalAttribute, playableProfessions, specialProfessions, skillPointsLeft } from '../content/professions.js';
import { clockAt, duration, playTimeMs, survivalTime, worldClock } from '../simulation/time.js';
import { Renderer } from '../presentation/render.js';
import { toScreen } from '../presentation/camera.js';
import { Sound } from '../presentation/sound.js';
import { drawMap } from '../presentation/mapView.js';
import { importSave, openStore, readLedger, readRaw, readSave, writeSave } from '../storage/indexedDb.js';
import { ACHIEVEMENTS, CODEX, codexSeen, records } from '../simulation/records.js';
import { SaveQueue } from '../storage/saveQueue.js';
const el = (id) => document.getElementById(id);
const targetLabel = el('target');
const overlay = el('overlay'), panel = el('panel'), foot = el('foot'), controls = el('controls'), hud = el('hud'), joystick = el('joystick'), knob = el('knob'), action = el('action'), saveStatus = el('saveStatus'), game = el('game');
/** Character position before the latest sim step; rendering interpolates from it (sim stays fixed-step). */
let prev = { x: 0, y: 0 };
let sim, db, loaded, saveQueue, mode = 'home', storageError = '', position = { x: 0, y: 0 }, pointer = null, keys = new Set(), last = performance.now(), acc = 0, lastSave = 0, lastHud = 0, actionPointer = null, longTimer = 0, actionTarget = '', toastTimer = 0, offlineReady = false;
/** Shown on home until the next successful save archives the old record: unreadable reason or load notice. */
let saveIssue = '', saveNotice = '';
/** A newer service worker finished installing and waits (TDD T09: applied only from home, after saves). */
let updateWorker = null, applyingUpdate = false, registration, version = '';
/** Device preferences, kept outside the save (not part of any run). */
const pref = (k) => {
    try {
        return localStorage.getItem(`wilderness.${k}`) === '1';
    }
    catch {
        return false;
    }
};
const setPref = (k, on) => {
    try {
        localStorage.setItem(`wilderness.${k}`, on ? '1' : '0');
    }
    catch { /* private mode: lasts this session */ }
};
let devMode = pref('dev'), flip = pref('flip'), turned = false;
const VOLUMES = [['작게', .4], ['보통', 1], ['크게', 1.6]];
const sound = new Sound(!pref('mute'), (() => { try {
    return Number(localStorage.getItem('wilderness.volume')) || 1;
}
catch {
    return 1;
} })());
let hideSite = false;
let difficulty = (() => { try {
    const v = localStorage.getItem('wilderness.difficulty');
    return v && v in DIFFICULTY ? v : 'normal';
}
catch {
    return 'normal';
} })();
// Audio may only start inside a gesture (iOS); unlock() is a no-op once done.
for (const ev of ['pointerdown', 'keydown'])
    document.addEventListener(ev, () => sound.unlock(), { capture: true });
document.addEventListener('click', e => { if (e.target.closest?.('button'))
    sound.fx('tap'); }, { capture: true });
const renderer = new Renderer(el('world'), new URLSearchParams(location.search).get('art'));
/** What carried gear does (bag notes; the rules live in simulation/content). */
const ITEM_NOTE = { backpack: '등에 메면 가방 부피와 편한 무게가 늘어난다.', gloves: '끼고 있으면 돌을 깨다 손을 베일 위험이 줄어든다.', boots: '신고 있으면 험한 땅에서 덜 넘어지고 거머리가 덜 붙는다.', rope: '가지고 있으면 시설을 더 빨리 짓는다.', cordage: '로프처럼 가지고 있으면 시설을 더 빨리 짓는다.', fiber: '세 묶음으로 노끈을 꼴 수 있다.', forage_kit: '가지고 있으면 채집이 빨라진다.', bandage: '베인 상처를 감아 피를 멎게 하고 곪지 않게 한다.', poncho: '입고 있으면 비에 훨씬 덜 젖는다.', leaf_cape: '두르고 있으면 비에 덜 젖는다.', jungle_hat: '쓰고 있으면 비에 조금 덜 젖는다.', spear: '멧돼지를 사냥할 수 있다. 실패하면 달려든다.', meat_raw: '불에 구워 먹어야 안전하다.', radio: '능선이나 높은 바위 곁에서 구조를 요청할 수 있다. 부서지지 않는다.', fishing_line: '물가나 바닷가 모래밭에서 낚시할 수 있다.', fish_raw: '불에 구워 먹어야 안전하다.', clam_raw: '불에 구워 먹어야 안전하다.', coconut: '배도 채우고 갈증도 던다. 오래 간다.', torch_wood: '손전등이 없을 때 어두우면 저절로 불을 붙여 든다. 하나에 약 한 시간, 비가 오면 꺼진다. 멧돼지가 다가오지 않는다.' };
const pad = (n) => String(n).padStart(2, '0');
const formatDuration = (d) => `${d.days}일 ${d.hours}시간 ${d.minutes}분`;
const formatClock = (s, ms) => {
    const c = clockAt(s, ms);
    return `DAY ${pad(c.day)} ${pad(c.hour)}:${pad(c.minute)}`;
};
const OUTCOME_TITLE = { rescued: '생환', failed: '구조 실패', dead: '사망', abandoned: '탐사 포기' };
const ACTION_LABEL = { signal: '구조 확인', collect: '줍기', drink: '마시기', pickup: '줍기', stoke: '땔감 넣기', ignite: '불 붙이기', search: '뒤지기', hunt: '사냥', aid: '돌보기', rest: '쉬기', inspect: '조사' };
/** Button word for the default action: cutting a bush reads as cutting, not picking up. */
const RULES_NOTES = [
    ['물', '끓이지 않은 물은 탈이 날 수 있다. 폭우 뒤 흙탕물은 더 위험하다. 코코넛 속 물은 안전하다.'],
    ['불', '모닥불은 멧돼지와 모기를 쫓고 몸을 말린다. 성냥이나 활비비로 붙이고, 비가 오면 꺼진다.'],
    ['밤', '19시부터 6시까지. 멧돼지가 예민해지고 발을 헛디디기 쉽다. 물가와 진흙에선 모기가 문다(며칠 뒤 열). 횃불(가지와 섬유)은 앞을 밝히고 멧돼지를 쫓는다. 맑은 밤하늘의 별은 방향을 알려 준다.'],
    ['폭우', '한 시간 전에 하늘이 알려 준다. 숲에선 가지가 떨어지고, 높은 곳엔 번개가 친다. 해변에 둔 물건은 파도가 쓸어 간다.'],
    ['한낮', '10~16시 맑은 날 탁 트인 곳은 물이 빨리 준다. 숲 그늘로.'],
    ['바다', '썰물(하루 두 번, 두 시간) 때 모래밭에서 조개를 캔다. 야자나무에 오르면 코코넛을 딴다. 바닷가에서도 낚시가 된다. 밤 해변엔 바다거북이 알을 낳으러 온다.'],
    ['먹을 것', '날고기·날생선·날조개는 구워 먹는다. 열매는 섬마다 먹을 수 있는 게 다르다. 물가에 통발을 놓으면 기다리는 동안 물고기가 걸린다.'],
    ['상처', '베인 상처는 감지 않으면 곪는다. 젖은 채 밤을 보내면 몸이 식는다.'],
    ['구조', '통보가 오면 구조 지점으로. 가까이 가면 헬기 소리가 들린다. 시간을 넘기면 구조대가 철수한다.'],
];
/** Work that needs no target, offered on the action button where it can be done: a palm in reach, a beach at low tide. */
const spot = () => {
    if (!sim)
        return undefined;
    const palm = sim.palmNear();
    return palm && !((sim.state.culled[palm.id] ?? 0) > sim.state.elapsedMs) ? 'climb' : sim.shore() && sim.lowTide() ? 'clam' : undefined; // a picked palm is bare: nothing to offer
};
const SPOT_LABEL = { climb: '야자 오르기', clam: '조개 캐기' };
const doSpot = () => {
    const k = spot();
    if (!k || !sim)
        return false;
    toast(sim.beginSelf(k, 0));
    updateHud();
    return true;
};
const actionLabel = (e) => sim.primary(e) === 'collect' && ENTITIES[e.kind].collect?.tool ? '베기' : ACTION_LABEL[sim.primary(e)];
/** Compressed time while resting/sleeping: game ms per real ms (8 game hours in about 6 real seconds). */
const COMPRESS_RATE = 4800;
let compressBudget = 0;
// Only validated modes are offered (ROADMAP P1); the rest wait for the P0 movement/distance decision.
const TIME_MODE_NOTE = '회차 시작 시 고정되며 진행 중에는 바꿀 수 없어. 다른 배율은 이동·거리 모델 검증 후 제공.';
function resetInput() {
    keys.clear();
    position = { x: 0, y: 0 };
    pointer = null;
    knob.style.transform = '';
    window.clearTimeout(longTimer);
    actionPointer = null;
    actionTarget = '';
    acc = 0;
}
function running() {
    return !!sim && mode === 'play' && !document.hidden && !storageError;
}
function pauseFor(reason) {
    resetInput();
    if (sim && mode === 'play') {
        showPanel('pause', reason);
        void save();
    }
}
function toast(text, ms = 2200) {
    const t = el('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
}
/** Simulation messages from one frame shown together, one per line (the last one used to hide the rest). */
function toastAll(list) {
    const unique = [...new Set(list.filter(Boolean))];
    if (unique.length)
        toast(unique.join('\n'), 2200 + (unique.length - 1) * 1800);
}
function button(label, fn, primary = false) {
    const b = document.createElement('button');
    b.textContent = label;
    if (primary)
        b.className = 'primary';
    b.onclick = fn;
    return b;
}
function title(text, tag = 'h2') {
    const e = document.createElement(tag);
    e.textContent = text;
    panel.append(e);
}
function paragraph(text, small = false, parent = panel) {
    const e = document.createElement(small ? 'small' : 'p');
    e.textContent = text;
    parent.append(e);
}
function buttons(...b) {
    const d = document.createElement('div');
    d.className = 'buttons';
    d.append(...b);
    panel.append(d);
}
function line(a, b, parent = panel) {
    const d = document.createElement('div');
    d.className = 'line';
    for (const s of [a, b]) {
        const n = document.createElement('span');
        n.textContent = s;
        d.append(n);
    }
    parent.append(d);
}
/** Panel row: label (+ small note) on the left, compact buttons on the right. */
function row(label, note, ...bs) {
    const d = document.createElement('div'), t = document.createElement('div');
    d.className = 'row';
    t.textContent = label;
    if (note) {
        const n = document.createElement('small');
        n.textContent = note;
        t.append(n);
    }
    d.append(t, ...bs);
    panel.append(d);
}
function beginPanel(name) {
    mode = name;
    resetInput();
    overlay.hidden = false;
    controls.hidden = true;
    panel.className = 'panel';
    panel.replaceChildren();
    foot.replaceChildren();
    // Builders append synchronously; their closing button row then moves below the scrolling list, always on screen.
    // (A sticky footer inside the scroller fails in WebKit when the game is shown turned 90°.)
    queueMicrotask(() => {
        const last = panel.lastElementChild;
        if (last?.classList.contains('buttons'))
            foot.append(last);
    });
}
/** Hand-drawn pixel bitmap ('#' = ink, '+' = second colour) as a crisp SVG; one path per colour. */
function pixelSvg(rows, colors, label) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), w = Math.max(...rows.map(r => r.length));
    svg.setAttribute('viewBox', `0 0 ${w} ${rows.length}`);
    svg.setAttribute('class', 'icon');
    if (label) {
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', label);
    }
    else
        svg.setAttribute('aria-hidden', 'true');
    for (const [ch, fill] of Object.entries(colors)) {
        let d = '';
        rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === ch)
            d += `M${x} ${y}h1v1h-1z`; }));
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', d);
        path.setAttribute('fill', fill);
        svg.append(path);
    }
    return svg;
}
// 5x7 letters for the title (I is 3 wide); drawn twice, the ink copy offset as a hard drop shadow.
const GLYPH = {
    W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'], I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
    L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'], D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
    E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'], R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'], S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
};
function logo() {
    const word = [...'WILDERNESS'].map(c => GLYPH[c]), rows = Array(7).fill('');
    for (const g of word)
        for (let y = 0; y < 7; y++)
            rows[y] += g[y] + '..';
    // Game-logo treatment: bone top, canvas bottom, a one-pixel ink outline and a hard ink shadow below-right.
    const at = (x, y) => rows[y]?.[x] === '#';
    const out = [];
    for (let y = -1; y < 9; y++) {
        let r = '';
        for (let x = -1; x < rows[0].length + 1; x++)
            r += at(x, y) ? (y < 4 ? '#' : '=') : [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [-1, -2], [-2, -2], [-2, -1]].some(([dx, dy]) => at(x + dx, y + dy)) ? '+' : '.';
        out.push(r);
    }
    const svg = pixelSvg(out, { '+': '#0b1008', '#': '#ebe3c8', '=': '#c9b98a' }, 'WILDERNESS');
    svg.setAttribute('class', 'logo');
    return svg;
}
const ICON = {
    bag: ['..####..', '.#....#.', '########', '#..##..#', '#......#', '#.####.#', '#.#..#.#', '########'],
    journal: ['.######.', '.#....#.', '.#.##.#.', '.#....#.', '.#.##.#.', '.#....#.', '.#.##.#.', '.######.'],
    map: ['##.###.#', '#.##.###', '##.#..##', '#.##.#.#', '##.##..#', '#..#.#.#', '##.###.#', '########'],
    rest: ['..###...', '.###....', '###.....', '###.....', '###.....', '####...#', '.######.', '..####..'],
    pause: ['##..##', '##..##', '##..##', '##..##', '##..##', '##..##'],
};
function home() {
    beginPanel('home');
    hud.hidden = true;
    game.classList.add('title');
    panel.classList.add('home');
    const box = (cls) => Object.assign(document.createElement('div'), { className: cls });
    const intro = box('intro'), menu = box('menu'), notes = box('notes');
    const h1 = document.createElement('h1');
    h1.append(logo());
    intro.append(h1);
    paragraph('정글에서 깨어났다. 길을 찾고, 주변을 조사하고, 남은 물자를 확보해.', false, intro);
    paragraph('7일 뒤 구조대가 온다. 직업에 따라 탐사대 습격 또는 비행기 추락에서 시작하고, 특수모드는 무전으로 직접 구조를 요청해야 해. 수치와 일부 그림은 시험 중이야.', true, intro);
    if (saveIssue)
        paragraph(`${saveIssue} 새 탐사를 시작해도 기존 데이터는 지우지 않고 별도 보관돼.`, false, intro);
    else if (saveNotice)
        paragraph(saveNotice, true, intro);
    const label = document.createElement('label');
    label.htmlFor = 'seed';
    label.textContent = '월드 시드 (선택)';
    const input = document.createElement('input');
    input.id = 'seed';
    input.maxLength = 80;
    input.placeholder = '비워두면 새 정글 생성';
    menu.append(label, input);
    line('시간 배율', SUPPORTED_DAY_MINUTES.map(m => `하루 ${m}분`).join(' / '), menu);
    const begin = (id) => () => {
        const seed = input.value.trim() || crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
        const question = loaded?.lifecycle === 'active' ? '진행 중인 회차를 새 월드로 교체할까? 지금 회차는 이어할 수 없게 돼.' : saveIssue ? '읽을 수 없는 저장을 별도 보관하고 새 탐사를 시작할까?' : '';
        if (question)
            confirmPanel(question, () => chooseProfession(seed, id));
        else
            chooseProfession(seed, id);
    };
    // The first entry is the one to press: resume when a run is open, otherwise a new run.
    const newBtn = button('새 탐사', begin(), !loaded || loaded.lifecycle === 'ended');
    // The special mode (decision 2026-12-05: soldier only from here, never in the normal list).
    const specialBtn = button('특수모드', begin(specialProfessions()[0]?.id));
    newBtn.disabled = specialBtn.disabled = !!storageError || !saveQueue;
    const bs = [newBtn, ...(specialProfessions().length ? [specialBtn] : []), button('기록', () => void showRecords()), button('설정', () => showPanel('settings'))];
    if (loaded?.lifecycle === 'ended') {
        const last = loaded;
        paragraph(`지난 회차: ${OUTCOME_TITLE[last.outcome.kind]}, 생존 ${formatDuration(survivalTime(last))}`, true, notes);
        bs.splice(1, 0, button('지난 결과', () => report(last)));
    }
    else if (loaded) {
        const resumeBtn = button('이어서 탐사', () => void resume(loaded), true);
        resumeBtn.disabled = !!storageError || !saveQueue;
        bs.unshift(resumeBtn);
    }
    const row = box('buttons');
    row.append(...bs);
    row.firstElementChild.classList.add('lead');
    menu.append(row);
    checkUpdate();
    if (updateWorker) {
        paragraph('새 버전이 준비됐어. 적용하면 화면을 다시 불러와. 저장된 회차는 그대로야.', true, menu);
        const up = box('buttons');
        up.append(button('새 버전 적용', applyUpdate, true));
        up.firstElementChild.classList.add('lead');
        menu.append(up);
    }
    paragraph(storageError || (!saveQueue ? '저장소 연결 중…' : offlineReady ? '오프라인 캐시 준비 완료' : '오프라인 캐시는 HTTP localhost 또는 HTTPS에서 준비.'), true, notes);
    notes.lastElementChild.id = 'offlineNote';
    paragraph(keysNote(), true, notes);
    notes.lastElementChild.id = 'keysNote';
    panel.append(intro, menu, notes);
}
/** Character choice before a new run (spec §8): no scenario groups shown; possible gear never shown as certain. */
function chooseProfession(seed, id = 'guide') {
    const special = !!PROFESSIONS[id].specialMode;
    beginPanel('profession');
    panel.classList.add('wide');
    title(special ? '특수모드' : '직업 선택');
    const wrap = document.createElement('div'), list = document.createElement('div'), info = document.createElement('div');
    wrap.className = 'choose';
    list.className = 'choices';
    for (const p of special ? specialProfessions() : playableProfessions()) {
        const b = button(p.label, () => chooseProfession(seed, p.id), p.id === id);
        b.setAttribute('aria-pressed', String(p.id === id));
        list.append(b);
    }
    const p = PROFESSIONS[id], gear = p.gear.filter(g => g.item).map(g => g.label);
    const add = (text, small = true) => {
        const e = document.createElement(small ? 'small' : 'p');
        e.textContent = text;
        info.append(e);
    };
    add(p.summary, false);
    add('숙련: ' + Object.entries(p.skills).map(([k, v]) => `${SKILL_LABEL[k]} ${LEVEL_LABEL[v]}`).join(' · '));
    if (p.knowledge.length)
        add('전문 지식: ' + p.knowledge.map(k => KNOWLEDGE_LABEL[k]).join(' · '));
    if (gear.length)
        add(`가지고 있을 수 있는 물건: ${gear.join(', ')} (사고 때 잃어버렸을 수 있어${special ? '. 무전기는 반드시 가지고 있어' : ''})`);
    if (special)
        add('구조 요청 전에는 구조 시간이 흐르지 않는다. 능선이나 높은 바위 곁에서 무전으로 요청하면 72시간 뒤 구조 지점이 통보된다.');
    wrap.append(list, info);
    panel.append(wrap);
    buttons(button('취소', home), button('다음: 능력 배분', () => allocate(seed, id, baseAttributes(), { ...p.skills }), true));
}
/**
 * Free attribute and skill points (P2-M1). One compact grid of chips plus a single −/+ pair for the selected chip,
 * so the whole screen fits a 375 px landscape height without scrolling. Only skills with rules in this build appear.
 */
function allocate(seed, id, chosen, skills, pick = 'attr:STR') {
    beginPanel('allocate');
    panel.classList.add('wide');
    const p = PROFESSIONS[id], aLeft = attributePointsLeft(chosen), sLeft = skillPointsLeft(id, skills);
    title(`능력 배분 · ${p.label}`);
    paragraph(`능력치 남은 점수 ${aLeft}` + (p.freeSkillPoints ? ` · 숙련 남은 점수 ${sLeft}` : '') + ' (남은 점수는 시작하면 사라져)', true);
    panel.lastElementChild.id = 'pointsLeft';
    const again = (next = pick) => allocate(seed, id, chosen, skills, next);
    const chips = (entries) => {
        const d = document.createElement('div');
        d.className = 'chips';
        for (const [key, text] of entries) {
            const b = button(text, () => again(key), key === pick);
            b.setAttribute('aria-pressed', String(key === pick));
            d.append(b);
        }
        panel.append(d);
    };
    chips(ATTRIBUTES.map(a => [`attr:${a}`, `${ATTRIBUTE_LABEL[a]} ${finalAttribute(id, chosen, a)}`]));
    if (p.freeSkillPoints)
        chips(EFFECTIVE_SKILLS.map(k => [`skill:${k}`, `${SKILL_LABEL[k]} ${LEVEL_LABEL[skills[k] ?? 0] || '없음'}`]));
    const [kind, key] = pick.split(':');
    let note, dec = null, inc = null;
    if (kind === 'attr') {
        const a = key, v = chosen[a];
        note = `${ATTRIBUTE_LABEL[a]}: ${ATTRIBUTE_NOTE[a]} (한 칸당 약 ${ATTR.step * 100}%, 임시 수치)`;
        if (v > ATTR.min)
            dec = () => { chosen[a] = v - 1; again(); };
        if (v < ATTR.max && aLeft > 0)
            inc = () => { chosen[a] = v + 1; again(); };
    }
    else {
        const k = key, v = skills[k] ?? 0, base = p.skills[k] ?? 0;
        note = `${SKILL_LABEL[k]}: ${SKILL_NOTE[k]} (자유 점수로는 ${LEVEL_LABEL[FREE_SKILL_CAP]}까지)`;
        if (v > base)
            dec = () => { if (v - 1)
                skills[k] = v - 1;
            else
                delete skills[k]; again(); };
        if (v < FREE_SKILL_CAP && sLeft > 0)
            inc = () => { skills[k] = v + 1; again(); };
    }
    paragraph(note, true);
    const minus = button('−', () => dec?.()), plus = button('+', () => inc?.());
    minus.disabled = !dec;
    plus.disabled = !inc;
    minus.setAttribute('aria-label', '낮추기');
    plus.setAttribute('aria-label', '올리기');
    buttons(button('뒤로', () => chooseProfession(seed, id)), minus, plus, button('다음: 특성', () => chooseTraits(seed, id, chosen, skills, []), true));
}
/**
 * Traits (P2-M2): tap toggles a trait; one of the same group replaces the other. Flaws give points, strengths spend
 * them; start stays disabled until the list is valid (traitProblem), with the reason shown.
 */
function chooseTraits(seed, id, chosen, skills, traits, last) {
    beginPanel('traits');
    panel.classList.add('wide');
    title(`특성 · ${PROFESSIONS[id].label}`);
    const why = traitProblem(traits);
    paragraph(`특성 점수 ${traitPoints(traits)} · ${traits.length}/${TRAIT_MAX}개 (단점으로 얻은 점수를 장점에 써. 고르지 않아도 돼)`, true);
    panel.lastElementChild.id = 'traitPoints';
    const d = document.createElement('div');
    d.className = 'chips traits';
    for (const t of TRAIT_IDS.map(k => TRAITS[k])) {
        const on = traits.includes(t.id);
        const b = button(`${t.label} ${t.cost > 0 ? `−${t.cost}` : `+${-t.cost}`}`, () => {
            const next = on ? traits.filter(x => x !== t.id) : [...traits.filter(x => !t.group || TRAITS[x].group !== t.group), t.id];
            chooseTraits(seed, id, chosen, skills, next.length > TRAIT_MAX ? traits : next, t.id);
        }, on);
        b.setAttribute('aria-pressed', String(on));
        d.append(b);
    }
    panel.append(d);
    paragraph(last ? `${TRAITS[last].label}: ${TRAITS[last].note} (임시 수치)` : '장점은 점수를 쓰고(−), 단점은 점수를 준다(+).', true);
    if (why)
        paragraph(why, true);
    // Difficulty (P5): fixed for the run; the choice is remembered on this device for the next run.
    const level = document.createElement('div');
    level.className = 'chips';
    for (const k of Object.keys(DIFFICULTY)) {
        const b = button(`난이도 ${DIFFICULTY[k].label}`, () => { difficulty = k; try {
            localStorage.setItem('wilderness.difficulty', k);
        }
        catch { /* private mode: this session only */ } chooseTraits(seed, id, chosen, skills, traits, last); }, difficulty === k);
        b.setAttribute('aria-pressed', String(difficulty === k));
        level.append(b);
    }
    const hide = button(`구조 지점 화면 표시 ${hideSite ? '끔' : '켬'}`, () => { hideSite = !hideSite; chooseTraits(seed, id, chosen, skills, traits, last); }, hideSite);
    hide.setAttribute('aria-pressed', String(hideSite));
    level.append(hide);
    panel.append(level);
    paragraph(`${DIFFICULTY[difficulty].label}: ${DIFFICULTY[difficulty].note} (임시 수치)${hideSite ? ' 구조 지점 표시 끔: 통보 뒤 지점을 화면에 표시하지 않는다(하드코어).' : ''}`, true);
    const start = button('이 캐릭터로 시작', () => void startNew(seed, id, { attributes: chosen, skills, traits, difficulty, hideSite }), true);
    start.disabled = !!why;
    buttons(button('뒤로', () => allocate(seed, id, chosen, skills)), start);
}
function applyUpdate() {
    if (!updateWorker || mode !== 'home' || saveQueue?.busy)
        return;
    applyingUpdate = true;
    updateWorker.postMessage('apply');
}
/**
 * Ask the server for a newer worker. A home-screen app resumed from the background does not reload, so the browser's
 * own check (on navigation) never runs: check on home and whenever the app comes back to the front.
 */
const keysNote = () => `키보드: WASD 또는 방향키로 이동, E 행동, Esc 정지${version ? `. 버전 ${version}` : ''}`;
function checkUpdate() {
    if (registration && !document.hidden)
        registration.update().catch(() => { });
}
/** Watch a registration for a waiting worker; only an update (a page already controlled) counts. */
function watchUpdates(reg) {
    registration = reg;
    document.addEventListener('visibilitychange', checkUpdate);
    const found = () => {
        if (reg.waiting && navigator.serviceWorker.controller) {
            updateWorker = reg.waiting;
            if (mode === 'home')
                home();
        }
    };
    found();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', found));
    // Reload only for an update we asked for, never for the first install's clients.claim().
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (applyingUpdate)
            location.reload();
    });
}
/** In-game replacement for window.confirm (native dialogs break fullscreen/PWA flow and the game's tone). */
function confirmPanel(question, yes) {
    beginPanel('confirm');
    title('확인');
    paragraph(question);
    buttons(button('취소', home), button('진행', yes, true));
}
function setSaveStatus(text) {
    saveStatus.textContent = text;
    const mirror = document.getElementById('pauseSave');
    if (mirror)
        mirror.textContent = text;
}
async function save() {
    // An ended run is committed only by commitEnd (with its own retry screen), never by autosave.
    if (!sim || !saveQueue || storageError || sim.state.lifecycle !== 'active')
        return false;
    setSaveStatus('저장 중');
    const current = sim;
    try {
        const committed = await saveQueue.enqueue(current.state);
        current.state.revision = committed.revision;
        loaded = committed;
        saveIssue = saveNotice = '';
        setSaveStatus(saveQueue.busy ? '저장 중' : '저장됨');
        return true;
    }
    catch (e) {
        storageError = String(e instanceof Error ? e.message : e);
        setSaveStatus('저장 실패');
        saveStatus.dataset.state = 'error';
        if (mode !== 'error')
            showPanel('error', storageError);
        return false;
    }
}
/** [임시 2026-12-06] Opening lines (GDD G02 기본안): why help is 7 days away is the remote island and the storm season. */
const OPENING = {
    EXP: '습격을 피해 달아나다 정신을 잃었다. 구조 요청은 접수됐지만, 폭풍철 외딴 섬이라 구조대는 7일 뒤에야 들어올 수 있다.',
    AIR: '타고 있던 소형 비행기가 정글에 추락했다. 사고 신고는 접수됐지만, 폭풍철 외딴 섬이라 구조대는 7일 뒤에야 들어올 수 있다. 잔해를 뒤져 보자.',
    MIL: '가상의 훈련 임무 중 부대와 떨어져 통신이 끊겼다. 능선이나 높은 바위에 올라 무전으로 구조를 요청해야 한다. 요청하기 전까지 구조대는 오지 않는다.'
};
/** Permanent records (GDD G10): stats and achievements from the ledger of ended runs; a record only, no bonuses. */
async function showRecords() {
    let r, seen;
    try {
        const ledger = db ? await readLedger(db) : [];
        r = records(ledger);
        seen = codexSeen([...ledger, ...(loaded && loaded.lifecycle === 'active' ? [loaded] : []), ...(sim ? [sim.state] : [])]);
    }
    catch (e) {
        beginPanel('records');
        title('기록');
        paragraph(`기록을 읽지 못했어: ${String(e)}`);
        buttons(button('돌아가기', home));
        return;
    }
    beginPanel('records');
    panel.classList.add('wide');
    title('기록');
    const grid = document.createElement('div');
    grid.className = 'grid';
    line('끝난 회차', `${r.runs}회`, grid);
    line('생환', `${r.outcomes.rescued}회`, grid);
    line('사망', `${r.outcomes.dead}회`, grid);
    line('구조 실패·포기', `${r.outcomes.failed + r.outcomes.abandoned}회`, grid);
    line('가장 오래 버틴 시간', formatDuration(duration(r.longestMs)), grid);
    line('가장 멀리 걸은 거리', `${r.farthestTiles}칸`, grid);
    panel.append(grid);
    paragraph('난이도별 생환/회차: ' + Object.keys(DIFFICULTY).map(k => `${DIFFICULTY[k].label} ${r.byDifficulty[k].rescued}/${r.byDifficulty[k].runs}`).join(' · '), true);
    const best = Object.entries(r.best);
    if (best.length)
        paragraph('직업별 최고 기록: ' + best.map(([k, b]) => `${PROFESSIONS[k].label} ${formatDuration(duration(b.ms))}${b.rescued ? ' 생환' : ''}`).join(' · '), true);
    paragraph(`업적 ${r.achieved.length}/${ACHIEVEMENTS.length} — 기록으로만 남고 능력이나 직업을 열어 주지는 않아.`);
    for (const a of ACHIEVEMENTS)
        line(`${r.achieved.includes(a.id) ? '✓' : '·'} ${a.label}`, a.note);
    paragraph(`도감 ${seen.length}/${CODEX.length} — 조사하거나 마주친 것이 기록돼.`);
    for (const c of CODEX)
        line(seen.includes(c.id) ? c.label : '???', seen.includes(c.id) ? c.note : '아직 만나지 못했다.');
    buttons(button('돌아가기', home));
}
async function startNew(seed, professionId, character) {
    beginPanel('loading');
    title('정글 생성 중');
    paragraph('시드를 바탕으로 지형과 시작 지점을 계산하고 있어.');
    await new Promise(r => setTimeout(r, 30));
    try {
        const world = new World(seed);
        sim = new Simulation(world, newState(world, undefined, professionId, character));
        if (await save()) {
            play();
            toast(`${OPENING[sim.state.config.scenarioId]}\n“${VOICE[sim.state.config.professionId].start}”`, 7000);
        }
    }
    catch (e) {
        beginPanel('home');
        title('월드 생성 실패');
        paragraph(String(e));
        buttons(button('돌아가기', home));
    }
}
async function resume(s) {
    if (s.lifecycle !== 'active')
        return report(s); // ended runs never resume (TDD T08)
    beginPanel('loading');
    title('월드 복원 중');
    await new Promise(r => setTimeout(r, 30));
    try {
        const world = new World(s.config.seed);
        if (world.blocked(s.x, s.y, s.removed))
            throw Error('저장 위치가 유효하지 않음');
        sim = new Simulation(world, structuredClone(s));
        play();
    }
    catch (e) {
        title('복원 실패');
        paragraph(String(e));
        buttons(button('돌아가기', home));
    }
}
function play() {
    if (!sim || storageError)
        return;
    mode = 'play';
    game.classList.remove('title');
    prev = { x: sim.state.x, y: sim.state.y }; // new or resumed run: never interpolate from another position
    resetInput();
    overlay.hidden = true;
    controls.hidden = false;
    hud.hidden = false;
    last = performance.now();
    lastHud = 0;
    updateHud();
}
function showPanel(name, reason = '') {
    beginPanel(name);
    if (name === 'settings') {
        title('설정');
        if (sim) {
            line('시간 배율 (이 회차)', `하루 ${sim.state.config.dayMinutes}분`);
            paragraph(TIME_MODE_NOTE, true);
        }
        row('화면 방향', '세로로 잠긴 폰에서는 게임을 눕혀 보여줘. 거꾸로면 뒤집어.', button('뒤집기', () => {
            flip = !flip;
            setPref('flip', flip);
            resize();
        }));
        if (!sim && db) {
            // Backups (AGENTS: the browser may clear site data): a JSON file of the active save; importing keeps the old one archived.
            row('저장 백업', '브라우저가 저장을 지울 수 있어. 가끔 파일로 내보내 두면 다시 가져올 수 있어.', button('내보내기', async () => {
                const raw = await readRaw(db);
                if (raw === undefined)
                    return toast('내보낼 저장이 없어.');
                const a = document.createElement('a');
                a.href = URL.createObjectURL(new Blob([JSON.stringify(raw)], { type: 'application/json' }));
                a.download = `wilderness-save-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
            }), button('가져오기', () => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = 'application/json,.json';
                input.onchange = async () => {
                    const file = input.files?.[0];
                    if (!file)
                        return;
                    let raw;
                    try {
                        raw = JSON.parse(await file.text());
                    }
                    catch {
                        return toast('백업 파일을 읽을 수 없어.');
                    }
                    if (!confirm('지금 저장을 이 백업으로 바꿀까? 지금 저장은 따로 보관돼.'))
                        return;
                    const r = await importSave(db, raw).catch(e => ({ status: 'unreadable', reason: String(e) }));
                    if (r.status !== "ok")
                        return toast(`가져오지 못했어: ${"reason" in r ? r.reason : "빈 파일"}`);
                    location.reload();
                };
                input.click();
            }));
        }
        row('소리', '꺼도 동물·사람 소리가 나는 곳은 화면에 표시돼.', button(sound.on ? '소리 끄기' : '소리 켜기', () => {
            sound.setOn(!sound.on);
            setPref('mute', !sound.on);
            showPanel('settings');
        }), ...VOLUMES.map(([label, v]) => button(label, () => {
            sound.setOn(true, v);
            setPref('mute', false);
            try {
                localStorage.setItem('wilderness.volume', String(v));
            }
            catch { /* private mode: this session only */ }
            showPanel('settings');
        }, sound.on && sound.volume === v)));
        row('개발자 모드', '시간 건너뛰기·구조 지점 이동 등. 사용한 회차는 결과에 표시돼.', button(devMode ? '끄기' : '켜기', () => {
            devMode = !devMode;
            setPref('dev', devMode);
            showPanel('settings');
        }));
        buttons(button('돌아가기', () => sim ? showPanel('pause') : home()));
        return;
    }
    if (name === 'error') {
        title('저장 오류');
        paragraph(reason);
        paragraph('기존 정상 저장은 보존돼. 새로고침 후 다시 열어줘.');
        buttons(button('새로고침', () => location.reload(), true));
        return;
    }
    if (!sim) {
        home();
        return;
    }
    const s = sim.state;
    if (name === 'pause') {
        title('일시정지');
        paragraph(reason || '게임 시간은 정지되어 있어.');
        line('저장 상태', saveStatus.textContent || '');
        panel.lastElementChild.lastElementChild.id = 'pauseSave';
        buttons(button('계속하기', play, true), button('설정', () => showPanel('settings')), button('메인으로', () => {
            void returnHome();
        }));
        buttons(button('생존 수칙', () => showPanel('rules')), ...(devMode ? [button('개발자', () => showPanel('dev'))] : []), button('탐사 포기', () => {
            beginPanel('confirm');
            title('탐사 포기');
            paragraph('이 회차를 포기로 끝낼까? 기록은 영구히 남고 다시 이어할 수 없어.');
            buttons(button('취소', () => showPanel('pause')), button('포기', () => {
                if (!sim)
                    return;
                sim.abandon();
                void commitEnd();
            }, true));
        }));
    }
    else if (name === 'rules') {
        // What a survival handbook would say: how the world works, never the hidden odds (G11).
        title('생존 수칙');
        for (const [k, v] of RULES_NOTES)
            row(k, v);
        buttons(button('돌아가기', () => showPanel('pause')));
    }
    else if (name === 'dev') {
        title('개발자');
        paragraph(`${formatClock(s, s.elapsedMs)} · ${s.rescue.phase === 'unrequested' ? '구조 요청 전' : s.rescue.phase === 'waiting' ? `구조 통보 ${formatClock(s, s.rescue.openMs)}` : `구조 철수 ${formatClock(s, s.rescue.closeMs)}`}`, true);
        const skip = (ms, keep = false) => () => devDone(sim.devSkip(ms, keep));
        buttons(button('+1시간', skip(HOUR_MS)), button('+6시간', skip(6 * HOUR_MS)), button('+1일', skip(24 * HOUR_MS)));
        buttons(s.rescue.phase === 'unrequested' ? button('무전 요청 접수', () => devDone([sim.devRadio()])) : s.rescue.phase === 'waiting' ? button('구조 통보까지', skip(s.rescue.openMs - s.elapsedMs, true)) : button('구조 지점으로', () => devDone([sim.devToSite()])), button('몸 회복', () => devDone([sim.devHeal()])), button('물자 받기', () => devDone(['branch', 'stone', 'fruit_red', 'fruit_yellow'].map(k => sim.devGive(k, 4)).concat(Object.keys(BOTTLE).some(k => s.bag[k]) ? [] : [sim.devGive('bottle', 1)]))));
        paragraph('시간 건너뛰기는 실제 규칙대로 몸이 소모돼(사망 가능). \'구조 통보까지\'만 몸을 유지해.', true);
        buttons(button('돌아가기', () => showPanel('pause')));
    }
    else if (name === 'bag') {
        title('가방');
        const entries = Object.entries(s.bag).sort((a, b) => a[0].localeCompare(b[0])), l = sim.load();
        if (!entries.length && !Object.keys(s.worn).length)
            paragraph('아직 확보한 물자가 없어.');
        // Worn gear first (not in the bag: its volume is free, its mass still counts).
        for (const [slot, k] of Object.entries(s.worn))
            row(`${ITEMS[k].label} (착용)`, ITEM_NOTE[k] ?? '', button('벗기', () => {
                if (sim)
                    toast(sim.unwear(slot));
                showPanel('bag');
                void save(); // instant changes are saved at once, not only when the panel closes
            }));
        const act = (kind, label, k) => button(label, () => {
            play();
            if (sim)
                toast(sim.beginSelf(kind, k));
            updateHud();
        });
        // Item actions offered only where they can work now (fill at water, boil at a lit fire).
        const uses = (k) => [
            ...(ITEMS[k].food ? [act('eat', ITEMS[k].food.energyMs ? '먹기' : '마시기', k)] : []),
            ...(k === 'first_aid_kit' && (s.body.sick || s.injuries.length) ? [act('treat', '치료', k)] : []),
            ...(BOTTLE[k] && BOTTLE[k].q < 4 && (sim.collectorNear() || sim.waterNear()) ? [act('fill', sim.collectorNear() ? '빗물 담기' : '물 담기', k)] : []),
            ...(BOTTLE[k] && !BOTTLE[k].clean && sim.fireNear() ? [act('boil', '끓이기', k)] : []),
            ...(k === 'bandage' && s.injuries.some(i => i.kind === 'cut') ? [act('bandage', '감기', k)] : []),
            ...(k === 'radio' && s.rescue.phase === 'unrequested' ? [act('radio', '구조 요청', k)] : []),
            ...(k === 'fishing_line' && (sim.waterNear() || sim.shore()) ? [act('fish', '낚시', k)] : []),
            ...(ITEMS[k].wear ? [button('착용', () => {
                    if (sim)
                        toast(sim.wear(k));
                    showPanel('bag');
                    void save(); // instant changes are saved at once, not only when the panel closes
                })] : []),
            ...(ITEMS[k].dried && sim.fireNear() && sim.freshCount(k) ? [act('dry', ITEMS[k].tags.includes('meat') ? '굽기' : '말리기', k)] : [])
        ];
        const note = (k) => [sim.foodNote(k), sim.freshNote(k), BOTTLE[k] && !BOTTLE[k].clean ? '끓이지 않은 물. 마시면 탈이 날 수 있다. 목마른 만큼만 마신다.' : k === 'bottle' ? '물가나 빗물 받이에서 물을 담을 수 있다.' : BOTTLE[k] ? '목마른 만큼만 마시고 나머지는 남긴다.' : k === 'flashlight' ? (s.battery ? `어두우면 저절로 켜진다. 배터리 약 ${Math.ceil(s.battery / 3_600_000)}시간 남음.` : '배터리가 다 됐다.') : ITEM_NOTE[k] ?? ''].filter(Boolean).join(' ');
        // One item per row (the list scrolls; the footer buttons stay pinned).
        for (const [k, n] of entries)
            row(`${ITEMS[k].label} ${n}개`, note(k), ...uses(k), button('내려놓기', () => {
                if (sim)
                    toast(sim.drop(k, 1));
                showPanel('bag');
                void save(); // instant changes are saved at once, not only when the panel closes
            }));
        line('무게 · 부피 (임시 수치)', `${((l.massG + sim.wornMass()) / 1000).toFixed(1)} kg · ${(l.volumeMl / 1000).toFixed(1)} / ${(sim.limits().volumeMl / 1000).toFixed(1)} L`);
        if (l.massG > sim.limits().comfortG)
            paragraph('짐이 무거워 느려지고 쉽게 지쳐.', true);
        buttons(button('제작', () => showPanel('craft')), button('닫기', play));
    }
    else if (name === 'craft') {
        title('제작');
        for (const r of Object.values(RECIPES)) {
            const why = sim.craftProblem(r.id), needs = [...r.inputs.map(i => `${TAG_LABEL[i.tag]} ${i.n}`), ...r.tools.map(t => TAG_LABEL[t]), `${r.durationMs / 60_000}분`].join(' · ');
            const make = button('만들기', () => {
                play();
                if (sim)
                    toast(sim.beginSelf('craft', r.id));
                updateHud();
            });
            make.disabled = !!why;
            row(r.label, why || needs, make);
        }
        paragraph('재료는 완성될 때 쓰여. 중간에 멈추면 그대로 남아. 시설은 바라보는 방향 바로 앞에 세워져.', true);
        buttons(button('가방', () => showPanel('bag')), button('닫기', play));
    }
    else if (name === 'journal') {
        title('생존 현황');
        // Short facts in two columns, sentences full width: keeps the panel within a 320 px landscape height.
        const grid = document.createElement('div'), site = sim.site();
        grid.className = 'grid';
        line('직업', PROFESSIONS[s.config.professionId].label, grid);
        line('생존 시간', formatDuration(survivalTime(s)), grid);
        line('이동 거리', `${Math.floor(s.distance / TILE)} 칸`, grid);
        if (s.rescue.phase === 'unrequested')
            line('구조 요청', '아직 (능선·높은 바위에서 무전)', grid);
        else if (s.rescue.phase === 'waiting')
            line('구조 통보 예정', formatClock(s, s.rescue.openMs), grid);
        else
            line('구조 철수', formatClock(s, s.rescue.closeMs), grid);
        line('시드', s.config.seed, grid);
        line('난이도', DIFFICULTY[s.config.difficulty ?? 'normal'].label + (s.config.hideSite ? ' · 지점 표시 끔' : ''), grid);
        panel.append(grid);
        line('몸 상태', sim.symptoms().join(', ') || '특이 증상 없음');
        const left = sim.hoursLeft();
        line('버틸 수 있는 시간', `물 ${roughly(left.water)}, 식량 ${roughly(left.energy)}, 잠 없이 ${roughly(left.fatigue)} (움직일 때 기준, 바닥나면 몸이 상하기 시작한다)`);
        if (sim.diagnosis())
            line('진단', sim.diagnosis());
        line('물때', sim.lowTide() ? '지금 썰물 (바닷가 모래밭에서 조개를 캘 수 있다)' : `다음 썰물 ${formatClock(s, s.elapsedMs + sim.untilLowTide())}쯤`);
        if (sim.campHint())
            line('탐사대 야영지', sim.campHint());
        if (s.rescue.phase === 'window') {
            line('구조 지점', site ? site.clue : '없음');
            if (sim.bearing())
                line('방향', sim.bearing());
        }
        buttons(button('지도', () => showPanel('map')), button('닫기', play));
    }
    else if (name === 'map') {
        title('지도');
        const c = document.createElement('canvas');
        c.id = 'map';
        c.setAttribute('aria-label', '탐색한 지역 지도');
        panel.append(c);
        drawMap(c, sim);
        paragraph(`걸어 다닌 곳과 높은 곳에서 본 곳만 그려져. ■ 내가 지은 시설${sim.mapMarks().some(m => m.kind === 'basecamp') ? ` · ◆ ${sim.label('basecamp')}` : ''}.${sim.knowsPosition() ? '' : ' 지도에서 지금 위치를 확신할 수 없어.'}`, true);
        buttons(button('현황', () => showPanel('journal')), button('닫기', play));
    }
    else if (name === 'rest') {
        title('쉬기');
        paragraph('쉬거나 자는 동안 시간이 빠르게 흘러. 갈증·허기가 심해지거나 구조 통보가 오면 깨어나고, 행동 버튼으로 언제든 멈출 수 있어.', true);
        const boosts = sim.restBoosts(), NAME = { shelter: '간이 쉼터', bed: '나뭇가지 잠자리', campfire: '모닥불' };
        paragraph(boosts.length ? `지금 받는 효과: ${boosts.map(f => `${NAME[f]}(회복 ${FACILITIES[f].sleepQuality}배)`).join(', ')}${sim.sheltered() ? ', 비를 맞지 않고 덜 식는다' : ''}.` : '곁에 쉼터·잠자리·불붙은 모닥불이 없어 회복은 보통이야. 시설에 바짝 붙어서 쉬면 더 잘 쉴 수 있어.', true);
        const start = (kind, hours) => () => {
            play();
            if (sim)
                toast(sim.beginSelf(kind, hours));
            updateHud();
        };
        buttons(button('휴식 1시간', start('rest', 1)), button('잠 4시간', start('sleep', 4)), button('잠 8시간', start('sleep', 8), true));
        if (sim.shore() && !sim.lowTide())
            paragraph(`물이 차 있어. 다음 썰물은 ${formatClock(s, s.elapsedMs + sim.untilLowTide())}쯤. 물이 빠지면 모래밭에서 조개를 캘 수 있어.`, true);
        buttons(button('취소', play));
    }
    else if (name === 'actions') {
        const e = sim.targetById(reason);
        title(e ? sim.label(e.kind) : '대상 없음');
        if (e) {
            const id = e.id;
            buttons(button('조사하기', () => {
                play();
                doAction(id, 'inspect');
            }), ...(sim.primary(e) !== 'inspect' ? [button(actionLabel(e), () => {
                    play();
                    doAction(id, sim.primary(e));
                }, true)] : []));
        }
        buttons(button('취소', play));
    }
}
const HOUR_MS = 3_600_000;
/** After a developer shortcut: endings and the rescue notice go through the normal screens. */
function devDone(messages) {
    if (!sim)
        return;
    prev = { x: sim.state.x, y: sim.state.y };
    if (sim.state.lifecycle !== 'active')
        return void commitEnd();
    if (sim.state.rescue.phase === 'window' && messages.some(m => m.startsWith('구조 통보')))
        return rescueNotice();
    showPanel('dev');
    const m = messages.filter(Boolean);
    if (m.length)
        toast(m[m.length - 1]);
    void save();
}
/** Window opened (GDD G02): the game pauses on a notice so it cannot be missed. */
function rescueNotice() {
    if (!sim)
        return;
    const s = sim.state, site = sim.site();
    void save();
    beginPanel('notice');
    title('구조 통보');
    paragraph(site ? `구조 작전이 시작됐어. 구조 지점은 ${site.clue}.` : '구조 작전이 시작됐지만 접근 가능한 구조 지점을 찾지 못했어.');
    if (sim.bearing())
        line('방향', sim.bearing());
    line('구조 철수', formatClock(s, s.rescue.closeMs));
    paragraph('지점에 가까이 가면 신호 표식이 보여. 표식 앞에서 \'구조 확인\'을 마치면 생환이야.', true);
    buttons(button('계속하기', play, true));
}
/**
 * Terminal commit (TDD T08): the final state and its ledger entry are written together before the report shows.
 * On failure the run stays ended (no resume) and the player gets an explicit retry, never a fake success.
 */
async function commitEnd(retry = false) {
    if (!sim || !saveQueue)
        return;
    const s = sim.state;
    beginPanel('ending');
    hud.hidden = true;
    title('결과 기록 중');
    try {
        const committed = await (retry ? saveQueue.retry(s) : saveQueue.enqueue(s));
        s.revision = committed.revision;
        loaded = committed;
        saveIssue = saveNotice = '';
        report(committed);
    }
    catch (e) {
        beginPanel('ending');
        title('결과 저장 실패');
        paragraph(String(e instanceof Error ? e.message : e));
        paragraph('회차는 끝났고 다시 이어할 수 없어. 결과가 아직 저장되지 않았으니 다시 시도해줘.', true);
        buttons(button('다시 시도', () => void commitEnd(true), true));
    }
}
function report(s) {
    sim = undefined;
    beginPanel('report');
    hud.hidden = true;
    const o = s.outcome;
    title(OUTCOME_TITLE[o.kind]);
    paragraph(o.cause);
    const grid = document.createElement('div'), sec = Math.floor(playTimeMs(s) / 1000);
    grid.className = 'grid';
    panel.append(grid);
    line('직업', PROFESSIONS[s.config.professionId].label, grid);
    line('생존 시간', formatDuration(survivalTime(s)), grid);
    line('종료 시각', formatClock(s, o.atMs), grid);
    line('실제 플레이', `${Math.floor(sec / 60)}분 ${sec % 60}초`, grid);
    line('이동 거리', `${Math.floor(s.distance / TILE)} 칸`, grid);
    line('확보한 물자', `${Object.values(s.bag).reduce((a, b) => a + b, 0)}개`, grid);
    line('시드', s.config.seed, grid);
    line('난이도', DIFFICULTY[s.config.difficulty ?? 'normal'].label + (s.config.hideSite ? ' · 지점 표시 끔' : ''), grid);
    if (s.dev)
        line('개발자 모드', '사용함', grid);
    const met = CODEX.filter(c => s.seen?.includes(c.id)).map(c => c.label);
    if (met.length)
        line('이번에 마주친 것', met.join(', '));
    paragraph('이 기록은 영구히 남고, 이 회차는 다시 이어할 수 없어.', true);
    // Share the result and seed (P5): the system share sheet, or the clipboard where there is none. Nothing personal is included.
    const text = `WILDERNESS · ${OUTCOME_TITLE[o.kind]} · ${PROFESSIONS[s.config.professionId].label} · 생존 ${formatDuration(survivalTime(s))} · 시드 ${s.config.seed}${s.dev ? ' (개발자 모드)' : ''}`;
    buttons(button('메인으로', home, true), button('결과 공유', async () => {
        try {
            if (navigator.share)
                await navigator.share({ text });
            else {
                await navigator.clipboard.writeText(text);
                toast('결과를 복사했어.');
            }
        }
        catch (e) {
            if (e.name !== 'AbortError')
                toast('공유하지 못했어.');
        }
    }));
}
async function returnHome() {
    beginPanel('saving');
    title('저장 중');
    if (await save()) {
        sim = undefined;
        home();
    }
}
function doAction(id, kind) {
    if (!running() || !sim)
        return;
    if (sim.state.action && !kind) {
        // The action button doubles as cancel while work is running (GDD G09).
        toast(sim.cancel());
        updateHud();
        return;
    }
    const e = sim.targetById(id);
    if (!e) {
        toast('대상이 바뀌었어.');
        return;
    }
    const k = kind || sim.primary(e);
    if (k === 'rest') {
        // Targetable a little farther than the facility helps: say so instead of resting without the bonus.
        if (!sim.restBoosts().includes(e.kind))
            return void toast(`${sim.label(e.kind)}에 바짝 붙어야 효과가 있다.`);
        return void showPanel('rest');
    }
    toast(sim.begin(id, k));
    updateHud();
}
/** '약 N시간' / '약 N일' for a game-hour estimate (coarse on purpose: it is the character's own sense of it). */
// Hard (G11 정보 범위): the body is felt, not counted: words instead of hours.
const roughly = (h) => sim?.state.config.difficulty === 'hard' ? (h < 3 ? '얼마 못 가' : h < 12 ? '한나절쯤' : h < 36 ? '하루쯤' : '며칠은')
    : h < 1 ? '1시간도 안 돼' : h < 48 ? `약 ${Math.floor(h)}시간` : `약 ${Math.floor(h / 24)}일`;
const LEFT_LABEL = { water: ['물', '탈수'], energy: ['식량', '굶주림'], fatigue: ['잠', '탈진'] };
let warned = {}, warnedRun = '';
/**
 * Owner request 2026-12-06: show how long the character can hold out, and make it felt. The HUD names the shortest of
 * water / food / sleep (red under 6 game h, pulsing under 2); crossing 12/6/2 h warns once; the screen edge pulses red
 * when the body is already failing. Also the rescue countdown.
 */
function urgency(s) {
    if (!sim)
        return;
    if (warnedRun !== s.config.runId) {
        warned = {};
        warnedRun = s.config.runId;
    }
    const left = sim.hoursLeft(), [k, h] = Object.entries(left).sort((a, b) => a[1] - b[1])[0];
    const u = el('urgent');
    u.textContent = h === 0 ? `${LEFT_LABEL[k][1]} 진행 중` : `${LEFT_LABEL[k][1]}까지 ${roughly(h)}`;
    u.dataset.level = h < 2 ? 'critical' : h < 6 ? 'danger' : h < 12 ? 'warn' : '';
    for (const [key, hours] of Object.entries(left)) {
        const bucket = [2, 6, 12].find(t => hours < t) ?? 99;
        if (bucket < (warned[key] ?? 99) && hours > 0)
            toast(`${LEFT_LABEL[key][0]} 없이 ${roughly(hours)} 버틸 수 있다.`);
        warned[key] = bucket;
    }
    const failing = Object.values(left).some(v => v === 0) || sim.symptoms().some(t => /쇠약|의식/.test(t)) || s.injuries.some(i => i.bleedMs > 0);
    el('game').classList.toggle('critical', s.lifecycle === 'active' && failing);
    const r = s.rescue, eta = el('eta'), until = (ms) => { const m = Math.max(0, Math.floor((ms - s.elapsedMs) / 60_000)); return m >= 1440 ? `${Math.floor(m / 1440)}일 ${Math.floor(m % 1440 / 60)}시간` : `${Math.floor(m / 60)}시간 ${m % 60}분`; };
    eta.hidden = r.phase !== 'waiting' && r.phase !== 'window';
    eta.textContent = r.phase === 'waiting' ? `구조 통보까지 ${until(r.openMs)}` : r.phase === 'window' ? `구조대 철수까지 ${until(r.closeMs)}` : '';
}
/** Pack UI icon (public/art/ui) for a symptom word. */
const symptomIcon = (t) => /갈증|탈수/.test(t) ? 'thirst' : /허기|기력/.test(t) ? 'hunger' : /피로|탈진/.test(t) ? 'fatigue' : /배탈/.test(t) ? 'poison'
    : /저체온|오한/.test(t) ? 'temp' : /젖음/.test(t) ? 'wet' : /쇠약|의식/.test(t) ? 'hp' : 'injury';
function updateHud() {
    if (!sim)
        return;
    const s = sim.state, clock = worldClock(s);
    el('day').textContent = `DAY ${pad(clock.day)}`;
    el('time').textContent = `${pad(clock.hour)}:${pad(clock.minute)}`;
    const t = sim.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE));
    el('terrain').textContent = ({ forest: '밀림', clearing: '개활지', water: '물', ford: '얕은 물길', mud: '습지', rock: '암석', ridge: '고지대', sea: '바다', sand: '모래톱' })[t] + ', ' + (sim.foggy() ? '안개' : WEATHER.label[sim.weather()]) + (sim.sheltered() ? ', 쉼터 안' : sim.sunlit() ? ', 뙤약볕' : '') + (sim.shore() ? (sim.lowTide() ? ', 썰물' : ', 밀물') : '') + (sim.flame() ? ', 횃불' : '');
    el('count').textContent = String(Object.values(s.bag).reduce((a, b) => a + b, 0));
    const syms = sim.symptoms(), sym = syms.join(', '), symEl = el('symptoms');
    if (symEl.dataset.k !== sym) {
        symEl.dataset.k = sym; // rebuilt only on change (updateHud runs every frame)
        symEl.replaceChildren(...syms.map((t, i) => { const sp = Object.assign(document.createElement('span'), { textContent: t + (i < syms.length - 1 ? ', ' : ''), className: 'sym' }); sp.dataset.icon = symptomIcon(t); return sp; }));
    }
    symEl.hidden = !sym;
    el('time').dataset.icon = sim.night() ? 'time_night' : 'time_day';
    urgency(s);
    el('terrain').dataset.icon = 'weather_' + (sim.foggy() ? 'cloudy' : sim.weather());
    el('sleeping').hidden = !compressed(s.action);
    const e = actionPointer !== null ? sim.targetById(actionTarget) : sim.target();
    const target = el('target');
    target.hidden = !e;
    const pile = e?.kind === 'pile' ? sim.placedById(e.id) : undefined;
    target.textContent = pile?.kind === 'pile' ? `${ITEMS[pile.item].label} ${pile.n}개` : e ? sim.label(e.kind) : '';
    const busy = !!s.action;
    const k = e || busy ? undefined : spot();
    action.disabled = !e && actionPointer === null && !busy && !k;
    action.textContent = busy ? '중단' : e ? actionLabel(e) : k ? SPOT_LABEL[k] : '행동';
    action.classList.toggle('busy', busy);
    action.style.setProperty('--p', String(sim.progress()));
}
/**
 * On-screen rescue-site guide (decision 2026-12-05: shown by default; a later hardcore mode hides it). Over the site
 * when it is on screen, otherwise an arrow at the screen edge pointing to it.
 */
const siteArrow = el('siteArrow');
function siteGuide(view, origin) {
    const site = sim?.state.rescue.phase === 'window' && !sim.state.config.hideSite ? sim.site() : undefined;
    siteArrow.hidden = !site;
    if (!site)
        return;
    const p = toScreen(view, origin, site.x, site.y - 34), W = controls.clientWidth, H = controls.clientHeight, m = 56;
    const dx = p.x - W / 2, dy = p.y - H / 2, inside = Math.abs(dx) < W / 2 - m && Math.abs(dy) < H / 2 - m;
    const t = inside ? 1 : Math.min((W / 2 - m) / Math.max(Math.abs(dx), .001), (H / 2 - m) / Math.max(Math.abs(dy), .001));
    const angle = inside ? 180 : Math.atan2(dy, dx) * 180 / Math.PI + 90;
    siteArrow.style.transform = `translate(${Math.round(W / 2 + dx * t)}px, ${Math.round(H / 2 + dy * t)}px) translate(-50%, -50%)`;
    siteArrow.firstElementChild.style.transform = `rotate(${Math.round(angle)}deg)`;
}
/**
 * Owner request 2026-12-06: things that make a sound are also marked where they are (a ripple and a word on screen, an
 * arrow at the screen edge when off screen), so play with the sound off still hears them. Pulses repeat per source.
 */
const CUE = { boar: { everyMs: 2600, word: '그르릉' }, charge: { everyMs: 750, word: '꾸에엑!' }, mate: { everyMs: 7000, word: '으으…' }, mosquito: { everyMs: 5000, word: '앵앵' }, rotor: { everyMs: 4000, word: '두두두' } };
let cueNext = {}, nextStep = 0, nextCrackle = 0, nextBolt = 0, lastSeq = -1, lastHurt = -1, lastRun = '';
/** One-shot at the start of each action (presentation only). */
const ACTION_FX = { collect: 'rustle', pickup: 'rustle', search: 'rustle', hunt: 'rustle', craft: 'knock', bandage: 'rustle', treat: 'rustle', aid: 'rustle', fish: 'splash', clam: 'rustle', climb: 'rustle', fill: 'splash', drink: 'gulp', eat: 'gulp', stoke: 'knock', ignite: 'knock', dry: 'knock', boil: 'knock' };
function soundCues(view, origin, now, walking) {
    if (!sim)
        return;
    const s = sim.state, W = controls.clientWidth, H = controls.clientHeight, m = 56, live = new Set();
    if (walking && now >= nextStep) {
        nextStep = now + 380;
        sound.step(['water', 'ford', 'mud', 'sea'].includes(sim.world.terrain(Math.floor(s.x / TILE), Math.floor(s.y / TILE))));
    }
    const seq = s.action?.seq ?? -1;
    if (seq !== lastSeq && s.action) {
        const k = ACTION_FX[s.action.kind];
        if (k)
            sound.fx(k);
    }
    lastSeq = seq;
    const hurt = s.injuries.length;
    if (lastRun !== s.config.runId) {
        lastRun = s.config.runId;
        lastHurt = hurt;
    } // a new run's starting wounds are not news
    if (lastHurt >= 0 && hurt > lastHurt)
        sound.fx('hurt');
    lastHurt = hurt;
    if (now >= nextCrackle && sim.restBoosts().includes('campfire')) {
        nextCrackle = now + 120 + Math.random() * 500;
        sound.fx('crackle');
    }
    // Storm atmosphere (visual RNG, not the game's): a sky flash now and then, thunder a moment later.
    if (sim.weather() !== 'storm')
        nextBolt = now + 4000;
    else if (now >= nextBolt) {
        nextBolt = now + 7000 + Math.random() * 16000;
        game.classList.remove('flash');
        void game.offsetWidth; // restart the animation
        game.classList.add('flash');
        setTimeout(() => sound.fx('thunder'), 500 + Math.random() * 1500);
    }
    for (const src of sim.sounds()) {
        const key = src.id + src.kind;
        live.add(key);
        if (now < (cueNext[key] ?? 0))
            continue;
        cueNext[key] = now + CUE[src.kind].everyMs;
        const p = toScreen(view, origin, src.x, src.y - 4), dx = p.x - W / 2, dy = p.y - H / 2;
        const inside = Math.abs(dx) < W / 2 - m && Math.abs(dy) < H / 2 - m;
        const t = inside ? 1 : Math.min((W / 2 - m) / Math.max(Math.abs(dx), .001), (H / 2 - m) / Math.max(Math.abs(dy), .001));
        sound.cue(src.kind, dx / (W / 2), Math.max(.15, 1 - Math.hypot(src.x - s.x, src.y - s.y) / (22 * TILE)));
        const c = document.createElement('div');
        c.className = `soundCue ${src.kind}${inside ? '' : ' edge'}`;
        c.innerHTML = `<i></i><b style="transform:rotate(${Math.round(Math.atan2(dy, dx) * 180 / Math.PI + 90)}deg)"></b><small>${CUE[src.kind].word}</small>`;
        c.style.transform = `translate(${Math.round(W / 2 + dx * t)}px, ${Math.round(H / 2 + dy * t)}px) translate(-50%, -50%)`;
        controls.append(c);
        setTimeout(() => c.remove(), 1400);
    }
    for (const k of Object.keys(cueNext))
        if (!live.has(k))
            delete cueNext[k]; // gone quiet: the next time it is heard pulses at once
}
function joyMove(e) {
    const r = joystick.getBoundingClientRect(), sx = e.clientX - r.left - r.width / 2, sy = e.clientY - r.top - r.height / 2;
    // Screen delta back into the turned game's axes (see resize).
    const dx = !turned ? sx : flip ? -sy : sy, dy = !turned ? sy : flip ? sx : -sx, max = r.width * .33, len = Math.hypot(dx, dy);
    const f = Math.min(1, max / Math.max(len, .001));
    knob.style.transform = `translate(${dx * f}px,${dy * f}px)`;
    position = len < 6 ? { x: 0, y: 0 } : { x: dx * f / max, y: dy * f / max };
}
joystick.onpointerdown = e => {
    if (pointer !== null || !running())
        return;
    e.preventDefault();
    pointer = e.pointerId;
    joystick.setPointerCapture(e.pointerId);
    joyMove(e);
};
joystick.onpointermove = e => {
    if (e.pointerId === pointer)
        joyMove(e);
};
function endJoy(e) {
    if (e.pointerId !== pointer)
        return;
    position = { x: 0, y: 0 };
    pointer = null;
    knob.style.transform = '';
}
joystick.onpointerup = endJoy;
joystick.onpointercancel = endJoy;
joystick.onlostpointercapture = endJoy;
function cancelAction(e) {
    if (e.pointerId !== actionPointer)
        return;
    clearTimeout(longTimer);
    actionPointer = null;
    actionTarget = '';
}
action.onpointerdown = e => {
    if (!running() || actionPointer !== null || !sim)
        return;
    if (sim.state.action) {
        e.preventDefault();
        toast(sim.cancel());
        updateHud();
        return;
    }
    if (!sim.target()) {
        if (doSpot())
            e.preventDefault();
        return;
    }
    e.preventDefault();
    actionPointer = e.pointerId;
    action.setPointerCapture(e.pointerId);
    actionTarget = sim.target().id;
    const id = actionTarget;
    longTimer = window.setTimeout(() => {
        if (running() && actionPointer === e.pointerId) {
            if (sim?.targetById(id))
                showPanel('actions', id);
            else {
                cancelAction(e);
                toast('대상이 범위를 벗어났어.');
            }
        }
    }, 400);
};
action.onpointerup = e => {
    if (actionPointer !== e.pointerId)
        return;
    const id = actionTarget;
    cancelAction(e);
    doAction(id);
};
action.onpointercancel = action.onlostpointercapture = cancelAction;
action.onkeydown = e => {
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && running() && sim?.target()) {
        e.preventDefault();
        doAction(sim.target().id);
    }
    else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && running() && !sim?.state.action && doSpot())
        e.preventDefault();
};
// Pointer events own tap/hold, keyboard is handled above.
el('pause').onclick = () => {
    showPanel('pause');
    void save();
};
el('bag').onclick = () => {
    showPanel('bag');
    void save();
};
el('mapButton').onclick = () => {
    if (!running())
        return;
    showPanel('map');
    void save();
};
el('rest').onclick = () => {
    if (!running())
        return;
    showPanel('rest');
    void save();
};
el('journal').onclick = () => {
    showPanel('journal');
    void save();
};
const moveKeys = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
// Panels the player opened during play; a tap outside them resumes. Notices, endings and errors must be answered.
const DISMISSABLE = ['pause', 'rules', 'settings', 'bag', 'craft', 'journal', 'actions', 'rest', 'dev', 'map'];
let backdropDown = false;
overlay.onpointerdown = e => { backdropDown = e.target === overlay; };
overlay.onclick = e => {
    if (backdropDown && e.target === overlay && sim && !storageError && DISMISSABLE.includes(mode))
        play();
    backdropDown = false;
};
// iOS ignores touch-action for double-tap zoom in places: cancel a quick second tap and replay it as a click.
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
    const quick = e.timeStamp - lastTouchEnd < 350;
    lastTouchEnd = e.timeStamp;
    if (!quick || !e.cancelable || e.target.closest('input'))
        return;
    e.preventDefault();
    const t = e.target;
    (t === overlay ? t : t.closest('button'))?.click();
}, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && sim && !storageError) {
        if (mode === 'play')
            pauseFor('일시정지');
        else if (DISMISSABLE.includes(mode) || mode === 'notice')
            play();
        return;
    }
    if (!running() || e.target instanceof HTMLInputElement)
        return;
    const k = e.key.toLowerCase();
    if (moveKeys.includes(k)) {
        e.preventDefault();
        keys.add(k);
    }
    else if (k === 'e' && !e.repeat && sim?.target())
        doAction(sim.target().id);
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
function resize() {
    // A portrait viewport (rotation-locked phone held sideways) shows the game turned 90°: always landscape.
    const next = innerHeight > innerWidth;
    if (next !== turned)
        resetInput();
    turned = next;
    document.documentElement.classList.toggle('turn', turned);
    document.documentElement.classList.toggle('flip', turned && flip);
    game.style.width = turned ? `${innerHeight}px` : '';
    game.style.height = turned ? `${innerWidth}px` : '';
    renderer.resize();
    if (sim)
        renderer.draw(sim, false, performance.now());
}
window.addEventListener('resize', resize);
// iOS home-screen apps can fire resize before layout settles (or not at all on launch/rotation),
// leaving a portrait-sized backing store stretched over a landscape canvas. Observe the real box.
new ResizeObserver(resize).observe(renderer.canvas);
window.addEventListener('blur', () => pauseFor('다른 화면으로 이동했어.'));
document.addEventListener('visibilitychange', () => {
    if (document.hidden)
        pauseFor('앱이 비활성화되었어.');
    resetInput();
});
window.addEventListener('pagehide', () => {
    resetInput();
    void save();
});
function frame(now) {
    const dt = (now - last) / 1000;
    last = now;
    sound.setActive(running() && !!sim);
    if (running() && sim) {
        if (dt > .25) {
            pauseFor('긴 실행 중단이 감지됐어.');
        }
        else {
            acc += Math.min(dt, .1);
            let x = position.x + (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0), y = position.y + (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
            const phase = sim.state.rescue.phase, actionBefore = sim.state.action?.seq;
            if (compressed(sim.state.action)) {
                // Compressed time (rest/sleep, long work). Any movement input wakes the player (G09 cancel).
                acc = 0;
                if (Math.hypot(x, y) > .05) {
                    toast(sim.cancel());
                    compressBudget = 0;
                }
                else {
                    const r = sim.compress(compressBudget + Math.min(dt, .1) * 1000 * COMPRESS_RATE);
                    compressBudget = sim.state.action ? r.left : 0;
                    toastAll(r.messages);
                }
                prev = { x: sim.state.x, y: sim.state.y };
            }
            else {
                compressBudget = 0;
                const said = [];
                while (acc >= STEP && sim.state.lifecycle === 'active') {
                    prev = { x: sim.state.x, y: sim.state.y };
                    said.push(...sim.tick(x, y));
                    acc -= STEP;
                }
                toastAll(said);
            }
            // Save when an action finished (pickup, meal, drink, wake-up).
            const gained = actionBefore !== undefined && sim.state.action?.seq !== actionBefore;
            if (sim.state.lifecycle !== 'active') {
                void commitEnd();
                return;
            }
            if (phase === 'waiting' && sim.state.rescue.phase === 'window') {
                rescueNotice();
                last = performance.now(); // site search ran inside this frame; not a stall
                return;
            }
            if (gained)
                void save();
            if (sim.state.action)
                action.style.setProperty('--p', String(sim.progress()));
            const t = acc / STEP, s = sim.state;
            const at = { x: prev.x + (s.x - prev.x) * t, y: prev.y + (s.y - prev.y) * t };
            const frameInfo = renderer.draw(sim, Math.hypot(x, y) > .05, now, actionPointer !== null ? actionTarget : undefined, at);
            // One-time world build (thousands of sprites) is not a stall: don't let it trip the long-gap pause next frame.
            if (frameInfo.rebuilt)
                last = performance.now();
            // Label follows the highlighted entity on screen (also when the camera is clamped at the world edge).
            if (frameInfo.target) {
                const p = toScreen(frameInfo.view, frameInfo.origin, frameInfo.target.x, frameInfo.target.y);
                // Below the target, or above it when the target is above the character, so the label never covers them.
                const above = frameInfo.target.y < at.y;
                targetLabel.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(above ? p.y - 30 : p.y + 18)}px) translate(-50%, ${above ? '-100%' : '0'})`;
            }
            siteGuide(frameInfo.view, frameInfo.origin);
            soundCues(frameInfo.view, frameInfo.origin, now, Math.hypot(x, y) > .05 && !sim.state.action);
            if (now - lastHud > 120) {
                const w = sim.weather();
                sound.ambient(w === 'storm' ? 2 : w === 'rain' ? 1 : 0, sim.night());
                updateHud();
                sim.world.prune(sim.state.x, sim.state.y);
                lastHud = now;
            }
            if (now - lastSave > 5000 && !saveQueue?.busy) {
                lastSave = now;
                void save();
            }
        }
    }
}
async function init() {
    const ink = { '#': '#1d2116' };
    el('bag').prepend(pixelSvg(ICON.bag, ink));
    el('journal').prepend(pixelSvg(ICON.journal, ink));
    el('rest').prepend(pixelSvg(ICON.rest, ink));
    el('mapButton').prepend(pixelSvg(ICON.map, ink));
    el('pause').replaceChildren(pixelSvg(ICON.pause, ink));
    home();
    resize();
    try {
        db = await openStore();
        const result = await readSave(db);
        if (result.status === 'ok') {
            loaded = result.current;
            if (result.notice === 'recovered')
                saveNotice = '최근 저장이 손상되어 직전 정상 저장을 불러왔어. 손상본은 첫 저장 때 별도 보관돼.';
        }
        else if (result.status === 'unreadable')
            saveIssue = result.reason;
        saveQueue = new SaveQueue(loaded?.revision ?? null, (state, expected) => writeSave(db, state, expected));
    }
    catch (e) {
        storageError = String(e instanceof Error ? e.message : e);
    }
    home();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        try {
            const reg = await navigator.serviceWorker.register('sw.js');
            watchUpdates(reg);
            await navigator.serviceWorker.ready;
            offlineReady = true;
            version = (await caches.keys()).find(k => k.startsWith('wilderness-'))?.slice('wilderness-'.length, 'wilderness-'.length + 6) ?? '';
            // Update the line in place: re-rendering home would drop a half-typed seed or a press in progress.
            if (mode === 'home' && el('keysNote'))
                el('keysNote').textContent = keysNote();
            if (mode === 'home' && el('offlineNote'))
                el('offlineNote').textContent = '오프라인 캐시 준비 완료';
        }
        catch { /* not ready */
        }
    }
}
void init();
renderer.onFrame(frame);
