// The engine side of the Mixer's meters (P1 of the metering task).
//
// `read_channel_meters()` returns 32 int32s — 16 channel peak magnitudes,
// then 16 counts of samples that reached full scale — covering everything
// rendered since the previous call, which the call clears. Peaks are in the
// render loop's units, where 1 << 28 is full scale: the output stage does
// `>> 4` and clips against 1 << 24.
//
// What the UI needs from this, and so what is pinned here:
//   * a channel that played reads above zero and a silent one reads zero,
//     so a strip's meter belongs to its own track;
//   * reading clears, so a reader at any rate gets the peak over its frame;
//   * the peak follows the channel volume, so the meter is post-fader;
//   * it is measured AFTER that channel's effects — the whole reason the
//     wasm was rebuilt rather than the existing dry capture being read;
//   * clips are counted, not just flagged.
//
// Runs the real msfa.wasm under Node against a patch from html/DEMO.syx.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const WASM_URL = new URL('../html/synth/wasm/msfa.wasm', import.meta.url);
const SYX_URL = new URL('../html/DEMO.syx', import.meta.url);
const SR = 44100;
const FULL_SCALE = 268435456;   // 1 << 28

// fx_params.h / fx-params.js
const FX_EN_DRIVE = 1 << 1;
const FX_DRIVE_AMOUNT = 3;
const FX_DRIVE_LEVEL = 4;

let exp;

const imports = () => ({
    wasi_snapshot_preview1: {
        fd_close: () => 0, fd_fdstat_get: () => 0, fd_seek: () => 0,
        fd_write: () => 0, poll_oneoff: () => 0, proc_exit: () => {},
        clock_time_get: () => 0,
    },
    env: { emscripten_notify_memory_growth: () => {} },
});

/** The same voice in every channel we play, so levels are comparable. */
function loadVoice(channel) {
    const syx = readFileSync(SYX_URL);
    const view = new Uint8Array(exp.memory.buffer, exp.get_patch_buffer(), 128);
    view.set(syx.subarray(6, 6 + 128));     // skip the 6-byte sysex header
    if (channel > 0) exp.load_voice_channel_from_buffer(channel);
    else exp.load_voice_from_buffer();
}

function render(blocks = 40) {
    for (let i = 0; i < blocks; i++) exp.render_audio(128);
}

/** Peaks as levels (0..1) and the raw clip counts. */
function readMeters() {
    const ptr = exp.read_channel_meters();
    assert.ok(ptr, 'read_channel_meters returned a pointer');
    const h = new Int32Array(exp.memory.buffer, ptr, 32);
    return {
        peaks: Array.from(h.slice(0, 16), (v) => v / FULL_SCALE),
        clips: Array.from(h.slice(16, 32)),
    };
}

/** Silence, then an empty read: the accumulators start clean. */
function quiet() {
    exp.all_notes_off();
    render(60);
    readMeters();
}

before(async () => {
    const bytes = readFileSync(WASM_URL);
    const { instance } = await WebAssembly.instantiate(bytes, imports());
    exp = instance.exports;
    exp.init_engine(SR);
});

beforeEach(() => {
    exp.set_fx_enabled(0, 0);
    exp.set_fx_enabled(1, 0);
    exp.set_channel_volume(0, 127);
    exp.set_channel_volume(1, 127);
    quiet();
});

describe('read_channel_meters', () => {
    test('is exported', () => {
        assert.equal(typeof exp.read_channel_meters, 'function');
    });

    test('a channel that played reads above zero; the others read zero', () => {
        loadVoice(0);
        exp.send_midi(0x90, 60, 127);
        render();

        const { peaks } = readMeters();
        assert.ok(peaks[0] > 0.01, `channel 0 should register a level, got ${peaks[0]}`);
        for (let ch = 1; ch < 16; ch++) {
            assert.equal(peaks[ch], 0, `channel ${ch} played nothing and must read 0`);
        }
    });

    test('two channels are metered apart', () => {
        loadVoice(0);
        loadVoice(1);
        exp.set_channel_volume(1, 40);
        exp.send_midi(0x90, 60, 127);
        exp.send_midi(0x91, 60, 127);
        render();

        const { peaks } = readMeters();
        assert.ok(peaks[0] > 0.01, 'channel 0 sounds');
        assert.ok(peaks[1] > 0.001, 'channel 1 sounds');
        assert.ok(peaks[1] < peaks[0], 'the quieter channel reads lower');
    });

    test('reading clears, so each read is the peak since the last one', () => {
        loadVoice(0);
        exp.send_midi(0x90, 60, 127);
        render();
        assert.ok(readMeters().peaks[0] > 0.01);

        // No render between the two reads: there is nothing new to report.
        assert.equal(readMeters().peaks[0], 0, 'a second read must not repeat the first');

        render();
        assert.ok(readMeters().peaks[0] > 0, 'and the next render is measured again');
    });

    test('the level follows the channel volume — the meter is post-fader', () => {
        loadVoice(0);
        exp.send_midi(0x90, 60, 127);
        render();
        const loud = readMeters().peaks[0];

        quiet();
        exp.set_channel_volume(0, 30);
        exp.send_midi(0x90, 60, 127);
        render();
        const soft = readMeters().peaks[0];

        assert.ok(soft < loud, `pulling the fader down must lower the meter (${soft} vs ${loud})`);
        assert.ok(soft > 0, 'but not to nothing');
    });

    test('a muted channel reads zero', () => {
        loadVoice(0);
        exp.set_channel_volume(0, 0);
        exp.send_midi(0x90, 60, 127);
        render();
        assert.equal(readMeters().peaks[0], 0);
    });

    test('the level is measured after that channel\'s effects', () => {
        loadVoice(0);
        exp.send_midi(0x90, 60, 127);
        render();
        const dry = readMeters().peaks[0];

        quiet();
        // Drive: a hard pre-gain into the tanh with the output trim open, so
        // the same note comes out of the channel very much louder.
        exp.set_fx_param(0, FX_DRIVE_AMOUNT, 32);
        exp.set_fx_param(0, FX_DRIVE_LEVEL, 1.0);
        exp.set_fx_enabled(0, FX_EN_DRIVE);
        exp.send_midi(0x90, 60, 127);
        render();
        const driven = readMeters().peaks[0];

        assert.ok(driven > dry * 2,
            `the effect must show in the meter (dry ${dry}, driven ${driven})`);
    });

    test('an effect on one channel does not move another channel\'s meter', () => {
        loadVoice(0);
        loadVoice(1);
        exp.send_midi(0x91, 60, 127);
        render();
        const plain = readMeters().peaks[1];

        quiet();
        exp.set_fx_param(0, FX_DRIVE_AMOUNT, 32);
        exp.set_fx_param(0, FX_DRIVE_LEVEL, 1.0);
        exp.set_fx_enabled(0, FX_EN_DRIVE);   // channel 0, not channel 1
        exp.send_midi(0x91, 60, 127);
        render();
        const still = readMeters().peaks[1];

        assert.ok(Math.abs(still - plain) < plain * 0.01,
            `channel 1 should be unchanged (${plain} then ${still})`);
        assert.equal(readMeters().peaks[0], 0, 'and channel 0 stayed silent');
    });

    test('clips are counted when a channel is driven past full scale', () => {
        loadVoice(0);
        exp.send_midi(0x90, 60, 127);
        render();
        assert.equal(readMeters().clips[0], 0, 'one note does not clip');

        quiet();
        // A fistful of notes at once on one channel: their sum runs past the
        // point the output stage clips at.
        for (const note of [48, 52, 55, 60, 64, 67, 72, 76, 79, 84]) {
            exp.send_midi(0x90, note, 127);
        }
        render(60);
        const { peaks, clips } = readMeters();

        assert.ok(peaks[0] >= 1, `the channel reached full scale, got ${peaks[0]}`);
        assert.ok(clips[0] > 0, 'and the clipped samples were counted');
        assert.equal(clips[1], 0, 'a silent channel never clips');
    });
});
