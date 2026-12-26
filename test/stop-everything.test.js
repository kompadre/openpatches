// Stopping means everything: the emergency stop and a hidden page end what the
// engine plays, but also WAV files and other sounds that never pass through it.

import { test, describe, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let am;
let ctx;
let stopped = 0;
const posted = [];
let visibility = null;

function show(state) {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    visibility();
}

before(async () => {
    installBrowserEnv();
    globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
    globalThis.AudioContext = class {
        constructor() {
            ctx = this;
            this.state = 'running';
            this.destination = {};
            this.audioWorklet = { addModule: async () => {} };
        }
        async suspend() { this.state = 'suspended'; }
        async resume() { this.state = 'running'; }
    };
    globalThis.AudioWorkletNode = class {
        constructor() {
            this.port = {
                postMessage: (m) => posted.push(m),
                set onmessage(fn) { if (fn) setTimeout(() => fn({ data: { type: 'ready', protocol: 3 } }), 0); },
            };
        }
        connect() {}
    };
    am = await import('../html/synth/audio-manager.js');
    await am.acquire();
    const listen = document.addEventListener;
    document.addEventListener = (type, fn) => { if (type === 'visibilitychange') visibility = fn; };
    am.stopWhenHidden(() => { stopped++; });
    document.addEventListener = listen;
    mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
});

/** The parts of an <audio> element that playFile() uses. */
function fakeAudio() {
    const audio = new EventTarget();
    audio.playing = false;
    audio.play = async () => { audio.playing = true; };
    audio.pause = () => { if (audio.playing) { audio.playing = false; audio.dispatchEvent(new Event('pause')); } };
    return audio;
}

describe('a hidden page', () => {
    beforeEach(() => {
        show('visible');
        ctx.state = 'running';
        posted.length = 0;
        stopped = 0;
    });

    test('stops everything after five seconds, a song included, and is back with the page', () => {
        am.playNoteOnChannel(0, 60);
        const wav = fakeAudio();
        am.playFile(wav);
        show('hidden');
        mock.timers.tick(4900);
        assert.deepEqual([ctx.state, stopped, wav.playing], ['running', 0, true]);
        mock.timers.tick(200);
        assert.deepEqual([ctx.state, stopped, wav.playing], ['running', 1, false]);
        assert.ok(posted.some((m) => m.type === 'all-notes-off'));
        mock.timers.tick(1000);   // the engine needs to run to fall silent
        assert.equal(ctx.state, 'suspended');
        show('visible');
        assert.equal(ctx.state, 'running');
    });

    test('stops nothing if it is back in time', () => {
        show('hidden');
        mock.timers.tick(3000);
        show('visible');
        mock.timers.tick(30000);
        assert.deepEqual([ctx.state, stopped], ['running', 0]);
    });

    test('stops what starts while it is hidden', () => {
        show('hidden');
        mock.timers.tick(20000);
        assert.equal(stopped, 1);
        const wav = fakeAudio();
        am.playFile(wav);
        mock.timers.tick(5000);
        assert.equal(wav.playing, false);
    });

    test('leaves a context suspended that something else suspended', () => {
        ctx.state = 'suspended';
        show('hidden');
        mock.timers.tick(20000);
        show('visible');
        assert.equal(ctx.state, 'suspended');
    });
});

describe('the emergency stop', () => {
    test('ends sounds that do not come from the engine', () => {
        const wav = fakeAudio();
        let ended = 0;
        let fork = 0;
        wav.addEventListener('ended', () => { ended++; });
        am.playFile(wav);
        am.trackSound(() => { fork++; });
        am.emergencyStop();
        am.emergencyStop();
        assert.deepEqual([wav.playing, ended, fork], [false, 1, 1]);
    });

    test('forgets a sound that ended by itself', () => {
        const wav = fakeAudio();
        let pauses = 0;
        am.playFile(wav);
        wav.dispatchEvent(new Event('ended'));
        wav.pause = () => { pauses++; };
        am.emergencyStop();
        assert.equal(pauses, 0);
    });
});
