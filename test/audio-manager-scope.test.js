// audio-manager's scope subscription (P4): the same contract as onMeters —
// on at the first subscriber, off at the last, frames to everyone, and the
// two feeds kept apart.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let audio;
let sent;
let port;

before(async () => {
    installBrowserEnv();
    sent = [];
    globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
    globalThis.AudioContext = class {
        constructor() {
            this.state = 'running';
            this.destination = {};
            this.audioWorklet = { addModule: async () => {} };
        }
    };
    globalThis.AudioWorkletNode = class {
        constructor() {
            this.port = {
                _handler: null, _greeted: false,
                postMessage: (m) => sent.push(m),
                set onmessage(fn) {
                    this._handler = fn;
                    if (!this._greeted) { this._greeted = true; setTimeout(() => fn({ data: { type: 'ready' } }), 0); }
                },
                get onmessage() { return this._handler; },
            };
            port = this.port;
        }
        connect() {}
    };
    audio = await import('../html/synth/audio-manager.js');
    await audio.acquire();
});

const scopeMsgs = () => sent.filter((m) => m.type === 'scope');
const frame = () => ({ type: 'scope', channels: 8, length: 4, sampleRate: 44100, samples: new Float32Array(32) });

beforeEach(() => { sent.length = 0; });

describe('onScope', () => {
    test('the first subscriber switches the scope on, the last one off', () => {
        const stop = audio.onScope(() => {});
        assert.deepEqual(scopeMsgs(), [{ type: 'scope', on: true }]);
        sent.length = 0;
        stop();
        assert.deepEqual(scopeMsgs(), [{ type: 'scope', on: false }]);
    });

    test('a second subscriber neither asks again nor ends it alone', () => {
        const a = audio.onScope(() => {});
        sent.length = 0;
        const b = audio.onScope(() => {});
        a();
        assert.equal(scopeMsgs().length, 0);
        b();
        assert.deepEqual(scopeMsgs(), [{ type: 'scope', on: false }]);
    });

    test('scope frames reach scope subscribers and not meter ones', () => {
        const scoped = [];
        const metered = [];
        const stopS = audio.onScope((f) => scoped.push(f));
        const stopM = audio.onMeters((f) => metered.push(f));
        port.onmessage({ data: frame() });
        assert.equal(scoped.length, 1);
        assert.equal(metered.length, 0);
        stopS();
        stopM();
    });

    test('unsubscribing twice is harmless', () => {
        const stop = audio.onScope(() => {});
        stop();
        sent.length = 0;
        stop();
        assert.equal(scopeMsgs().length, 0);
    });
});
