// The piece without the clock: which notes sound when, and the samples they
// make. File → Export → Piece to .WAV runs on this.
//
// Two halves. `pieceJob()` walks the project with the same sequence, Player
// and tempo the transport plays by, as fast as it can, and returns plain
// data: timed notes, sounds, volumes, effects. `renderPiece()` feeds that to
// an engine of its own and knows nothing of projects, so it runs in a worker
// (piece-worker.js) while the page goes on, and in node for the tests.

import { createPieceSequence, msPerColumn } from './section-sequencer.js';
import { createPlayer } from './player.js';
import { fxSnapshot } from './fx-params.js';
import { bpmAt, effectiveVolume } from '../components/project-model.js';

export const SAMPLE_RATE = 44100;

/** The engine takes its notes at the start of a block, so nothing starts in between. */
const BLOCK = 64;

/** A tracker command can keep a section going round for good. */
const MAX_SECONDS = 20 * 60;

/** How long the piece may ring on after its last row. */
const TAIL_SECONDS = 10;
/** Longer than the longest delay (750 ms): a pause between two echoes is not the end. */
const SILENCE_SECONDS = 1;
const SILENT = 2;               // of 32768
const FADE_SECONDS = 0.5;       // when it still rings at the limit

/**
 * One run of the piece from the top as timed notes, in milliseconds.
 *
 * `on` and `off` pair up the way the live path has them: a pitch hit again
 * on the same slot is let go first, and an off without its note is dropped.
 *
 * @returns {{notes: {ms, type: 'on'|'off', slot, midi, vel}[], endMs, cut}}
 *   `cut`: the piece had not ended by `maxSeconds`
 */
export function pieceNotes(project, { maxSeconds = MAX_SECONDS } = {}) {
    const sequence = createPieceSequence(project);
    if (!sequence.range) return { notes: [], endMs: 0, cut: false };
    const player = createPlayer(sequence);
    player.start(0);

    // Every pass of every part ends in one seam; the last one is the piece
    // starting over.
    let passesLeft = sequence.parts().reduce((n, p) => n + p.repeats, 0);
    const due = [];
    let ms = 0;
    let cut = false;
    let early = [];
    for (;;) {
        const step = player.tick();
        if (step.seam && --passesLeft === 0) {
            due.push(...early.filter(e => e.type === 'off'),
                ...step.events.filter(e => e.type === 'off').map(e => ({ ...e, ms })));
            break;
        }
        due.push(...early);
        if (ms >= maxSeconds * 1000) { cut = true; break; }
        const here = sequence.localize(step.col);
        const row = msPerColumn(bpmAt(project, here.section, here.col));
        // The offsets of humanized notes are in rows, as in the transport.
        for (const e of step.events) due.push({ ...e, ms: ms + Math.max(0, e.offset || 0) * row });
        early = (step.early || []).map(e => ({ ...e, ms: ms + (1 + e.offset) * row }));
        ms += row;
    }

    // Stable: an off stays ahead of the on it makes room for. To the millionth
    // of a ms, as the same moment reckoned from two rows is not quite the same.
    const moment = (e) => Math.round(e.ms * 1e6);
    due.sort((a, b) => moment(a) - moment(b));
    const notes = [];
    const sounding = new Map();             // 'slot:midi' → its note
    const letGo = (key, at) => {
        const n = sounding.get(key);
        if (!n) return;
        sounding.delete(key);
        notes.push({ ms: at, type: 'off', slot: n.slot, midi: n.midi });
    };
    for (const e of due) {
        const key = e.slot + ':' + e.midi;
        letGo(key, e.ms);
        if (e.type === 'off') continue;
        sounding.set(key, e);
        notes.push({ ms: e.ms, type: 'on', slot: e.slot, midi: e.midi, vel: e.vel || 100 });
    }
    for (const key of [...sounding.keys()]) letGo(key, ms);
    return { notes, endMs: ms, cut };
}

/**
 * Everything `renderPiece` needs, as data a worker can be sent.
 *
 * @param {function} soundOf  track → {type: 'patch'|'kit', bytes} or null (audio-manager.js)
 */
export function pieceJob(project, soundOf, opts) {
    const { notes, endMs, cut } = pieceNotes(project, opts);
    const sample = (ms) => Math.round(ms * SAMPLE_RATE / 1000 / BLOCK) * BLOCK;
    return {
        notes: notes.map(({ ms, ...n }) => ({ at: sample(ms), ...n })),
        end: sample(endMs),
        cut,
        tracks: project.tracks.map(t => {
            const sound = soundOf(t);
            return sound && { slot: t.slot, type: sound.type, bytes: sound.bytes, volume: effectiveVolume(project.tracks, t) };
        }).filter(Boolean),
        fx: fxSnapshot(project.tracks, project.fx),
    };
}

/**
 * Render a job with the exports of a fresh msfa.wasm.
 *
 * @param {function} [onProgress]  called with 0..1 about once per second of music
 * @returns {{chunks: Int16Array[], length, clipped, peaks: number[]}}
 *   `clipped`: samples at full scale; `peaks`: per slot, 1 = where the master clips
 */
export function renderPiece(engine, job, onProgress = () => {}) {
    engine.init_engine(SAMPLE_RATE);
    const slot128 = engine.get_patch_buffer();
    for (const t of job.tracks) {
        new Uint8Array(engine.memory.buffer, slot128, 128).set(t.bytes.subarray(0, 128));
        if (t.type === 'kit') engine.load_kit_channel_from_buffer(t.slot);
        else engine.load_voice_channel_from_buffer(t.slot);
        engine.set_channel_volume(t.slot, t.volume);
    }
    for (const c of job.fx.channels) {
        for (const [param, value] of c.params) engine.set_fx_param(c.channel, param, value);
        engine.set_fx_enabled(c.channel, c.mask);
    }
    for (const [param, value] of job.fx.global) engine.set_global_fx_param(param, value);

    const chunks = [];
    const peaks = new Array(8).fill(0);
    let at = 0;
    let clipped = 0;
    let quietFrom = 0;          // everything from here on is silent
    const render = (n) => {
        const from = engine.render_audio(n) >> 1;
        const chunk = new Int16Array(engine.memory.buffer).slice(from, from + n);
        for (let i = 0; i < n; i++) {
            const v = chunk[i];
            if (v > SILENT || v < -SILENT) quietFrom = at + i + 1;
            if (v === 32767 || v === -32768) clipped++;
        }
        const meters = new Int32Array(engine.memory.buffer, engine.read_channel_meters(), 8);
        for (let ch = 0; ch < 8; ch++) peaks[ch] = Math.max(peaks[ch], meters[ch] / (1 << 28));
        chunks.push(chunk);
        at += n;
    };
    const second = Math.floor(SAMPLE_RATE / BLOCK) * BLOCK;
    const most = job.end + TAIL_SECONDS * SAMPLE_RATE;
    let next = 0;
    let reported = 0;
    while (at < job.end || next < job.notes.length) {
        while (next < job.notes.length && job.notes[next].at <= at) {
            const n = job.notes[next++];
            engine.send_midi((n.type === 'on' ? 0x90 : 0x80) | n.slot, n.midi, n.type === 'on' ? n.vel : 0);
        }
        const until = next < job.notes.length ? job.notes[next].at : job.end;
        if (until > at) render(Math.min(second, until - at));
        if (at - reported >= second) { reported = at; onProgress(at / most); }
    }
    while (at < most && at - Math.max(job.end, quietFrom) < SILENCE_SECONDS * SAMPLE_RATE) render(BLOCK * 64);
    onProgress(1);

    const length = at >= most ? at : Math.max(job.end, quietFrom);
    let excess = at - length;
    while (excess > 0) {
        const last = chunks.pop();
        if (last.length > excess) chunks.push(last.slice(0, last.length - excess));
        excess -= last.length;
    }
    if (at >= most && quietFrom > length - SILENCE_SECONDS * SAMPLE_RATE) fadeOut(chunks, FADE_SECONDS * SAMPLE_RATE);
    return { chunks, length, clipped, peaks };
}

function fadeOut(chunks, samples) {
    let left = 0;
    for (let c = chunks.length - 1; c >= 0 && left < samples; c--) {
        for (let i = chunks[c].length - 1; i >= 0 && left < samples; i--) {
            chunks[c][i] = Math.round(chunks[c][i] * left++ / samples);
        }
    }
}

/** The 44 bytes in front of `length` 16-bit mono samples. */
export function wavHeader(length) {
    const view = new DataView(new ArrayBuffer(44));
    const text = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
    text(0, 'RIFF');
    view.setUint32(4, 36 + length * 2, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, length * 2, true);
    return view.buffer;
}
