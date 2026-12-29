// The offline piece: the notes it finds must be the ones the transport plays,
// and the samples must be the piece once, from its first note to its last echo.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installBrowserEnv, installMidiStub } from './harness.js';

let M, R, createTransport, makeProjectSession, soundOf, exportRemarks;
let engine;
const RATE = 44100;

before(async () => {
    installBrowserEnv();
    installMidiStub();
    M = await import('../html/components/project-model.js');
    R = await import('../html/synth/piece-render.js');
    ({ createTransport } = await import('../html/synth/transport.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
    ({ soundOf } = await import('../html/synth/audio-manager.js'));
    ({ exportRemarks } = await import('../html/components/piece-export.js'));
    const wasm = await WebAssembly.compile(readFileSync(new URL('../html/synth/wasm/msfa.wasm', import.meta.url)));
    const nothing = () => 0;
    engine = async () => (await WebAssembly.instantiate(wasm, {
        wasi_snapshot_preview1: {
            fd_close: nothing, fd_fdstat_get: nothing, fd_seek: nothing, fd_write: nothing,
            poll_oneoff: nothing, proc_exit: () => {}, clock_time_get: nothing,
        },
        env: { emscripten_notify_memory_growth: () => {} },
    })).exports;
});
beforeEach(() => localStorage.clear());

/** One carrier at full level; `release` is its R4, 99 = at once. */
function voice(release = 99) {
    const v = new Uint8Array(128);
    for (let op = 0; op < 6; op++) v.set([99, 99, 99, 99, 0, 0, 0, 0], op * 17);
    v.set([99, 99, 99, release, 99, 99, 99, 0, 0, 0, 0, 0, 56, 0, 90, 2, 0], 85);
    v.set([99, 99, 99, 99, 50, 50, 50, 50, 31, 0, 35, 0, 0, 0, 0, 24], 102);
    return Buffer.from(v).toString('base64');
}

/**
 * Two sections, the second one twice: A is two bars at 120 BPM, B one bar
 * that slows from 120 to 60. Two tracks, the second only in A and one bar long.
 */
function build(change = () => {}) {
    const session = makeProjectSession({ bpm: 120 });
    const a = session.createPattern({ name: 'A', measures: 2, notes: [{ midi: 60, start: 0, dur: 4 }, { midi: 62, start: 16, dur: 16 }] }, 'test');
    const b = session.createPattern({ name: 'B', measures: 1, notes: [{ midi: 72, start: 0, dur: 2 }, { midi: 72, start: 2, dur: 2 }, { midi: 74, start: 12, dur: 4 }] }, 'test');
    const c = session.createPattern({ name: 'C', measures: 1, notes: [{ midi: 40, start: 4, dur: 2, vel: 70 }] }, 'test');
    session.update((p, s) => {
        const t1 = M.createTrack({ name: 'Lead', slot: 0, voiceData: voice() });
        const t2 = M.createTrack({ name: 'Bass', slot: 1, voiceData: voice() });
        p.tracks.push(t1, t2);
        M.addClip(p, s, { trackId: t1.id, patternId: a.id, startCol: 0 });
        M.addClip(p, s, { trackId: t2.id, patternId: c.id, startCol: 0 });
        const s2 = M.addSection(p, { name: 'B', bpm: 120, bpmEnd: 60 });
        M.addClip(p, s2, { trackId: t1.id, patternId: b.id, startCol: 0 });
        p.arrangement[1].repeats = 2;
        change(p, s, s2, t1, t2);
    }, 'test');
    return session;
}
const ons = (notes) => notes.filter(n => n.type === 'on');

/** What the transport plays in one run through the piece: slot, pitch, velocity, in order. */
function played(session, ticks) {
    const handlers = [];
    const out = [];
    const transport = createTransport({
        session,
        tickWorker: { postMessage() {}, addEventListener(type, fn) { if (type === 'message') handlers.push(fn); } },
        startWorker: () => {}, stopWorker: () => {}, tempoWorker: () => {},
        playNote: (midi, dur, data, slot, opts) => { out.push([slot, midi, opts.velocity || 100]); },
        getSlotData: () => null, getPattern: (id) => session.getPattern(id), getEditTarget: () => null,
    });
    transport.play({ mode: 'piece' });
    for (let col = 0; col < ticks; col++) for (const fn of handlers) fn({ data: { type: 'tick', col } });
    transport.stop();
    return out;
}

describe('the notes of a piece', () => {
    test('are the ones the transport plays, once through', () => {
        for (const change of [
            () => {},
            (p, s, s2, t1, t2) => { t2.divider = 2; },
            (p, s, s2, t1, t2) => { t2.mute = true; },
            (p, s, s2, t1) => { s2.fx = { [t1.id]: [{ row: 7, cmd: 'D', arg: 0 }] }; },
        ]) {
            const session = build(change);
            const { notes } = R.pieceNotes(session.get());
            const live = played(session, 200).slice(0, ons(notes).length);
            assert.deepEqual(ons(notes).map(n => [n.slot, n.midi, n.vel]), live);
        }
    });

    test('a key struck again between the rows where it ended sounds, wherever that is', () => {
        for (let start = 1; start < 63; start++) {
            const session = makeProjectSession({ bpm: 120, tracks: [{ id: 't', slot: 0, name: 'A', voiceData: voice() }] });
            const p = session.createPattern({ name: 'P', measures: 4, notes: [{ midi: 60, start: start - 1, dur: 2, cut: 2 }, { midi: 60, start, tick: 4, dur: 1 }] }, 'test');
            session.update((proj, s) => { M.addClip(proj, s, { trackId: 't', patternId: p.id, startCol: 0 }); }, 'test');
            const { notes } = R.pieceNotes(session.get());
            assert.deepEqual(notes.map(n => n.type), ['on', 'off', 'on', 'off'], 'row ' + start);
            assert.ok(notes[3].ms - notes[2].ms > 40, 'row ' + start);
        }
    });

    test('fall where the tempo puts them, ramps and repeats included', () => {
        const { notes, endMs, cut } = R.pieceNotes(build().get());
        assert.equal(cut, false);
        // A: 32 columns of 125 ms. B: column c at 120 - 60·c/15 BPM, twice.
        const col = (c) => 15000 / (120 - 60 * c / 15);
        let pass = 0;
        for (let c = 0; c < 16; c++) pass += col(c);
        const until12 = Array.from({ length: 12 }, (_, c) => col(c)).reduce((x, y) => x + y);
        const at = (midi) => ons(notes).filter(n => n.midi === midi).map(n => Math.round(n.ms));
        assert.deepEqual(at(60), [0]);
        assert.deepEqual(at(62), [2000]);
        assert.deepEqual(at(40), [500, 2500], 'the short track loops against the long one');
        assert.deepEqual(at(74), [4000 + until12, 4000 + pass + until12].map(Math.round));
        assert.equal(Math.round(endMs), Math.round(4000 + 2 * pass));
    });

    test('every note is let go, and a repeated pitch before it starts again', () => {
        const { notes, endMs } = R.pieceNotes(build().get());
        const on = new Set();
        for (const n of notes) {
            const key = n.slot + ':' + n.midi;
            assert.equal(on.has(key), n.type === 'off', key + ' at ' + n.ms);
            if (n.type === 'on') on.add(key); else on.delete(key);
            assert.ok(n.ms <= endMs);
        }
        assert.equal(on.size, 0);
    });

    test('ticks and hits fall between the rows', () => {
        const session = build();
        const a = Object.values(session.get().patterns).find(p => p.name === 'A');
        a.notes = [{ midi: 60, start: 1, dur: 1, tick: 3 }, { midi: 62, start: 4, dur: 2, hits: 4 }];
        const { notes } = R.pieceNotes(session.get());
        const ons = (midi) => notes.filter(n => n.type === 'on' && n.midi === midi).map(n => n.ms);
        assert.deepEqual(ons(60), [187.5]);                      // 125 ms a row
        assert.deepEqual(ons(62), [500, 562.5, 625, 687.5]);
    });

    test('humanize comes out the same every time, and nothing of a second round slips in', () => {
        const session = build((p, s, s2, t1) => { t1.humanize = { velocity: 1, timing: 1 }; });
        const first = R.pieceNotes(session.get());
        assert.deepEqual(R.pieceNotes(session.get()), first);
        assert.equal(ons(first.notes).length, 2 + 2 + 2 * 3);
        assert.ok(ons(first.notes).some(n => n.slot === 0 && n.ms % 125 > 1 && n.ms < 4000), 'no nudge');
        assert.ok(first.notes.every(n => n.ms >= 0));
    });

    test('a section that never ends is cut', () => {
        // Row 3 always goes back: no head ever reaches its last row.
        const session = build((p, s, s2, t1, t2) => {
            for (const t of [t1, t2]) (s.fx ||= {})[t.id] = [{ row: 3, cmd: 'B', arg: 0 }];
        });
        const { cut, endMs } = R.pieceNotes(session.get(), { maxSeconds: 30 });
        assert.equal(cut, true);
        assert.ok(endMs >= 30000 && endMs < 30500);
    });

    test('an empty piece has none', () => {
        assert.deepEqual(R.pieceNotes(makeProjectSession().get()), { notes: [], endMs: 0, cut: false });
    });
});

describe('the samples of a piece', () => {
    const render = async (session, progress) => {
        const job = R.pieceJob(session.get(), soundOf);
        const result = R.renderPiece(await engine(), job, progress);
        const samples = new Int16Array(result.length);
        let at = 0;
        for (const c of result.chunks) { samples.set(c, at); at += c.length; }
        assert.equal(at, result.length, 'the chunks add up');
        return { job, result, samples };
    };
    const loud = (s, fromMs, toMs) => {
        let top = 0;
        for (let i = Math.round(fromMs * RATE / 1000); i < toMs * RATE / 1000 && i < s.length; i++) top = Math.max(top, Math.abs(s[i]));
        return top;
    };

    test('start and stop with the notes, and the same project gives the same file', async () => {
        const session = build((p, s, s2, t1, t2) => { t2.mute = true; });
        const seen = [];
        const { samples, job } = await render(session, (done) => seen.push(done));
        assert.ok(loud(samples, 2, 60) > 1000, 'the first note is late');
        assert.ok(loud(samples, 200, 480) > 1000);
        assert.ok(loud(samples, 700, 1990) <= 2, 'silent between the notes');
        assert.ok(loud(samples, 2003, 2060) > 1000);
        assert.ok(samples.length >= job.end && samples.length < job.end + RATE);
        assert.ok(seen.length > 5 && seen.at(-1) === 1 && seen.every((x, i) => !i || x >= seen[i - 1]));
        assert.deepEqual((await render(session)).samples, samples);
    });

    test('a release and a delay ring out after the last row', async () => {
        const dry = (await render(build())).samples.length;
        const delayed = await render(build((p, s, s2, t1) => {
            t1.fx = { ...t1.fx, delay: true, delayMix: 0.5 };
            p.fx = { ...p.fx, delayTime: 700, delayFeedback: 0.6 };
        }));
        assert.ok(delayed.samples.length > dry + 2 * RATE, 'the echoes are missing');
        assert.ok(delayed.samples.length < delayed.job.end + 10 * RATE + 4096);
        assert.ok(Math.abs(delayed.samples.at(-1)) <= 3);
    });

    test('a tail at the limit is faded out rather than cut', async () => {
        const { samples, job } = await render(build((p, s, s2, t1) => {
            t1.fx = { ...t1.fx, delay: true, delayMix: 0.5 };
            p.fx = { ...p.fx, delayTime: 700, delayFeedback: 0.95 };
        }));
        assert.ok(samples.length >= job.end + 10 * RATE);
        assert.ok(loud(samples, samples.length / RATE * 1000 - 5, 1e9) < 20);
        assert.ok(loud(samples, samples.length / RATE * 1000 - 1500, 1e9) > 200);
    });

    test('drums, volumes and clipping', async () => {
        const drums = await render(build((p, s, s2, t1) => { t1.engine = 'percussion'; t1.voiceData = null; }));
        assert.equal(drums.job.tracks[0].type, 'kit');
        assert.ok(loud(drums.samples, 0, 200) > 500);

        const quiet = await render(build((p, s, s2, t1, t2) => { t1.volume = 20; t2.mute = true; }));
        const normal = await render(build((p, s, s2, t1, t2) => { t2.mute = true; }));
        assert.ok(loud(quiet.samples, 0, 400) < loud(normal.samples, 0, 400) / 3);
        assert.equal(normal.result.clipped, 0);
        assert.deepEqual(exportRemarks({ tracks: [] }, normal.job, normal.result), []);

        const session = build((p, s, s2, t1) => {
            t1.fx = { ...t1.fx, comp: true, compMakeup: 24, compThreshold: 0 };
            Object.values(p.patterns).find(x => x.name === 'A').notes.push(...[64, 67, 71].map(midi => ({ midi, start: 0, dur: 4 })));
        });
        const hot = await render(session);
        assert.ok(hot.result.clipped > 0);
        assert.match(exportRemarks(session.get(), hot.job, hot.result)[0], /Loudest: Lead and Bass/);
    });

    test('the header describes the samples', () => {
        const h = new DataView(R.wavHeader(1000));
        assert.equal(h.getUint32(24, true), RATE);
        assert.equal(h.getUint32(40, true), 2000);
        assert.equal(h.getUint32(4, true), 2036);
    });
});
