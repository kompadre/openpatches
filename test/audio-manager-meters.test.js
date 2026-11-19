// audio-manager's meter subscription (P1 of the metering task).
//
// The worklet only reads and posts meter frames while something is
// subscribed, so the on/off messages must follow the subscribers exactly:
// on at the first, off at the last, and nothing in between. A panel can then
// simply subscribe while it is on screen and drop it when it goes.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let audio;
let sent;   // every message posted to the worklet
let port;   // the worklet's port, so a frame can be delivered from the test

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

    // Unlike the other audio-manager tests, this one has to keep the handler:
    // audio-manager installs its permanent one once the engine is up, and the
    // test delivers meter frames through it.
    globalThis.AudioWorkletNode = class {
        constructor() {
            this.port = {
                _handler: null,
                _greeted: false,
                postMessage: (m) => sent.push(m),
                set onmessage(fn) {
                    this._handler = fn;
                    if (!this._greeted) {       // the engine's ready handshake
                        this._greeted = true;
                        setTimeout(() => fn({ data: { type: 'ready' } }), 0);
                    }
                },
                get onmessage() { return this._handler; },
            };
            port = this.port;
        }
        connect() {}
    };

    audio = await import('../html/synth/audio-manager.js');
    await audio.acquire();
    assert.ok(audio.isReady(), 'audio engine should report ready');
});

const meterMsgs = () => sent.filter((m) => m.type === 'meters');

/** One frame as the worklet would post it. */
function frame(master = 0.5) {
    return {
        type: 'meters',
        peaks: new Array(16).fill(0).map((_, i) => (i === 0 ? 0.25 : 0)),
        clips: new Array(16).fill(0),
        master,
        masterClips: 0,
    };
}

beforeEach(() => { sent.length = 0; });

describe('onMeters', () => {
    test('the first subscriber switches metering on, and the last one off', () => {
        const stop = audio.onMeters(() => {});
        assert.deepEqual(meterMsgs(), [{ type: 'meters', on: true }]);

        sent.length = 0;
        stop();
        assert.deepEqual(meterMsgs(), [{ type: 'meters', on: false }]);
    });

    test('a second subscriber does not ask again, and does not end it alone', () => {
        const stopA = audio.onMeters(() => {});
        sent.length = 0;

        const stopB = audio.onMeters(() => {});
        assert.equal(meterMsgs().length, 0, 'already metering; nothing to say');

        stopA();
        assert.equal(meterMsgs().length, 0, 'B is still watching');

        stopB();
        assert.deepEqual(meterMsgs(), [{ type: 'meters', on: false }], 'the last one out turns it off');
    });

    test('frames reach every subscriber', () => {
        const seenA = [];
        const seenB = [];
        const stopA = audio.onMeters((f) => seenA.push(f));
        const stopB = audio.onMeters((f) => seenB.push(f));

        port.onmessage({ data: frame(0.7) });

        assert.equal(seenA.length, 1);
        assert.equal(seenB.length, 1);
        assert.equal(seenA[0].master, 0.7);
        assert.equal(seenA[0].peaks[0], 0.25);
        stopA();
        stopB();
    });

    test('a dropped subscriber stops hearing them', () => {
        const seen = [];
        const stop = audio.onMeters((f) => seen.push(f));
        port.onmessage({ data: frame() });
        assert.equal(seen.length, 1);

        stop();
        const keep = audio.onMeters(() => {});   // keep the port alive
        port.onmessage({ data: frame() });
        assert.equal(seen.length, 1, 'no more frames after unsubscribing');
        keep();
    });

    test('unsubscribing twice is harmless', () => {
        const stop = audio.onMeters(() => {});
        stop();
        sent.length = 0;
        stop();
        assert.equal(meterMsgs().length, 0, 'the second call says nothing');
    });

    test('other worklet messages are not mistaken for frames', () => {
        const seen = [];
        const stop = audio.onMeters((f) => seen.push(f));
        port.onmessage({ data: { type: 'ready' } });
        port.onmessage({ data: null });
        assert.equal(seen.length, 0);
        stop();
    });
});
