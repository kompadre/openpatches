// Notes off the grid (html/components/note-timing.js), and that `tick` and
// `hits` survive every way a note is stored, copied or sent.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { hitSpans, nudgeNotes, setEndVelocity, setHits, timingMark } from '../html/components/note-timing.js';
import { createPattern, createProject, addPattern } from '../html/components/project-model.js';
import { copyBlock, pasteBlock } from '../html/components/tracker-model.js';
import { projectDocument, readShared } from '../html/components/share-model.js';
import { readAtoms, applyOps, diffAtoms } from '../html/components/collab-ops.js';

const N = (midi, start, dur, more) => ({ midi, start, dur, ...more });

describe('nudging', () => {
    const nudge = (notes, by, more) => nudgeNotes(notes, by, { all: notes, cols: 16, ...more });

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
        const a = N(60, 1, 1), b = N(60, 0, 1);
        assert.equal(nudgeNotes([a], -1, { all: [a, b], cols: 16 }), false);
        assert.equal(nudge([N(60, 4, 1, { tick: 5 })], 1, { inRow: true }), false);
        assert.equal(nudge([N(60, 4, 1, { tick: 4 })], 1, { inRow: true }), true);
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
    assert.equal(timingMark(N(60, 0, 1, { tick: 3, hits: 4 })), '↓3×4');
    assert.equal(timingMark(N(60, 0, 1)), '');
});

describe('kept wherever a note goes', () => {
    const odd = { tick: 2, hits: 3, velEnd: 40 };

    test('a stored pattern: in range as it is, out of range not at all', () => {
        const p = createPattern({ notes: [N(60, 0, 1, odd), N(61, 0, 1, { tick: 6, hits: 9, velEnd: 128 }), N(62, 0, 1, { tick: 0, hits: 1 })] });
        assert.deepEqual(p.notes.map(({ tick, hits, velEnd }) => [tick, hits, velEnd]), [[2, 3, 40], [undefined, undefined, undefined], [undefined, undefined, undefined]]);
        assert.ok(!('tick' in p.notes[2]) && !('hits' in p.notes[2]));
    });

    test('copy and paste in the Tracker', () => {
        const p = createPattern({ notes: [N(60, 0, 1, { ...odd, vel: 50 })] });
        const [copy] = pasteBlock(p, 4, 0, copyBlock(p, 0, 0, 0, 0));
        assert.deepEqual([copy.start, copy.vel, copy.tick, copy.hits, copy.velEnd], [4, 50, 2, 3, 40]);
    });

    test('sharing, there and back', () => {
        const body = createProject({ name: 'P' });
        const { id } = addPattern(body, { notes: [N(60, 0, 2, odd)] });
        const back = readShared(JSON.parse(JSON.stringify(projectDocument(body, 'P'))));
        assert.deepEqual((back.project || back).patterns[id].notes, [N(60, 0, 2, odd)]);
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
});
