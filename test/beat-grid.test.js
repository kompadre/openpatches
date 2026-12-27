// The beat grid (html/components/beat-grid.js), and typing into it with the
// Tracker's edits.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
    cellAt, cellTo, cellBefore, shiftOnGrid, stepEnd, setBeats, dropBeats, beatsIn, place, startOf, endOf,
} from '../html/components/beat-grid.js';
import { createPattern } from '../html/components/project-model.js';
import { putNote, putOff, clearCell, fillRange, expandTrack, copyBlock, pasteBlock, moveBlock, deriveLanes } from '../html/components/tracker-model.js';

const T = (t) => t / 6;                 // ticks to rows
const ticks = (n) => [Math.round(startOf(n) * 6), Math.round(endOf(n) * 6)];
const pattern = (beats, notes = []) => createPattern({ id: 'p', measures: 1, notes, beats });

describe('cells', () => {
    const p = pattern({ 0: 3, 1: 6 });

    test('three of 8 ticks, six of 4, then rows', () => {
        const starts = [];
        for (let at = 0; at < 10; at = cellAt(p, at).to) starts.push(Math.round(at * 6));
        assert.deepEqual(starts, [0, 8, 16, 24, 28, 32, 36, 40, 44, 48, 54]);
        for (let at = 0; at < 16; at = cellAt(p, at).to) {
            assert.equal(cellAt(p, at).from, at, 'the start of a cell is in it, exactly');
            assert.equal(cellTo(p, at), at);
            if (at) assert.equal(cellAt(p, cellBefore(p, at)).to, at);
        }
        assert.equal(cellTo(p, T(9)), T(16));
    });

    test('moving goes cell by cell and keeps the ticks that fit', () => {
        assert.equal(shiftOnGrid(p, 0, 1), T(8));
        assert.equal(shiftOnGrid(p, 0, 0.5), 0);
        assert.equal(shiftOnGrid(p, T(51), -4), T(27), 'three ticks in, where a cell has four');
        assert.equal(shiftOnGrid(p, T(53), -4), T(24), 'five do not fit');
        assert.equal(shiftOnGrid(null, T(9), 2), T(21), 'plain rows: whole rows');
    });

    test('a step shorter than a beat counts the triplet\'s own cells', () => {
        assert.deepEqual([1, 2, 4, 8].map(n => stepEnd(p, 0, n) * 6), [8, 8, 24, 48]);
        assert.deepEqual([1, 2, 4].map(n => stepEnd(p, 4, n) * 6), [28, 36, 48]);
        assert.equal(stepEnd(p, 8, 1), 9);
    });

    test('dividing beats: only the pattern\'s own, and four leaves no trace', () => {
        const q = pattern();
        assert.equal(setBeats(q, [1, 3, 4], 3), true);
        assert.deepEqual(q.beats, { 1: 3, 3: 3 });
        assert.equal(setBeats(q, [1], 3), false);
        setBeats(q, [1, 3], 4);
        assert.equal('beats' in q, false);
        assert.deepEqual(beatsIn(3, 5), [0, 1]);
        const long = { measures: 1, beats: { 2: 6, 5: 3 }, notes: [] };
        dropBeats(long);
        assert.deepEqual(long.beats, { 2: 6 });
        assert.deepEqual(pattern({ 0: 5, 1: 3, x: 3, 9: 3 }).beats, { 1: 3 });
    });

    test('a note is where it was put, to the tick', () => {
        assert.deepEqual(place({ midi: 1 }, T(8), T(16)), { midi: 1, start: 1, dur: 2, tick: 2, cut: 2 });
        assert.deepEqual(place({ tick: 4, cut: 1 }, 2, 3), { start: 2, dur: 1 });
        assert.deepEqual(ticks(place({}, 2, 2)), [12, 13], 'a tick at least');
    });
});

describe('dividing a beat moves its notes', () => {
    const rows = (...starts) => starts.map((start, i) => ({ midi: 60 + i, start, dur: 1 }));
    const divided = (notes, ...steps) => {
        const p = pattern({}, notes);
        for (const s of steps) setBeats(p, [0], s);
        return p.notes.map(ticks);
    };

    test('three notes make an even triplet, whichever rows they were on', () => {
        const even = [[0, 8], [8, 16], [16, 24]];
        assert.deepEqual(divided(rows(0, 2, 3), 3), even, 'the user\'s: a note, a rest, two notes');
        assert.deepEqual(divided(rows(0, 1, 2), 3), even);
        assert.deepEqual(divided(rows(0, 1, 3), 3), even);
    });

    test('a project where they were left on their rows: 4, then 3', () => {
        const p = pattern({ 0: 3 }, rows(0, 2, 3));
        setBeats(p, [0], 4);
        assert.deepEqual(p.notes.map(ticks), [[0, 6], [12, 18], [18, 24]]);
        setBeats(p, [0], 3);
        assert.deepEqual(p.notes.map(ticks), [[0, 8], [8, 16], [16, 24]]);
    });

    test('two eighths swing, and stay what they are in six', () => {
        const eighths = () => [{ midi: 60, start: 0, dur: 2 }, { midi: 62, start: 2, dur: 2 }];
        assert.deepEqual(divided(eighths(), 3), [[0, 16], [16, 24]]);
        assert.deepEqual(divided(eighths(), 6), [[0, 12], [12, 24]]);
    });

    test('four into three: two share a step, unless they are the same pitch', () => {
        assert.deepEqual(divided(rows(0, 1, 2, 3), 3), [[0, 8], [8, 16], [8, 16], [16, 24]]);
        const same = divided(rows(0, 1, 2, 3).map(n => ({ ...n, midi: 60 })), 3);
        assert.deepEqual(same.map(t => t[0]), [0, 8, 12, 16]);
    });

    test('all the way round, every note is back to the tick', () => {
        const odd = () => [{ midi: 60, start: 0, dur: 1, tick: 2 }, { midi: 60, start: 1, dur: 1 }, { midi: 62, start: 2, dur: 1, cut: 3 }, { midi: 60, start: 3, dur: 3 }];
        assert.deepEqual(divided(odd(), 3, 6, 4), odd().map(ticks));
        assert.equal(divided(odd(), 3)[0][0], 2, 'a nudge that fits is kept');
    });

    test('notes held in and out of the beat keep their other end; the rest of the pattern stays', () => {
        const p = pattern({}, [{ midi: 60, start: 0, dur: 5 }, { midi: 62, start: 7, dur: 4 }, { midi: 64, start: 12, dur: 1 }]);
        setBeats(p, [1], 3);
        assert.deepEqual(p.notes.map(ticks), [[0, 32], [40, 66], [72, 78]]);
    });
});

describe('the Tracker\'s edits in a triplet beat', () => {
    test('typing three notes, an OFF, clearing', () => {
        const p = pattern({ 0: 3 });
        putNote(p, 0, 0, 60);
        putNote(p, T(8), 0, 60);
        putNote(p, T(16), 0, 60);
        assert.deepEqual(p.notes.map(ticks), [[0, 8], [8, 16], [16, 96]]);
        assert.equal(deriveLanes(p).needed, 1);
        putOff(p, 4, 0);
        assert.deepEqual(p.notes.map(ticks), [[0, 8], [8, 16], [16, 24]]);
        assert.equal(clearCell(p, T(8), 0), 'note');
        assert.deepEqual(p.notes.map(ticks), [[0, 16], [16, 24]]);
        fillRange(p, 0, T(16), 0, 64, 2);
        assert.deepEqual(p.notes.map(n => [n.midi, ...ticks(n)]), [[64, 0, 16], [64, 16, 96]], 'every second cell');
    });

    test('notes from another grid stay; two in one cell take two lanes', () => {
        const p = pattern({}, [0, 1, 2, 3].map(start => ({ midi: 60 + start, start, dur: 1 })));
        assert.equal(deriveLanes(p).needed, 1);
        p.beats = { 0: 3 };
        const track = { id: 't' };
        const section = { clips: [{ id: 'c', trackId: 't', patternId: 'p', startCol: 16, repeats: 1 }] };
        const { events, lanes } = expandTrack({ patterns: { p } }, section, track);
        assert.deepEqual(events.map(e => [e.midi, e.col, e.lane]), [[60, 16, 0], [61, 16, 1], [62, 16 + T(8), 0], [63, 16 + T(16), 1]]);
        assert.equal(lanes, 2);
    });

    test('a copied triplet keeps its time wherever it lands', () => {
        const p = pattern({ 0: 3 });
        for (const t of [0, 8, 16]) putNote(p, T(t), 0, 60);
        putOff(p, 4, 0);
        const st = copyBlock(p, 0, T(16), 0, 0);
        assert.equal(st.rows, 4);
        pasteBlock(p, 8, 0, st);
        assert.deepEqual(p.notes.map(ticks), [[0, 8], [8, 16], [16, 24], [48, 56], [56, 64], [64, 72]]);
        moveBlock(p, 0, T(16), 0, 0, 4, 0);
        assert.deepEqual(p.notes.slice(0, 3).map(ticks), [[24, 32], [32, 40], [40, 48]]);
    });
});
