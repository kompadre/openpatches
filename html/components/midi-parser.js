// SMF (Standard MIDI File) reader — the read side of midi-builder.js, which
// describes the file's shape.
//
// Reads what a pattern can use: notes with their velocities, the tempo and
// the metre the file begins with, the tracks' names and which instrument
// (program) plays them. Everything else (controllers, bends, SysEx) is
// stepped over. What the notes
// become is notes-to-pattern.js's business; places here are only counted in
// rows (sixteenths) instead of the file's ticks.

import { ImportError } from './project-io.js';

const DRUM_CHANNEL = 9;     // channel 10 for people: drums in every General MIDI file

const damaged = () => new ImportError('That MIDI file is damaged and cannot be read.');

/** Names are ASCII by the spec, but UTF-8 or Latin-1 in the wild. */
function text(bytes) {
    let s;
    try {
        s = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        s = Array.from(bytes, b => String.fromCharCode(b)).join('');
    }
    return s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
}

/** The events of one track chunk: `{ name, tempos, metres, programs, notes, end }`, in the file's ticks. */
function readTrack(bytes) {
    const out = { name: '', tempos: [], metres: [], programs: [], notes: [], end: 0 };
    const held = new Map();      // channel and key → its notes still down, oldest first
    let i = 0, at = 0, status = 0;
    const byte = () => {
        if (i >= bytes.length) throw damaged();
        return bytes[i++];
    };
    const vlq = () => {
        let v = 0;
        for (let n = 0; n < 4; n++) {
            const b = byte();
            v = v * 128 + (b & 0x7f);
            if (!(b & 0x80)) return v;
        }
        throw damaged();
    };
    const block = () => {
        const len = vlq();
        if (i + len > bytes.length) throw damaged();
        i += len;
        return bytes.subarray(i - len, i);
    };
    // A track that just stops, without its end event, has said all it had to.
    while (i < bytes.length) {
        at += vlq();
        const first = byte();
        if (first === 0xff) {
            const type = byte();
            const data = block();
            if (type === 0x2f) break;
            if (type === 0x03 && !out.name) out.name = text(data);
            if (type === 0x51 && data.length === 3) {
                out.tempos.push({ at, usPerQuarter: data[0] * 65536 + data[1] * 256 + data[2] });
            }
            if (type === 0x58 && data.length >= 2) out.metres.push({ at, beats: data[0], unit: 2 ** data[1] });
            continue;
        }
        if (first === 0xf0 || first === 0xf7) { block(); continue; }
        // Running status: a data byte here means the last status again.
        if (first >= 0x80) status = first; else i--;
        const kind = status & 0xf0;
        if (kind < 0x80 || kind === 0xf0) throw damaged();
        const a = byte() & 0x7f;
        const b = kind === 0xc0 || kind === 0xd0 ? 0 : byte() & 0x7f;
        const channel = status & 0x0f;
        if (kind === 0xc0) out.programs.push({ at, channel, program: a });
        if (kind !== 0x80 && kind !== 0x90) continue;
        const key = channel * 128 + a;
        if (!held.has(key)) held.set(key, []);
        if (kind === 0x90 && b > 0) {
            const note = { channel, midi: a, vel: b, from: at, to: null };
            out.notes.push(note);
            held.get(key).push(note);
        } else {
            const note = held.get(key).shift();
            if (note) note.to = at;
        }
    }
    out.end = at;
    for (const n of out.notes) if (n.to == null) n.to = at;     // never let go
    return out;
}

const earliest = (list) => list.reduce((a, b) => (a && a.at <= b.at ? a : b), null);

/**
 * A MIDI file as the parts it has, one per track and channel that plays.
 *
 * @param {ArrayBuffer} buffer
 * @returns {{
 *   bpm: number|null,                        what it starts at, not rounded
 *   metre: {beats: number, unit: number}|null,
 *   step: number,                            the finest step it can write, in rows
 *   parts: Array<{ name: string, shared: boolean, channel: number, program: number|null,
 *                  drums: boolean, end: number, notes: Array<{midi, vel, from, to}> }>
 * }} places in rows; `end` is where the part's track ends. `shared`: the name is
 *   the track's, with several parts in it. `program`: what the channel is set to
 *   at the part's first note, by whichever track; null if by none
 * @throws {ImportError} with a message for the user
 */
export function parseMidiFile(buffer) {
    const view = new DataView(buffer);
    const id = (at) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
    if (buffer.byteLength < 14 || id(0) !== 'MThd') throw new ImportError('That file is not a MIDI file.');
    const division = view.getUint16(12);
    if (division & 0x8000) {
        throw new ImportError('That MIDI file counts time in film frames, not in beats, so its notes cannot be put on a grid.');
    }
    if (division === 0) throw damaged();
    const perRow = division / 4;

    const tracks = [];
    for (let at = 8 + view.getUint32(4); at + 8 <= buffer.byteLength;) {
        const length = Math.min(view.getUint32(at + 4), buffer.byteLength - at - 8);
        if (id(at) === 'MTrk') tracks.push(readTrack(new Uint8Array(buffer, at + 8, length)));
        at += 8 + length;
    }

    const programs = tracks.flatMap(t => t.programs).sort((a, b) => a.at - b.at);
    const parts = [];
    for (const t of tracks) {
        const channels = [...new Set(t.notes.map(n => n.channel))].sort((a, b) => a - b);
        for (const channel of channels) {
            const first = t.notes.reduce((at, n) => (n.channel === channel ? Math.min(at, n.from) : at), Infinity);
            const set = programs.filter(p => p.channel === channel && p.at <= first).pop();
            parts.push({
                name: t.name,
                shared: channels.length > 1,
                channel,
                program: set ? set.program : null,
                drums: channel === DRUM_CHANNEL,
                end: t.end / perRow,
                notes: t.notes.filter(n => n.channel === channel)
                    .map(n => ({ midi: n.midi, vel: n.vel, from: n.from / perRow, to: n.to / perRow })),
            });
        }
    }
    if (parts.length === 0) throw new ImportError('That MIDI file has no notes in it.');

    const tempo = earliest(tracks.flatMap(t => t.tempos));
    const metre = earliest(tracks.flatMap(t => t.metres));
    return {
        bpm: tempo && tempo.usPerQuarter ? 60000000 / tempo.usPerQuarter : null,
        metre: metre ? { beats: metre.beats, unit: metre.unit } : null,
        step: 1 / perRow,
        parts,
    };
}
