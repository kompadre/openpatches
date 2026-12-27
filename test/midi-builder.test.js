// The SMF writer (midi-builder.js): exact bytes, not vibes.
//
// The hand-checked expectations below are the contract — a change that
// moves a byte here moves what every exported .mid plays like. The file
// shape is fixed by the SMF spec: MThd/6/format 0/1 track/480 division,
// then MTrk with deltas as variable-length quantities.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { encodeVLQ, patternToMidi, TPQN, TICKS_PER_COLUMN } from '../html/components/midi-builder.js';

describe('encodeVLQ', () => {
    test('under 128 is one byte', () => {
        assert.deepEqual(encodeVLQ(0), [0x00]);
        assert.deepEqual(encodeVLQ(1), [0x01]);
        assert.deepEqual(encodeVLQ(127), [0x7f]);
    });
    test('from 128 the high group leads with the continuation bit', () => {
        assert.deepEqual(encodeVLQ(128), [0x81, 0x00]);
        assert.deepEqual(encodeVLQ(129), [0x81, 0x01]);
        assert.deepEqual(encodeVLQ(480), [0x83, 0x60]);   // the division, as a delta
        assert.deepEqual(encodeVLQ(8195), [0xc0, 0x03]);   // the spec's own example
    });
    test('three groups from 16384', () => {
        assert.deepEqual(encodeVLQ(16384), [0x81, 0x80, 0x00]);
    });
    test('non-integers floor, negatives clamp', () => {
        assert.deepEqual(encodeVLQ(127.9), [0x7f]);
        assert.deepEqual(encodeVLQ(-5), [0x00]);
    });
});

describe('off the grid', () => {
    /** [status, tick] of every note event. */
    function times(notes) {
        const b = [...patternToMidi({ measures: 1, notes }).subarray(22 + 7)];
        const out = [];
        for (let at = 0, i = 0; i < b.length;) {
            let d = 0;
            do d = d * 128 + (b[i] & 0x7f); while (b[i++] & 0x80);
            at += d;
            if (b[i] === 0xff) break;
            out.push([b[i] === 0x90 ? 'on' : 'off', at]);
            i += 3;
        }
        return out;
    }
    test('a tick is 20 of the file\'s, and hits are notes of their own', () => {
        assert.deepEqual(times([{ midi: 60, start: 1, dur: 1, tick: 3 }]), [['on', 180], ['off', 240]]);
        assert.deepEqual(times([{ midi: 60, start: 0, dur: 1, hits: 3 }]),
            [['on', 0], ['off', 40], ['on', 40], ['off', 80], ['on', 80], ['off', 120]]);
    });

    test('triplets land on exact times', () => {
        assert.deepEqual(times([{ midi: 60, start: 0, dur: 2, cut: 4 }, { midi: 60, start: 1, dur: 2, tick: 2, cut: 2 }, { midi: 60, start: 2, dur: 2, tick: 4 }]),
            [['on', 0], ['off', 160], ['on', 160], ['off', 320], ['on', 320], ['off', 480]]);
    });

    test('hits that fade carry their velocities', () => {
        const bytes = [...patternToMidi({ measures: 1, notes: [{ midi: 60, start: 0, dur: 1, hits: 3, vel: 90, velEnd: 30 }] })];
        const vels = bytes.flatMap((b, i) => (b === 0x90 && bytes[i + 1] === 60 ? [bytes[i + 2]] : []));
        assert.deepEqual(vels, [90, 60, 30]);
    });
});

describe('patternToMidi', () => {
    // One bar, one C4 quarter: the whole file is small enough to spell out.
    const pattern = { name: 'Test', measures: 1, notes: [{ midi: 60, start: 0, dur: 4, vel: 100 }] };

    test('constants:480 TPQN, 120 ticks per column', () => {
        assert.equal(TPQN, 480);
        assert.equal(TICKS_PER_COLUMN, 120);
    });

    test('the header is MThd,6 bytes, format 0, one track,480 division', () => {
        const b = patternToMidi(pattern);
        const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
        assert.equal(String.fromCharCode(b[0], b[1], b[2], b[3]), 'MThd');
        assert.equal(view.getUint32(4), 6);
        assert.equal(view.getUint16(8), 0, 'format 0');
        assert.equal(view.getUint16(10), 1, 'ntrks');
        assert.equal(view.getUint16(12), TPQN, 'division');
        assert.equal(String.fromCharCode(b[14], b[15], b[16], b[17]), 'MTrk');
        assert.equal(view.getUint32(18), b.length - 22, 'the track length covers the rest');
    });

    test('the track is exactly: tempo, note on at 0, off at480, end at1920', () => {
        const b = patternToMidi(pattern, { bpm: 120 });
        const track = Array.from(b.subarray(22));
        assert.deepEqual(track, [
            0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,   // t=0: tempo500000 µs/quarter
            0x00, 0x90, 60, 100,                         // t=0: C4 on, vel100
            0x83, 0x60, 0x80, 60, 0,                     // t=480 (4 columns): off
            0x8b, 0x20, 0xff, 0x2f, 0x00,                // t=1920 (one bar): end of track
        ]);
    });

    test('bpm sets the tempo meta (150 →400000 µs)', () => {
        const b = patternToMidi(pattern, { bpm: 150 });
        const track = Array.from(b.subarray(22));
        assert.deepEqual(track.slice(0, 7), [0x00, 0xff, 0x51, 0x03, 0x06, 0x1a, 0x80]);
    });

    test('nonsense bpm falls back to120 rather than poisoning the file', () => {
        for (const bpm of [0, -3, NaN, undefined]) {
            const b = patternToMidi(pattern, { bpm });
            const track = Array.from(b.subarray(22));
            assert.deepEqual(track.slice(0, 7), [0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20],
                `bpm ${bpm}`);
        }
    });

    test('velocity: absent →100, present → used, clamped', () => {
        const p = { measures: 1, notes: [
            { midi: 60, start: 0, dur: 4 },           // no vel
            { midi: 61, start: 4, dur: 4, vel: 77 },
            { midi: 62, start: 8, dur: 4, vel: 999 },  // clamped to127
        ] };
        const track = Array.from(patternToMidi(p, { bpm: 120 }).subarray(22));
        const on = (i) => {
            const idx = track.findIndex((v, k) => k > 7 && v === 0x90 && track[k + 1] === i);
            assert.ok(idx >= 0, `note ${i} on found`);
            return track[idx + 2];
        };
        assert.equal(on(60), 100);
        assert.equal(on(61), 77);
        assert.equal(on(62), 127);
    });

    test('channel rides in the status nibble', () => {
        const b = patternToMidi(pattern, { channel: 5 });
        const track = Array.from(b.subarray(22));
        assert.ok(track.includes(0x95), 'note on, channel 5');
        assert.ok(track.includes(0x85), 'note off, channel 5');
    });
    test('channel clamps to0–15', () => {
        const b = patternToMidi(pattern, { channel: 99 });
        const track = Array.from(b.subarray(22));
        assert.ok(track.includes(0x9f));
    });

    test('at one tick, the off goes before the on that follows it', () => {
        const p = { measures: 1, notes: [
            { midi: 60, start: 0, dur: 4 },
            { midi: 60, start: 4, dur: 4 },     // re-struck exactly where the first ends
        ] };
        const track = Array.from(patternToMidi(p, { bpm: 120 }).subarray(22));
        const off = track.findIndex((v, k) => k > 7 && v === 0x80);
        const on = track.findIndex((v, k) => k > off + 2 && v === 0x90);
        assert.ok(off >= 0 && on >= 0 && off < on, 'off precedes on');
        assert.equal(track[on - 1], 0x00, 'and the on follows with a zero delta');
    });

    test('a name writes a track-name meta before the tempo', () => {
        const b = patternToMidi(pattern, { name: 'Test' });
        const track = Array.from(b.subarray(22));
        assert.deepEqual(track.slice(0, 8), [
            0x00, 0xff, 0x03, 0x04, 0x54, 0x65, 0x73, 0x74,   // t=0: "Test"
        ]);
        // ...and the tempo still lands right after it.
        assert.deepEqual(track.slice(8, 15), [0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20]);
    });

    test('an empty pattern is still a valid file: tempo and end only', () => {
        const b = patternToMidi({ measures: 1, notes: [] }, { bpm: 120 });
        const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
        const track = Array.from(b.subarray(22));
        assert.equal(view.getUint32(18), track.length, 'length covers what is there');
        assert.deepEqual(track.slice(-3), [0xff, 0x2f, 0x00]);
        assert.equal(track[0], 0x00, 'starts with a zero-delta tempo');
    });

    test('a two-bar pattern ends at3840 ticks', () => {
        const b = patternToMidi({ measures: 2, notes: [] });
        const track = Array.from(b.subarray(22));
        // tempo (7 bytes) + delta+FF2F00: the delta to3840 from0.
        assert.deepEqual(track.slice(7), [...encodeVLQ(3840), 0xff, 0x2f, 0x00]);
    });
});
