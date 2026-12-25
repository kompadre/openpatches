// The cutter behind "Import .WAV": finding the sounds in a recording and
// turning one of them into the small WAV the match server gets.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { findSounds, cutWav } from '../html/components/wav-slicer.js';
import { decodeWav } from '../html/components/patch.js';

const RATE = 44100;
const at = (seconds) => Math.round(seconds * RATE);

/** Notes `{t, hz, dur, level, attack}` added into `length` seconds, fading like a pluck. */
function recording(length, notes, hiss = 0) {
    const out = new Float32Array(at(length));
    let seed = 1;
    for (let i = 0; i < out.length && hiss; i++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        out[i] = (seed / 1073741824 - 1) * hiss;
    }
    for (const { t, hz = 220, dur = 0.5, level = 0.5, attack = 0.002, fade = 4 } of notes) {
        for (let i = 0; i < at(dur) && at(t) + i < out.length; i++) {
            const s = i / RATE;
            out[at(t) + i] += level * Math.min(1, s / attack) * Math.exp(-fade * s) * Math.sin(2 * Math.PI * hz * s);
        }
    }
    return out;
}

function starts(samples) {
    return findSounds(samples, RATE).map((s) => s.start / RATE);
}

function assertStarts(found, wanted, early, late) {
    assert.equal(found.length, wanted.length, `found ${found.map((s) => s.toFixed(3))}`);
    wanted.forEach((w, i) => assert.ok(found[i] >= w - early && found[i] <= w + late, `${found[i]} ≈ ${w}`));
}

describe('findSounds', () => {
    test('silence separates sounds, each with some room around it', () => {
        const found = starts(recording(4, [{ t: 0.3 }, { t: 1.5, hz: 330 }, { t: 2.8, hz: 110 }]));
        assertStarts(found, [0.3, 1.5, 2.8], 0.11, 0);
    });

    test('hiss in the pauses is not a sound', () => {
        const found = starts(recording(4, [{ t: 0.3 }, { t: 1.5, hz: 330 }, { t: 2.8, hz: 110 }], 0.004));
        assertStarts(found, [0.3, 1.5, 2.8], 0.11, 0);
    });

    test('an attack while the last sound still rings starts a new one, exactly there', () => {
        const samples = recording(2, [{ t: 0.2, dur: 1.5 }, { t: 0.8, hz: 330, dur: 1 }]);
        const found = findSounds(samples, RATE);
        assertStarts([found[1].start / RATE], [0.8], 0.006, 0.006);
        assert.equal(found[0].end, found[1].start, 'the first ends where the second begins');
    });

    test('one held low note is one sound, however slow its waves', () => {
        for (const hz of [20, 33, 55]) {
            assert.equal(starts(recording(2, [{ t: 0.1, hz, dur: 1.8, fade: 0.5 }])).length, 1, `${hz} Hz`);
        }
    });

    test('a slow swell is one sound', () => {
        assert.equal(starts(recording(2, [{ t: 0.1, dur: 1.8, attack: 0.5, fade: 0.5 }])).length, 1);
    });

    test('a click is no sound, and neither is silence', () => {
        const click = recording(2, [{ t: 1 }]);
        click[at(0.3)] = 0.9;
        assertStarts(starts(click), [1], 0.11, 0);
        assert.deepEqual(findSounds(new Float32Array(RATE), RATE), []);
        assert.deepEqual(findSounds(new Float32Array(0), RATE), []);
    });

    test('sounds are in order, inside the recording and do not overlap', () => {
        const samples = recording(3, [{ t: 0 }, { t: 0.4, hz: 440 }, { t: 1.2 }, { t: 2.6, dur: 2 }]);
        let last = 0;
        for (const { start, end } of findSounds(samples, RATE)) {
            assert.ok(start >= last && end > start && end <= samples.length);
            last = end;
        }
    });
});

describe('cutWav', () => {
    test('comes back as the same samples at the same rate', () => {
        const samples = recording(1, [{ t: 0 }]);
        const wav = decodeWav(cutWav(samples, 48000, 1000, 3000));
        assert.equal(wav.sampleRate, 48000);
        assert.equal(wav.samples.length, 2000);
        for (const i of [0, 500, 1999]) assert.ok(Math.abs(wav.samples[i] - samples[1000 + i]) < 1e-4);
    });

    test('a range outside the recording is trimmed to it', () => {
        assert.equal(decodeWav(cutWav(new Float32Array(100), RATE, -50, 500)).samples.length, 100);
    });

    test('too loud a float file is turned down, not clipped', () => {
        const { samples } = decodeWav(cutWav(Float32Array.from([0.5, 2, -1]), RATE, 0, 3));
        assert.ok(Math.abs(samples[1] - 1) < 1e-3 && Math.abs(samples[0] - 0.25) < 1e-3);
    });
});
