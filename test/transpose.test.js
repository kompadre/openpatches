// Transposing the project: heard an interval higher or lower, never written.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { createProject, addTrack, addPattern, addClip, soundedMidi, transposeOf } from '../html/components/project-model.js';
import { keyOf, soundingKey, SCALES } from '../html/components/key.js';
import { createSectionSequence, createPatternSequence } from '../html/synth/section-sequencer.js';
import { createPlayer } from '../html/synth/player.js';
import { pieceNotes } from '../html/synth/piece-render.js';
import { readAtoms, diffAtoms, applyOps } from '../html/components/collab-ops.js';
import { exportProject, importProject } from '../html/components/project-io.js';

function project(transpose) {
    const p = createProject({ name: 'P', transpose });
    for (const track of [{ name: 'Keys', slot: 0 }, { name: 'Kit', slot: 1, engine: 'percussion' }]) {
        const t = addTrack(p, track);
        const pattern = addPattern(p, { notes: [{ midi: 60, start: 0, dur: 4 }] });
        addClip(p, p.sections[0], { trackId: t.id, patternId: pattern.id, startCol: 0 });
    }
    return p;
}
const written = (p) => Object.values(p.patterns).map(x => x.notes[0].midi);

describe('transposing', () => {
    test('two octaves either way; none is not stored', () => {
        assert.deepEqual([-30, -24, 5, 24, 99].map(n => createProject({ transpose: n }).transpose), [-24, -24, 5, 24, 24]);
        for (const none of [0, undefined, null, 'x']) assert.equal('transpose' in createProject({ transpose: none }), false);
        assert.equal(transposeOf(null), 0);
    });

    test('a section plays higher, its drums and its written notes do not move', () => {
        const p = project(3);
        assert.deepEqual(createSectionSequence(p, p.sections[0]).eventsAt(0).map(e => [e.slot, e.midi]), [[0, 63], [1, 60]]);
        assert.deepEqual(written(p), [60, 60]);
    });

    test('changed while playing: heard at the next note, and the one sounding ends at its own pitch', () => {
        const p = project(3);
        const player = createPlayer(createSectionSequence(p, p.sections[0]));
        player.start(0);
        const keys = [];
        for (let i = 0; i < 20; i++) {
            if (i === 2) p.transpose = -5;
            for (const e of player.tick().events) if (e.slot === 0) keys.push([e.type, e.midi]);
        }
        assert.deepEqual(keys.slice(0, 3), [['on', 63], ['off', 63], ['on', 55]]);
    });

    test('a pattern placed nowhere follows too', () => {
        const p = project(-7);
        const lone = { id: 'x', measures: 1, notes: [{ midi: 60, start: 0, dur: 1 }] };
        assert.deepEqual([0, 1, 5].map(slot => createPatternSequence(lone, slot, p).eventsAt(0)[0].midi), [53, 60, 53]);
        assert.equal(createPatternSequence(lone, 0).eventsAt(0)[0].midi, 60);
    });

    test('past the ends of MIDI a note comes back by octaves', () => {
        assert.equal(soundedMidi({ transpose: 24 }, null, 120), 120);
        assert.equal(soundedMidi({ transpose: -13 }, null, 5), 4);
    });

    test('the WAV export has it', () => {
        const ons = pieceNotes(project(12)).notes.filter(n => n.type === 'on');
        assert.deepEqual(ons.map(n => [n.slot, n.midi]), [[0, 72], [1, 60]]);
    });

    test('saved, exported, shared live, and taken away again', () => {
        const p = project(-2);
        const back = importProject(JSON.parse(JSON.stringify(exportProject(p))));
        assert.equal((back.project || back).transpose, -2);
        const mirror = structuredClone(p);
        const before = readAtoms(p);
        delete p.transpose;
        applyOps(mirror, diffAtoms(before, readAtoms(p)));
        assert.equal('transpose' in mirror, false);
    });
});

describe('the key', () => {
    test('C major until said, and then not stored; what is unknown falls back', () => {
        assert.equal('key' in createProject({}), false);
        assert.equal('key' in createProject({ key: { root: 0, scale: 'major' } }), false);
        assert.deepEqual(createProject({ key: { root: 9, scale: 'minor' } }).key, { root: 9, scale: 'minor' });
        assert.deepEqual(createProject({ key: { root: 2, scale: 'toString' } }).key, { root: 2, scale: 'major' });
        for (const bad of [null, 'C', { root: 12 }, { root: -1 }, { root: '3' }]) assert.deepEqual(keyOf(bad), { root: 0, scale: 'major' });
    });

    test('transposing goes to another root of the same scale', () => {
        assert.deepEqual([0, 2, -1, 12, -24, 14].map(n => soundingKey(null, n)), ['C maj', 'D maj', 'B maj', 'C maj', 'C maj', 'D maj']);
        for (const [scale, [, short]] of Object.entries(SCALES)) assert.equal(soundingKey({ root: 9, scale }, 5), 'D ' + short);
    });

    test('it moves no notes; saved, exported, shared live, and taken away again', () => {
        const p = project();
        p.key = { root: 9, scale: 'dorian' };
        assert.equal(createSectionSequence(p, p.sections[0]).eventsAt(0)[0].midi, 60);
        const back = importProject(JSON.parse(JSON.stringify(exportProject(p))));
        assert.deepEqual((back.project || back).key, p.key);
        const mirror = structuredClone(p);
        const before = readAtoms(p);
        delete p.key;
        applyOps(mirror, diffAtoms(before, readAtoms(p)));
        assert.equal('key' in mirror, false);
    });
});
