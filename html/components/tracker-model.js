// Tracker model — the pure half of the Tracker tab.
//
// The tracker is the Section editor on steroids: rows are the edited
// section's sixteenths, columns are the project's tracks, and each track
// splits into monophonic **sub-lanes**. A pattern's notes carry no voice
// and, until the tracker looked at them, no lane either: a chord in the
// piano roll is just notes that overlap. So lanes are **derived**, and the
// result is stored on the notes (`note.lane`, omitted for 0) so a note
// keeps its lane from one look to the next.
//
// Derivation honours a stored lane while that lane is free, so notes do
// not hop between lanes as the pattern is edited around them. Only a note
// whose lane is taken (or that never had one) moves, and it takes the
// lowest free lane. **Nothing is ever stolen**: the view has two modes per
// track — *expanded* shows as many sub-lanes as the busiest moment needs,
// *compact* folds the track into one column where a cell holding several
// events shows the first plus a `+` (the rest go in a tooltip). Either
// way, what is shown is the truth about what plays.
//
// The mapping between a lane of notes and a tracker column is exact both
// ways, so switching between the roll and the tracker never changes data:
//   - a note shows at its start row and holds until its end;
//   - its end shows as an OFF unless something else explains it — the next
//     note in the lane starting right there (legato), the end of the
//     pattern, or the end of the clip;
//   - typing a note cuts whatever sounds in the lane there, and the new
//     note inherits the rest of it (an OFF below stays where it was);
//   - typing OFF cuts the sounding note there;
//   - clearing a note gives its time back to the note it had cut short.
//
// **Cells** (beat-grid.js). A cell is a row, or a step of a beat divided into
// triplets; every `col` here is where one begins, in rows, so in such a beat
// it has a fraction. A note belongs to the cell it starts in and holds its
// lane to the end of the one it ends in, so a lane never has two notes in one
// cell, whatever the grid was when they were put there.
//
// Pure: no DOM, no session, no storage. The edit operations mutate the
// pattern's `notes` array in place, the way the piano roll does, and leave
// committing to the caller (session.touchPattern).

import {
    MAX_LANES, COLS_PER_MEASURE, clipCols, patternCols, getPattern, findClipOverlap,
} from './project-model.js';
import { onTick, startOf, endOf, lengthOf, place, inTime, cellAt, cellFrom, cellTo, cellsOn } from './beat-grid.js';

export { MAX_LANES };

const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];

/** Tracker spelling: middle C (60) is `C-4`, its sharp `C#4`. */
export function noteName(midi) {
    const m = Math.round(Number(midi));
    if (!Number.isFinite(m) || m < 0 || m > 127) return '???';
    return NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);
}

const storedLane = (n) => (Number.isInteger(n.lane) && n.lane > 0 ? n.lane : 0);
/** The cell a note starts in, and where the last one it sounds in ends. */
const startCell = (pattern, n) => cellFrom(pattern, startOf(n));
const endCell = (pattern, n) => cellTo(pattern, endOf(n));
/** End it there, or as early as it can. */
const endAt = (n, to) => place(n, startOf(n), to);

/**
 * Spread `notes` over monophonic lanes — as many as the busiest moment
 * needs. Notes are taken in time order; at one start, notes with a stored
 * lane go first (they have a claim), then by pitch, low to high.
 *
 * @param {object} pattern
 * @returns {{
 *   lane: Map<object, number>,   // every note → its lane
 *   needed: number,              // sub-lanes an expanded view must show
 * }}
 */
export function deriveLanes(pattern) {
    const cell = new Map(pattern.notes.map(n => [n, startCell(pattern, n)]));
    const order = [...pattern.notes].sort((a, b) =>
        cell.get(a) - cell.get(b)
        || (('lane' in b) - ('lane' in a))
        || inTime(a, b));
    const lane = new Map();
    const holder = [];              // the note sounding in each lane; grows as chords demand
    let needed = 0;

    for (const n of order) {
        for (let l = 0; l < holder.length; l++) {
            if (holder[l] && endCell(pattern, holder[l]) <= cell.get(n)) holder[l] = null;
        }
        let pick = -1;
        const want = storedLane(n);
        if (!holder[want]) pick = want;
        if (pick < 0) pick = holder.findIndex(h => !h);
        if (pick < 0) pick = holder.length;
        holder[pick] = n;
        lane.set(n, pick);
        needed = Math.max(needed, pick + 1);
    }
    return { lane, needed };
}

/**
 * Write a derivation onto the notes: `lane` for lanes 1 to MAX_LANES − 1,
 * absent for 0. Lanes past the storable cap are left unstored — they are
 * re-derived the same way next time.
 * @returns {number} how many notes changed
 */
export function applyLanes(notes, derived) {
    let changed = 0;
    for (const n of notes) {
        const d = derived.lane.get(n) || 0;
        const l = d < MAX_LANES ? d : 0;
        if (storedLane(n) === l && (l > 0 || !('lane' in n))) continue;
        if (l > 0) n.lane = l; else delete n.lane;
        changed++;
    }
    return changed;
}

/**
 * Derive and store in one go. `fresh` forgets the stored lanes first, so
 * the pattern packs into the fewest lanes it can — what the tracker does
 * once the user has stopped typing (lanes must not move under the cursor
 * mid-entry, but should not stay sparse for ever either).
 */
export function relane(pattern, { fresh = false } = {}) {
    if (fresh) {
        const before = pattern.notes.map(storedLane);
        for (const n of pattern.notes) delete n.lane;
        applyLanes(pattern.notes, deriveLanes(pattern));
        return pattern.notes.filter((n, i) => storedLane(n) !== before[i]).length;
    }
    return applyLanes(pattern.notes, deriveLanes(pattern));
}

/**
 * Doubled notes: two or more note-ons of one pitch at one moment (each in its
 * own lane) are to become one — the left-most, in the lane it is shown
 * in — holding until the furthest of their note-offs. Unless the kept
 * note's lane has another note-on before that: then every one of their
 * note-offs is dropped and the note holds until that note-on (legato).
 * Lanes are as shown, i.e. as derived from the notes now.
 *
 * A note the evicted double had cut short keeps its own end, so it still
 * stops there — now with an OFF, where the double was.
 *
 * Pure: says what mergeDuplicates would do, so the view can show it.
 * @returns {{ merges: Array<{keep, gone: object[], dur: number}>, gone: Set<object> }}
 */
export function findDuplicates(pattern) {
    const d = deriveLanes(pattern);
    const groups = new Map();
    for (const n of pattern.notes) {
        const k = startOf(n) + ':' + n.midi;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(n);
    }
    const merges = [];
    const gone = new Set();
    for (const g of groups.values()) {
        if (g.length < 2) continue;
        g.sort((a, b) => d.lane.get(a) - d.lane.get(b));
        merges.push({ keep: g[0], gone: g.slice(1), dur: onTick(Math.max(...g.map(endOf)) - startOf(g[0])) });
        for (const n of g.slice(1)) gone.add(n);
    }
    // Only notes that stay can cut the kept one short.
    for (const m of merges) {
        const lane = d.lane.get(m.keep);
        const from = startOf(m.keep);
        let to = from + m.dur;
        for (const o of pattern.notes) {
            const c = startCell(pattern, o);
            if (!gone.has(o) && o !== m.keep && d.lane.get(o) === lane && c > from) to = Math.min(to, c);
        }
        m.dur = onTick(to - from);
    }
    return { merges, gone };
}

/**
 * Do it: the kept notes get their lengths, the doubles are taken out in
 * place (the roll holds the same array). What the tracker does once typing
 * has stopped.
 * @returns {Array<{keep, gone, dur}>} the merges made
 */
export function mergeDuplicates(pattern) {
    const { merges, gone } = findDuplicates(pattern);
    if (gone.size === 0) return merges;
    for (const m of merges) endAt(m.keep, startOf(m.keep) + m.dur);
    for (let i = pattern.notes.length - 1; i >= 0; i--) {
        if (gone.has(pattern.notes[i])) pattern.notes.splice(i, 1);
    }
    return merges;
}

/**
 * Can `patternId` grow to `measures` without any clip playing it running
 * into the next clip on its track, in any section? A clip spelled in
 * repeats grows with its pattern; one cut to a column count does not.
 * A **rest** is not in the way: it gives way (`giveWay`), shrinking from
 * its top, as it does to a clip lengthened into it in the Section pane.
 * @returns {string|null} why not, or null when it can
 */
export function growBlocker(project, patternId, measures) {
    const pattern = getPattern(project, patternId);
    if (!pattern) return 'the pattern is gone';
    const shadow = { ...project, patterns: { ...project.patterns, [patternId]: { ...pattern, measures } } };
    for (const s of project.sections || []) {
        const section = { ...s, clips: s.clips.filter(c => !c.rest) };
        for (const clip of section.clips) {
            if (clip.patternId !== patternId) continue;
            if (findClipOverlap(shadow, section, clip, clip.id)) {
                return `a longer "${pattern.name}" would run into the next clip in "${section.name}"`;
            }
        }
    }
    return null;
}

/**
 * Make room for `patternId` growing to `measures` (checked first with
 * `growBlocker`): every rest a growing placement now runs into shrinks from
 * its top — its end, where the track loops, stays — and goes once passed.
 * Mutates the project (call inside a session update) unless `dryRun`.
 * @returns {number} how many rests change
 */
export function giveWay(project, patternId, measures, { dryRun = false } = {}) {
    const pattern = getPattern(project, patternId);
    if (!pattern) return 0;
    const grown = { ...pattern, measures };
    let n = 0;
    for (const section of project.sections || []) {
        for (const clip of section.clips.filter(c => c.patternId === patternId && c.repeats != null)) {
            const end = clipCols(clip, grown).endCol;
            for (const rest of section.clips.filter(c => c.rest && c.trackId === clip.trackId
                && c.startCol >= clip.startCol && c.startCol < end)) {
                n++;
                if (dryRun) continue;
                const restEnd = rest.startCol + rest.lengthCols;
                if (restEnd > end) { rest.lengthCols = restEnd - end; rest.startCol = end; }
                else section.clips.splice(section.clips.indexOf(rest), 1);
            }
        }
    }
    return n;
}

/** Measures a pattern needs so that column `col` is inside it. */
export function measuresFor(col) {
    return Math.floor(col / COLS_PER_MEASURE) + 1;
}

/**
 * Move a note into the cell at `start` in its pattern, keeping its lane, its
 * ticks where they fit, and as much of its length as still does.
 * @returns {boolean} false when `start` is outside the pattern
 */
export function moveNote(pattern, note, start) {
    const len = patternCols(pattern);
    if (!(start >= 0 && start < len)) return false;
    landIn(pattern, note, start, len);
    sortNotes(pattern);
    return true;
}

// --- The section, as the tracker shows it ---

function trackClips(section, track) {
    return (section ? section.clips : [])
        .filter(c => c.trackId === track.id)
        .sort((a, b) => a.startCol - b.startCol);
}

/**
 * Sub-lanes to show for `track`: one when compact, else what the busiest
 * pattern placed on it needs.
 */
export function trackLaneCount(project, section, track) {
    if (track.compact) return 1;
    let n = 1;
    for (const clip of trackClips(section, track)) {
        const p = getPattern(project, clip.patternId);
        if (p) n = Math.max(n, deriveLanes(p).needed);
    }
    return n;
}

/**
 * Lay out one track of the section: its clips as blocks, and every note of
 * every repeat as an event at its absolute column.
 *
 * Event fields: `col`/`end` (absolute, by cells, end exclusive, cut at the clip's
 * end), `lane`, `midi`, `off` (an OFF row shows at `end`), and
 * `clip`/`pattern`/`note`/`patternCol` for the editor to write back through.
 */
export function expandTrack(project, section, track) {
    const blocks = [];
    const events = [];
    const rests = [];
    const derivedCache = new Map();
    let lastEnd = -1;
    let last = null;
    for (const clip of trackClips(section, track)) {
        if (clip.rest) {
            const span = clipCols(clip, null);
            rests.push({ clip, startCol: span.startCol, endCol: span.endCol, final: false });
        }
        const span0 = clipCols(clip, getPattern(project, clip.patternId));
        if (span0 && span0.endCol > lastEnd) { lastEnd = span0.endCol; last = clip; }
    }
    // The **final** rest: the track's last clip, so its end is where the track loops.
    for (const r of rests) if (r.clip === last) r.final = true;
    for (const clip of trackClips(section, track)) {
        const pattern = getPattern(project, clip.patternId);
        const span = clipCols(clip, pattern);
        if (!pattern || !span) continue;
        blocks.push({ clip, pattern, startCol: span.startCol, endCol: span.endCol });

        if (!derivedCache.has(pattern.id)) derivedCache.set(pattern.id, deriveLanes(pattern));
        const d = derivedCache.get(pattern.id);
        const len = patternCols(pattern);
        // Legato: a note in the lane starting exactly where another ends.
        const starts = new Set(pattern.notes.map(n => d.lane.get(n) + ':' + startCell(pattern, n)));

        for (let base = span.startCol; base < span.endCol; base += len) {
            for (const n of pattern.notes) {
                const cell = cellAt(pattern, startOf(n));
                const col = onTick(base + cell.from);
                if (col >= span.endCol) continue;
                const l = d.lane.get(n);
                const ends = endCell(pattern, n);
                const natural = onTick(base + ends);
                const end = Math.min(natural, span.endCol);
                const off = natural < span.endCol
                    && ends < len
                    && !starts.has(l + ':' + ends);
                events.push({
                    col, end, lane: l, midi: n.midi, off,
                    clip, pattern, note: n, patternCol: cell.from,
                });
            }
        }
    }
    events.sort((a, b) => a.col - b.col || a.lane - b.lane);
    return { lanes: trackLaneCount(project, section, track), blocks, events, rests };
}

/**
 * Fold a track's events into one column — the compact view. A cell is
 * everything that happens at one row: notes starting there, and OFFs
 * landing there (only those not swallowed by a note starting in the same
 * cell — the note already says the lane changed hands).
 *
 * @returns {Map<number, {starts: Array, offs: Array}>} by absolute column
 */
export function compactCells(events) {
    const cells = new Map();
    const cell = (col) => {
        if (!cells.has(col)) cells.set(col, { starts: [], offs: [] });
        return cells.get(col);
    };
    for (const e of events) cell(e.col).starts.push(e);
    for (const e of events) {
        if (!e.off) continue;
        const c = cell(e.end);
        if (!c.starts.some(s => s.lane === e.lane)) c.offs.push(e);
    }
    for (const c of cells.values()) c.starts.sort((a, b) => a.lane - b.lane);
    return cells;
}

/**
 * The clip under absolute column `col` on `track`, and where in its pattern
 * that falls. Null when the track has nothing there.
 */
export function locate(project, section, track, col) {
    for (const clip of trackClips(section, track)) {
        const pattern = getPattern(project, clip.patternId);
        const span = clipCols(clip, pattern);
        if (!pattern || !span || col < span.startCol || col >= span.endCol) continue;
        return { clip, pattern, patternCol: onTick((col - span.startCol) % patternCols(pattern)) };
    }
    return null;
}

// --- Editing a pattern, tracker-style ---
//
// Each operation first freezes the current derivation onto the notes: what
// is edited is exactly what the user sees, and the notes around the edit
// keep their lanes.

function freeze(pattern) {
    const d = deriveLanes(pattern);
    applyLanes(pattern.notes, d);
    return d;
}

function inLane(pattern, d, lane) {
    return pattern.notes.filter(n => d.lane.get(n) === lane).sort(inTime);
}

function sortNotes(pattern) {
    pattern.notes.sort(inTime);
}

/** Bring a note into the cell at `col`, as far into it as it was into its own if that fits, ending at `len` at the latest. */
function landIn(pattern, n, col, len) {
    const long = lengthOf(n);
    const inside = startOf(n) - startCell(pattern, n);
    const cell = cellAt(pattern, col);
    const from = cell.from + (cell.from + inside < cell.to ? inside : 0);
    place(n, from, Math.min(from + long, len));
}

/** The note of a lane that holds the cell at `col` without starting there. */
const soundingAt = (pattern, notes, col) => notes.find(n => startCell(pattern, n) < col && col < endCell(pattern, n));

/** Where the lane's next note after the cell at `col` starts, or the pattern ends. */
function nextIn(pattern, notes, col) {
    const next = notes.find(n => startCell(pattern, n) > col);
    return next ? startCell(pattern, next) : patternCols(pattern);
}

function setLane(n, lane) {
    if (lane > 0 && lane < MAX_LANES) n.lane = lane; else delete n.lane;
}

/**
 * Put `midi` at `col` in `lane`. Replaces the pitch of a note starting
 * there; otherwise cuts what sounds in the lane and inherits the rest of
 * it, or — over silence — holds until the lane's next note or the end.
 * @returns {object} the note now at the cell
 */
export function putNote(pattern, col, lane, midi) {
    const d = freeze(pattern);
    const notes = inLane(pattern, d, lane);
    const here = notes.find(n => startCell(pattern, n) === col);
    if (here) {
        here.midi = midi;
        return here;
    }
    const sounding = soundingAt(pattern, notes, col);
    let end;
    if (sounding) {
        end = endOf(sounding);
        endAt(sounding, col);
    } else {
        end = nextIn(pattern, notes, col);
    }
    const note = place({ midi }, col, Math.max(cellAt(pattern, col).to, end));
    setLane(note, lane);
    pattern.notes.push(note);
    sortNotes(pattern);
    return note;
}

/**
 * Set the velocity (1–127) of the note starting at `col` in `lane`, or
 * clear it back to the default with `vel` null. On the OFF of a note it is
 * the velocity its hits end at (`velEnd`). Returns the note, or null when
 * none starts or ends there — velocity lives on a note, never on its own.
 */
export function setVelocity(pattern, col, lane, vel) {
    const d = freeze(pattern);
    const notes = inLane(pattern, d, lane);
    const starting = notes.find(n => startCell(pattern, n) === col);
    const here = starting || notes.find(n => endCell(pattern, n) === col);
    if (!here) return null;
    const key = starting ? 'vel' : 'velEnd';
    const v = Math.round(Number(vel));
    if (vel != null && Number.isFinite(v)) here[key] = Math.max(1, Math.min(127, v));
    else delete here[key];
    return here;
}

/**
 * Put an OFF at `col` in `lane`: cut the note sounding there, or turn a
 * note starting there into the end of the one before.
 * @returns {boolean} whether anything changed — an OFF over silence is not
 *   storable (there is nothing to stop), so it is refused
 */
export function putOff(pattern, col, lane) {
    const d = freeze(pattern);
    const notes = inLane(pattern, d, lane);
    const here = notes.find(n => startCell(pattern, n) === col);
    if (here) {
        pattern.notes.splice(pattern.notes.indexOf(here), 1);
        return true;
    }
    const sounding = soundingAt(pattern, notes, col);
    if (!sounding) return false;
    endAt(sounding, col);
    return true;
}

/**
 * Clear the cell at `col` in `lane`.
 *   - a note: removed, and a note it had cut short (legato) gets its time;
 *   - an OFF: the note it ended holds on, to the lane's next note or the end.
 * @returns {'note'|'off'|null} what was cleared
 */
export function clearCell(pattern, col, lane) {
    const d = freeze(pattern);
    const notes = inLane(pattern, d, lane);
    const here = notes.find(n => startCell(pattern, n) === col);
    if (here) {
        const prev = notes.find(n => n !== here && endCell(pattern, n) === col);
        if (prev) endAt(prev, endOf(here));
        pattern.notes.splice(pattern.notes.indexOf(here), 1);
        return 'note';
    }
    const ended = notes.find(n => endCell(pattern, n) === col);
    if (ended && col < patternCols(pattern)) {
        endAt(ended, nextIn(pattern, notes, col));
        return 'off';
    }
    return null;
}

/**
 * Empty the cells `col0`..`col1` (pattern columns, inclusive) of a lane:
 * every note starting there goes, and a note sounding into the range — or
 * stopped by an OFF inside it — sustains through it to the next note after
 * it (or the pattern's end), the way an emptied single cell does.
 */
export function clearRange(pattern, col0, col1, lane) {
    const d = freeze(pattern);
    const notes = inLane(pattern, d, lane);
    const inside = (at) => at >= col0 && at <= col1;
    const removed = notes.filter(n => inside(startCell(pattern, n)));
    for (const n of removed) pattern.notes.splice(pattern.notes.indexOf(n), 1);
    // What sounded into the range (or was stopped inside it) carries on to
    // the first event after it: the next note, an OFF a removed note had
    // past the range, or the pattern's end.
    const before = notes.filter(n => startCell(pattern, n) < col0).pop();
    if (before && inside(endCell(pattern, before))) {
        endAt(before, Math.min(
            nextIn(pattern, notes, col1),
            ...removed.map(n => endCell(pattern, n)).filter(e => e > col1),
        ));
        return true;
    }
    return removed.length > 0;
}

/**
 * Fill `col0`..`col1` of a lane, every `step` cells from `col0`: the
 * range is emptied first, then `midi` goes in there — so
 * each note sustains through the empty cells to the next one, as typed.
 * `midi` null fills with OFF instead (which silences the range). `vel`,
 * when given (a played velocity — see `playedVelocity`), goes on every note.
 */
export function fillRange(pattern, col0, col1, lane, midi, step, vel) {
    const by = Math.max(1, step | 0);
    clearRange(pattern, col0, col1, lane);
    for (let c = col0; c <= col1; c = cellsOn(at => cellAt(pattern, at), c, by)) {
        if (midi == null) putOff(pattern, c, lane);
        else putNote(pattern, c, lane, midi);
        if (midi != null && vel !== undefined) setVelocity(pattern, c, lane, playedVelocity(vel));
    }
}

/**
 * A played velocity as a note stores it: 1–127, and the default (100, or
 * none given) as `null` — which `setVelocity` turns into no `vel` at all,
 * so a plain note stores exactly what it did.
 */
export function playedVelocity(vel) {
    const v = Math.round(Number(vel));
    if (vel == null || !Number.isFinite(v) || v === 100) return null;
    return Math.max(1, Math.min(127, v));
}

/**
 * Move a block of cells — pattern columns `c0`..`c1`, lanes `l0`..`l1` —
 * by `dr` columns and `dl` lanes. The notes that start inside it travel
 * with their lengths; the destination is overwritten (notes starting in
 * it go, one sounding into its top is cut there); each moved note is then
 * shortened, if need be, to stop at the next note in its lane or the
 * pattern's end. Notes outside the block stay put — one sounding into the
 * vacated cells keeps its length. The caller keeps the block inside the
 * pattern and the track's lanes. Returns whether anything changed.
 */
export function moveBlock(pattern, c0, c1, l0, l1, dr, dl) {
    if (!dr && !dl) return false;
    const d = freeze(pattern);
    const laneOf = new Map();                 // moved note → its new lane
    for (let lane = l0; lane <= l1; lane++) {
        for (const n of inLane(pattern, d, lane)) {
            const c = startCell(pattern, n);
            if (c >= c0 && c <= c1) laneOf.set(n, lane + dl);
        }
    }
    removeNotes(pattern, laneOf.keys());
    clearFor(pattern, d, onTick(c0 + dr), onTick(cellAt(pattern, c1).to + dr), l0 + dl, l1 + dl);
    for (const [n, lane] of laneOf) {
        place(n, startOf(n) + dr, endOf(n) + dr);
        setLane(n, lane);
        pattern.notes.push(n);
    }
    stopAtNext(pattern, d, laneOf);
    sortNotes(pattern);
    return true;
}

/** Empty the cells from `from` up to `to` for a block landing there: notes starting in them go, one sounding into the top is cut there. */
function clearFor(pattern, d, from, to, l0, l1) {
    for (let lane = l0; lane <= l1; lane++) {
        for (const n of inLane(pattern, d, lane)) {
            const c = startCell(pattern, n);
            if (c >= from && c < to) removeNotes(pattern, [n]);
            else if (c < from && endOf(n) > from) endAt(n, from);
        }
    }
}

/** The notes just put down (`laneOf`: note → lane) stop at the next note in their lane, and at the end. */
function stopAtNext(pattern, d, laneOf) {
    const lane = (n) => (laneOf.has(n) ? laneOf.get(n) : d.lane.get(n));
    for (const n of laneOf.keys()) {
        const from = startOf(n);
        let to = Math.min(endOf(n), patternCols(pattern));
        for (const o of pattern.notes) {
            if (o === n || lane(o) !== lane(n) || startOf(o) <= from) continue;
            const c = startCell(pattern, o);
            // Those of the block keep their time against each other to the tick.
            to = Math.min(to, laneOf.has(o) || c <= from ? startOf(o) : c);
        }
        endAt(n, to);
    }
}

/**
 * The notes starting in a block — pattern columns `c0`..`c1`, lanes
 * `l0`..`l1` — as a stamp: `{ rows, lanes, items: [{ dCol, dLane, midi,
 * dur }] }`, offsets from the block's top-left cell and lengths, in rows to
 * the tick. A snapshot: later edits to the pattern do not reach it.
 */
export function copyBlock(pattern, c0, c1, l0, l1) {
    const d = deriveLanes(pattern);
    const items = blockNotes(pattern, c0, c1, l0, l1).map(n => ({
        dCol: onTick(startOf(n) - c0), dLane: d.lane.get(n) - l0, midi: n.midi, dur: lengthOf(n),
        vel: n.vel, hits: n.hits, velEnd: n.velEnd,
    }));
    return { rows: onTick(cellAt(pattern, c1).to - c0), lanes: l1 - l0 + 1, items };
}

/**
 * Put a stamp (copyBlock) down with its top-left cell at pattern column
 * `c0`, lane `l0`. Overwrites the way moveBlock lands: in the stamp's
 * rows and lanes, notes starting there go and one sounding into the top
 * is cut there; the copies keep their lengths but stop at the next note
 * in their lane and at the pattern's end. Copies falling past the end are
 * dropped. Returns the notes made.
 */
export function pasteBlock(pattern, c0, l0, stamp) {
    const d = freeze(pattern);
    clearFor(pattern, d, c0, onTick(c0 + stamp.rows), l0, l0 + stamp.lanes - 1);
    const laneOf = new Map();
    for (const it of stamp.items) {
        const start = onTick(c0 + it.dCol);
        if (start >= patternCols(pattern)) continue;
        const n = place({ midi: it.midi }, start, start + it.dur);
        for (const k of ['vel', 'hits', 'velEnd']) if (it[k] != null) n[k] = it[k];
        setLane(n, l0 + it.dLane);
        laneOf.set(n, l0 + it.dLane);
        pattern.notes.push(n);
    }
    stopAtNext(pattern, d, laneOf);
    sortNotes(pattern);
    return [...laneOf.keys()];
}

/**
 * The notes starting in a block — pattern columns `c0`..`c1`, lanes
 * `l0`..`l1` — as the pattern's own note objects (a cut keeps these, so
 * it removes exactly what it took, whatever re-renders in between).
 */
export function blockNotes(pattern, c0, c1, l0, l1) {
    const d = deriveLanes(pattern);
    return pattern.notes.filter((n) => {
        const lane = d.lane.get(n);
        const c = startCell(pattern, n);
        return lane >= l0 && lane <= l1 && c >= c0 && c <= c1;
    });
}

/**
 * Take these note objects out of the pattern, in place (the piano roll
 * holds the same notes array). Ones already gone are skipped. Returns how
 * many went.
 */
export function removeNotes(pattern, notes) {
    let n = 0;
    for (const note of notes) {
        const i = pattern.notes.indexOf(note);
        if (i >= 0) { pattern.notes.splice(i, 1); n++; }
    }
    return n;
}
