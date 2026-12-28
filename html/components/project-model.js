// Project data model: Tracks, Patterns, Clips, Sections, Projects.
//
// The effect tables come from the synth because the engine owns what a
// parameter means and what it clamps to; duplicating the ranges here is how
// a Mixer slider and the WASM clamp drift apart.
//
// A **Project** is one piece of music, and the unit that gets exported. It
// has two dimensions:
//
//   - **Tracks** — the vertical one, project-level, so every section is
//     played by the same band. A track is a voice: a name, a **slot** (which
//     is also the synth channel and the MIDI output channel), the patch it
//     sounds, and its mixer strip.
//   - **Sections** — the horizontal one: an ordered sequence of smaller
//     pieces. Each arranges **Patterns** as **Clips** on the project's
//     tracks. ("Section" over "movement", which is ambiguous, and over
//     "part", which in a DAW usually means a per-track event container —
//     i.e. our clip — and would point at the wrong level entirely.)
//
// A **Pattern** is a reusable bar or more of notes, owned by the project and
// referenced by clips in any of its sections. It is monotimbral: the notes
// carry no voice, so any track can play it.
//
// A **Clip** is a pattern placed on a track at a column, inside one section.
//
// Tempo is the project's, with a per-section override that wins when it is
// not null — a section announces its tempo the way a movement announces
// Allegro. Gradual changes (rit./accel.) are a later automation feature, and
// `effectiveBpm()` is the seam they will grow from.
//
// ## Track is the voice bank slot
//
// In the pre-Project model these were two records that behaved as one: every
// lookup in the app was `tracks.find(t => t.slot === slot)`, so one track per
// slot was assumed everywhere while nothing enforced it. They had drifted
// into **two independent mute/solo systems for one strip** — the
// track gated whether notes were *scheduled*, the voice bank entry gated the
// channel's *volume*, neither showed the other, and they could disagree.
//
// Here they are one object with one `mute` and one `solo`, and `slot` is
// unique across the project's tracks (duplicates are dropped by the factory,
// rather than being silently resolved by whichever `find` ran first).
//
// Pure data. No DOM, no audio, no MIDI, no storage — project-store.js owns
// persistence and hands bodies to these factories; nothing here reads it.
// The two imports are pure data too: the effect parameters and the drum
// kits, which the synth owns because the engine is what gives them meaning.

import { grooveOf } from './groove.js';
import { storedKey } from './key.js';
import {
    FX_FIELDS, FX_GLOBAL_FIELDS, FX_ENABLE_FIELDS,
    FX_RANGES, FX_GLOBAL_RANGES,
} from '../synth/fx-params.js';
import { ENGINE_DX7, ENGINE_PERCUSSION, createKit } from '../synth/perc-params.js';

export const COLS_PER_MEASURE = 16;
export const COLS_PER_BEAT = 4;
/** A row (a sixteenth) in ticks, as in the classic trackers: the finest a note is placed. */
export const TICKS_PER_ROW = 6;
/** How often a ratcheted note is struck at most (`note.hits`). */
export const MAX_HITS = 8;
export const MAX_SLOTS = 8;      // slot IS the channel, so this is the track limit
/**
 * Highest tracker sub-lane a note can *store* (`note.lane` 1–3; 0 is
 * omitted). The view is not capped: a bigger chord derives lanes past this
 * on the fly, they are just not remembered.
 */
export const MAX_LANES = 4;
export const MIN_BPM = 32;
export const MAX_BPM = 255;
export const DEFAULT_BPM = 120;
/** Channel volume, on the 0–127 scale the engine and the fader both use. */
export const MAX_VOLUME = 127;
export const DEFAULT_VOLUME = 100;
export const DEFAULT_VELOCITY = 100;  // a note without `vel` plays at this
export const MAX_FX_ARG = 999;
export const MAX_TRANSPOSE = 24;       // semitones, either way
export const PATTERN_KINDS = ['mono'];

// A clip cannot start past, or run past, bar 4097. Generous: the point is to
// keep a hand-edited record from producing a grid megapixels wide.
const MAX_CLIP_COL = 4096 * COLS_PER_MEASURE;

/**
 * Bumped when the on-disk shape changes in a way an older reader would get
 * wrong. Written into every exported file and every stored body; phase 5's
 * import refuses what it does not understand rather than guessing.
 */
// 2: `arrangement`, the piece's play order. 3: `track.engine` and `track.kit`;
// an older reader would keep a drum track's notes and lose its sound.
// 4: `note.tick` and `note.hits`; an older reader would straighten them.
// 5: `note.cut` and `pattern.beats`, for triplets; the same.
// 6: `groove` and `track.straight`; an older reader would lose the feel.
// 7: `transpose` and `key`; an older reader would play in the written key.
export const SCHEMA_VERSION = 7;

// --- Small helpers ---

function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function clampInt(v, min, max, fallback) {
    // `null` has to be caught explicitly: `Number(null)` is 0, which is
    // finite, so a null volume would read as *silence* and a null bpm as
    // the slowest tempo — both indistinguishable from a deliberate choice.
    // `undefined` already falls through as NaN; null must behave the same.
    if (v == null) return fallback;
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}

function clampNum(v, min, max, fallback) {
    // clampInt's sibling for the effect parameters, which are genuinely
    // fractional — a delay feedback of 0.35 rounds to 0 and a mix of 0.3 to
    // silence. Same explicit `null` guard, same reason.
    if (v == null) return fallback;
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}

function nonEmptyName(name, fallback) {
    const s = String(name == null ? '' : name).trim();
    return s || fallback;
}

/** A plain object, or an empty one — stored data is not a contract we control. */
function plainObject(v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

// Pattern colours. Deliberately a different set from the track/slot colours:
// a track is tinted with its voice, a clip is painted with its pattern, and
// the two must read as two things.
export const PATTERN_COLORS = [
    '#d84a6b', '#e0803a', '#c9a227', '#6fa83b', '#2fa58a', '#3b8fd1',
    '#6a5fd6', '#b05bc0', '#d05a9a', '#8c8c3a', '#3aa0b8', '#a0623a',
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** A stable default: the same id always gets the same colour. */
export function defaultPatternColor(id) {
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PATTERN_COLORS[h % PATTERN_COLORS.length];
}

/**
 * The colour for a pattern joining `project`: the one fewest of its
 * patterns wear, the search starting at `id`'s own default so ties still
 * spread by hash.
 */
export function leastUsedPatternColor(project, id) {
    const uses = new Map(PATTERN_COLORS.map(c => [c, 0]));
    for (const p of Object.values((project && project.patterns) || {})) {
        const c = p && typeof p.color === 'string' ? p.color.toLowerCase() : null;
        if (uses.has(c)) uses.set(c, uses.get(c) + 1);
    }
    const start = PATTERN_COLORS.indexOf(defaultPatternColor(id));
    let best = PATTERN_COLORS[start];
    for (let k = 1; k < PATTERN_COLORS.length; k++) {
        const c = PATTERN_COLORS[(start + k) % PATTERN_COLORS.length];
        if (uses.get(c) < uses.get(best)) best = c;
    }
    return best;
}

// --- Factories ---
//
// Every factory is total: it takes anything (storage, an imported file, a
// hand-edited blob) and returns a well-formed record. Invalid pieces are
// dropped, not thrown over.

/**
 * @param {object} partial
 * @returns {{id, name, kind, color, measures, notes: Array<{midi,start,dur,vel?,tick?,cut?,hits?,velEnd?,lane?}>, beats?, created}}
 */
export function createPattern(partial = {}) {
    const measures = clampInt(partial.measures, 1, 256, 1);
    const cols = measures * COLS_PER_MEASURE;
    const notes = [];
    for (const n of Array.isArray(partial.notes) ? partial.notes : []) {
        const note = normalizeNote(n, cols);
        if (note) notes.push(note);
    }
    notes.sort((a, b) => a.start - b.start || (a.tick || 0) - (b.tick || 0) || a.midi - b.midi);
    const beats = normalizeBeats(partial.beats, cols);
    const id = partial.id || uid('pat');
    return {
        id,
        name: nonEmptyName(partial.name, 'Pattern'),
        kind: PATTERN_KINDS.includes(partial.kind) ? partial.kind : 'mono',
        color: HEX_COLOR.test(partial.color) ? partial.color.toLowerCase() : defaultPatternColor(id),
        measures,
        notes,
        ...(beats ? { beats } : {}),
        created: partial.created || Date.now(),
    };
}

/** The beats divided into 3 or 6 steps, by number (beat-grid.js); null when all have their four. */
function normalizeBeats(value, cols) {
    const out = {};
    for (const [b, steps] of Object.entries(value && typeof value === 'object' ? value : {})) {
        if (/^\d+$/.test(b) && Number(b) < cols / COLS_PER_BEAT && (steps === 3 || steps === 6)) out[Number(b)] = steps;
    }
    return Object.keys(out).length ? out : null;
}

/**
 * A note that starts past the end of the pattern is unreachable, so it is
 * dropped; one that merely runs past the end is cut at the end, the same rule
 * the piano roll's resize handle enforces.
 */
function normalizeNote(n, cols) {
    if (!n || typeof n !== 'object') return null;
    const midi = Math.round(Number(n.midi));
    const start = Math.round(Number(n.start));
    if (!Number.isFinite(midi) || midi < 0 || midi > 127) return null;
    if (!Number.isFinite(start) || start < 0 || start >= cols) return null;
    const dur = clampInt(n.dur, 1, cols - start, 1);
    const note = { midi, start, dur };
    // Velocity, 1–127. Omitted when unset — the note plays at
    // DEFAULT_VELOCITY, and a pattern of plain notes stores what it did
    // before velocities existed.
    if (n.vel != null) {
        const vel = clampInt(n.vel, 1, 127, NaN);
        if (Number.isFinite(vel)) note.vel = vel;
    }
    // Off the grid: `tick` is how far into its first row the note starts,
    // `cut` how long before the end of its last row it ends, `hits` how many
    // times it is struck, evenly over its length. Omitted at 0, 0 and 1.
    const tick = Math.round(Number(n.tick));
    if (tick > 0 && tick < TICKS_PER_ROW) note.tick = tick;
    const cut = Math.round(Number(n.cut));
    if (cut > 0 && cut < TICKS_PER_ROW && dur * TICKS_PER_ROW - cut > (note.tick || 0)) note.cut = cut;
    const hits = Math.round(Number(n.hits));
    if (hits > 1 && hits <= MAX_HITS) note.hits = hits;
    // The velocity the hits end at, 1–127. Omitted when they are all alike.
    const velEnd = Math.round(Number(n.velEnd));
    if (velEnd >= 1 && velEnd <= 127) note.velEnd = velEnd;
    // The tracker sub-lane. Omitted when 0 — most notes are — so a pattern
    // of plain notes stores exactly what it did before lanes existed.
    const lane = Math.round(Number(n.lane));
    if (Number.isFinite(lane) && lane > 0 && lane < MAX_LANES) note.lane = lane;
    return note;
}

/**
 * A track: one voice of the project's band, and one strip of its mixer.
 *
 * `slot` is the synth channel and the MIDI output channel — the same number
 * the engine and the device see, which is why it is not merely an index.
 * `patchId` names the patch; `voiceData` carries the bytes so a project is
 * self-contained and still sounds when the patch record is gone (an import
 * of a project whose patch was never in this workspace relies on this).
 * What a track sounds with is trackSound()'s business.
 */
export function createTrack(partial = {}) {
    return {
        id: partial.id || uid('trk'),
        name: nonEmptyName(partial.name, 'Track'),
        slot: clampInt(partial.slot, 0, MAX_SLOTS - 1, 0),
        ...trackSound(partial),
        volume: clampInt(partial.volume, 0, MAX_VOLUME, DEFAULT_VOLUME),
        // One mute and one solo for the strip. Two records used to carry
        // these separately and could disagree; see the file header.
        mute: partial.mute === true,
        solo: partial.solo === true,
        fx: createTrackFx(partial.fx),
        // The tracker's view of this track: compact (one column, chords
        // folded into a cell) or expanded (a sub-lane per concurrent note).
        // Omitted unless compact, so a project that never opened the
        // tracker stores exactly what it did before.
        ...(partial.compact === true ? { compact: true } : {}),
        // Speed, as ticks per row (the name is from when it was a clock
        // divider): the track's own playhead holds each row for `divider`
        // ticks, so its whole timeline plays that many times slower and
        // its notes last that many times longer (the Player applies it).
        // Omitted at 1 — the default — for the same reason.
        ...(dividerOf(partial.divider) > 1 ? { divider: dividerOf(partial.divider) } : {}),
        // Humanize (Player phase 5): per-track timing and velocity nudges,
        // omitted when off.
        ...(humanizeOf(partial.humanize) ? { humanize: humanizeOf(partial.humanize) } : {}),
        // Keeps out of the project's groove (groove.js).
        ...(partial.straight === true ? { straight: true } : {}),
    };
}

/**
 * The fields that say what a track sounds with, out of `partial` (a track, a
 * Mixer entry, null for silence). One of:
 *
 *   - an FM patch: `patchId` and `voiceData`, and no `engine` — how every
 *     track was stored before there was a choice;
 *   - a drum kit: `engine: 'percussion'` and a complete `kit`;
 *   - nothing: `voiceData` null.
 *
 * A track plays one sound. What its other engine last held waits in `parked`,
 * by engine name, for a swap back (see the Mixer's swapEngine). An engine this
 * version does not know is no engine.
 */
export function trackSound(partial) {
    const p = partial || {};
    if (p.engine === ENGINE_PERCUSSION) {
        return {
            patchId: null, voiceData: null, engine: ENGINE_PERCUSSION, kit: createKit(p.kit),
            ...parkedSounds(p.parked, ENGINE_PERCUSSION),
        };
    }
    const voiceData = normalizeVoiceData(p.voiceData);
    return {
        patchId: p.patchId || null, voiceData,
        ...(voiceData ? parkedSounds(p.parked, ENGINE_DX7) : {}),
    };
}

/** `{parked}` out of anything, without the engine that is playing; `{}` if nothing waits. */
function parkedSounds(parked, playing) {
    const { [ENGINE_DX7]: patch, [ENGINE_PERCUSSION]: drums } = parked || {};
    const out = {};
    const voiceData = patch && playing !== ENGINE_DX7 ? normalizeVoiceData(patch.voiceData) : null;
    if (voiceData) out[ENGINE_DX7] = { name: nonEmptyName(patch.name, 'Track'), patchId: patch.patchId || null, voiceData };
    if (drums && playing !== ENGINE_PERCUSSION) {
        out[ENGINE_PERCUSSION] = { name: nonEmptyName(drums.name, 'Drums'), kit: createKit(drums.kit) };
    }
    return Object.keys(out).length ? { parked: out } : {};
}

/** Give `track` the sound of `source` in place, whatever it had. */
export function setTrackSound(track, source) {
    delete track.engine;
    delete track.kit;
    delete track.parked;
    return Object.assign(track, trackSound(source));
}

/** Whether a track (or a Mixer entry) has anything to play its notes with. */
export function hasSound(track) {
    return !!track && (track.engine === ENGINE_PERCUSSION || !!track.voiceData);
}

/** The speeds a track may take, as ticks per row: 1 (the Section's pace) up to MAX_DIVIDER (1/16 of it). */
export const MAX_DIVIDER = 16;

/** A track's ticks per row as an integer in range — 1 when unset or invalid. */
export function dividerOf(value) {
    return clampInt(value, 1, MAX_DIVIDER, 1);
}

/** The humanize presets the Tracker head's ≈ button cycles through: off, light, medium, full. */
export const HUMANIZE_LEVELS = [0, 0.25, 0.5, 1];

/**
 * A track's humanize setting: `{timing, velocity}`, each 0–1 (0 = off).
 * Timing is the largest nudge as a fraction of half a row either way;
 * velocity the largest change as a fraction of ±32. Absent or all zero →
 * null (the Player skips the track).
 */
export function humanizeOf(value) {
    if (!value || typeof value !== 'object') return null;
    const timing = clampNum(value.timing, 0, 1, 0);
    const velocity = clampNum(value.velocity, 0, 1, 0);
    if (timing <= 0 && velocity <= 0) return null;
    return { timing, velocity };
}

/**
 * The strip's insert effects: four on/off flags and the parameters behind
 * them. Always complete and always in range, so no reader has to guess what
 * a missing delay time means.
 *
 * The flags and the parameters are deliberately separate. Switching an
 * effect off must not throw away how it was set up — that is the difference
 * between a bypass button and a reset button, and it is also what lets the
 * engine take its fast path without the user losing anything.
 *
 * Built from the tables in fx-params.js rather than spelled out, so adding
 * a parameter there is the whole change.
 */
export function createTrackFx(partial = {}) {
    const p = plainObject(partial);
    const fx = {};
    for (const field of Object.keys(FX_ENABLE_FIELDS)) {
        fx[field] = p[field] === true;
    }
    for (const [field, param] of Object.entries(FX_FIELDS)) {
        const r = FX_RANGES[param];
        fx[field] = clampNum(p[field], r.min, r.max, r.def);
    }
    return fx;
}

/** The project's one shared reverb and one ducker. Same contract. */
export function createProjectFx(partial = {}) {
    const p = plainObject(partial);
    const fx = {};
    for (const [field, param] of Object.entries(FX_GLOBAL_FIELDS)) {
        if (field === 'duckSource') continue;
        const r = FX_GLOBAL_RANGES[param];
        fx[field] = clampNum(p[field], r.min, r.max, r.def);
    }
    // The duck source is a slot number, not a continuous value, so it is
    // validated rather than clamped: clamping would turn a stored 99 into
    // slot 7 and silently boost whatever track happens to be there.
    // Anything that is not a real slot means "nobody is boosted".
    const src = p.duckSource;
    fx.duckSource = Number.isInteger(src) && src >= 0 && src < MAX_SLOTS ? src : -1;
    return fx;
}

/**
 * Voice bytes, in a shape a JSON body can hold.
 *
 * Four shapes reach here. A **base64 string**, which is how patch-model
 * stores `voice_data` and therefore the commonest of the lot — kept as it
 * is, because re-encoding it would only lose fidelity. The `Uint8Array`
 * the synth passes around, and the plain array that comes back out of
 * storage, both of which become arrays. And — the one worth the trouble —
 * `{"0":12,"1":34,...}`, which is what `JSON.stringify` makes of a typed
 * array. That last case is the quiet one: a caller who assigns
 * `track.voiceData = someUint8Array` directly, bypassing this factory, gets
 * a body that works perfectly in memory and loses its patch on the next
 * load. Accepting the object shape means the round trip survives careless
 * assignment instead of punishing it.
 *
 * Anything else becomes null rather than a half-record.
 */
export function normalizeVoiceData(v) {
    if (typeof v === 'string') return v || null;
    if (ArrayBuffer.isView(v)) return Array.from(v);
    let src = v;
    if (!Array.isArray(src)) {
        if (!src || typeof src !== 'object') return null;
        // A stringified typed array: dense keys "0".."n-1" and nothing else.
        const keys = Object.keys(src);
        if (keys.length === 0) return null;
        if (!keys.every((k, i) => k === String(i))) return null;
        src = keys.map(k => src[k]);
    }
    if (src.length === 0) return null;
    const out = [];
    for (const b of src) {
        const n = Math.round(Number(b));
        if (!Number.isFinite(n) || n < 0 || n > 255) return null;
        out.push(n);
    }
    return out;
}

/**
 * A clip is a pattern placed on a track, at `startCol`.
 *
 * Its length is either **its own** — `lengthCols`, what dragging the clip's
 * edge sets, free-form so the clip may end part-way through a repeat — or
 * **its pattern's**: `repeats` whole pattern lengths, which follow the
 * pattern as the pattern grows. Exactly one of the two is stored, so there is
 * never a stale second opinion; `clipCols()` resolves them, because the
 * length of a repeat is not knowable without the pattern and this factory
 * does not have one. Pass `lengthCols: null` to go back to following.
 *
 * A **rest** (`rest: true`) is the lack of a pattern: no `patternId`, always
 * a `lengthCols`. It plays nothing but occupies its columns — the track's
 * timeline, and so where the track loops, runs to its end.
 */
export function createClip(partial = {}) {
    if (partial.rest) {
        return {
            id: partial.id || uid('clip'),
            trackId: partial.trackId || null,
            patternId: null,
            rest: true,
            startCol: clampInt(partial.startCol, 0, MAX_CLIP_COL, 0),
            lengthCols: clampInt(partial.lengthCols, 1, MAX_CLIP_COL, COLS_PER_MEASURE),
        };
    }
    const clip = {
        id: partial.id || uid('clip'),
        trackId: partial.trackId || null,
        patternId: partial.patternId || null,
        startCol: clampInt(partial.startCol, 0, MAX_CLIP_COL, 0),
    };
    if (partial.lengthCols != null) clip.lengthCols = clampInt(partial.lengthCols, 1, MAX_CLIP_COL, COLS_PER_MEASURE);
    else clip.repeats = clampInt(partial.repeats, 1, 256, 1);
    return clip;
}

/**
 * A section: one smaller piece, arranging clips on the project's tracks.
 *
 * `bpm` is **nullable on purpose** — null means "the project's tempo", a
 * number overrides it. That is the difference between a project whose tempo
 * is edited in one place and one where a section was deliberately marked
 * slower, and collapsing the two would lose the distinction. `bpmEnd`,
 * also nullable, is the tempo the section *arrives at*: set, the section
 * ramps linearly from its start tempo to it over its length (a rit. or an
 * accel.); null means it holds its tempo. See `bpmAt()`.
 *
 * Clips are validated for shape but not for their references: a section does
 * not know the project's tracks or patterns. `normalizeProject()` is where
 * orphans are dropped, because that is the first place both are in hand.
 */
export function createSection(partial = {}) {
    const id = partial.id || uid('sec');
    return {
        id,
        name: nonEmptyName(partial.name, 'Section'),
        // What makes the same section recognisable each time it comes round
        // in the piece. Stable per id until the user picks one.
        color: HEX_COLOR.test(partial.color || '') ? partial.color : defaultSectionColor(id),
        bpm: partial.bpm == null ? null : clampInt(partial.bpm, MIN_BPM, MAX_BPM, DEFAULT_BPM),
        bpmEnd: partial.bpmEnd == null ? null : clampInt(partial.bpmEnd, MIN_BPM, MAX_BPM, DEFAULT_BPM),
        clips: (Array.isArray(partial.clips) ? partial.clips : []).map(createClip),
        loop: normalizeLoop(partial.loop),
        // Tracker effects commands, per track, on the section's own
        // timeline (NOT in patterns: a pattern is shared by its
        // placements, and a command can sit in the gap between clips).
        // Always present, even empty: collab's refill deletes what the
        // factory omits.
        fx: normalizeSectionFx(partial.fx),
        created: partial.created || Date.now(),
    };
}

/**
 * The section's effects store: `{ [trackId]: [{row, cmd, arg}] }`, each
 * track's list sorted by row, one command per row. `cmd` is a single
 * letter A–Z; `arg` an integer 0–MAX_FX_ARG. The command set is open —
 * the Player assigns meanings (TODO.md).
 */
function normalizeSectionFx(fx) {
    const out = {};
    if (!fx || typeof fx !== 'object') return out;
    for (const [trackId, list] of Object.entries(fx)) {
        if (!Array.isArray(list)) continue;
        const byRow = new Map();
        for (const e of list) {
            if (!e || typeof e !== 'object') continue;
            const row = clampInt(e.row, 0, 4096 * COLS_PER_MEASURE, NaN);
            const cmd = typeof e.cmd === 'string' && /^[A-Z]$/.test(e.cmd) ? e.cmd : null;
            if (!Number.isFinite(row) || !cmd) continue;
            byRow.set(row, { row, cmd, arg: clampInt(e.arg, 0, MAX_FX_ARG, 0) });
        }
        if (byRow.size) out[trackId] = [...byRow.values()].sort((a, b) => a.row - b.row);
    }
    return out;
}

/** A track's effects commands in `section`, sorted by row (shared array — read only). */
export function sectionFx(section, trackId) {
    return (section && section.fx && section.fx[trackId]) || [];
}

/** The command at `row` of `trackId`, or null. */
export function fxAt(section, trackId, row) {
    return sectionFx(section, trackId).find(e => e.row === row) || null;
}

/**
 * Put a command at `row` of `trackId` (replacing the row's), or clear the
 * row with `entry` null. Returns the stored entry, or null.
 */
export function setSectionFx(section, trackId, row, entry) {
    if (!section.fx) section.fx = {};
    const list = (section.fx[trackId] || []).filter(e => e.row !== row);
    let stored = null;
    if (entry) {
        const cmd = typeof entry.cmd === 'string' && /^[A-Z]$/.test(entry.cmd) ? entry.cmd : null;
        if (!cmd) return null;
        stored = { row, cmd, arg: clampInt(entry.arg, 0, MAX_FX_ARG, 0) };
        list.push(stored);
        list.sort((a, b) => a.row - b.row);
    }
    if (list.length) section.fx[trackId] = list;
    else delete section.fx[trackId];
    return stored;
}

// Section colours: muted, and a different set from the patterns', since a
// section block and the clips inside it are on screen together.
export const SECTION_COLORS = [
    '#7a6fb0', '#4f8fa8', '#5f9a6a', '#a8904a', '#a8664f', '#9a5f86',
    '#5a7fc0', '#8a9a4f', '#4fa89a', '#b07a5a',
];

export function defaultSectionColor(id) {
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return SECTION_COLORS[h % SECTION_COLORS.length];
}

/**
 * One place in the piece: which section plays there. Entries have their own
 * id because a section can be placed many times (a chorus three times is
 * three entries), and each of those is moved, removed or copied on its own.
 */
/** The most passes one block of the piece can stand for. */
export const MAX_ENTRY_REPEATS = 64;

export function createEntry(partial = {}) {
    const p = plainObject(partial);
    const entry = {
        id: p.id ? String(p.id) : uid('ent'),
        sectionId: String(p.sectionId || ''),
    };
    // How many times the section plays in a row at this place: omitted
    // when once, to keep files small.
    const repeats = clampInt(p.repeats, 1, MAX_ENTRY_REPEATS, 1);
    if (repeats > 1) entry.repeats = repeats;
    return entry;
}

/** The passes an entry stands for (1 when it has no `repeats`). */
export function entryRepeats(entry) {
    return clampInt(entry && entry.repeats, 1, MAX_ENTRY_REPEATS, 1);
}

function normalizeLoop(loop) {
    if (!loop || typeof loop !== 'object') return null;
    const start = clampInt(loop.start, 0, 4096, NaN);
    const end = clampInt(loop.end, 0, 4096, NaN);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
    return { start, end };
}

/**
 * A project: the whole piece, and the unit of export.
 *
 * `patches`, `patchNames`, `canvas` and `jobs` are the patch side of the
 * workspace: project-owned, so switching project swaps the whole bench.
 * They are carried **verbatim** — patch-model.js owns their shapes, and
 * teaching two files one schema is how the two mute flags happened.
 *
 * Always goes through `normalizeProject()`, which is what enforces the
 * cross-record invariants (unique slots, no orphan clips) that no single
 * factory can see.
 */
export function createProject(partial = {}) {
    const p = plainObject(partial);
    return normalizeProject({
        schemaVersion: SCHEMA_VERSION,
        id: p.id || uid('prj'),
        name: nonEmptyName(p.name, 'Untitled project'),
        bpm: clampInt(p.bpm, MIN_BPM, MAX_BPM, DEFAULT_BPM),
        // How the piece leans when played (groove.js); omitted when straight.
        ...(grooveOf(p.groove) ? { groove: grooveOf(p.groove) } : {}),
        // The key it is written in (key.js); omitted for C major.
        ...(storedKey(p.key) ? { key: storedKey(p.key) } : {}),
        // Semitones everything but drums sounds higher (soundedMidi); omitted at 0.
        ...(transposeOf(p) ? { transpose: transposeOf(p) } : {}),
        fx: createProjectFx(p.fx),
        tracks: (Array.isArray(p.tracks) ? p.tracks : []).map(createTrack),
        sections: (Array.isArray(p.sections) ? p.sections : []).map(createSection),
        // Absent (a schema-1 project) is not empty: normalizeProject derives
        // it from the sections' order. An empty list is a piece with nothing
        // placed yet.
        arrangement: Array.isArray(p.arrangement) ? p.arrangement.map(createEntry) : undefined,
        patterns: normalizePatterns(p.patterns),
        // Carried verbatim — see above.
        patches: plainObject(p.patches),
        patchNames: plainObject(p.patchNames),
        canvas: plainObject(p.canvas),
        jobs: plainObject(p.jobs),
        // The tags actually used in this project. The full vocabulary is the
        // profile's; an export carries only what it uses, and an import
        // unions them back in.
        tags: normalizeTags(p.tags),
        created: p.created || Date.now(),
        modified: p.modified || Date.now(),
    });
}

/** Patterns are a map keyed by id — they are referenced, not ordered. */
function normalizePatterns(raw) {
    const out = {};
    const src = plainObject(raw);
    for (const key of Object.keys(src)) {
        const pattern = createPattern(src[key]);
        out[pattern.id] = pattern;
    }
    return out;
}

function normalizeTags(raw) {
    const seen = new Set();
    for (const t of Array.isArray(raw) ? raw : []) {
        const s = String(t == null ? '' : t).trim();
        if (s) seen.add(s);
    }
    return [...seen].sort();
}

/**
 * The invariants that need the whole project in hand:
 *
 *   - **One track per slot.** The slot is the channel, so two tracks on one
 *     slot are two voices fighting over one output. Later duplicates are
 *     dropped rather than renumbered: renumbering would silently move a
 *     user's part to another instrument.
 *   - **At most MAX_SLOTS tracks**, for the same reason.
 *   - **Always at least one section.** The UI edits exactly one at a time
 *     (the model carries many), and a project with none has nothing to show.
 *   - **No orphan clips.** A clip whose track or pattern is gone cannot
 *     sound and has nowhere to be drawn.
 *   - **An arrangement**, whose entries all name a section that exists.
 */
export function normalizeProject(project) {
    const bySlot = new Map();
    for (const track of project.tracks) {
        if (bySlot.size >= MAX_SLOTS) break;
        if (!bySlot.has(track.slot)) bySlot.set(track.slot, track);
    }
    project.tracks = [...bySlot.values()].sort((a, b) => a.slot - b.slot);

    // Reached by callers that mutate a project in place as well as by
    // createProject, so neither record can be assumed complete here.

    // Rack-delay rescue: `delayTime`/`delayFeedback` left `FX_FIELDS` and
    // now live on `project.fx` (FX_GLOBAL_FIELDS). A project saved before
    // that move carries them per-track; `createTrackFx` below would wipe
    // them. Read them first — the lowest-numbered track's values seed the
    // rack bus.
    if (!project.fx || project.fx.delayTime === undefined) {
        for (const track of project.tracks) {
            if (track.fx && track.fx.delayTime !== undefined) {
                project.fx = { ...(project.fx || {}), delayTime: track.fx.delayTime };
                if (track.fx.delayFeedback !== undefined) {
                    project.fx.delayFeedback = track.fx.delayFeedback;
                }
                break;
            }
        }
    }

    project.fx = createProjectFx(project.fx);
    for (const track of project.tracks) track.fx = createTrackFx(track.fx);

    // The ducker names a slot, and a slot with no track on it boosts
    // nothing while silently ducking everyone else — which reads as "the
    // mix got quiet" with no visible cause. Drop it instead.
    if (project.fx.duckSource >= 0 &&
        !project.tracks.some(t => t.slot === project.fx.duckSource)) {
        project.fx.duckSource = -1;
    }

    const trackIds = new Set(project.tracks.map(t => t.id));
    for (const section of project.sections) {
        section.clips = section.clips.filter(
            c => trackIds.has(c.trackId) && (c.rest || (c.patternId
                && Object.prototype.hasOwnProperty.call(project.patterns, c.patternId))),
        );
    }
    if (project.sections.length === 0) project.sections = [createSection({ name: 'Section 1' })];

    // The piece. Missing → every section once, in the library's order: how
    // a schema-1 project played. Otherwise entries must name a section that
    // exists and carry an id of their own.
    if (!Array.isArray(project.arrangement)) {
        project.arrangement = project.sections.map(sec => createEntry({ sectionId: sec.id }));
    } else {
        const sectionIds = new Set(project.sections.map(sec => sec.id));
        const seen = new Set();
        project.arrangement = project.arrangement.map(createEntry).filter(e => {
            if (!sectionIds.has(e.sectionId) || seen.has(e.id)) return false;
            seen.add(e.id);
            return true;
        });
    }
    return project;
}

// --- Transposing ---
//
// Heard, not written: patterns keep the notes as entered, and whatever sounds
// one (the sequencer, a key, a note clicked) asks here for its pitch.

/** How far the project is transposed, in semitones: −24…24, 0 for not at all. */
export const transposeOf = (project) => clampInt(project && project.transpose, -MAX_TRANSPOSE, MAX_TRANSPOSE, 0);

/**
 * The pitch `midi` has on `track` (or none). A kit's keys are drums, not
 * pitches, so they stay. What would leave MIDI's 0–127 comes back by octaves.
 */
export function soundedMidi(project, track, midi) {
    if (track && track.engine === ENGINE_PERCUSSION) return midi;
    let m = midi + transposeOf(project);
    while (m > 127) m -= 12;
    while (m < 0) m += 12;
    return m;
}

// --- Tempo ---

/**
 * The tempo a section actually plays at: its own when it has one, the
 * project's otherwise. The single seam tempo automation will grow from, so
 * everything that needs a tempo should ask here rather than reading `bpm`.
 */
export function effectiveBpm(project, section) {
    if (section && section.bpm != null) return section.bpm;
    return project ? project.bpm : DEFAULT_BPM;
}

/**
 * The tempo at column `col` of a section: a straight line from its start
 * tempo (`effectiveBpm`) to `bpmEnd` over the section's length, so the
 * last column plays at `bpmEnd` and anything past the end holds it. A
 * section without `bpmEnd` — or without length — is its start tempo
 * throughout. Not rounded: the clock takes fractional BPM.
 */
export function bpmAt(project, section, col) {
    const start = effectiveBpm(project, section);
    if (!section || section.bpmEnd == null) return start;
    const len = sectionLengthCols(project, section);
    if (len <= 1) return start;
    const t = Math.max(0, Math.min(1, (col || 0) / (len - 1)));
    return start + (section.bpmEnd - start) * t;
}

// --- Lookups ---

export const getPattern = (project, id) => project.patterns[id] || null;
export const getTrack = (project, id) => project.tracks.find(t => t.id === id) || null;
export const getTrackBySlot = (project, slot) => project.tracks.find(t => t.slot === slot) || null;
export const getSection = (project, id) => project.sections.find(s => s.id === id) || null;

// --- Geometry ---

export function patternCols(pattern) {
    return (pattern ? pattern.measures : 1) * COLS_PER_MEASURE;
}

/**
 * Where a clip sits, in columns: [startCol, endCol). Needs the pattern, which
 * is what a repeat's length is measured in. Returns null when the pattern is
 * missing (a dangling reference).
 */
export function clipCols(clip, pattern) {
    if (clip && clip.rest) return { startCol: clip.startCol, endCol: clip.startCol + clip.lengthCols };
    if (!clip || !pattern) return null;
    const len = clip.lengthCols != null ? clip.lengthCols : patternCols(pattern) * clip.repeats;
    return { startCol: clip.startCol, endCol: clip.startCol + len };
}

/** How many times a clip plays its pattern — fractional for a cut-short one. */
export function clipRepeats(clip, pattern) {
    const span = clipCols(clip, pattern);
    if (!span || !pattern) return 0;
    return (span.endCol - span.startCol) / patternCols(pattern);
}

/** Section length in columns — the furthest clip end, 0 when empty. */
export function sectionLengthCols(project, section) {
    let end = 0;
    for (const clip of section.clips) {
        const span = clipCols(clip, getPattern(project, clip.patternId));
        if (span && span.endCol > end) end = span.endCol;
    }
    return end;
}

/**
 * Section length in whole measures — the bar the furthest clip ends in, so a
 * clip finishing mid-bar still gets a whole bar of grid to sit on.
 */
export function sectionLength(project, section) {
    return Math.ceil(sectionLengthCols(project, section) / COLS_PER_MEASURE);
}

// --- Mutators ---
//
// These mutate and return; the caller persists (project-store.js debounces
// the write, so a mutator never needs to think about it).

/**
 * The clip already occupying any column `clip` wants, on the same track. One
 * clip per track per column: tracks are monophonic timelines, so two clips in
 * the same place would mean two patterns on one voice.
 */
export function findClipOverlap(project, section, clip, ignoreClipId) {
    const span = clipCols(clip, getPattern(project, clip.patternId));
    if (!span) return null;
    for (const other of section.clips) {
        if (other.id === clip.id || other.id === ignoreClipId) continue;
        if (other.trackId !== clip.trackId) continue;
        const otherSpan = clipCols(other, getPattern(project, other.patternId));
        if (!otherSpan) continue;
        if (span.startCol < otherSpan.endCol && otherSpan.startCol < span.endCol) return other;
    }
    return null;
}

/** Add a clip to a section, refusing an overlap. Returns the clip. */
export function addClip(project, section, partial) {
    const clip = createClip(partial);
    if (!clip.rest && !clip.patternId) throw new Error('Clip has no pattern');
    if (!getTrack(project, clip.trackId)) throw new Error('Clip has no track');
    if (!clip.rest && !getPattern(project, clip.patternId)) throw new Error('Clip pattern is missing');
    if (findClipOverlap(project, section, clip)) throw new Error('Clip overlaps');
    section.clips.push(clip);
    return clip;
}

/**
 * Asking for `repeats` is asking the clip to follow its pattern again, so a
 * length of its own has to go. Needed because the changes are spread over the
 * existing record, where a leftover `lengthCols` would win silently.
 */
function canonicalChanges(changes) {
    const next = { ...changes };
    if (next.repeats != null && next.lengthCols === undefined) next.lengthCols = null;
    return next;
}

/** Move/resize an existing clip, refusing an overlap. Returns the clip. */
export function updateClip(project, section, clipId, changes) {
    const clip = section.clips.find(c => c.id === clipId);
    if (!clip) throw new Error('Clip not found');
    const next = createClip({ ...clip, ...canonicalChanges(changes), id: clip.id });
    if (!getTrack(project, next.trackId)) throw new Error('Clip has no track');
    if (!next.rest && !getPattern(project, next.patternId)) throw new Error('Clip pattern is missing');
    if (findClipOverlap(project, section, next, clipId)) throw new Error('Clip overlaps');
    // Assigned key by key, after clearing both length spellings: exactly one
    // is ever stored, and a leftover would be a stale opinion.
    delete clip.lengthCols;
    delete clip.repeats;
    Object.assign(clip, next);
    return clip;
}

/**
 * Where everything lands when clip `clipId` is dragged or stretched to
 * `to` = `{startCol?, trackId?, lengthCols?}` and **pushes** the clips it
 * runs into on the destination track instead of being refused.
 *
 * The clips are split by `pivot` — the clip's own start on its own track
 * (so a move down pushes what was below it, a move up what was above),
 * the dropped start on another track. **Down**: each clip hit starts
 * where the previous one now ends; a gap absorbs the push, and a **rest**
 * shrinks from its top (its end, the loop point, stays) and disappears
 * once passed, the rest of the push carrying on below it. **Up**: only the
 * room above can be used — gaps, and rests shrinking from their bottom — so
 * the start is clamped where everything above sits packed from column 0.
 *
 * Pure: returns `{ startCol, lengthCols, moves: [{id, startCol, lengthCols?}],
 * removes: [id] }` (the clamped target, and what happens to the others), or
 * null when the clip does not exist. `applyPush` commits it.
 */
export function planPush(project, section, clipId, to = {}) {
    const clip = section.clips.find(c => c.id === clipId);
    if (!clip) return null;
    const own = clipCols(clip, getPattern(project, clip.patternId));
    if (!own) return null;
    const trackId = to.trackId || clip.trackId;
    const len = to.lengthCols != null ? to.lengthCols : own.endCol - own.startCol;
    let start = Math.max(0, to.startCol != null ? to.startCol : clip.startCol);
    const sameTrack = trackId === clip.trackId;
    const others = section.clips
        .filter(c => c.id !== clip.id && c.trackId === trackId)
        .map(c => ({ c, span: clipCols(c, getPattern(project, c.patternId)) }))
        .filter(o => o.span)
        .sort((a, b) => a.span.startCol - b.span.startCol);
    const pivot = sameTrack ? clip.startCol : start;
    const above = others.filter(o => o.span.startCol < pivot);
    const below = others.filter(o => o.span.startCol >= pivot);

    // Up: no further than everything above packed from the top, rests gone.
    const packed = above.reduce((n, o) => n + (o.c.rest ? 0 : o.span.endCol - o.span.startCol), 0);
    start = Math.max(start, packed);

    const moves = [];
    const removes = [];
    let cursor = start;
    for (let i = above.length - 1; i >= 0; i--) {
        const { c, span } = above[i];
        if (span.endCol <= cursor) break;
        if (c.rest) {
            if (cursor > span.startCol) moves.push({ id: c.id, startCol: span.startCol, lengthCols: cursor - span.startCol });
            else removes.push(c.id);
            cursor = Math.min(cursor, span.startCol);
        } else {
            const at = cursor - (span.endCol - span.startCol);
            moves.push({ id: c.id, startCol: at });
            cursor = at;
        }
    }
    cursor = start + len;
    for (const { c, span } of below) {
        if (span.startCol >= cursor) break;
        if (c.rest) {
            if (cursor < span.endCol) {
                moves.push({ id: c.id, startCol: cursor, lengthCols: span.endCol - cursor });
                cursor = span.endCol;
            } else removes.push(c.id);
        } else {
            moves.push({ id: c.id, startCol: cursor });
            cursor += span.endCol - span.startCol;
        }
    }
    return { trackId, startCol: start, lengthCols: len, moves, removes };
}

/**
 * Commit a `planPush`: the dragged clip gets `changes` (its new start,
 * track or length, as the caller spells them) with `startCol` replaced by
 * the plan's clamped one, the others move. Ordered so no step overlaps:
 * removals, then each pushed clip from the far end inwards, then the clip.
 */
export function applyPush(project, section, clipId, plan, changes) {
    for (const id of plan.removes) removeClip(section, id);
    const dist = (m) => Math.abs(m.startCol - plan.startCol);
    const ordered = [...plan.moves].sort((a, b) => dist(b) - dist(a));
    for (const m of ordered) {
        const { id, ...rest } = m;
        updateClip(project, section, id, rest);
    }
    const next = { ...changes };
    if ('startCol' in next) next.startCol = plan.startCol;
    return updateClip(project, section, clipId, next);
}

export function removeClip(section, clipId) {
    const i = section.clips.findIndex(c => c.id === clipId);
    if (i < 0) return false;
    section.clips.splice(i, 1);
    return true;
}

/**
 * Add a track on the first free slot, or on `partial.slot` when it is free.
 * Returns null when the project is full or the asked-for slot is taken —
 * a refusal the caller can report, rather than a silent reassignment.
 */
export function addTrack(project, partial = {}) {
    const taken = new Set(project.tracks.map(t => t.slot));
    let slot = partial.slot;
    if (slot == null) {
        slot = 0;
        while (slot < MAX_SLOTS && taken.has(slot)) slot++;
    }
    if (slot >= MAX_SLOTS || taken.has(slot)) return null;
    const track = createTrack({ ...partial, slot });
    project.tracks.push(track);
    project.tracks.sort((a, b) => a.slot - b.slot);
    return track;
}

/**
 * Move a track to another slot, **swapping** with whatever is there.
 *
 * The slot is the channel, the Mixer strip and the patch all at once, so
 * this is "play this part on that instrument". If the target is taken,
 * the two parts trade instruments — which loses nothing and is the same
 * rule the Mixer already applies when a voice is dropped on an occupied
 * strip.
 *
 * Assigning the slot directly is the trap this exists to close: two
 * tracks on one slot is two voices fighting over one channel, and
 * `normalizeProject()` resolves it by **dropping** one — along with its
 * clips, in every section.
 *
 * @returns {boolean} whether anything moved
 */
export function setTrackSlot(project, trackId, slot) {
    const next = clampInt(slot, 0, MAX_SLOTS - 1, NaN);
    if (!Number.isFinite(next)) return false;
    const track = getTrack(project, trackId);
    if (!track || track.slot === next) return false;
    const occupant = project.tracks.find(t => t.slot === next);
    if (occupant) occupant.slot = track.slot;
    track.slot = next;
    project.tracks.sort((a, b) => a.slot - b.slot);
    return true;
}

/**
 * Removing a track takes its clips **in every section** with it — they cannot
 * sound without it. Project-level tracks are exactly why this has to sweep
 * the whole project rather than one arrangement.
 */
export function removeTrack(project, trackId) {
    const i = project.tracks.findIndex(t => t.id === trackId);
    if (i < 0) return false;
    project.tracks.splice(i, 1);
    for (const section of project.sections) {
        section.clips = section.clips.filter(c => c.trackId !== trackId);
    }
    return true;
}

/** Add a pattern to the project's library. Returns the stored record. */
/**
 * The name a new pattern gets: the section's name, the track's slot number
 * (1-based, as the heads show it), `_`, and the next free index for that
 * pair — all caps, whitespace dropped: INTRO1_1, INTRO1_2, DROP3_10. The
 * index is one past the highest already in the library under that prefix,
 * so deleting or renaming a pattern never makes a name come round twice
 * while a later one still exists.
 */
export function defaultPatternName(project, section, slot) {
    const base = String(section && section.name || 'Section').replace(/\s+/g, '').toUpperCase() || 'SECTION';
    const prefix = base + (clampInt(slot, 0, MAX_SLOTS - 1, 0) + 1) + '_';
    let max = 0;
    for (const p of Object.values(project.patterns || {})) {
        const name = String(p.name || '').toUpperCase();
        if (!name.startsWith(prefix)) continue;
        const rest = name.slice(prefix.length);
        if (/^\d+$/.test(rest)) max = Math.max(max, parseInt(rest, 10));
    }
    return prefix + (max + 1);
}

export function addPattern(project, partial = {}) {
    // A new pattern without a colour of its own takes the least-used one in
    // the project, searching from its id's hash: with twelve colours two
    // hashed ids clash one time in twelve, and two fresh patterns painted
    // alike read as one. A colour that was passed (a copy) is kept.
    const id = partial.id || uid('pat');
    const color = HEX_COLOR.test(partial.color) ? partial.color
        : leastUsedPatternColor(project, id);
    const pattern = createPattern({ ...partial, id, color });
    project.patterns[pattern.id] = pattern;
    return pattern;
}

/**
 * Fork a pattern for one section: a copy of it (same notes, kind, colour,
 * measures), and every clip of *this* section that placed the original now
 * places the copy. Other sections keep the original. This is how a
 * duplicated section drifts apart in content, not just in placement: the
 * pattern in the copy becomes "similar but separate". Named by the usual
 * default rule for the first clip's slot unless `name` is given. `null` if
 * the pattern or the section is not here, or the section does not place it.
 */
export function forkPattern(project, section, patternId, name) {
    const src = project.patterns[patternId];
    if (!src || !section || !project.sections.includes(section)) return null;
    const clips = section.clips.filter(c => c.patternId === patternId);
    if (clips.length === 0) return null;
    const trackById = new Map(project.tracks.map(t => [t.id, t]));
    const first = trackById.get(clips[0].trackId);
    const copy = addPattern(project, {
        ...src, id: undefined, created: undefined, modified: undefined,
        name: name || defaultPatternName(project, section, first ? first.slot : 0),
    });
    for (const c of clips) c.patternId = copy.id;
    return copy;
}

/**
 * Remove a pattern and every clip that placed it, in every section. Use
 * `patternUsage()` first if the user should be asked.
 */
export function removePattern(project, patternId) {
    if (!Object.prototype.hasOwnProperty.call(project.patterns, patternId)) return false;
    delete project.patterns[patternId];
    for (const section of project.sections) {
        section.clips = section.clips.filter(c => c.patternId !== patternId);
    }
    return true;
}

/** Ids of the sections that place a pattern — the delete confirmation. */
export function patternUsage(project, patternId) {
    return project.sections
        .filter(s => s.clips.some(c => c.patternId === patternId))
        .map(s => s.id);
}

// --- Sections and the piece ---
//
// `project.sections` is the **library**: every section, used in the piece
// or not, in the order the picker lists them. `project.arrangement` is the
// **piece**: the order they play in, where a section can come round any
// number of times (a chorus) or not at all. Editing a section changes it
// everywhere it is placed.

/** The entry ids that place a section, in piece order. */
export function sectionUsage(project, sectionId) {
    return project.arrangement.filter(e => e.sectionId === sectionId).map(e => e.id);
}

const entryIndex = (project, entryId) => project.arrangement.findIndex(e => e.id === entryId);

/**
 * A new section in the library. Placed at the end of the piece too unless
 * `{ place: false }` — new sections are normally meant to be heard.
 */
export function addSection(project, partial = {}, { place = true } = {}) {
    const section = createSection({
        name: `Section ${project.sections.length + 1}`,
        ...partial,
    });
    project.sections.push(section);
    if (place) project.arrangement.push(createEntry({ sectionId: section.id }));
    return section;
}

/** A section's copy: same tempo, loop and clips (new clip records, same patterns). */
function copyOf(src) {
    return createSection({
        name: `${src.name} copy`,
        bpm: src.bpm, bpmEnd: src.bpmEnd,
        loop: src.loop ? { ...src.loop } : null,
        clips: src.clips.map(c => createClip({ ...c, id: undefined })),
    });
}

/**
 * A copy of a section: right after it in the library, and placed in the
 * piece right after the original's first entry (at the end if the original
 * is not placed). Each clip is a new record pointing at the *same* pattern,
 * since patterns are the project's library and a section only places them
 * (editing a pattern changes it in both sections, as it does in two clips of
 * one section). Named `<name> copy`. `null` if the section is not here.
 */
export function duplicateSection(project, sectionId) {
    const i = project.sections.findIndex(s => s.id === sectionId);
    if (i < 0) return null;
    const copy = copyOf(project.sections[i]);
    project.sections.splice(i + 1, 0, copy);
    const first = project.arrangement.findIndex(e => e.sectionId === sectionId);
    const entry = createEntry({ sectionId: copy.id });
    if (first < 0) project.arrangement.push(entry);
    else project.arrangement.splice(first + 1, 0, entry);
    return copy;
}

/**
 * Make a copy of the section at one place in the piece, and put the copy
 * there instead: "this chorus is different". The other entries keep the
 * original. The copy goes right after the original in the library.
 * Returns the copy, or `null` if the entry is not here.
 */
export function copyEntry(project, entryId) {
    const entry = project.arrangement[entryIndex(project, entryId)];
    if (!entry) return null;
    const i = project.sections.findIndex(s => s.id === entry.sectionId);
    if (i < 0) return null;
    const copy = copyOf(project.sections[i]);
    project.sections.splice(i + 1, 0, copy);
    entry.sectionId = copy.id;
    return copy;
}

/**
 * Place a section in the piece at index `at` (default: the end). The same
 * section may be placed any number of times. Returns the entry, or `null`
 * if the section is not here.
 */
export function placeSection(project, sectionId, at = project.arrangement.length) {
    if (!getSection(project, sectionId)) return null;
    const entry = createEntry({ sectionId });
    const to = clampInt(at, 0, project.arrangement.length, project.arrangement.length);
    project.arrangement.splice(to, 0, entry);
    return entry;
}

/** Move an entry to index `to` in the piece (clamped). */
export function moveEntry(project, entryId, to) {
    const i = entryIndex(project, entryId);
    if (i < 0) return false;
    const j = clampInt(to, 0, project.arrangement.length - 1, i);
    if (i === j) return false;
    const [e] = project.arrangement.splice(i, 1);
    project.arrangement.splice(j, 0, e);
    return true;
}

/**
 * How many times an entry plays its section in a row (clamped to
 * 1..MAX_ENTRY_REPEATS). False if the entry is not here or nothing changed.
 */
export function setEntryRepeats(project, entryId, n) {
    const entry = project.arrangement[entryIndex(project, entryId)];
    if (!entry) return false;
    const next = clampInt(n, 1, MAX_ENTRY_REPEATS, entryRepeats(entry));
    if (next === entryRepeats(entry)) return false;
    if (next > 1) entry.repeats = next;
    else delete entry.repeats;
    return true;
}

/** Take an entry out of the piece. The section stays in the library. */
export function removeEntry(project, entryId) {
    const i = entryIndex(project, entryId);
    if (i < 0) return false;
    project.arrangement.splice(i, 1);
    return true;
}

/**
 * The piece: every entry end to end, each starting on the bar after the
 * previous one ends (sections are whole bars long when played, as a section
 * alone is). Empty sections take no room. `startCol` is where each begins
 * in the piece; `total` is the piece's length. A section placed twice is
 * two parts. An entry with `repeats` is one part `repeats` passes long:
 * `passCols` is one pass, `endCol - startCol` all of them.
 */
export function pieceLayout(project) {
    const parts = [];
    let at = 0;
    for (const entry of project.arrangement || []) {
        const section = getSection(project, entry.sectionId);
        if (!section) continue;
        const passCols = Math.ceil(sectionLengthCols(project, section) / COLS_PER_MEASURE) * COLS_PER_MEASURE;
        const repeats = entryRepeats(entry);
        const cols = passCols * repeats;
        parts.push({ entry, section, startCol: at, endCol: at + cols, passCols, repeats });
        at += cols;
    }
    return { parts, total: at };
}

/**
 * Remove a section from the library, and every place it has in the piece.
 * A project always has a section, so the last one cannot be removed.
 */
export function removeSection(project, sectionId) {
    if (project.sections.length <= 1) return false;
    const i = project.sections.findIndex(s => s.id === sectionId);
    if (i < 0) return false;
    project.sections.splice(i, 1);
    project.arrangement = project.arrangement.filter(e => e.sectionId !== sectionId);
    return true;
}

/**
 * Which tracks may sound: the soloed ones if any are soloed, otherwise the
 * unmuted ones. Solo wins over mute on the same track (soloing a muted track
 * is how you audition it). One list now, where there used to be this rule in
 * the sequencer and a second, separate one in the mixer's volume maths.
 */
export function audibleTracks(tracks) {
    const soloed = tracks.filter(t => t.solo);
    return soloed.length > 0 ? soloed : tracks.filter(t => !t.mute);
}

/**
 * The gain a track's channel should actually be given: its own volume, or
 * zero when something else is soloed or it is muted. The engine-facing half
 * of `audibleTracks()`, kept beside it so the two can never disagree.
 */
export function effectiveVolume(tracks, track) {
    return audibleTracks(tracks).includes(track) ? track.volume : 0;
}
