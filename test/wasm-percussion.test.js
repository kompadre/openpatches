// The drums, in the real msfa.wasm under Node.
//
// The engine repo holds the sound itself to a golden. Here: which channel
// plays drums and when, what a hit answers to, and that a kit goes through
// the mixer the way a patch does.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { DEFAULT_KIT, PercDrum, drumNote, drumOfNote, kitBytes } from '../html/synth/perc-params.js';
import { FxEnable, FxParam, FxGlobalParam } from '../html/synth/fx-params.js';

const WASM_URL = new URL('../html/synth/wasm/msfa.wasm', import.meta.url);
const SYX_URL = new URL('../html/DEMO.syx', import.meta.url);
const SR = 44100;

let bytes;
let exp;

before(() => { bytes = readFileSync(WASM_URL); });

beforeEach(async () => {
    const stub = Object.fromEntries(['fd_close', 'fd_fdstat_get', 'fd_seek', 'fd_write', 'poll_oneoff', 'proc_exit']
        .map(k => [k, () => 0]));
    const { instance } = await WebAssembly.instantiate(bytes, { wasi_snapshot_preview1: stub });
    exp = instance.exports;
    exp.init_engine(SR);
});

const buffer = () => new Uint8Array(exp.memory.buffer, exp.get_patch_buffer(), 128);

function loadKit(ch, kit = DEFAULT_KIT) {
    buffer().set(kitBytes(kit));
    exp.load_kit_channel_from_buffer(ch);
}

function loadVoice(ch) {
    buffer().set(readFileSync(SYX_URL).subarray(6, 6 + 128));
    exp.load_voice_channel_from_buffer(ch);
}

const on = (ch, note, vel = 100) => exp.send_midi(0x90 | ch, note, vel);
const off = (ch, note) => exp.send_midi(0x80 | ch, note, 0);

function render(ms) {
    const n = Math.round(ms * SR / 1000 / 64) * 64;
    const ptr = exp.render_audio(n);
    return new Int16Array(exp.memory.buffer).slice(ptr >> 1, (ptr >> 1) + n);
}

/** Peak of channel `ch` over the next `ms`, 1 = full scale. */
function channelPeak(ch, ms) {
    exp.read_channel_meters();
    render(ms);
    return new Int32Array(exp.memory.buffer, exp.read_channel_meters(), 32)[ch] / 268435456;
}

const peak = (buf) => buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('a channel with a kit', () => {
    test('every key strikes the drum the app says it does', () => {
        // One drum audible at a time: a key sounds only in its own drum's kit.
        for (const drum of Object.keys(PercDrum)) {
            const kit = structuredClone(DEFAULT_KIT);
            for (const d of Object.keys(kit)) if (d !== drum) kit[d].level = 0;
            exp.reset_engine();
            loadKit(0, kit);
            for (let note = 0; note < 128; note++) {
                on(0, note);
                const heard = peak(render(10)) > 0;
                assert.equal(heard, drumOfNote(note) === drum, `${drum}, note ${note}`);
                exp.all_notes_off();
                render(6);
            }
        }
    });

    test('is that channel only, and ends when a patch is loaded into it', () => {
        loadKit(2);
        loadVoice(3);
        on(3, 60);
        assert.ok(channelPeak(3, 50) > 0, 'the FM channel still plays FM');
        // Held for a second: a hat has long died away, an FM note has not.
        const afterASecond = () => { on(2, 65); render(1000); return channelPeak(2, 50); };
        assert.equal(afterASecond(), 0, 'a closed hat');
        loadVoice(2);
        assert.ok(afterASecond() > 0, 'F4 is held again once a patch is back');
    });

    test('a held FM note is still released after a kit replaces its patch', () => {
        loadVoice(0);
        on(0, 60);
        render(50);
        loadKit(0);
        off(0, 60);
        // It plays its own release, and the engine ends any note after 6 s.
        for (let s = 0; s < 6; s += 2) render(2000);
        assert.equal(peak(render(50)), 0);
    });

    test('reset_engine forgets the kit, like a patch', () => {
        loadKit(0);
        exp.reset_engine();
        on(0, drumNote('kick'));
        assert.equal(peak(render(50)), 0);
    });
});

describe('a hit', () => {
    test('rings on past its note-off', () => {
        loadKit(0);
        on(0, drumNote('kick'));
        const held = render(200);
        exp.reset_engine();
        loadKit(0);
        on(0, drumNote('kick'));
        off(0, drumNote('kick'));
        assert.deepEqual(render(200), held);
    });

    test('is louder the harder it is struck', () => {
        loadKit(0);
        const at = (vel) => { on(0, drumNote('snare'), vel); const p = channelPeak(0, 400); return p; };
        const [soft, mid, hard] = [at(30), at(80), at(127)];
        assert.ok(soft > 0 && soft < mid && mid < hard, `${soft} ${mid} ${hard}`);
    });

    test('ends by itself, and at once on all-notes-off', () => {
        loadKit(0);
        on(0, drumNote('openHat'));
        assert.ok(peak(render(200)) > 0);
        assert.equal(peak(render(1500).slice(-4410)), 0, 'rang out');
        on(0, drumNote('openHat'));
        render(20);
        exp.all_notes_off();
        render(10);
        assert.equal(peak(render(20)), 0);
    });

    test('a closed hat cuts the open one, a snare does not', () => {
        loadKit(0);
        const tail = (then) => {
            on(0, drumNote('openHat'));
            render(50);
            on(0, then);
            render(150);                  // both of those are over by now
            const p = channelPeak(0, 20);
            exp.all_notes_off();
            render(50);
            return p;
        };
        const cut = tail(drumNote('closedHat'));
        const kept = tail(drumNote('kick'));
        assert.ok(kept > cut * 5, `cut ${cut}, kept ${kept}`);
    });

    test('a roll faster than the drums decay stays finite and then stops', () => {
        for (let ch = 0; ch < 8; ch++) loadKit(ch);
        for (let i = 0; i < 40; i++) {
            for (let ch = 0; ch < 8; ch++) for (const n of Object.keys(PercDrum).map(drumNote)) on(ch, n, 40);
            render(5);
        }
        render(1500);
        assert.equal(peak(render(100)), 0);
    });
});

describe('a kit in the mixer', () => {
    test('follows the channel volume, down to silence', () => {
        loadKit(0);
        const at = (vol) => { exp.set_channel_volume(0, vol); on(0, drumNote('kick')); return channelPeak(0, 600); };
        const [full, half, none] = [at(127), at(64), at(0)];
        assert.ok(Math.abs(half / full - 0.5) < 0.05, `${half} of ${full}`);
        assert.equal(none, 0);
    });

    test('goes through the effects: fully wet, the hit arrives late', () => {
        loadKit(0);
        exp.set_global_fx_param(FxGlobalParam.FX_G_DELAY_TIME, 50);
        exp.set_global_fx_param(FxGlobalParam.FX_G_DELAY_FEEDBACK, 0);
        exp.set_fx_param(0, FxParam.FX_DELAY_MIX, 1);
        exp.set_fx_enabled(0, FxEnable.FX_EN_DELAY);
        on(0, drumNote('kick'));
        assert.equal(peak(render(45)), 0);
        assert.ok(peak(render(60)) > 0);
    });

    test('can be the ducker\'s source', () => {
        const fm = (duck) => {
            exp.reset_engine();
            loadVoice(0);
            loadKit(1);
            exp.set_global_fx_param(FxGlobalParam.FX_G_DUCK_SOURCE, duck ? 1 : 2);
            on(0, 60);
            on(1, drumNote('kick'), 127);
            render(30);
            return channelPeak(0, 30);
        };
        assert.ok(fm(true) < fm(false) * 0.7);
    });

    test('plays on a guest channel, past the effects', () => {
        loadKit(8);
        on(8, drumNote('kick'));
        assert.ok(channelPeak(8, 50) > 0);
    });
});
