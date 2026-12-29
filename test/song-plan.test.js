// A song as tracks, patterns and clips (song-plan.js). The Player is the
// judge: what it plays must be the notes that came in.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

installBrowserEnv();
const { addSong, toClips, takes } = await import('../html/components/song-plan.js');
const dialog = await import('../html/components/midi-import.js');
const { GM_INSTRUMENTS } = await import('../html/components/gm-instruments.js');
const { onGrid } = await import('../html/components/notes-to-pattern.js');
const { createProject, createTrack, hasSound } = await import('../html/components/project-model.js');
const { pieceNotes } = await import('../html/synth/piece-render.js');

const note = (from, to, midi = 60, vel = 100) => ({ midi, vel, from, to });
const part = (notes, opts) => onGrid(notes, opts);
/** `bar` (a function of the bar's number) for each letter of `form`; '.' is an empty bar. */
const song = (form, bars) => part([...form].flatMap((c, i) => (c === '.' ? [] : bars[c].map(n => ({ ...n, from: n.from + i * 16, to: n.to + i * 16 })))));
const BARS = {
    A: [note(0, 4), note(4, 8, 62)], B: [note(0, 16, 64)], C: [note(2, 3, 65)], D: [note(8, 12, 67)], E: [note(0, 1, 69)], F: [note(0, 2, 71)],
};
/** "A2 B1@32": clips as pattern, bars, repeats and place, in letters by pattern. */
const layout = (p) => toClips(p).clips.map(c => `${'abcdefgh'[c.pattern]}x${c.repeats}@${c.startCol / 16}`).join(' ');
const sizes = (p) => toClips(p).patterns.map(x => x.measures);

describe('toClips', () => {
    test('a bar that comes again is the same pattern; in a row, one clip', () => {
        const p = song('AAAFAAAF', BARS);
        assert.equal(layout(p), 'ax3@0 bx1@3 ax3@4 bx1@7');
        assert.deepEqual(sizes(p), [1, 1]);
    });
    test('what always goes together is a phrase, up to four bars', () => {
        assert.deepEqual([layout(song('ABABAB', BARS)), sizes(song('ABABAB', BARS))], ['ax3@0', [2]]);
        assert.deepEqual([layout(song('ABCDABCD', BARS)), sizes(song('ABCDABCD', BARS))], ['ax2@0', [4]]);
        assert.deepEqual([layout(song('ABCDEF', BARS)), sizes(song('ABCDEF', BARS))], ['ax1@0 bx1@4', [4, 2]]);
        assert.deepEqual(layout(song('ABAC', BARS)), 'ax1@0 bx1@1 ax1@2 cx1@3');
    });
    test('empty bars stay empty, before, between and after a phrase', () => {
        assert.equal(layout(song('..A.AB', BARS)), 'ax1@2 ax1@4 bx1@5');
    });
    test('never cut through a note that rings', () => {
        const p = part([note(0, 1), note(14, 20, 62), note(40, 41), note(100, 101)]);
        assert.deepEqual([layout(p), sizes(p)], ['ax1@0 bx1@6', [3, 1]]);
    });
    test('longer than any pattern can be: cut there', () => {
        const p = toClips(part([note(0, 16 * 300), note(16 * 299, 16 * 299 + 1, 72)]));
        assert.equal(p.patterns[0].measures, 256);
        assert.deepEqual([p.clips[1].startCol, p.patterns[1].measures], [16 * 256, 44]);
    });
});

describe('addSong', () => {
    /** What the piece plays: [slot, midi, vel, from, to], places in ticks. */
    function played(project) {
        const { notes, cut } = pieceNotes(project, { maxSeconds: 3600 });
        assert.equal(cut, false);
        const tick = 60000 / project.bpm / 24;
        const on = new Map(), out = [];
        for (const n of notes) {
            const key = n.slot + ':' + n.midi;
            if (n.type === 'on') on.set(key, n);
            else { const a = on.get(key); out.push([n.slot, n.midi, a.vel, Math.round(a.ms / tick * 100) / 100, Math.round(n.ms / tick * 100) / 100].join()); }
        }
        return out.sort();
    }
    const wanted = (tracks) => tracks.flatMap(t => t.parts.flatMap(p => p.list.map(n =>
        [t.slot, n.midi, n.vel, Math.round(n.from * 600) / 100, Math.round(n.to * 600) / 100].join()))).sort();

    test('note for note, whatever the bars look like', () => {
        let seed = 11;
        const rnd = (n) => (seed = seed * 1103515245 + 12345 & 0x7fffffff) % n;
        for (let round = 0; round < 60; round++) {
            const tracks = [0, 1, 4].map((slot) => {
                // A few bars, some with a note into the next, in random order.
                const kinds = Array.from({ length: 1 + rnd(5) }, () => Array.from({ length: rnd(6) }, () => {
                    const from = rnd(96) / 6;
                    return note(from, from + (1 + rnd(rnd(4) ? 24 : 150)) / 6, 60 + rnd(12), 1 + rnd(127));
                }));
                const notes = Array.from({ length: 4 + rnd(20) }, (_, bar) => kinds[rnd(kinds.length)].map(n => ({ ...n, from: n.from + bar * 16, to: n.to + bar * 16 }))).flat();
                return { slot, name: 'T' + slot, drums: false, parts: [onGrid(notes, { step: 1 / 24 })] };
            });
            const project = createProject({ bpm: 120 });
            addSong(project, { name: 'S', tracks });
            assert.deepEqual(played(project), wanted(tracks), 'round ' + round);
        }
    });

    test('two parts on one track: all their notes, a doubled one once', () => {
        const project = createProject({ bpm: 120 });
        addSong(project, { name: 'S', tracks: [{ slot: 2, name: 'Keys', drums: false, parts: [part([note(0, 4), note(4, 8, 64)]), part([note(0, 8, 60, 120), note(8, 12, 67)])] }] });
        assert.deepEqual(played(project), ['2,60,120,0,48', '2,64,100,24,48', '2,67,100,48,72']);
    });

    test('new tracks sound; one that is there keeps its name and sound; the section comes last, at its tempo', () => {
        const project = createProject({ bpm: 120, tracks: [{ slot: 1, name: 'Mine', voiceData: btoa('v'.repeat(128)) }] });
        const first = project.sections.length;
        const parts = [part([note(0, 4)])];
        const { section, patterns } = addSong(project, { name: 'My song', bpm: 97, tracks: [
            { slot: 0, name: 'Kit', drums: true, parts }, { slot: 1, name: 'Other', drums: false, parts }, { slot: 7, name: 'Lead', drums: false, parts },
        ] });
        assert.deepEqual(project.tracks.map(t => [t.slot, t.name, t.engine || 'dx7', hasSound(t)]),
            [[0, 'Kit', 'percussion', true], [1, 'Mine', 'dx7', true], [7, 'Lead', 'dx7', true]]);
        assert.equal(project.tracks[1].voiceData, btoa('v'.repeat(128)));
        assert.deepEqual([project.sections.length, project.arrangement.at(-1).sectionId, section.bpm, patterns], [first + 1, section.id, 97, 3]);
        assert.deepEqual(Object.values(project.patterns).map(p => p.name), ['MYSONG1_1', 'MYSONG2_1', 'MYSONG8_1']);
    });

    test('a patch found for it: on a new track, and on one without a sound', () => {
        const project = createProject({ bpm: 120, tracks: [{ slot: 1, name: 'Silent' }] });
        const parts = [part([note(0, 4)])], sound = { voiceData: btoa('p'.repeat(128)), patchId: 'p1' };
        addSong(project, { name: 'S', tracks: [0, 1].map(slot => ({ slot, name: 'Bass', drums: false, parts, sound })) });
        assert.deepEqual(project.tracks.map(t => [t.slot, t.name, t.voiceData, t.patchId]).sort(),
            [[0, 'Bass', sound.voiceData, 'p1'], [1, 'Silent', sound.voiceData, 'p1']]);
    });

    test('what goes on which track', () => {
        const kit = createTrack({ engine: 'percussion' }), fm = createTrack({ voiceData: btoa('v'.repeat(128)) });
        assert.deepEqual([undefined, createTrack({}), kit, fm, { ...fm, divider: 2 }].map(t => [takes(t, true), takes(t, false)]),
            [[true, true], [true, true], [true, false], [false, true], [false, false]]);
    });
});

test('what an instrument is called: its own name, or else the General MIDI one', () => {
    const of = (part) => {
        const [i] = dialog.instruments({ step: 0, parts: [{ name: '', shared: false, channel: 0, program: null, drums: false, end: 0, notes: [note(0, 1)], ...part }] });
        return [i.name, i.sound, i.named];
    };
    const bass = 'Electric Bass (finger)';
    assert.deepEqual(of({ name: 'Low one', program: 33 }), ['Low one', 'Low one', 'Low one']);
    assert.deepEqual(of({ program: 33 }), [bass, bass, bass]);
    assert.deepEqual(of({ name: 'Track 3', program: 33 }), [bass, bass, bass]);
    assert.deepEqual(of({ name: 'Left hand', program: 0 }), ['Left hand', 'Acoustic Grand Piano', 'Left hand']);
    assert.deepEqual(of({ name: 'My Song', shared: true, program: 33 }), [bass, bass, bass], 'a song’s name is no instrument’s');
    // The file does not say: what there is.
    assert.deepEqual(of({ name: 'Track 3' }), ['Track 3', 'Track 3', 'Track 3']);
    assert.deepEqual(of({ name: 'My Song', shared: true }), ['My Song', 'My Song', 'My Song']);
    assert.deepEqual(of({}), ['Instrument 1', 'Instrument 1', '']);
    // On the drum channel a program is a kit.
    assert.deepEqual(of({ drums: true, channel: 9, program: 33 }), ['Drums', 'Drums', '']);
    assert.equal(GM_INSTRUMENTS.length, 128);
    assert.deepEqual([9, 24, 40, 56, 73, 80, 104, 127].map(n => GM_INSTRUMENTS[n]),
        ['Glockenspiel', 'Acoustic Guitar (nylon)', 'Violin', 'Trumpet', 'Flute', 'Lead 1 (square)', 'Sitar', 'Gunshot']);
});

describe('assignSlots', () => {
    const { assignSlots } = dialog;
    const inst = (name, channel, drums = false) => ({ name, channel, drums, list: [note(0, 1)] });
    const fm = createTrack({ voiceData: btoa('v'.repeat(128)) }), kit = createTrack({ engine: 'percussion' });

    test('free tracks in the file\'s order, the drums together on one', () => {
        const list = [inst('Bass', 1), inst('Kick', 9, true), inst('Keys', 0), inst('Hats', 9, true)];
        assert.deepEqual(assignSlots(list, []), [0, 1, 2, 1]);
        assert.deepEqual(assignSlots(list, [fm, undefined, kit]), [1, 3, 4, 3]);
    });
    test('too many: the last are left out, never the drums', () => {
        const list = [...Array.from({ length: 9 }, (_, i) => inst('I' + i, i % 8)), inst('Drums', 9, true)];
        assert.deepEqual(assignSlots(list, []), [0, 1, 2, 3, 4, 5, 6, null, null, 7]);
    });
    test('by channel: onto the track of that channel if it can take it, together if they share one', () => {
        const channelOf = (slot) => [4, 9, 2, 3][slot] ?? 15;
        const list = [inst('A', 4), inst('B', 2), inst('C', 4), inst('D', 7), inst('Drums', 9, true)];
        assert.deepEqual(assignSlots(list, [fm, kit], channelOf), [0, 2, 0, 3, 1]);
        assert.deepEqual(assignSlots(list, [kit, fm], channelOf), [3, 2, 4, 5, 6], 'a kit takes no melody, a patch no drums');
    });
});
