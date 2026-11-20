// The worklet protocol handshake.
//
// After the metering deploy, returning users ran the new audio-manager.js
// against a cached old dx7-processor.js: the old processor played fine and
// silently dropped 'meters' and 'scope', so nothing moved and nothing was
// logged. Chrome serves the worklet module from its HTTP cache even through
// a hard reload. Two guards came out of that, and both are checked here:
//   - both files carry ENGINE_PROTOCOL, the processor echoes it in 'ready',
//     and the manager warns on a mismatch;
//   - the version is in the processor and wasm URLs, so bumping it gives
//     them a new cache key.

import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installBrowserEnv } from './harness.js';

function protocolIn(rel) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    const m = src.match(/const ENGINE_PROTOCOL = (\d+);/);
    assert.ok(m, `${rel} declares ENGINE_PROTOCOL`);
    return Number(m[1]);
}

const PROTOCOL = protocolIn('../html/synth/audio-manager.js');

describe('engine protocol', () => {
    test('audio-manager.js and dx7-processor.js agree on ENGINE_PROTOCOL', () => {
        assert.equal(protocolIn('../html/synth/dx7-processor.js'), PROTOCOL);
    });

    describe('init against a processor that answers with another protocol', () => {
        const warnings = [];
        const fetched = [];
        const modules = [];

        before(async () => {
            installBrowserEnv();
            globalThis.fetch = async (url) => {
                fetched.push(String(url));
                return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
            };
            globalThis.AudioContext = class {
                constructor() {
                    this.state = 'running';
                    this.destination = {};
                    this.audioWorklet = { addModule: async (url) => { modules.push(String(url)); } };
                }
            };
            // A pre-protocol processor: 'ready' with no version at all.
            globalThis.AudioWorkletNode = class {
                constructor() {
                    let greeted = false;
                    this.port = {
                        postMessage() {},
                        set onmessage(fn) {
                            if (greeted) return;
                            greeted = true;
                            setTimeout(() => fn({ data: { type: 'ready' } }), 0);
                        },
                    };
                }
                connect() {}
            };
            const origWarn = console.warn;
            console.warn = (...a) => warnings.push(a.join(' '));
            try {
                const audio = await import('../html/synth/audio-manager.js');
                await audio.acquire();
            } finally {
                console.warn = origWarn;
            }
        });

        test('says so, instead of failing silently', () => {
            assert.ok(warnings.some((w) => /stale dx7-processor\.js/.test(w)),
                `expected a stale-processor warning, got: ${JSON.stringify(warnings)}`);
        });

        test('the processor and wasm URLs carry the protocol as a cache key', () => {
            assert.equal(modules.length, 1);
            assert.match(modules[0], new RegExp(`/dx7-processor\\.js\\?v=${PROTOCOL}$`));
            assert.ok(fetched.some((u) => new RegExp(`/msfa\\.wasm\\?v=${PROTOCOL}$`).test(u)),
                `wasm fetched as: ${JSON.stringify(fetched)}`);
        });
    });
});
