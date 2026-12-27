// The groove (html/components/groove.js) and how the Player plays it.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { grooveOf, shiftAt, unshift, accentAt } from '../html/components/groove.js';
import { createProject, addTrack, addPattern, addClip } from '../html/components/project-model.js';
import { createSectionSequence, createPatternSequence } from '../html/synth/section-sequencer.js';
import { createPlayer } from '../html/synth/player.js';
import { pieceNotes } from '../html/synth/piece-render.js';
import { readAtoms, diffAtoms, applyOps } from '../html/components/collab-ops.js';
import { exportProject, importProject } from '../html/components/project-io.js';

const round = (x) => Math.round(x * 1000) / 1000 || 0;
const rows = (n, step = 1) => Array.from({ length: n }, (_, i) => ({ midi: 60, start: i * step, dur: step }));

/** A project of tracks `[{ notes, beats, ...track }]` in one bar, with `groove`. */
function project(groove, tracks) {
    const p = createProject({ name: 'P', groove });
    const section = p.sections[0];
    tracks.forEach(({ notes, beats, ...rest }, slot) => {
        const track = addTrack(p, { name: 'T' + slot, slot, ...rest });
        const pattern = addPattern(p, { notes, beats });
        addClip(p, section, { trackId: track.id, patternId: pattern.id, startCol: 0 });
    });
    return p;
}

/** [slot, time, vel] of the first `cols` rows' ons, and every off as ['off', slot, time]. */
function heard(p, cols = 16) {
    const player = createPlayer(createSectionSequence(p, p.sections[0]));
    player.start(0);
    const ons = [], offs = [];
    for (let c = 0; c < cols; c++) {
        const step = player.tick();
        for (const [list, at] of [[step.events, c], [step.early, c + 1]]) {
            for (const e of list) (e.type === 'on' ? ons : offs).push([e.slot, round(at + (e.offset || 0)), e.vel]);
        }
    }
    return { ons, offs, times: (slot = 0) => ons.filter(e => e[0] === slot).map(e => e[1]) };
}

describe('the curve', () => {
    test('swing at full amount is the triplet; the beats stay', () => {
        const at = (feel, list, amount = 1) => list.map(r => round(r + shiftAt({ feel, amount }, r)));
        assert.deepEqual(at('swing8', [0, 1, 2, 3, 4, 6]), [0, 1.333, 2.667, 3.333, 4, 6.667]);
        assert.deepEqual(at('swing16', [0, 1, 2, 3, 4]), [0, 1.333, 2, 3.333, 4]);
        assert.deepEqual(at('swing8', [2], 0.5), [2.333]);
        assert.deepEqual(at('laidback', [0, 2, 4, 6, 8, 12]), [0, 2.333, 4.333, 6.333, 8, 12.333]);
        assert.deepEqual(at('pushed', [0, 2, 4, 6, 8, 12]), [0, 1.667, 3.667, 5.667, 8, 11.667]);
    });

    test('no note overtakes another, and a take finds its way back', () => {
        for (const feel of ['swing8', 'swing16', 'laidback', 'pushed']) {
            const g = { feel, amount: 1 };
            let last = -1;
            for (let t = 0; t < 96; t++) {
                const at = t / 6 + shiftAt(g, t / 6);
                assert.ok(at > last, feel + ' at tick ' + t);
                assert.ok(Math.abs(unshift(g, at) - t / 6) < 1e-6);
                last = at;
            }
        }
    });

    test('stored only when it does something', () => {
        assert.equal(grooveOf({ feel: '', amount: 1 }), null);
        assert.equal(grooveOf({ feel: 'swing8', amount: 0 }), null);
        assert.equal(grooveOf({ feel: 'constructor', amount: 1 }), null);
        assert.deepEqual(grooveOf({ feel: 'swing8', amount: 7, accent: 0 }), { feel: 'swing8', amount: 1 });
        assert.deepEqual(grooveOf({ feel: 'polka', amount: 1, accent: 0.5 }), { accent: 0.5 });
        assert.equal('groove' in createProject({ name: 'P' }), false);
    });

    test('accents: the beat up, what is between down', () => {
        assert.deepEqual([0, 1, 2, 3, 4].map(r => accentAt({ accent: 1 }, r)), [20, -20, -8, -20, 20]);
        assert.deepEqual([0, 8 / 6, 16 / 6].map(r => accentAt({ accent: 1 }, r, true)), [20, -10, -10]);
    });
});

describe('played', () => {
    const swing = { feel: 'swing8', amount: 1 };

    test('eighths swing, each ends where the next begins; the notes are untouched', () => {
        const p = project(swing, [{ notes: rows(8, 2) }]);
        const h = heard(p);
        assert.deepEqual(h.times(), [0, 2.667, 4, 6.667, 8, 10.667, 12, 14.667]);
        assert.deepEqual(h.offs.map(e => e[1]).slice(0, 3), [2.667, 4, 6.667]);
        const pattern = Object.values(p.patterns)[0];
        assert.deepEqual(pattern.notes.map(n => n.start), [0, 2, 4, 6, 8, 10, 12, 14]);
    });

    test('every note sounds: no off comes after the on it makes room for', () => {
        for (const feel of ['swing8', 'swing16', 'laidback', 'pushed']) {
            const p = project({ feel, amount: 0.77 }, [{ notes: rows(16) }]);
            const player = createPlayer(createSectionSequence(p, p.sections[0]));
            player.start(0);
            const all = [];
            for (let c = 0; c < 16; c++) {
                const step = player.tick();
                for (const e of step.events) all.push({ ...e, at: c + (e.offset || 0) });
                for (const e of step.early) all.push({ ...e, at: c + 1 + e.offset });
            }
            all.sort((a, b) => a.at - b.at);
            let on = 0, count = 0;
            for (const e of all) {
                if (e.type === 'on') { on = 1; count++; } else { assert.equal(on, 1, feel); on = 0; }
            }
            assert.equal(count, 16, feel);
        }
    });

    test('a straight track keeps out; a slow one leans on the same clock', () => {
        const p = project(swing, [{ notes: rows(8, 2) }, { notes: rows(8, 2), straight: true }, { notes: rows(4), divider: 2 }]);
        const h = heard(p, 8);
        assert.deepEqual(h.times(0), [0, 2.667, 4, 6.667]);
        assert.deepEqual(h.times(1), [0, 2, 4, 6]);
        assert.deepEqual(h.times(2), [0, 2.667, 4, 6.667]);
    });

    test('a swing leaves triplets alone', () => {
        const triplet = [{ midi: 60, start: 0, dur: 2, cut: 4 }, { midi: 60, start: 1, dur: 2, tick: 2, cut: 2 }, { midi: 60, start: 2, dur: 2, tick: 4 }];
        assert.deepEqual(heard(project(swing, [{ notes: triplet, beats: { 0: 3 } }])).times(), [0, 1.333, 2.667]);
    });

    test('pushed notes go out a tick ahead, and an edit in between strikes none twice', () => {
        const p = project({ feel: 'pushed', amount: 1 }, [{ notes: rows(4, 4) }]);
        assert.deepEqual(heard(p).times(), [0, 3.667, 8, 11.667]);
        const seq = createSectionSequence(p, p.sections[0]);
        let player = createPlayer(seq);
        player.start(0);
        let ons = 0;
        for (let c = 0; c < 16; c++) {
            const step = player.tick();
            ons += [...step.events, ...step.early].filter(e => e.type === 'on').length;
            const snap = player.snapshot();
            player = createPlayer(seq);
            assert.ok(player.restore(snap));
        }
        assert.equal(ons, 4);
    });

    test('accents move the velocity, hits together', () => {
        const p = project({ accent: 1 }, [{ notes: [{ midi: 60, start: 0, dur: 1, vel: 60 }, { midi: 60, start: 1, dur: 1, vel: 60, hits: 2, velEnd: 30 }, { midi: 60, start: 4, dur: 1, vel: 120 }] }]);
        assert.deepEqual(heard(p).ons.map(e => e[2]), [80, 40, 10, 127]);
    });

    test('a pattern placed nowhere follows the project too', () => {
        const p = project(swing, []);
        const player = createPlayer(createPatternSequence({ id: 'x', measures: 1, notes: rows(2, 2) }, 0, p));
        player.start(0);
        const on = [];
        for (let c = 0; c < 4; c++) for (const e of player.tick().events) if (e.type === 'on') on.push(round(c + (e.offset || 0)));
        assert.deepEqual(on, [0, 2.667]);
    });
});

test('the WAV export has the groove, and every note of it in full', () => {
    for (const feel of ['swing8', 'swing16', 'laidback', 'pushed']) {
        const p = project({ feel, amount: 1 }, [{ notes: rows(16) }]);
        const row = 60000 / p.bpm / 4;
        const { notes } = pieceNotes(p);
        const ons = notes.filter(n => n.type === 'on');
        const offs = notes.filter(n => n.type === 'off');
        assert.equal(ons.length, 16, feel);
        ons.forEach((n, i) => assert.ok(Math.abs(n.ms / row - i - shiftAt({ feel, amount: 1 }, i)) < 1e-3, feel + ' ' + i));
        offs.forEach((n, i) => assert.ok(n.ms - ons[i].ms > row / 2, feel + ': no note cut short'));
    }
});

test('saved, exported, shared live, and taken away again', () => {
    const p = project({ feel: 'laidback', amount: 0.3, accent: 0.2 }, [{ notes: rows(1), straight: true }]);
    const back = importProject(JSON.parse(JSON.stringify(exportProject(p))));
    assert.deepEqual((back.project || back).groove, p.groove);
    assert.equal((back.project || back).tracks[0].straight, true);
    const mirror = structuredClone(p);
    const before = readAtoms(p);
    delete p.groove; delete p.tracks[0].straight;
    applyOps(mirror, diffAtoms(before, readAtoms(p)));
    assert.equal('groove' in mirror, false);
    assert.equal('straight' in mirror.tracks[0], false);
});
