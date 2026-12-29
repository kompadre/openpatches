// The SMF reader (midi-parser.js) and the step from notes to a pattern
// (notes-to-pattern.js). What the export writes must come back the same.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { parseMidiFile } from '../html/components/midi-parser.js';
import { patternToMidi } from '../html/components/midi-builder.js';
import { notesToPattern } from '../html/components/notes-to-pattern.js';
import { createPattern } from '../html/components/project-model.js';
import { hitSpans, hitVelocity } from '../html/components/note-timing.js';

const be16 = (n) => [n >> 8, n & 255];
const be32 = (n) => [0, 0, ...be16(n)];
const track = (...bytes) => [0x4d, 0x54, 0x72, 0x6b, ...be32(bytes.length), ...bytes];
const EOT = [0, 0xff, 0x2f, 0];
const file = (tracks, { format = 1, division = 96 } = {}) => new Uint8Array(
    [0x4d, 0x54, 0x68, 0x64, ...be32(6), ...be16(format), ...be16(tracks.length), ...be16(division), ...tracks.flat()]).buffer;

/** What a pattern written and read again comes back as. */
function roundTrip(pattern, opts) {
    const midi = parseMidiFile(patternToMidi(createPattern(pattern), opts).buffer);
    assert.equal(midi.parts.length, 1);
    const part = midi.parts[0];
    return { midi, part, ...notesToPattern(part.notes, { drums: part.drums, step: midi.step, end: part.end }) };
}
const same = (pattern) => {
    const want = createPattern(pattern);
    const got = createPattern(roundTrip(pattern).pattern);
    assert.deepEqual(got.notes, want.notes);
    assert.equal(got.measures, want.measures);
    assert.deepEqual(got.beats, want.beats);
};

describe('a pattern exported and imported', () => {
    test('notes, chords, velocities, empty bars at both ends', () => {
        same({ measures: 4, notes: [
            { midi: 60, start: 16, dur: 4 }, { midi: 64, start: 16, dur: 4, vel: 31 }, { midi: 67, start: 16, dur: 8, vel: 127 },
            { midi: 60, start: 20, dur: 1, vel: 1 }, { midi: 60, start: 21, dur: 1 }, { midi: 0, start: 30, dur: 2 }, { midi: 127, start: 40, dur: 1 },
        ] });
        same({ measures: 2, notes: [{ midi: 60, start: 0, dur: 32 }] });
    });
    test('nudges and early ends', () => {
        same({ measures: 1, notes: [
            { midi: 60, start: 0, dur: 1, tick: 1 }, { midi: 60, start: 1, dur: 2, tick: 5, cut: 1 }, { midi: 62, start: 8, dur: 1, cut: 5 }, { midi: 62, start: 9, dur: 1, tick: 3 },
        ] });
    });
    test('triplets, and the beats they are in', () => {
        same({ measures: 1, beats: { 1: 3, 2: 6 }, notes: [
            { midi: 60, start: 0, dur: 1 },
            { midi: 60, start: 4, dur: 2, cut: 4 }, { midi: 62, start: 5, dur: 2, tick: 2, cut: 2 }, { midi: 64, start: 6, dur: 2, tick: 4 },
            { midi: 60, start: 8, dur: 1, cut: 2 }, { midi: 60, start: 8, dur: 2, tick: 4, cut: 4 }, { midi: 60, start: 9, dur: 1, tick: 2 },
        ] });
    });
    test('hits, on rows and between, even and fading', () => {
        for (let hits = 2; hits <= 8; hits++) {
            same({ measures: 1, notes: [{ midi: 60, start: 3, dur: 1, hits, vel: 90 }] });
            same({ measures: 1, notes: [{ midi: 60, start: 3, dur: 1, hits, vel: 120, velEnd: 11 }] });
        }
        same({ measures: 1, notes: [{ midi: 60, start: 0, dur: 4, hits: 5 }, { midi: 60, start: 4, dur: 1, tick: 2, hits: 2 }, { midi: 72, start: 0, dur: 4, hits: 7 }] });
    });
    test('whatever it is, it sounds the same', () => {
        // Hits as long as a cell come back as notes of their own: heard, no different.
        const heard = (p) => p.notes.flatMap(n => hitSpans(n).map((s, i) =>
            [Math.round((n.start + s.from) * 120), Math.round((n.start + s.to) * 120), n.midi, hitVelocity(n, i) ?? 100].join()))
            .sort();
        let seed = 7;
        const rnd = (n) => (seed = seed * 1103515245 + 12345 & 0x7fffffff) % n;
        for (let round = 0; round < 300; round++) {
            const notes = [];
            for (let key = 60; key < 64; key++) {
                for (let at = rnd(4); at < 30;) {
                    const dur = 1 + rnd(5);
                    const hits = rnd(3) ? 1 : 2 + rnd(7);
                    notes.push({ midi: key, start: at, dur: Math.min(dur, 32 - at), tick: rnd(3) ? 0 : rnd(6), vel: 1 + rnd(127), hits, ...(hits > 1 && rnd(2) ? { velEnd: 1 + rnd(127) } : {}) });
                    at += dur + rnd(2);
                }
            }
            const pattern = createPattern({ measures: 2, notes });
            assert.deepEqual(heard(createPattern(roundTrip(pattern).pattern)), heard(pattern), 'round ' + round);
        }
    });
    test('its name and tempo', () => {
        const { midi, part } = roundTrip({ measures: 1, notes: [{ midi: 60, start: 0, dur: 1 }] }, { bpm: 97, name: 'Bässe' });
        assert.equal(Math.round(midi.bpm), 97);
        assert.equal(part.name, 'Bässe');
    });
});

describe('parseMidiFile', () => {
    test('running status, note-on at velocity 0 as the end, and events it has no use for', () => {
        const { parts, metre, bpm } = parseMidiFile(file([track(
            0, 0xff, 0x58, 4, 3, 2, 24, 8,
            0, 0xf0, 2, 0x43, 0xf7,
            0, 0xc0, 5, 0, 0xb0, 64, 127, 0, 0xe0, 0, 64,
            0, 0x90, 60, 80, 24, 60, 0, 0, 62, 90, 0x30, 62, 0, ...EOT)]));
        assert.deepEqual(parts[0].notes, [{ midi: 60, vel: 80, from: 0, to: 1 }, { midi: 62, vel: 90, from: 1, to: 3 }]);
        assert.deepEqual(metre, { beats: 3, unit: 4 });
        assert.equal(bpm, null);
    });
    test('one part per track and channel; channel 10 is drums', () => {
        const { parts, bpm } = parseMidiFile(file([
            track(0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, ...EOT),
            track(0, 0xff, 3, 4, 0x42, 0x61, 0x73, 0x73, 0, 0x91, 40, 80, 24, 0x81, 40, 0, ...EOT),
            track(0, 0x99, 36, 80, 0, 0x90, 60, 80, 24, 0x89, 36, 0, 0, 0x80, 60, 0, ...EOT),
        ]));
        assert.equal(bpm, 120);
        assert.deepEqual(parts.map(p => [p.name, p.channel, p.drums]), [['Bass', 1, false], ['', 0, false], ['', 9, true]]);
        assert.deepEqual(parts.map(p => [p.shared, p.program]), [[false, null], [true, null], [true, null]]);
    });
    test('the program of a part: what its channel is set to when it begins, from any track', () => {
        const { parts } = parseMidiFile(file([
            track(0, 0xc1, 33, 0, 0xc0, 9, 48, 0xc2, 7, ...EOT),
            track(0, 0xc0, 4, 0, 0x90, 60, 80, 24, 0x80, 60, 0, 0, 0xc0, 11, ...EOT),
            track(24, 0x91, 40, 80, 24, 0x81, 40, 0, ...EOT),
            track(0, 0x92, 40, 80, 24, 0x82, 40, 0, ...EOT),
        ]));
        assert.deepEqual(parts.map(p => [p.channel, p.program]), [[0, 4], [1, 33], [2, null]]);
    });
    test('a note never let go lasts to the end of its track; unknown chunks are stepped over', () => {
        const { parts } = parseMidiFile(file([[0x58, 0x46, 0x49, 0x48, 0, 0, 0, 2, 1, 2], track(0, 0x90, 60, 80, 96, 0xff, 0x2f, 0)]));
        assert.deepEqual(parts[0].notes, [{ midi: 60, vel: 80, from: 0, to: 4 }]);
    });
    test('refusals are for the user', () => {
        const refuses = (buffer, words) => assert.throws(() => parseMidiFile(buffer), (e) => e.constructor.name === 'ImportError' && words.test(e.message));
        refuses(new TextEncoder().encode('RIFF, and then something else').buffer, /not a MIDI file/);
        refuses(new ArrayBuffer(3), /not a MIDI file/);
        refuses(file([track(...EOT)]), /no notes/);
        refuses(file([track(0, 0x90, 60)]), /damaged/);
        refuses(file([track(0, 60, 60)]), /damaged/);
        refuses(file([track(...EOT)], { division: 0xe728 }), /film frames/);
    });
});

describe('notesToPattern', () => {
    const note = (from, to, midi = 60, vel = 100) => ({ midi, vel, from, to });
    const places = (p) => p.notes.map(n => [n.start, n.dur, n.tick || 0, n.cut || 0]);

    test('played notes go to the nearest sixteenth', () => {
        const { pattern } = notesToPattern([note(0.07, 0.9), note(1.13, 1.8), note(1.91, 3.7), note(4.2, 7.81), note(7.93, 8.1)]);
        assert.deepEqual(places(pattern), [[0, 1, 0, 0], [1, 1, 0, 0], [2, 2, 0, 0], [4, 4, 0, 0], [8, 1, 0, 0]]);
        assert.equal(pattern.measures, 1);
        assert.equal(pattern.beats, undefined);
    });
    test('a played triplet is one', () => {
        const { pattern } = notesToPattern([note(0.03, 1.2), note(1.36, 2.6), note(2.71, 3.9), note(4.07, 4.9), note(5.04, 6)]);
        assert.deepEqual(pattern.beats, { 0: 3 });
        assert.deepEqual(places(pattern), [[0, 2, 0, 4], [1, 2, 2, 2], [2, 2, 4, 0], [4, 1, 0, 0], [5, 1, 0, 0]]);
    });
    test('written notes with short gates fill their step', () => {
        const step = 1 / 24;
        const { pattern } = notesToPattern([0, 1, 2, 3].map(i => note(i, i + 23 / 24)), { step });
        assert.deepEqual(places(pattern), [[0, 1, 0, 0], [1, 1, 0, 0], [2, 1, 0, 0], [3, 1, 0, 0]]);
    });
    test('one key twice in a cell: the second keeps its own time; at once: one note, the louder', () => {
        const { pattern } = notesToPattern([note(0.05, 0.3), note(0.43, 0.9), note(4.1, 5, 62, 50), note(4.1, 6, 62, 80)]);
        assert.deepEqual(places(pattern), [[0, 1, 0, 3], [0, 1, 3, 0], [4, 2, 0, 0]]);
        assert.equal(pattern.notes[2].vel, 80);
    });
    test('a key struck again before it was let go ends there', () => {
        assert.deepEqual(places(notesToPattern([note(0, 8), note(4, 6)]).pattern), [[0, 4, 0, 0], [4, 2, 0, 0]]);
    });
    test('General MIDI drums land on the kit; what it has nothing like is counted', () => {
        const { pattern, unknown } = notesToPattern([36, 38, 39, 42, 41, 46, 50, 81].map((k, i) => note(i, i + 1, k)), { drums: true });
        assert.deepEqual(pattern.notes.map(n => n.midi), [36, 38, 40, 41, 43, 45, 47]);
        assert.equal(unknown, 1);
    });
    test('its length: bars notes begin in, not a last note\'s tail; the track\'s end when on a bar', () => {
        const bars = (notes, opts) => notesToPattern(notes, opts).pattern.measures;
        assert.equal(bars([note(12, 17.2)]), 1);
        assert.equal(bars([note(12, 22)]), 2);
        assert.equal(bars([note(0, 1)], { end: 48 }), 3);
        assert.equal(bars([note(0, 1)], { end: 17 }), 1);
        const long = notesToPattern([note(0, 1), note(16 * 300, 16 * 300 + 1)]);
        assert.deepEqual([long.pattern.measures, long.pattern.notes.length, long.late], [256, 1, 1]);
    });
});
