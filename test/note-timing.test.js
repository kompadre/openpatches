// Notes off the grid (html/components/note-timing.js), and that `tick` and
// `hits` survive every way a note is stored, copied or sent.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { hitSpans, nudgeNotes, setEndVelocity, setHits, ticksInCell, timingMark } from '../html/components/note-timing.js';
import { createPattern, createProject, addPattern } from '../html/components/project-model.js';
import { copyBlock, pasteBlock } from '../html/components/tracker-model.js';
import { projectDocument, readShared } from '../html/components/share-model.js';
import { readAtoms, applyOps, diffAtoms } from '../html/components/collab-ops.js';

const N = (midi, start, dur, more) => ({ midi, start, dur, ...more });

describe('nudging', () => {
    const nudge = (notes, by, more) => nudgeNotes(notes, by, { pattern: { measures: 1, notes }, ...more });

    test('six ticks are one row, and the way back is the same', () => {
        const n = N(60, 3, 2);
        for (let i = 0; i < 6; i++) nudge([n], 1);
        assert.deepEqual(n, N(60, 4, 2));
        nudge([n], -1);
        assert.deepEqual(n, N(60, 3, 2, { tick: 5 }));
    });

    test('all or none: one note at the edge holds the others', () => {
        const notes = [N(60, 0, 1), N(62, 4, 1)];
        assert.equal(nudge(notes, -1), false);
        assert.deepEqual(notes, [N(60, 0, 1), N(62, 4, 1)]);
        const last = N(60, 15, 1, { tick: 5 });
        assert.equal(nudge([last], 1), false, 'the end of the pattern');
    });

    test('not onto a note of the same pitch, nor out of the row when told', () => {
        const a = N(60, 1, 1), b = N(60, 0, 1, { tick: 5 });
        assert.equal(nudgeNotes([a], -1, { pattern: { measures: 1, notes: [a, b] } }), false);
        assert.equal(nudge([N(60, 4, 1, { tick: 5 })], 1, { inCell: true }), false);
        assert.equal(nudge([N(60, 4, 1, { tick: 4 })], 1, { inCell: true }), true);
    });
});

test('hits: 2 to 8, and 1 leaves no trace', () => {
    const n = N(60, 0, 4);
    assert.equal(setHits([n], 99), true);
    assert.equal(n.hits, 8);
    assert.equal(setHits([n], 0), true);
    assert.deepEqual(n, N(60, 0, 4));
    assert.equal(setHits([n], 1), false);
});

test('an end velocity goes on ratchets only, and null takes it off', () => {
    const plain = N(60, 0, 4), struck = N(62, 0, 4, { hits: 4 });
    assert.equal(setEndVelocity([plain, struck], 30), true);
    assert.deepEqual([plain, struck], [N(60, 0, 4), N(62, 0, 4, { hits: 4, velEnd: 30 })]);
    assert.equal(setEndVelocity([plain, struck], 30), false);
    assert.equal(setEndVelocity([struck], null), true);
    assert.deepEqual(struck, N(62, 0, 4, { hits: 4 }));
});

test('the spans cover the note from its tick to its end', () => {
    assert.deepEqual(hitSpans(N(60, 5, 2)), [{ from: 0, to: 2 }]);
    assert.deepEqual(hitSpans(N(60, 5, 2, { tick: 3, hits: 3 })), [{ from: 0.5, to: 1 }, { from: 1, to: 1.5 }, { from: 1.5, to: 2 }]);
    assert.equal(timingMark(N(60, 0, 1, { hits: 4 }), 3), '↓3×4');
    assert.equal(timingMark(N(60, 0, 1), 0), '');
});

test('in a triplet beat the cell is the limit, and the end moves with it', () => {
    const n = N(60, 1, 2, { tick: 2, cut: 2 });              // the second of three steps, ticks 8 to 16
    const pattern = { measures: 1, notes: [n], beats: { 0: 3 } };
    for (let i = 0; i < 7; i++) assert.equal(nudgeNotes([n], 1, { pattern, inCell: true }), true);
    assert.deepEqual(n, N(60, 2, 1, { tick: 3, cut: 2 }));
    assert.equal(ticksInCell(pattern, n), 7);
    assert.equal(nudgeNotes([n], 1, { pattern, inCell: true }), false);
    assert.equal(nudgeNotes([n], 1, { pattern }), true);
    assert.deepEqual(n, N(60, 2, 2, { tick: 4 }), 'now the third step, 16 to 24');
});

describe('kept wherever a note goes', () => {
    const odd = { tick: 2, hits: 3, velEnd: 40, cut: 1 };

    test('a stored pattern: in range as it is, out of range not at all', () => {
        const p = createPattern({ notes: [N(60, 0, 1, odd), N(61, 0, 1, { tick: 6, cut: 6, hits: 9, velEnd: 128 }), N(62, 0, 1, { tick: 0, hits: 1 })] });
        assert.deepEqual(p.notes.map(({ midi, tick, hits, velEnd, cut }) => [midi, tick, hits, velEnd, cut]).sort(),
            [[60, 2, 3, 40, 1], [61, undefined, undefined, undefined, undefined], [62, undefined, undefined, undefined, undefined]]);
        assert.ok(p.notes.filter(n => n.midi !== 60).every(n => !('tick' in n) && !('hits' in n)));
    });

    test('copy and paste in the Tracker', () => {
        const p = createPattern({ notes: [N(60, 0, 1, { ...odd, vel: 50 })] });
        const [copy] = pasteBlock(p, 4, 0, copyBlock(p, 0, 0, 0, 0));
        assert.deepEqual([copy.start, copy.vel, copy.tick, copy.cut, copy.hits, copy.velEnd], [4, 50, 2, 1, 3, 40]);
    });

    test('sharing, there and back', () => {
        const body = createProject({ name: 'P' });
        const { id } = addPattern(body, { notes: [N(60, 0, 2, odd)], beats: { 1: 3 } });
        const back = readShared(JSON.parse(JSON.stringify(projectDocument(body, 'P'))));
        assert.deepEqual((back.project || back).patterns[id].notes, [N(60, 0, 2, odd)]);
        assert.deepEqual((back.project || back).patterns[id].beats, { 1: 3 });
    });

    test('a live session: set, changed and taken off again', () => {
        const body = createProject({ name: 'P' });
        const id = addPattern(body, { notes: [N(60, 0, 2)] }).id;
        const mirror = structuredClone(body);
        for (const more of [odd, { tick: 5 }, { hits: 8, vel: 9 }, {}]) {
            const before = readAtoms(body);
            body.patterns[id].notes = [N(60, 0, 2, more)];
            applyOps(mirror, diffAtoms(before, readAtoms(body)));
            assert.deepEqual(mirror.patterns[id].notes, body.patterns[id].notes);
        }
    });

    test('a live session: one pitch several times in a row, and the beat itself', () => {
        const body = createProject({ name: 'P' });
        const id = addPattern(body, { notes: [] }).id;
        const mirror = structuredClone(body);
        const triplets = [N(60, 0, 1, { cut: 2 }), N(60, 0, 2, { tick: 4, cut: 4 }), N(60, 1, 1, { tick: 2 })];
        for (const [notes, beats] of [[triplets, { 0: 6 }], [triplets.slice(1), { 0: 6 }], [[], undefined]]) {
            const before = readAtoms(body);
            body.patterns[id].notes = notes;
            if (beats) body.patterns[id].beats = beats; else delete body.patterns[id].beats;
            applyOps(mirror, diffAtoms(before, readAtoms(body)));
            assert.deepEqual(mirror.patterns[id], body.patterns[id]);
        }
    });
});
