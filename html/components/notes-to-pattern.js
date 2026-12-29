// From notes in time to a pattern: the one step between anything that brings
// notes along and the grid. It knows nothing of MIDI files; whoever calls it
// has the notes as `{midi, vel, from, to}`, `from` and `to` in rows
// (sixteenths) and not rounded.
//
// - Notes that are **written** (four in five begin on a tick of ours) keep
//   their places, triplets and nudges too. Notes that are **played** go to
//   the nearest sixteenth, or to the triplet in a beat that has one.
// - A roll that no cell can hold becomes one note with hits, the way the
//   export takes such a note apart.
// - General MIDI's drums become ours.

import {
    TICKS_PER_ROW, COLS_PER_BEAT, COLS_PER_MEASURE, MAX_HITS, DEFAULT_VELOCITY,
} from './project-model.js';
import { TICK, onTick, place, inTime, cellAt, nearestCell } from './beat-grid.js';
import { hitVelocity } from './note-timing.js';
import { drumNote } from '../synth/perc-params.js';

/** The longest a pattern can be (createPattern's limit). */
export const MAX_MEASURES = 256;

/** General MIDI's drum keys by the drum of ours that comes nearest. */
const GM_DRUMS = {
    kick: [35, 36],
    snare: [37, 38, 40],                            // 37: the stick on the rim
    clap: [39],
    closedHat: [42, 44, 51, 53, 54, 59, 69, 70],    // with the pedal, rides, tambourine, shakers
    openHat: [46, 49, 52, 55, 57],                  // with the crashes
    lowTom: [41, 43, 45, 47, 61, 64, 66],           // with the low bongo, conga and timbale
    highTom: [48, 50, 60, 62, 63, 65],
};
const DRUM_OF_GM = new Map(Object.entries(GM_DRUMS).flatMap(([drum, keys]) => keys.map(k => [k, drum])));

const TICKS_PER_BEAT = COLS_PER_BEAT * TICKS_PER_ROW;
const isWhole = (x, by) => Math.abs(x / by - Math.round(x / by)) < 1e-6;

/**
 * Same key, end to end, all as long, and of a length no cell has: such a run
 * is one note struck several times. `slack` is what the source rounds by.
 */
function foldHits(notes, slack) {
    const byKey = new Map();
    for (const n of notes) {
        if (!byKey.has(n.midi)) byKey.set(n.midi, []);
        byKey.get(n.midi).push(n);
    }
    const out = [];
    const onATick = (x) => Math.abs(x - onTick(x)) <= slack;
    const asOne = (run) => {
        const from = run[0].from, to = run[run.length - 1].to;
        const step = (to - from) / run.length;
        const ticks = step * TICKS_PER_ROW;
        if (!(ticks > 0) || isWhole(ticks, TICKS_PER_ROW) || isWhole(ticks, 4)) return null;   // cells hold those
        if (!onATick(from) || !onATick(to)) return null;
        if (run.some((n, i) => Math.abs(n.from - (from + i * step)) > slack)) return null;
        const one = { ...run[0], to, hits: run.length };
        const last = run[run.length - 1].vel;
        if (last !== one.vel) one.velEnd = last;
        return run.every((n, i) => n.vel === hitVelocity(one, i)) ? one : null;
    };
    for (const list of byKey.values()) {
        for (let i = 0; i < list.length;) {
            let end = i + 1;
            while (end < list.length && end - i < MAX_HITS && Math.abs(list[end].from - list[end - 1].to) < 1e-6) end++;
            let one = null;
            while (end - i > 1 && !(one = asOne(list.slice(i, end)))) end--;
            out.push(one || list[i]);
            i = end;
        }
    }
    return out;
}

/** The steps of a beat, from where in it notes begin, in ticks. */
function stepsFor(ticks, written) {
    if (written) {
        const on = (size) => ticks.every(t => isWhole(t, size));
        return on(TICKS_PER_ROW) ? 4 : on(8) ? 3 : on(4) ? 6 : 4;
    }
    // Played: a triplet only when both of its inner steps are there, and much nearer.
    const off = (size) => ticks.reduce((sum, t) => sum + Math.abs(t - Math.round(t / size) * size), 0);
    const has = (step) => ticks.some(t => Math.round(t / 8) === step);
    return has(1) && has(2) && off(8) < off(TICKS_PER_ROW) / 2 ? 3 : 4;
}

/**
 * Notes on the grid, on the timeline they came on.
 *
 * @param {Array<{midi: number, vel: number, from: number, to: number}>} notes  in rows
 * @param {object} [opts]
 * @param {boolean} [opts.drums]  the keys are General MIDI's drums
 * @param {number} [opts.step]    the finest step the source can write, in rows; 0 when it measured
 * @returns {{ list: Array<{midi, vel, from, to, hits?, velEnd?}>, beats: object, unknown: number }}
 *   the notes in order, on whole ticks; the beats divided into triplets; and
 *   how many notes were drums we have nothing like
 */
export function onGrid(notes, { drums = false, step = 0 } = {}) {
    const slack = step / 2 + 1e-6;
    let list = notes.map(n => ({ midi: n.midi, vel: n.vel, from: n.from, to: n.to }));
    if (drums) {
        for (const n of list) n.midi = DRUM_OF_GM.has(n.midi) ? drumNote(DRUM_OF_GM.get(n.midi)) : null;
        list = list.filter(n => n.midi != null);
    }
    const unknown = notes.length - list.length;
    list.sort(byTime);
    list = foldHits(list, slack).sort(byTime);

    const onATick = (x) => Math.abs(x - onTick(x)) <= slack;
    const written = list.filter(n => onATick(n.from)).length >= list.length * 0.8;

    // A played note just before a beat is meant to be on it.
    const early = written ? 0 : TICKS_PER_ROW / 2;
    const beats = {};
    const inBeat = new Map();
    for (const n of list) {
        const t = (written ? onTick(n.from) : n.from) * TICKS_PER_ROW;
        const b = Math.floor((t + early) / TICKS_PER_BEAT);
        if (!inBeat.has(b)) inBeat.set(b, []);
        inBeat.get(b).push(t - b * TICKS_PER_BEAT);
    }
    for (const [b, ticks] of inBeat) {
        const steps = stepsFor(ticks, written);
        if (steps !== COLS_PER_BEAT) beats[b] = steps;
    }
    const grid = { beats };

    const placed = list.map((n) => {
        const from = written ? onTick(n.from) : nearestCell(grid, n.from);
        let to = written && onATick(n.to) ? onTick(n.to) : nearestCell(grid, n.to);
        if (to <= from) to = cellAt(grid, from).to;
        return { ...n, from, to, own: onTick(n.from) };
    });
    return { list: settle(placed), beats, unknown };
}

const byTime = (a, b) => a.from - b.from || a.midi - b.midi;

/**
 * One key can only be struck once at a time. Of two that begin together the
 * later one goes back to its `own` time, if it has one, or else they are one,
 * the louder and longer; and a note ends where its key is struck again.
 */
export function settle(notes) {
    const taken = new Map();        // key and place → the note there
    const out = [];
    for (const n of notes) {
        const at = (x) => n.midi + '@' + x;
        let { from } = n;
        let there = taken.get(at(from));
        if (there && n.own > there.own) {
            from = n.own;
            there = taken.get(at(from));
        }
        if (there) {
            there.vel = Math.max(there.vel, n.vel);
            there.to = Math.max(there.to, n.to);
            continue;
        }
        const put = { ...n, from, to: Math.max(n.to, onTick(from + TICK)) };
        taken.set(at(from), put);
        out.push(put);
    }
    out.sort(byTime);
    const before = new Map();       // key → its note before this one
    for (const n of out) {
        const prev = before.get(n.midi);
        if (prev && prev.to > n.from) prev.to = n.from;
        before.set(n.midi, n);
    }
    return out;
}

/** `list` and `beats` of `onGrid`, from bar `bar` on for `measures` bars, as a pattern for createPattern. */
export function patternOf(list, beats, bar, measures) {
    const start = bar * COLS_PER_MEASURE;
    const end = start + measures * COLS_PER_MEASURE;
    const notes = list.filter(n => n.from >= start && n.from < end).map((n) => {
        const note = place({ midi: n.midi }, n.from - start, Math.min(n.to, end) - start);
        if (n.vel !== DEFAULT_VELOCITY || n.velEnd != null) note.vel = n.vel;
        if (n.hits) note.hits = n.hits;
        if (n.velEnd != null) note.velEnd = n.velEnd;
        return note;
    }).sort(inTime);
    const own = {};
    for (let b = start / COLS_PER_BEAT; b < end / COLS_PER_BEAT; b++) if (beats[b]) own[b - start / COLS_PER_BEAT] = beats[b];
    return { measures, notes, ...(Object.keys(own).length ? { beats: own } : {}) };
}

/**
 * All of them as one pattern.
 *
 * @param {number} [opts.end]  where the part ends; counts when that is a bar line. The rest as for `onGrid`
 * @returns {{ pattern: {measures, notes, beats?}, unknown: number, late: number }}
 *   `late`: how many came after the longest pattern's end
 */
export function notesToPattern(notes, { end = 0, ...opts } = {}) {
    const { list, beats, unknown } = onGrid(notes, opts);
    // The bars notes begin in; what only rings on into the next makes no bar of it.
    const lastFrom = list.reduce((a, n) => Math.max(a, n.from), 0);
    const lastTo = list.reduce((a, n) => Math.max(a, n.to), 0);
    let measures = Math.floor(lastFrom / COLS_PER_MEASURE) + 1;
    if (lastTo - measures * COLS_PER_MEASURE >= COLS_PER_BEAT) measures = Math.ceil(lastTo / COLS_PER_MEASURE);
    if (isWhole(end, COLS_PER_MEASURE)) measures = Math.max(measures, Math.round(end / COLS_PER_MEASURE));
    measures = Math.min(measures, MAX_MEASURES);
    const pattern = patternOf(list, beats, 0, measures);
    return { pattern, unknown, late: list.length - pattern.notes.length };
}
