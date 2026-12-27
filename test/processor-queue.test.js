// Notes sent ahead: the worklet keeps their time (dx7-processor.js). The real
// processor against the real msfa.wasm, as in processor-kit.test.js, with the
// engine's send_midi and render_audio watched: what it is given, and at which
// sample of the render.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const WASM_URL = new URL('../html/synth/wasm/msfa.wasm', import.meta.url);
const SR = 44100;
const BLOCK = 128;

let Processor;
let proc;
let sent;          // [status, note, sample]
let rendered;

before(async () => {
    globalThis.sampleRate = SR;
    globalThis.currentFrame = 0;
    globalThis.AudioWorkletProcessor = class {
        constructor() { this.port = { sent: [], postMessage(m) { this.sent.push(m); }, onmessage: null }; }
    };
    globalThis.registerProcessor = (name, cls) => { Processor = cls; };
    await import('../html/synth/dx7-processor.js');
});

const run = (blocks) => {
    for (let i = 0; i < blocks; i++) {
        proc.process([], [[new Float32Array(BLOCK)]]);
        globalThis.currentFrame += BLOCK;
    }
};
const send = (data) => proc.port.onmessage({ data });
/** A note message `inSamples` from now, or for now. */
const midi = (status, note, id, inSamples) => send({
    type: 'midi', data: [status, note, 100], id,
    ...(inSamples == null ? {} : { time: (globalThis.currentFrame + inSamples) / SR }),
});

beforeEach(async () => {
    globalThis.currentFrame = 0;
    proc = new Processor({ processorOptions: { wasmBytes: readFileSync(WASM_URL).buffer } });
    for (let i = 0; i < 100 && !proc.port.sent.some(m => m.type === 'ready'); i++) await new Promise((r) => setTimeout(r, 5));
    run(4);
    sent = [];
    rendered = 0;
    const exp = proc.exp;
    proc.exp = {
        ...exp,
        send_midi: (s, n, v) => { sent.push([s & 0xf0, n, rendered]); exp.send_midi(s, n, v); },
        render_audio: (n) => { const p = exp.render_audio(n); rendered += n; return p; },
    };
});

describe('notes sent ahead', () => {
    test('a ratchet comes out even, each off just ahead of the next on', () => {
        midi(0x90, 60, 1);
        const step = 2000;
        for (let i = 1; i <= 4; i++) {
            midi(0x80, 60, i, i * step);
            if (i < 4) midi(0x90, 60, i + 1, i * step);
        }
        run(100);
        assert.deepEqual(sent.map(e => e[0]), [0x90, 0x80, 0x90, 0x80, 0x90, 0x80, 0x90, 0x80]);
        const ons = sent.filter(e => e[0] === 0x90).map(e => e[2]);
        // Counted from the first: a note for now is rendered at once, behind what the ring holds.
        ons.forEach((at, i) => assert.ok(Math.abs(at - ons[0] - i * step) <= 32, `hit ${i} at ${at}`));
        for (const off of sent.filter(e => e[0] === 0x80).slice(0, 3)) assert.ok(ons.includes(off[2]));
    });

    test('order of arrival does not matter', () => {
        midi(0x90, 62, 2, 3000);
        midi(0x90, 60, 1, 1000);
        run(60);
        assert.deepEqual(sent.map(e => e[1]), [60, 62]);
    });

    test('a time already past means now', () => {
        midi(0x90, 60, 1, -5000);
        run(2);
        assert.deepEqual(sent.map(e => e[1]), [60]);
    });

    test('a note for now, or its off, calls off what was to come on its key, and on no other', () => {
        midi(0x90, 60, 1, 2000);
        midi(0x90, 62, 2, 2000);
        midi(0x80, 60, 1);
        run(60);
        assert.deepEqual(sent.map(e => e.slice(0, 2)), [[0x80, 60], [0x90, 62]]);
    });

    test('an off does not reach the note that took the key over', () => {
        midi(0x90, 60, 1, 1000);
        midi(0x90, 60, 2, 2000);
        midi(0x80, 60, 1, 3000);
        run(60);
        assert.deepEqual(sent.map(e => e[0]), [0x90, 0x90]);
    });

    test('all notes off and the emergency stop empty the queue', () => {
        for (const type of ['all-notes-off', 'reinit']) {
            midi(0x90, 60, 1, 2000);
            send({ type });
            run(60);
        }
        assert.deepEqual(sent, []);
    });
});
