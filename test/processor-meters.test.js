// The worklet side of the Mixer's meters (P1 of the metering task).
//
// dx7-processor.js is an AudioWorkletProcessor, so it is normally only
// reachable inside an audio thread. It needs three globals and nothing else
// — AudioWorkletProcessor, registerProcessor and sampleRate — so the real
// class can be driven here against the real msfa.wasm, one 128-sample block
// at a time, which is the only way to test the metering maths end to end.
//
// What is pinned:
//   * nothing is read or posted until the UI asks for meters;
//   * a frame carries 16 channel levels, 16 clip counts, and the master
//     taken from what actually leaves the worklet;
//   * switching metering on discards the peak that piled up while nobody
//     was watching, instead of reporting it as if it were now;
//   * the master counts clipped samples.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const WASM_URL = new URL('../html/synth/wasm/msfa.wasm', import.meta.url);
const SYX_URL = new URL('../html/DEMO.syx', import.meta.url);
const SR = 44100;
const BLOCK = 128;
// The processor posts every sampleRate/30 samples; 12 blocks clears it.
const BLOCKS_PER_FRAME = Math.ceil(Math.round(SR / 30) / BLOCK);

let Processor;

/** The port the processor talks to: everything it posts, in order. */
class FakePort {
    constructor() { this.sent = []; this.onmessage = null; }
    postMessage(msg) { this.sent.push(msg); }
    deliver(data) { if (this.onmessage) this.onmessage({ data }); }
    taken(type) { return this.sent.filter((m) => m.type === type); }
}

before(async () => {
    globalThis.sampleRate = SR;
    globalThis.currentFrame = 0;
    globalThis.AudioWorkletProcessor = class {
        constructor() { this.port = new FakePort(); }
    };
    globalThis.registerProcessor = (name, cls) => { Processor = cls; };
    await import('../html/synth/dx7-processor.js');
    assert.ok(Processor, 'the module registered its processor');
});

let proc;
let out;

/** A processor with the engine loaded and a voice in channel 0. */
async function boot() {
    const wasmBytes = readFileSync(WASM_URL).buffer;
    const p = new Processor({ processorOptions: { wasmBytes } });
    // _init is async; it posts 'ready' when the engine is up.
    for (let i = 0; i < 100 && !p.port.taken('ready').length; i++) {
        await new Promise((r) => setTimeout(r, 5));
    }
    assert.ok(p.port.taken('ready').length, 'the engine came up');

    const syx = readFileSync(SYX_URL);
    const voice = new Uint8Array(syx.subarray(6, 6 + 128)).buffer;
    p.port.deliver({ type: 'patch', data: voice, slot: 0 });
    p.port.sent.length = 0;
    return p;
}

/** Run n blocks of audio through the processor. */
function run(n) {
    for (let i = 0; i < n; i++) proc.process([], [[out]]);
}

function noteOn(note = 60, vel = 127, channel = 0) {
    proc.port.deliver({ type: 'midi', data: [0x90 | channel, note, vel] });
}

function meterFrames() { return proc.port.taken('meters'); }

beforeEach(async () => {
    proc = await boot();
    out = new Float32Array(BLOCK);
});

describe('the worklet\'s meters', () => {
    test('posts nothing until the UI asks for them', () => {
        noteOn();
        run(BLOCKS_PER_FRAME * 3);
        assert.equal(meterFrames().length, 0, 'silence on the port while nobody is looking');
    });

    test('a frame carries sixteen channels, the master, and the clip counts', () => {
        proc.port.deliver({ type: 'meters', on: true });
        noteOn();
        run(BLOCKS_PER_FRAME + 1);

        const frames = meterFrames();
        assert.ok(frames.length >= 1, 'a frame was posted');
        const f = frames[0];
        assert.equal(f.peaks.length, 16);
        assert.equal(f.clips.length, 16);
        assert.equal(typeof f.master, 'number');
        assert.equal(typeof f.masterClips, 'number');
        assert.ok(f.peaks[0] > 0.01, `the played channel has a level, got ${f.peaks[0]}`);
        assert.equal(f.peaks[3], 0, 'a channel nothing played on reads zero');
        assert.ok(f.master > 0.001, `the master hears it too, got ${f.master}`);
    });

    test('about thirty frames a second', () => {
        proc.port.deliver({ type: 'meters', on: true });
        noteOn();
        run(BLOCKS_PER_FRAME * 4);
        const n = meterFrames().length;
        assert.ok(n >= 3 && n <= 5, `four frames' worth of audio gave ${n}`);
    });

    test('switching metering off stops the frames', () => {
        proc.port.deliver({ type: 'meters', on: true });
        noteOn();
        run(BLOCKS_PER_FRAME + 1);
        assert.ok(meterFrames().length >= 1);

        proc.port.deliver({ type: 'meters', on: false });
        proc.port.sent.length = 0;
        run(BLOCKS_PER_FRAME * 3);
        assert.equal(meterFrames().length, 0);
    });

    test('switching on discards the peak from while nobody was watching', () => {
        // Loud, unwatched. The engine accumulates whether or not anyone reads.
        noteOn();
        run(BLOCKS_PER_FRAME * 2);
        proc.port.deliver({ type: 'all-notes-off' });
        run(BLOCKS_PER_FRAME * 3);      // let the tail and the ring drain

        proc.port.deliver({ type: 'meters', on: true });
        run(BLOCKS_PER_FRAME + 1);

        const f = meterFrames()[0];
        assert.ok(f.peaks[0] < 0.01,
            `the first frame must show the silence that is there now, got ${f.peaks[0]}`);
    });

    test('the master counts clipped samples', () => {
        proc.port.deliver({ type: 'meters', on: true });
        // Drive with the output trim wide open: a chord through it runs the
        // mix past what int16 holds, which is where the engine hard-clips.
        // (Ten plain notes only reach about nine tenths of full scale — the
        // global filter takes the edge off — so this is the deterministic
        // way to put samples on the rails.)
        proc.port.deliver({ type: 'fx-param', channel: 0, param: 3, value: 64 });  // drive amount
        proc.port.deliver({ type: 'fx-param', channel: 0, param: 4, value: 1.0 }); // drive level
        proc.port.deliver({ type: 'fx-enabled', channel: 0, mask: 1 << 1 });
        for (const note of [48, 55, 60, 64, 67]) noteOn(note);
        run(BLOCKS_PER_FRAME * 3);

        const frames = meterFrames();
        const clipped = frames.reduce((n, f) => n + f.masterClips, 0);
        const loudest = Math.max(...frames.map((f) => f.master));
        assert.ok(loudest >= 0.9999, `the mix reached the rails, got ${loudest}`);
        assert.ok(clipped > 0, 'and the samples that hit them were counted');
    });
});
