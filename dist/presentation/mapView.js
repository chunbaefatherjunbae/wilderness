// Draws the explored map (simulation/map.ts) for the map panel. Only explored cells show terrain.
import { CELL, CELLS, cellOf, exploredCells } from '../simulation/map.js';
const COLORS = { forest: '#2f4a30', clearing: '#5f7a45', water: '#2f5f7a', ford: '#4b7a8a', mud: '#5a4a32', rock: '#6b6b63', ridge: '#8a8470', sea: '#1f3f5a', sand: '#b8a878' };
/** CSS size of the map canvas (5:3, fits the small-landscape panel). */
export const MAP_W = 250, MAP_H = 150;
export function drawMap(canvas, sim) {
    const s = sim.state, cells = exploredCells(s.map), dpr = devicePixelRatio || 1;
    // Window: explored bounds plus a margin, at least 25 x 15 cells, in the canvas aspect.
    let x0 = CELLS, y0 = CELLS, x1 = 0, y1 = 0;
    cells.forEach((on, i) => {
        if (!on)
            return;
        const x = i % CELLS, y = Math.floor(i / CELLS);
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
    });
    const w = Math.max(25, x1 - x0 + 5, (y1 - y0 + 5) * MAP_W / MAP_H), h = w * MAP_H / MAP_W;
    const ox = (x0 + x1 + 1) / 2 - w / 2, oy = (y0 + y1 + 1) / 2 - h / 2, k = MAP_W * dpr / w;
    canvas.width = Math.round(MAP_W * dpr);
    canvas.height = Math.round(MAP_H * dpr);
    canvas.style.width = `${MAP_W}px`;
    canvas.style.height = `${MAP_H}px`;
    const c = canvas.getContext('2d');
    c.fillStyle = '#0e1611';
    c.fillRect(0, 0, canvas.width, canvas.height);
    cells.forEach((on, i) => {
        if (!on)
            return;
        const x = i % CELLS, y = Math.floor(i / CELLS);
        c.fillStyle = COLORS[sim.world.terrain(x * CELL + CELL / 2, y * CELL + CELL / 2)];
        c.fillRect(Math.floor((x - ox) * k), Math.floor((y - oy) * k), Math.ceil(k), Math.ceil(k));
    });
    const dot = (px, py, color, r) => {
        const p = cellOf(px, py);
        c.fillStyle = color;
        c.beginPath();
        c.arc((p.cx + .5 - ox) * k, (p.cy + .5 - oy) * k, r * dpr, 0, Math.PI * 2);
        c.fill();
    };
    // Camp marks: own facilities (small amber squares), the expedition camp (violet diamond).
    for (const m of sim.mapMarks()) {
        const p = cellOf(m.x, m.y), x = (p.cx + .5 - ox) * k, y = (p.cy + .5 - oy) * k, r = (m.kind === 'basecamp' ? 4 : 2.5) * dpr;
        c.fillStyle = m.kind === 'basecamp' ? '#c9a0e0' : '#f0c060';
        c.beginPath();
        if (m.kind === 'basecamp')
            c.moveTo(x, y - r), c.lineTo(x + r, y), c.lineTo(x, y + r), c.lineTo(x - r, y);
        else
            c.rect(x - r, y - r, r * 2, r * 2);
        c.fill();
    }
    const site = sim.site();
    if (site && cells[cellOf(site.x, site.y).cy * CELLS + cellOf(site.x, site.y).cx])
        dot(site.x, site.y, '#e0603f', 4);
    if (sim.knowsPosition())
        dot(s.x, s.y, '#f2f0d8', 3);
}
