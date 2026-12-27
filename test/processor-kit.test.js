// The worklet's 'kit' message: the real dx7-processor.js against the real
// msfa.wasm (see processor-meters.test.js for how that works in Node).

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { drumNote, kitBytes } from '../html/synth/perc-params.js';

const WASM_URL = new URL('../html/synth/wasm/msfa.wasm', import.meta.url);
const SYX_URL = new URL('../html/DEMO.syx', import.meta.url);

let Processor;
let proc;

before(async () => {
    globalThis.sampleRate = 44100;
    globalThis.currentFrame = 0;
    globalThis.AudioWorkletProcessor = class {
        constructor() { this.port = { sent: [], postMessage(m) { this.sent.push(m); }, onmessage: null }; }
    };
    globalThis.registerProcessor = (name, cls) => { Processor = cls; };
    await import('../html/synth/dx7-processor.js');
});

const send = (data) => proc.port.onmessage({ data });
const hit = (ch, note) => send({ type: 'midi', data: [0x90 | ch, note, 100] });
const kit = (slot) => ({ type: 'kit', slot, data: kitBytes(null).buffer });
const patch = (slot) => ({
    type: 'patch', slot, data: new Uint8Array(readFileSync(SYX_URL).subarray(6, 6 + 128)).buffer,
});

/** Peak of what leaves the worklet over `blocks` blocks. */
function heard(blocks = 20) {
    const out = new Float32Array(128);
    let peak = 0;
    for (let i = 0; i < blocks; i++) {
        proc.process([], [[out]]);
        for (const v of out) peak = Math.max(peak, Math.abs(v));
    }
    return peak;
}

async function ready() {
    for (let i = 0; i < 100 && !proc.port.sent.some(m => m.type === 'ready'); i++) {
        await new Promise((r) => setTimeout(r, 5));
    }
}

beforeEach(() => {
    proc = new Processor({ processorOptions: { wasmBytes: readFileSync(WASM_URL).buffer } });
});

describe("the worklet's kit message", () => {
    test('makes a channel play drums, slot 0 included', async () => {
        await ready();
        for (const slot of [0, 5]) {
            send(kit(slot));
            hit(slot, drumNote('kick'));
            assert.ok(heard() > 0.05, `slot ${slot}: the kick`);
            heard(1000);
            assert.equal(heard(), 0, `slot ${slot}: dies away, though the key is still down`);
            send({ type: 'all-notes-off' });
            heard();
        }
    });

    test('a patch message makes it FM again', async () => {
        await ready();
        send(kit(0));
        send(patch(0));
        hit(0, 60);
        heard(1000);
        assert.ok(heard() > 0.01, 'a held note is held');
    });

    test('sent before the engine is up, it still lands', async () => {
        send(kit(1));
        await ready();
        await new Promise((r) => setTimeout(r, 5));
        hit(1, drumNote('snare'));
        assert.ok(heard() > 0.02);
    });

    test('a short or missing kit is ignored', async () => {
        await ready();
        send(patch(0));
        send({ type: 'kit', slot: 0, data: new ArrayBuffer(10) });
        hit(0, 60);
        heard(1000);
        assert.ok(heard() > 0.01, 'the patch is still there');
    });
});
