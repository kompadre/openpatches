// The worklet side of the Scope (P4): per-channel waveform frames.
//
// Same arrangement as processor-meters.test.js: the real processor class and
// the real msfa.wasm, driven a 128-sample block at a time. Pinned here:
//   * nothing is captured or posted until the Scope asks;
//   * a frame is one Float32Array — eight channels of `length` samples laid
//     end to end — with the played channel carrying a wave, the rest flat;
//   * the capture is read after each render of the fill loop, so a window
//     is continuous audio rather than one block repeated;
//   * off stops the frames; on again does not replay what was left over.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const WASM_URL = new URL('../html/synth/wasm/msfa.wasm', import.meta.url);
const SYX_URL = new URL('../html/DEMO.syx', import.meta.url);
const SR = 44100;
const BLOCK = 128;
const BLOCKS_PER_FRAME = Math.ceil(Math.round(SR / 30) / BLOCK);

let Processor;

class FakePort {
    constructor() { this.sent = []; this.onmessage = null; }
    postMessage(msg) { this.sent.push(msg); }
    deliver(data) { if (this.onmessage) this.onmessage({ data }); }
    taken(type) { return this.sent.filter((m) => m.type === type); }
}

before(async () => {
    globalThis.sampleRate = SR;
    globalThis.currentFrame = 0;
    globalThis.AudioWorkletProcessor = class { constructor() { this.port = new FakePort(); } };
    globalThis.registerProcessor = (name, cls) => { Processor = cls; };
    await import('../html/synth/dx7-processor.js');
    assert.ok(Processor);
});

let proc;
let out;

async function boot() {
    const p = new Processor({ processorOptions: { wasmBytes: readFileSync(WASM_URL).buffer } });
    for (let i = 0; i < 100 && !p.port.taken('ready').length; i++) {
        await new Promise((r) => setTimeout(r, 5));
    }
    assert.ok(p.port.taken('ready').length, 'the engine came up');
    const syx = readFileSync(SYX_URL);
    p.port.deliver({ type: 'patch', data: new Uint8Array(syx.subarray(6, 6 + 128)).buffer, slot: 0 });
    p.port.sent.length = 0;
    return p;
}

const run = (n) => { for (let i = 0; i < n; i++) proc.process([], [[out]]); };
const noteOn = (note = 60) => proc.port.deliver({ type: 'midi', data: [0x90, note, 127] });
const frames = () => proc.port.taken('scope');
const channel = (f, ch) => f.samples.subarray(ch * f.length, (ch + 1) * f.length);
const peakOf = (arr) => arr.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

beforeEach(async () => {
    proc = await boot();
    out = new Float32Array(BLOCK);
});

describe('the worklet\'s scope', () => {
    test('posts nothing until asked', () => {
        noteOn();
        run(BLOCKS_PER_FRAME * 3);
        assert.equal(frames().length, 0);
    });

    test('a frame is eight channels end to end, the played one alive', () => {
        proc.port.deliver({ type: 'scope', on: true });
        noteOn();
        run(BLOCKS_PER_FRAME * 2);

        const f = frames().at(-1);
        assert.ok(f, 'a frame was posted');
        assert.equal(f.channels, 8);
        assert.equal(f.samples.length, 8 * f.length);
        assert.ok(f.length >= 512, `long enough to see a low note, got ${f.length}`);
        assert.equal(f.sampleRate, SR);
        assert.ok(peakOf(channel(f, 0)) > 0.01, 'channel 0 carries the note');
        for (let ch = 1; ch < 8; ch++) assert.equal(peakOf(channel(f, ch)), 0, `channel ${ch} is flat`);
    });

    test('a window is continuous audio, not one block repeated', () => {
        proc.port.deliver({ type: 'scope', on: true });
        noteOn();
        run(BLOCKS_PER_FRAME * 2);
        const w = channel(frames().at(-1), 0);
        let same = 0;
        const n = w.length - BLOCK;
        for (let i = 0; i < n; i++) if (Math.abs(w[i] - w[i + BLOCK]) < 1e-6) same++;
        assert.ok(same < n / 2, `${same} of ${n} samples equal the one a block earlier`);
        assert.ok(peakOf(w.subarray(0, w.length / 2)) > 0.01, 'the whole window has sound in it');
    });

    test('about thirty frames a second, each a fresh buffer', () => {
        proc.port.deliver({ type: 'scope', on: true });
        run(BLOCKS_PER_FRAME * 4);
        const fs = frames();
        assert.ok(fs.length >= 3 && fs.length <= 5, `got ${fs.length}`);
        assert.notEqual(fs[0].samples.buffer, fs[1].samples.buffer, 'transferred, never reused');
    });

    test('off stops the frames; on again starts from silence', () => {
        proc.port.deliver({ type: 'scope', on: true });
        noteOn();
        run(BLOCKS_PER_FRAME * 2);
        assert.ok(frames().length >= 1);

        proc.port.deliver({ type: 'scope', on: false });
        proc.port.sent.length = 0;
        run(BLOCKS_PER_FRAME * 3);
        assert.equal(frames().length, 0, 'nothing while off');

        proc.port.deliver({ type: 'all-notes-off' });
        run(BLOCKS_PER_FRAME * 4);               // the tail and the ring drain, unwatched
        proc.port.deliver({ type: 'scope', on: true });
        run(BLOCKS_PER_FRAME + 1);
        const f = frames()[0];
        assert.ok(peakOf(channel(f, 0)) < 0.01, 'the first frame shows the silence that is there now');
    });

    test('the meters and the scope run side by side', () => {
        proc.port.deliver({ type: 'meters', on: true });
        proc.port.deliver({ type: 'scope', on: true });
        noteOn();
        run(BLOCKS_PER_FRAME * 2);
        assert.ok(proc.port.taken('meters').length >= 1);
        assert.ok(frames().length >= 1);
    });
});
