// SMF (Standard MIDI File) writer — the write side of MIDI file support.
// The read side is midi-parser.js (P2). Real-time MIDI I/O lives in
// synth/midi-manager.js; this file only ever produces bytes for a download.
//
// A file is a header chunk followed by track chunks:
//
//   MThd  00 00 00 06  <format:2> <ntrks:2> <division:2>   division = ticks/quarter
//   MTrk  <length:4>    <delta> <event> <delta> <event> …
//
// Delta times are variable-length quantities: seven bits per byte, most
// significant group first, all but the last byte carry 0x80 (encodeVLQ).
// Events used here: tempo meta (FF 51 03), track name (FF 03), note on
// (9n), note off (8n) and end-of-track (FF 2F 00).
//
// One column in OpenPatches is a sixteenth note, so the division is chosen
// to make the conversion exact: 480 ticks per quarter note = 120 per
// column, and every note start/duration lands on a whole tick.

import { hitSpans, hitVelocity } from './note-timing.js';

/** Ticks per quarter note (the SMF "division"). */
export const TPQN = 480;
/** One tracker/pattern column is a 16th note: a quarter is four of them. */
export const TICKS_PER_COLUMN = TPQN / 4;

/** The velocity `vel ?` falls back to — the model's DEFAULT_VELOCITY. */
const DEFAULT_VEL = 100;

/**
 * A variable-length quantity as a byte array: the MIDI encoding of a
 * non-negative integer. Seven bits per byte, high group first, continuation
 * bit (0x80) on every byte but the last.
 */
export function encodeVLQ(value) {
    let v = Math.max(0, Math.floor(value));
    const bytes = [v & 0x7f];
    v = Math.floor(v / 128);
    while (v > 0) {
        bytes.unshift((v & 0x7f) | 0x80);
        v = Math.floor(v / 128);
    }
    return bytes;
}

const be32 = (n) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const be16 = (n) => [(n >>> 8) & 0xff, n & 0xff];

/**
 * One pattern as a type-0 SMF: one track, one tempo.
 *
 * @param pattern  `{ name?, measures, notes: [{midi, start, dur, vel?, tick?, hits?, velEnd?}] }`
 *                 — start/dur in columns (16ths), as the model stores them.
 * @param opts     `bpm` (default 120) sets the tempo meta; `channel` (0–15)
 *                 picks the status nibble; `name` writes a track-name meta.
 * @returns Uint8Array — the whole file, ready for downloadBytes.
 */
export function patternToMidi(pattern, { bpm = 120, channel = 0, name } = {}) {
    const ch = Math.max(0, Math.min(15, Math.floor(channel))) & 0x0f;
    const rate = Number(bpm);
    const safeBpm = Number.isFinite(rate) && rate > 0 ? rate : 120;
    const usPerQuarter = Math.round(60000000 / safeBpm);   // tempo meta: µs per quarter note
    const measures = Math.max(1, Math.floor(pattern.measures || 1));
    const endTick = measures * 16 * TICKS_PER_COLUMN;

    // { tick, order, bytes } — order breaks ties: name, tempo, off, on,
    // end. A note off before the note on that replaces it at the same
    // tick, so a repeated pitch is never cut by its own predecessor.
    const events = [];
    if (name) {
        const nb = Array.from(new TextEncoder().encode(String(name)));
        events.push({ tick: 0, order: 0, bytes: [0xff, 0x03, ...encodeVLQ(nb.length), ...nb] });
    }
    events.push({
        tick: 0, order: 1,
        bytes: [0xff, 0x51, 0x03, (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff],
    });
    for (const n of pattern.notes || []) {
        const midi = Math.max(0, Math.min(127, Math.round(n.midi)));
        const velOf = (i) => Math.max(1, Math.min(127, Math.round(hitVelocity(n, i) || DEFAULT_VEL)));
        const start = Math.max(0, Math.round(n.start));
        const dur = Math.max(1, Math.round(n.dur));
        for (const [i, { from, to }] of hitSpans({ ...n, dur }).entries()) {
            events.push({ tick: Math.round((start + from) * TICKS_PER_COLUMN), order: 3, bytes: [0x90 | ch, midi, velOf(i)] });
            events.push({ tick: Math.round((start + to) * TICKS_PER_COLUMN), order: 2, bytes: [0x80 | ch, midi, 0] });
        }
    }
    events.push({ tick: endTick, order: 4, bytes: [0xff, 0x2f, 0x00] });
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);

    const track = [];
    let lastTick = 0;
    for (const ev of events) {
        track.push(...encodeVLQ(ev.tick - lastTick), ...ev.bytes);
        lastTick = ev.tick;
    }

    const header = [
        0x4d, 0x54, 0x68, 0x64, ...be32(6),
        0x00, 0x00,                 // format 0: one track, one opinion
        ...be16(1),                 // ntrks
        ...be16(TPQN),              // division
    ];
    const chunk = [0x4d, 0x54, 0x72, 0x6b, ...be32(track.length), ...track];
    return Uint8Array.from([...header, ...chunk]);
}
