// The beat grid: where notes begin and end, and which cell that is.
//
// A row is a sixteenth and has six ticks; a beat is four rows, 24 ticks.
// Usually its cells are its rows. `pattern.beats` names the beats divided
// otherwise, by their number: 3 steps of 8 ticks (eighth triplets) or 6 of 4
// (sixteenth triplets). It is a grid for the editors only: the player never
// looks at it. Dividing a beat therefore moves its notes onto the new steps,
// so that what is on screen is what is heard.
//
// A note starts `tick` ticks into row `start` and ends `cut` ticks before the
// end of its last row, `start + dur - 1`; so `start` and `dur` are the rows it
// touches, and both ticks are absent at 0.
//
// Places here are in rows, as everywhere in the editors, and always whole
// ticks: a number that has been through `onTick`, so that two of them can be
// compared with ===.

import { TICKS_PER_ROW, COLS_PER_BEAT, COLS_PER_MEASURE } from './project-model.js';

export const TICK = 1 / TICKS_PER_ROW;
const TICKS_PER_BEAT = COLS_PER_BEAT * TICKS_PER_ROW;

/** The nearest tick to `x`, both in rows. */
export const onTick = (x) => Math.round(x * TICKS_PER_ROW) / TICKS_PER_ROW;

export const startOf = (n) => (n.tick ? onTick(n.start + n.tick * TICK) : n.start);
export const endOf = (n) => (n.cut ? onTick(n.start + n.dur - n.cut * TICK) : n.start + n.dur);
export const lengthOf = (n) => onTick(endOf(n) - startOf(n));

/** Let `n` sound from `from` to `to`, a tick at least. */
export function place(n, from, to) {
    const a = Math.round(from * TICKS_PER_ROW);
    const b = Math.max(a + 1, Math.round(to * TICKS_PER_ROW));
    n.start = Math.floor(a / TICKS_PER_ROW);
    n.dur = Math.ceil(b / TICKS_PER_ROW) - n.start;
    const tick = a - n.start * TICKS_PER_ROW;
    const cut = (n.start + n.dur) * TICKS_PER_ROW - b;
    if (tick) n.tick = tick; else delete n.tick;
    if (cut) n.cut = cut; else delete n.cut;
    return n;
}

/** Notes in time order, then by pitch — how a pattern keeps them. */
export const inTime = (a, b) => a.start - b.start || (a.tick || 0) - (b.tick || 0) || a.midi - b.midi;

/** Steps in beat `beat` of `pattern`: 4, 3 or 6. */
export const stepsOf = (pattern, beat) => (pattern && pattern.beats && pattern.beats[beat]) || COLS_PER_BEAT;

/** The cell holding `at`: from its first tick up to the next cell's. */
export function cellAt(pattern, at) {
    const tick = Math.round(at * TICKS_PER_ROW);
    const size = TICKS_PER_BEAT / stepsOf(pattern, Math.floor(tick / TICKS_PER_BEAT));
    const from = Math.floor(tick / size) * size;
    return { from: from / TICKS_PER_ROW, to: (from + size) / TICKS_PER_ROW };
}

/** The first tick of the cell holding `at`. */
export const cellFrom = (pattern, at) => cellAt(pattern, at).from;

/** `at` if a cell ends there, else the end of the cell it is in. */
export function cellTo(pattern, at) {
    const c = cellAt(pattern, at);
    return c.from === onTick(at) ? c.from : c.to;
}

/** The last cell that begins before `at`. */
export const cellBefore = (pattern, at) => cellFrom(pattern, onTick(at) - TICK);

/** The cell boundary nearest to `at`. */
export function nearestCell(pattern, at) {
    const c = cellAt(pattern, at);
    return at - c.from < c.to - at ? c.from : c.to;
}

/** `at` moved by `by` rows, cell by cell; a place inside its cell stays that far inside, if the new cell is long enough. */
export function shiftOnGrid(pattern, at, by) {
    const c = cellAt(pattern, at);
    const inside = onTick(at - c.from);
    const to = nearestCell(pattern, c.from + by);
    if (to === c.from) return onTick(at);
    const cell = cellAt(pattern, to);
    return onTick(to + (inside < cell.to - cell.from ? inside : 0));
}

/** `by` cells on from the one at `col`, or back; from a beat on, that many rows. `cell`: which one holds a place. */
export function cellsOn(cell, col, by) {
    if (Math.abs(by) >= COLS_PER_BEAT) return cell(col + by).from;
    for (let i = 0; i < by; i++) col = cell(col).to;
    for (let i = 0; i > by; i--) col = cell(col - TICK).from;
    return col;
}

/** Where a step of `rows` sixteenths from the cell at `from` ends: less than a beat counts in the triplet's own cells. */
export function stepEnd(pattern, from, rows) {
    const steps = stepsOf(pattern, Math.floor(from / COLS_PER_BEAT));
    if (steps === COLS_PER_BEAT || rows >= COLS_PER_BEAT) return onTick(from + rows);
    return onTick(from + Math.max(1, Math.floor(rows * steps / COLS_PER_BEAT)) * COLS_PER_BEAT / steps);
}

/** The step that ends at `at`: where it begins. */
export function stepBack(pattern, at, rows) {
    const steps = stepsOf(pattern, Math.floor(cellBefore(pattern, at) / COLS_PER_BEAT));
    if (steps === COLS_PER_BEAT || rows >= COLS_PER_BEAT) return cellFrom(pattern, at - rows);
    return cellsOn(c => cellAt(pattern, c), at, -Math.max(1, Math.floor(rows * steps / COLS_PER_BEAT)));
}

/** The beats that places `from` up to `to` touch. */
export function beatsIn(from, to) {
    const out = [];
    for (let b = Math.floor(from / COLS_PER_BEAT); b * COLS_PER_BEAT < to; b++) out.push(b);
    return out;
}

/** Which of `cells` each of `places` (both rising) goes to: a cell each and as near as can be, or just the nearest when there are too few. */
function onto(places, cells) {
    if (places.length > cells.length) {
        return places.map(p => cells.reduce((a, c) => (Math.abs(c - p) < Math.abs(a - p) ? c : a)));
    }
    let best = null, least = Infinity;
    const go = (i, from, far, taken) => {
        if (i === places.length) { if (far <= least) { least = far; best = taken; } return; }   // <=: the later one of two as near
        for (let c = from; c < cells.length; c++) go(i + 1, c + 1, far + Math.abs(cells[c] - places[i]), [...taken, cells[c]]);
    };
    go(0, 0, 0, []);
    return best;
}

/**
 * Where the notes of a divided beat were before: note → { start, end }, each
 * { was, steps, put }. While a note is still where it was put, the next
 * division starts from there, so going through 3, 6 and 4 again loses nothing.
 */
const before = new WeakMap();

/** The notes of `beat`, `steps` in it until now, onto its `next` steps. In ticks of the beat here. */
function moveOnto(pattern, beat, steps, next) {
    const ticks = (at) => Math.round((at - beat * COLS_PER_BEAT) * TICKS_PER_ROW);
    const size = TICKS_PER_BEAT / next;
    const cells = Array.from({ length: next }, (_, i) => i * size);
    const list = pattern.notes
        .map(n => ({ n, a: ticks(startOf(n)), b: ticks(endOf(n)) }))
        .filter(m => m.a < TICKS_PER_BEAT && m.b > 0);
    for (const m of list) {
        const mem = before.get(m.n) || {};
        const from = (key, at) => (mem[key] && mem[key].put === at && mem[key].beat === beat ? mem[key] : { was: at, steps, beat });
        m.starts = m.a >= 0;
        m.ends = m.b < TICKS_PER_BEAT;
        if (m.starts) {
            m.start = from('start', m.a);
            // The step it is on, and how far it was nudged from there. A row's
            // place in a triplet beat is a note from before, not a nudge.
            const { was, steps: s } = m.start;
            const old = TICKS_PER_BEAT / s;
            m.step = s !== COLS_PER_BEAT && was % TICKS_PER_ROW === 0 ? was : Math.floor(was / old) * old;
            m.nudge = was - m.step;
        }
        if (m.ends) m.end = from('end', m.b);
    }
    const back = (o) => o.steps === next;
    const moving = list.filter(m => m.starts && !back(m.start));
    const steps0 = [...new Set(moving.map(m => m.step))].sort((a, b) => a - b);
    const steps1 = onto(steps0, cells);
    const key = (m, at) => m.n.midi + '@' + at;
    const taken = new Set(list.filter(m => m.starts && !moving.includes(m)).map(m => key(m, m.start.was)));
    for (const m of list) if (m.starts) m.to = back(m.start) ? m.start.was : null;
    for (const m of moving) {
        const cell = steps1[steps0.indexOf(m.step)];
        const at = cell + (m.nudge < size ? m.nudge : 0);
        // Two of one pitch cannot share a step: the second keeps its time.
        m.to = [at, m.a, ...Array(TICKS_PER_BEAT).keys()].find(t => !taken.has(key(m, t)));
        taken.add(key(m, m.to));
    }
    for (const m of list) {
        const a = m.starts ? m.to : m.a;
        let b = m.b;
        if (m.ends && back(m.end)) {
            b = m.end.was;
        } else if (m.ends) {
            b = Math.max(Math.floor(m.end.was / size + 0.5) * size, m.starts ? (Math.floor(a / size) + 1) * size : 0);
            // Not into a note it ended before.
            for (const o of list) {
                if (o.starts && o !== m && o.start.was >= m.end.was && o.to > a) b = Math.min(b, o.to);
            }
        }
        if (b <= a) b = a + 1;
        if (a === m.a && b === m.b) continue;
        const rows = (t) => onTick(beat * COLS_PER_BEAT + t * TICK);
        place(m.n, rows(a), rows(b));
        before.set(m.n, {
            ...(m.starts && { start: { ...m.start, put: a } }),
            ...(m.ends && { end: { ...m.end, put: b } }),
        });
    }
}

/** Divide `beats` of `pattern` into `steps`, and move their notes onto them. */
export function setBeats(pattern, beats, steps) {
    const last = pattern.measures * COLS_PER_MEASURE / COLS_PER_BEAT;
    const next = { ...pattern.beats };
    for (const b of beats) {
        if (b >= last || stepsOf(pattern, b) === steps) continue;
        moveOnto(pattern, b, stepsOf(pattern, b), steps);
        if (steps === COLS_PER_BEAT) delete next[b]; else next[b] = steps;
    }
    if (JSON.stringify(next) === JSON.stringify(pattern.beats || {})) return false;
    if (Object.keys(next).length) pattern.beats = next; else delete pattern.beats;
    return true;
}

/** Forget the beats past the end of a pattern that got shorter. */
export function dropBeats(pattern) {
    if (!pattern.beats) return;
    const last = pattern.measures * COLS_PER_MEASURE / COLS_PER_BEAT;
    const kept = Object.entries(pattern.beats).filter(([b]) => Number(b) < last);
    if (kept.length) pattern.beats = Object.fromEntries(kept); else delete pattern.beats;
}
