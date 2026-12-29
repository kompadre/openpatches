// A whole song's notes as tracks, patterns and clips in a section of its own.
// Like notes-to-pattern.js it knows nothing of MIDI files: it takes notes that
// are on the grid already (`onGrid`), one list per track.
//
// A track is cut into patterns only at bar lines no note rings across, so
// every note stays as long as it was. Bars that are the same are one pattern,
// and bars that always follow one another are one phrase, up to four of them.

import {
    COLS_PER_MEASURE, COLS_PER_BEAT, addSection, addTrack, addPattern, addClip, defaultPatternName,
    hasSound, setTrackSound, dividerOf, patternCols,
} from './project-model.js';
import { ENGINE_PERCUSSION } from '../synth/perc-params.js';
import { MAX_MEASURES, patternOf, settle } from './notes-to-pattern.js';
import { makeInitVoice } from './syx-builder.js';

const PHRASE = 4;       // bars

/** Several parts on one track: their notes together, and every beat as finely divided as any has it. */
export function mergeParts(parts) {
    if (parts.length === 1) return parts[0];
    const beats = {};
    for (const p of parts) for (const [b, steps] of Object.entries(p.beats)) beats[b] = Math.max(beats[b] || 0, steps);
    const list = parts.flatMap(p => p.list.map(n => ({ ...n, own: n.from })))
        .sort((a, b) => a.from - b.from || a.midi - b.midi);
    return { list: settle(list), beats };
}

/** The stretches between bar lines nothing rings across: `{ bar, bars }`. */
function stretches(list) {
    const bars = Math.ceil(list.reduce((a, n) => Math.max(a, n.to), 0) / COLS_PER_MEASURE);
    const across = new Uint8Array(bars + 1);        // bar lines, by the bar they begin
    for (const n of list) {
        for (let b = Math.floor(n.from / COLS_PER_MEASURE) + 1; b * COLS_PER_MEASURE < n.to; b++) across[b] = 1;
    }
    const out = [];
    for (let bar = 0; bar < bars;) {
        let end = bar + 1;
        while (end < bars && across[end] && end - bar < MAX_MEASURES) end++;
        out.push({ bar, bars: end - bar });
        bar = end;
    }
    return out;
}

/**
 * Join what always comes in the same order: where every A is followed by a B
 * and there is no B without an A, AB is one phrase. `seq` names the stretches
 * in order, null for an empty bar; `bars` says how long each name is.
 */
function phrases(seq, bars) {
    for (;;) {
        const count = new Map(), next = new Map();
        seq.forEach((a, i) => {
            if (a == null) return;
            count.set(a, (count.get(a) || 0) + 1);
            const b = i + 1 < seq.length ? seq[i + 1] : null;
            next.set(a, !next.has(a) || next.get(a) === b ? b : null);
        });
        const pair = [...next].find(([a, b]) => b != null && b !== a && count.get(a) === count.get(b) && bars.get(a) + bars.get(b) <= PHRASE);
        if (!pair) return seq;
        const [a, b] = pair;
        const name = a + '+' + b;
        bars.set(name, bars.get(a) + bars.get(b));
        const out = [];
        for (let i = 0; i < seq.length; i++) {
            if (seq[i] === a) { out.push(name); i++; } else out.push(seq[i]);
        }
        seq = out;
    }
}

/**
 * One track's notes as patterns and where they play.
 * @returns {{ patterns: Array<{measures, notes, beats?}>, clips: Array<{pattern: number, startCol: number, repeats: number}> }}
 *   `pattern` is the index in `patterns`
 */
export function toClips({ list, beats }) {
    const inOrder = [...list].sort((a, b) => a.from - b.from);
    const bars = new Map(), names = new Map();
    let at = 0;
    const seq = stretches(inOrder).flatMap((s) => {
        const from = at;
        while (at < inOrder.length && inOrder[at].from < (s.bar + s.bars) * COLS_PER_MEASURE) at++;
        if (at === from) return Array(s.bars).fill(null);
        const key = JSON.stringify(patternOf(inOrder.slice(from, at), beats, s.bar, s.bars));
        if (!names.has(key)) names.set(key, String(names.size));
        bars.set(names.get(key), s.bars);
        return names.get(key);
    });

    const patterns = [], clips = [], index = new Map();
    let bar = 0;
    for (const name of phrases(seq, bars)) {
        if (name == null) { bar++; continue; }
        const measures = bars.get(name);
        if (!index.has(name)) {
            index.set(name, patterns.length);
            patterns.push(patternOf(inOrder, beats, bar, measures));
        }
        const last = clips[clips.length - 1];
        const startCol = bar * COLS_PER_MEASURE;
        const goesOn = last && last.pattern === index.get(name) && last.repeats < 256
            && last.startCol + last.repeats * measures * COLS_PER_MEASURE === startCol;
        if (goesOn) last.repeats++;
        else clips.push({ pattern: index.get(name), startCol, repeats: 1 });
        bar += measures;
    }
    return { patterns, clips };
}

/**
 * Whether notes can go on `track`, undefined for a free slot: drums on a kit,
 * the others on a patch, and at the section's own pace. One without a sound
 * takes either.
 */
export const takes = (track, drums) => !track
    || (dividerOf(track.divider) === 1 && (!hasSound(track) || (track.engine === ENGINE_PERCUSSION) === !!drums));

/**
 * Put a song into `project`, in a new section at the end of the piece.
 *
 * @param {object} project  changed in place
 * @param {object} song
 * @param {string} song.name           the section's
 * @param {number|null} song.bpm       null: the project's tempo
 * @param {Array<{slot: number, name: string, drums: boolean, parts: Array<{list, beats}>, sound?: {voiceData, patchId}}>} song.tracks
 *   a slot with a track keeps it, name and sound; a free one gets a new
 *   track, with the default kit, or with `sound` or else INIT VOICE
 * @returns {{ section: object, patterns: number }}
 */
export function addSong(project, { name, bpm = null, tracks }) {
    const section = addSection(project, { name, bpm });
    let patterns = 0;
    const ends = new Map();         // track id → where its last clip ends
    for (const t of tracks) {
        const track = project.tracks.find(x => x.slot === t.slot) || addTrack(project, { slot: t.slot, name: t.name });
        if (!hasSound(track)) {
            setTrackSound(track, t.drums ? { engine: ENGINE_PERCUSSION } : t.sound || { voiceData: btoa(String.fromCharCode(...makeInitVoice())) });
        }
        const plan = toClips(mergeParts(t.parts));
        const made = plan.patterns.map(p => addPattern(project, { ...p, name: defaultPatternName(project, section, t.slot) }));
        for (const c of plan.clips) {
            addClip(project, section, { trackId: track.id, patternId: made[c.pattern].id, startCol: c.startCol, repeats: c.repeats });
            ends.set(track.id, c.startCol + c.repeats * patternCols(made[c.pattern]));
        }
        patterns += made.length;
    }
    // A track that ends before the others would begin again.
    const end = Math.max(0, ...ends.values());
    for (const [trackId, at] of ends) {
        if (at < end) addClip(project, section, { trackId, rest: true, startCol: at, lengthCols: end - at });
    }
    return { section, patterns };
}
