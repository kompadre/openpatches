// Tracker — the Section editor on steroids, as a main tab.
//
// Rows are the edited section's sixteenths (time runs down, like the
// Section pane), columns are the project's tracks, and each track splits
// into monophonic sub-lanes — *expanded* (a sub-lane per concurrent note)
// or *compact* (one column; a cell holding several events shows the first
// plus `+n`, the rest in a tooltip). Clips show as blocks in their
// pattern's colour, subdued. The gap right of each track is the clip's
// margin: a ✎ on the clip's first row (Edit in the Pattern editor,
// repeats, + Bar to pattern), under it the pattern's name reading
// downward, and a + on the clip's last row — where the pattern ends — that
// adds a bar to the pattern (only on a clip spelled in repeats: a clip cut
// to a column count does not end where its pattern does).
//
// **Rests** (clips with no pattern) show as a dashed outline over the
// track's rows. The **final** rest — the track's last clip, so its end is
// where the track loops — carries the loop icon in the margin on its last
// row: drag it down or up a row at a time to resize the rest; up to its
// first row (or past) removes it. A pattern growing into a rest (the +, or
// a note dragged past the pattern's end) shrinks the rest from its top.
// With no final rest, a **lone knob** shows on the row just under the
// track's last pattern while the cursor is in that pattern; pressing it
// inserts a one-row rest there and starts dragging it.
//
// **Editing** (FT2-style). Click a cell or focus the grid, then:
//   Z-row / Q-row          notes, as a piano (Z = C of the octave, Q = C above)
//   1                      OFF       Delete / Backspace   clear the cell
//   arrows, PgUp/PgDn, Home/End, Tab / Shift-Tab           move
//   Numpad + / −           octave
// The cursor advances by the edit step after an entry. A note is heard on
// its track's voice as it goes in. The on-screen keyboard and a MIDI
// controller enter too (`enterKey`, called by the toolbar's
// `enterIntoTracker` while this tab is on screen and nothing records); a
// controller's notes keep their velocity, and keys held together go in as
// a chord — one row, a lane a note, the cursor stepping once.
//
// **Velocity column, per lane** (expanded tracks): each sub-lane is a note
// cell plus a velocity cell. On the velocity cell, digits roll the note's
// velocity (1–127; Delete returns it to the default, shown dim). Beside an
// OFF they roll the velocity the note's hits end at. Velocity
// lives on the note, so every placement of the pattern shares it.
//
// **Triplets.** [Beat] divides the beats under the cursor or the selection into
// 3 or 6 steps: the track then has that many cells over the beat's four rows.
// `col` is where a cell begins, in rows, so there it has a fraction; `cellOf`
// is what knows. The ruler and the effects column keep to the rows.
//
// **Effects column, one per track**, at the track's right edge: a letter
// A–Z is the command, digits roll its argument (0–999), Delete clears the
// row. Commands live on the *section* per track (`section.fx`), not in
// patterns — they mark the track's timeline, clips or no clips. The
// command set is open; the Player will give commands their meaning
// (TODO.md › Player), the first being "move this track's position".
//
// **Drag selects, hold moves.** A press and an immediate drag select,
// from any cell — a note's too. Moving is the deliberate gesture: held
// still for a second (HOLD_MS), a press inside the selection arms moving
// the whole block, one on a note's first row moving that note; the cell
// is ringed and the status says which. Before the second a press is a
// click (it drops the selection) or, once the pointer leaves its cell,
// a selection drag.
//
// **Copy** (the button, or Ctrl/Cmd+C on the grid) works as in the Pattern
// and Section editors, and entirely from the keyboard: the selected block
// becomes a stamp whose shadow starts over the selection and moves with
// the arrows (Page = a bar; at a repeat's edge it hops to the next) or
// the pointer. **Enter, Ctrl+V or a click** put it down — into any track
// or pattern, held inside one repeat and the track's lanes, overwriting
// what is there. The copy becomes the selection, and the block stays on
// a clipboard: the shadow goes, but **Ctrl+V pastes it again
// with its top-left at the cursor** — move the cursor, Ctrl+V, as often
// as wanted (no pattern under the cursor, no paste). Escape cancels a
// move in flight and the selection, and empties the clipboard: Ctrl+V
// after it does nothing. Copy again cancels just the move. There is no
// Paste button.
//
// **Cut** (Ctrl/Cmd+X) is the same stamp, and placing it also takes the
// original block away — so a block moves anywhere, across tracks and
// patterns too. Nothing is removed until it is placed (Escape leaves all
// as it was); meanwhile the source is dimmed and outlined in red. Only
// the first placement removes it — later Ctrl+V pastes are copies. Ctrl+C
// / Ctrl+X on an armed stamp switch it between copy and cut.
//
// **Selection.** Drag across cells (Shift-click and Shift-arrows extend
// from the cursor) to select a block — inside one track, one pattern, one
// repeat of it. A note then fills its first lane every Step rows (C, three empty,
// C, … at Step 4), the rest of that lane emptied — other lanes of the
// block are left alone, a second copy of the note there would be
// redundant. OFF silences every lane of the block, Delete empties them. Escape or a plain click drops it. Typing where the track has no clip
// refuses with a message. **Double-click empty space** in a track to make a
// new one-bar pattern there, or drag one in from the Section pane's
// library (`dropPattern`, called by the library's drag); grow it here with
// the ✎ or by dragging a note down past the pattern's end.
// The active track shows one spare sub-lane when expanded, so a chord can
// be typed one note at a time.
//
// **Commits are debounced.** An edit changes the pattern object at once
// (the tracker redraws, every placement of the pattern with it, and the
// transport re-snapshots so it is heard), marks the pattern dirty, and the
// commit — doubled notes merged (one pitch twice on a row: the left-most
// kept, to the furthest note-off), a fresh lane derivation (fewest
// lanes) and the session event
// the roll, the Section pane and autosave listen to — waits for 3 s of
// quiet, so lanes do not reshuffle under the cursor while typing. Leaving
// the tab or the page commits at once.
//
// All drawing is one canvas (a section is hundreds of rows × up to eight
// tracks of text cells; DOM cells at that scale are what the piano roll
// already refused). The playhead is a DOM line over it, moved on each
// tick, so playback does not redraw the world.

import {
    expandTrack, compactCells, noteName, locate, MAX_LANES,
    putNote, putOff, clearCell, relane, findDuplicates, mergeDuplicates, growBlocker, giveWay, measuresFor, moveNote,
    clearRange, fillRange, moveBlock, copyBlock, pasteBlock, blockNotes, removeNotes, setVelocity, playedVelocity,
} from './tracker-model.js';
import { ENGINE_PERCUSSION, DRUM_NAMES, drumOfNote, drumNote } from '../synth/perc-params.js';
import {
    COLS_PER_MEASURE, updateClip, removeClip, clipRepeats, sectionLength, addClip, patternCols,
    dividerOf, defaultPatternName, DEFAULT_VELOCITY, COLS_PER_BEAT, TICKS_PER_ROW, MAX_FX_ARG, sectionFx, fxAt, setSectionFx,
    HUMANIZE_LEVELS, humanizeOf, planPush, applyPush,
} from './project-model.js';
import { nudgeNotes, setEndVelocity, setHits, beatControl, ticksInCell, timingControls, timingMark } from './note-timing.js';
import { TICK, onTick, cellAt, cellsOn, beatsIn, stepsOf, setBeats } from './beat-grid.js';
import { presenceOn, markPresence, onPresence } from './presence.js';
import { COMMANDS, describeCommand, commandByLetter } from '../synth/tracker-commands.js';
import { reportCursor, cursorsIn, onCursors } from './cursors.js';
import { selectionMade, onSelectionElsewhere } from './selection-bus.js';

const ROW_H = 16;
const LANE_W = 46;       // the note sub-cell of a lane
const VEL_W = 26;        // the velocity sub-cell right of it (expanded lanes only)
const FX_W = 34;         // the one effects column at a track's right edge
const GAP_W = 18;        // between tracks: the ✎ and the pattern's name live here
const RULER_W = 36;
const HEAD_H = 26;
const MIN_MEASURES = 4;  // never a zero-height grid
const COMMIT_MS = 3000;  // quiet time before an edited pattern is committed
const MERGE = '#f0a030';  // doubled notes about to merge, and the merge itself
const GHOST_FRAMES = 12;  // the merge, shown: the doubles slide into the kept note and fade
const GHOST_STEP_MS = 35;
// The track speeds the head's speed button cycles through, as ticks per row
// (stored as `track.divider`): 1 is the Section's pace, n is 1/n of it.
const SPEEDS = [1, 2, 3, 4, 6, 8, 16];
// Unicode has no single ¹⁄₁₆ glyph: superscript, fraction slash, subscript.
const SPEED_LABELS = { 1: '1×', 2: '½×', 3: '⅓×', 4: '¼×', 6: '⅙×', 8: '⅛×', 16: '¹⁄₁₆×' };
const HOLD_MS = 1000;    // a still press this long arms a move (a note, or the selection)
const FOLLOW_KEY = 'openpatches_tracker_follow';
// The loop point's icon — Font Awesome's arrows-rotate, as in the Section
// pane; drawn on the canvas, so the glyph by code (↻ until the font loads).
const LOOP_FONT = '900 10px "Font Awesome 7 Free"';
const LOOP_GLYPH = '\uf021';

const DEFAULT_COLORS = ['#e94560', '#4caf50', '#2196f3', '#ff9800', '#9c27b0', '#00bcd4', '#ff5722', '#607d8b'];

// FT2's two-row piano, by physical key (layout-independent): semitones
// from the C of the current octave.
const NOTE_KEYS = {
    KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8,
    KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12, KeyL: 13, Period: 14, Semicolon: 15, Slash: 16,
    KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19,
    Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27,
    KeyP: 28, BracketLeft: 29, Equal: 30, BracketRight: 31,
};

export function createTracker(opts) {
    const { session, transport } = opts;
    const log = opts.log || (() => {});

    let activeClip = null;    // the active clip's id, as of the last draw
    let activeSlot = 0;
    let shown = false;
    let layout = [];          // per track: { track, x, w, lanes, viewLanes, blocks, events, cells }
    let rows = MIN_MEASURES * COLS_PER_MEASURE;
    let gridW = RULER_W;      // the grid's width, from the layout — never measured off the page
    let followPlayhead = false;
    try { followPlayhead = localStorage.getItem(FOLLOW_KEY) === '1'; } catch { /* view pref only */ }

    // `lane` may be t.viewLanes — the FX column; `sub` is 0 on the note
    // sub-cell, 1 on the velocity one (expanded lanes only).
    const cursor = { slot: 0, lane: 0, col: 0, sub: 0 };
    let typing = null;        // rolled-up digits for the vel/fx cell under the cursor
    let focused = false;
    let padOn = false;        // the handheld controls are up: the cursor is theirs, and lit
    let octave = 4;
    let step = 1;
    const dirty = new Map();  // patternId → pattern, awaiting commit
    let commitTimer = null;
    let drag = null;          // { event, track, row } while a note is dragged
    // The selection: a block of cells in one track, inside one repeat of
    // one clip's pattern. `a` is the anchor, `h` the moving corner (both
    // {lane, col}); lo..hi the section rows it may span. One cell is no
    // selection.
    let sel = null;           // { slot, clipId, lo, hi, a, h }
    let selDrag = null;       // { slot } while an armed selection drag runs
    // A press not yet a gesture: { slot, lane, row, inSel, timer }. Leaving
    // its cell makes it a selection drag; release makes it a click; HOLD_MS
    // still makes it a move.
    let pending = null;
    let armed = null;         // { slot, lane, row } the cell a hold armed, outlined
    let blockMove = null;     // { st, slot, row, lane, dr, dl } while the selection is moved
    // The armed stamp: a copyBlock snapshot, and where its top-left cell
    // would land under the pointer ({ slot, lane, col, lo, hi, pattern,
    // clipId }) — null while the pointer is off the grid or off any clip.
    // `source` is where it came from (pattern, its note objects, and the
    // block in section rows); `cut` removes those notes on placing.
    let stamp = null;         // { block, at, cut, source, led } — led: the pointer moved it last, not the keys
    let pointerAt = '';       // where the last mousemove was
    // The clipboard: what the last placed stamp held. Ctrl+V pastes it at
    // the cursor; Escape empties it.
    let clip = null;          // { block }
    // Doubled notes in the uncommitted patterns (findDuplicates), shown
    // until the commit merges them: note → { keep: true, dur } or { gone: true }.
    let doubles = new Map();
    // Just merged: the evicted doubles, sliding into their kept note and
    // fading out. { items: [{ slot, lane, col, midi, keep }], frame, timer }
    let ghosts = null;

    // --- DOM ---

    const container = document.createElement('div');
    container.className = 'tracker-container';

    const controls = document.createElement('div');
    controls.className = 'tracker-controls';

    function selectField(label, cls, values, value, onPick) {
        const wrap = document.createElement('label');
        wrap.className = 'tracker-field';
        wrap.textContent = label + ' ';
        const sel = document.createElement('select');
        sel.className = cls;
        for (const v of values) {
            const o = document.createElement('option');
            o.value = String(v);
            o.textContent = String(v);
            sel.appendChild(o);
        }
        sel.value = String(value);
        sel.addEventListener('change', () => onPick(Number(sel.value)));
        wrap.appendChild(sel);
        controls.appendChild(wrap);
        return sel;
    }
    const octaveSel = selectField('Octave', 'tracker-octave', [0, 1, 2, 3, 4, 5, 6, 7, 8], octave,
        (v) => { octave = v; });
    selectField('Step', 'tracker-step', [0, 1, 2, 3, 4, 8, 16], step, (v) => { step = v; });

    const followBtn = document.createElement('button');
    followBtn.className = 'tracker-btn tracker-follow' + (followPlayhead ? ' active' : '');
    followBtn.textContent = '⇩ Follow';
    followBtn.title = 'Scroll with the playhead';
    followBtn.addEventListener('click', () => {
        followPlayhead = !followPlayhead;
        followBtn.classList.toggle('active', followPlayhead);
        try { localStorage.setItem(FOLLOW_KEY, followPlayhead ? '1' : '0'); } catch { /* ignore */ }
    });
    controls.appendChild(followBtn);

    const copyBtn = document.createElement('button');
    copyBtn.className = 'tracker-btn tracker-copy';
    copyBtn.textContent = '⎘ Copy';
    copyBtn.title = 'Copy the selected cells (or, with none, the cell under the cursor): a shadow of them moves with the arrows or the pointer — '
        + 'Enter, Ctrl+V or a click where they should go (Ctrl+C; Ctrl+X to cut instead; Escape cancels)';
    copyBtn.addEventListener('click', () => { if (stamp) cancelStamp(); else armStamp(); });
    controls.appendChild(copyBtn);

    function syncCopyBtn() {
        copyBtn.disabled = !stamp && !selRect() && !cursorTarget();
        copyBtn.classList.toggle('active', !!stamp);
    }

    const beat = beatControl(divideHere);
    controls.appendChild(beat.el);

    const timing = timingControls({
        cls: 'tracker-btn',
        arrows: ['▴', '▾'],
        keys: { hits: 'Alt+Left, Alt+Right', nudge: 'Alt+Up, Alt+Down' },
        onHits: hitHere,
        onEnd: endHere,
        onNudge: nudgeHere,
    });
    controls.appendChild(timing.el);

    const status = document.createElement('span');
    status.className = 'tracker-status';
    controls.appendChild(status);
    container.appendChild(controls);

    const scroll = document.createElement('div');
    scroll.className = 'tracker-scroll';
    container.appendChild(scroll);

    const inner = document.createElement('div');
    inner.className = 'tracker-inner';
    scroll.appendChild(inner);

    const heads = document.createElement('div');
    heads.className = 'tracker-heads';
    inner.appendChild(heads);

    const canvas = document.createElement('canvas');
    canvas.className = 'tracker-canvas';
    canvas.tabIndex = 0;
    canvas.title = '';
    inner.appendChild(canvas);

    const playheadEl = document.createElement('div');
    playheadEl.className = 'tracker-playhead';
    playheadEl.style.display = 'none';
    inner.appendChild(playheadEl);
    // One line per track for its own head, shown only where it differs
    // from the global playhead (a looped short track, a jump, a stop).
    const headLines = new Map();   // trackId → div
    function headLine(trackId) {
        let el = headLines.get(trackId);
        if (!el) {
            el = document.createElement('div');
            el.className = 'tracker-head-line';
            el.style.display = 'none';
            inner.appendChild(el);
            headLines.set(trackId, el);
        }
        return el;
    }

    // --- Helpers ---

    function say(msg) { status.textContent = msg; }

    function slotData(slot) { return opts.getSlotData ? opts.getSlotData(slot) : null; }

    function slotColor(slot) {
        const entry = slotData(slot);
        if (entry && entry.color) return entry.color;
        return DEFAULT_COLORS[slot % DEFAULT_COLORS.length];
    }

    function tint(hex, alpha) {
        const n = parseInt(hex.slice(1), 16);
        return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
    }

    const trackAt = (x) => layout.find(t => x >= t.x && x < t.x + t.w) || null;
    const bySlot = (slot) => layout.find(t => t.track.slot === slot) || null;

    /** The cell of track `t` holding `col`: `{from, to}` in rows. A row, but in a beat of triplets. */
    function cellOf(t, col) {
        const b = t.blocks.find(v => col >= v.startCol && col < v.endCol);
        if (!b || !b.pattern.beats) return cellAt(null, col);
        const pc = patternCols(b.pattern);
        const base = b.startCol + Math.floor((col - b.startCol) / pc) * pc;
        const c = cellAt(b.pattern, col - base);
        return { from: onTick(base + c.from), to: onTick(Math.min(base + c.to, b.endCol)) };
    }
    const cellH = (t, col) => { const c = cellOf(t, col); return (c.to - c.from) * ROW_H; };
    /** Text in the middle of the cell at `col`; smaller where a beat has six. */
    function textIn(ctx, t, col, text, x, room) {
        const c = cellOf(t, col);
        const low = (c.to - c.from) * ROW_H < 12;
        if (low) ctx.font = '8px monospace';
        ctx.fillText(text, x, (c.from + c.to) / 2 * ROW_H, room);
        if (low) ctx.font = '10px monospace';
    }
    /** Where the cursor would sit for `col` in `lane`: the effects column has rows only. */
    const cellFor = (t, lane, col) => (lane >= t.viewLanes ? cellAt(null, col) : cellOf(t, col));

    /** The ✎ hotspots: one per clip block, in the gap right of its track. */
    let pencils = [];   // margin buttons: { x, y, w, h, track, block, kind: 'edit' | 'grow' | 'capTop' | 'capBottom' | 'rest' | 'knob' }
    let restDrag = null;   // the final rest being resized: { clip, y0, len }
    let capDrag = null;    // a clip's top/bottom cap being resized: { block, cap, y0, startCol, endCol }

    // --- Layout + draw ---

    function rebuild() {
        const project = session.get();
        const section = session.getSection();
        layout = [];
        gridW = RULER_W;
        if (!project || !section) return;

        doubles = new Map();
        for (const p of dirty.values()) {
            for (const m of findDuplicates(p).merges) {
                doubles.set(m.keep, { keep: true, dur: m.dur });
                for (const n of m.gone) doubles.set(n, { gone: true, of: m.gone.length + 1 });
            }
        }
        rows = Math.max(MIN_MEASURES, sectionLength(project, section)) * COLS_PER_MEASURE;
        // The lone knob sits a row past the last pattern: keep that row on the grid.
        const lone = loneKnobBlock();
        if (lone && lone.endCol >= rows) rows = (Math.ceil((lone.endCol + 1) / COLS_PER_MEASURE)) * COLS_PER_MEASURE;
        // A rest dragged longer: a bar of grid past it to drag into.
        if (restDrag) rows = Math.max(rows, (Math.ceil((restDrag.clip.startCol + restDrag.len) / COLS_PER_MEASURE) + 1) * COLS_PER_MEASURE);
        let x = RULER_W;
        for (const track of [...project.tracks].sort((a, b) => a.slot - b.slot)) {
            const r = expandTrack(project, section, track);
            // The active track gets one spare sub-lane to type a chord into.
            const spare = !track.compact && track.slot === activeSlot && r.lanes < MAX_LANES ? 1 : 0;
            const viewLanes = track.compact ? 1 : r.lanes + spare;
            const laneW = track.compact ? LANE_W : LANE_W + VEL_W;
            const t = { track, x, viewLanes, laneW, w: viewLanes * laneW + FX_W, ...r };
            t.cells = track.compact ? compactCells(t.events) : null;
            layout.push(t);
            x += t.w + GAP_W;
        }
        gridW = x;
        inner.style.width = x + 'px';
        inner.style.height = (HEAD_H + rows * ROW_H) + 'px';
        clampCursor();
    }

    function renderHeads() {
        heads.innerHTML = '';
        const corner = document.createElement('div');
        corner.className = 'tracker-corner';
        corner.textContent = 'Row';
        heads.appendChild(corner);
        for (const t of layout) {
            const head = document.createElement('div');
            head.className = 'tracker-head' + (t.track.slot === activeSlot ? ' active' : '');
            {
                const sc = session.getSection();
                const ids = sc ? sc.clips.filter(c => c.trackId === t.track.id).map(c => c.patternId) : [];
                markPresence(head, presenceOn({ patternIds: ids, trackId: t.track.id }));
            }
            head.style.left = t.x + 'px';
            head.style.width = t.w + 'px';
            const name = document.createElement('button');
            name.className = 'tracker-head-name';
            name.style.color = slotColor(t.track.slot);
            name.textContent = (t.track.slot + 1) + ' ' + t.track.name;
            name.title = 'Make this the active voice';
            name.addEventListener('click', () => selectTrack(t.track.slot));
            head.appendChild(name);
            const mode = document.createElement('button');
            mode.className = 'tracker-mode';
            mode.textContent = t.track.compact ? '▣' : '▥';
            mode.title = t.track.compact
                ? 'Compact: one column, chords folded into a cell — click to expand'
                : 'Expanded: a sub-lane per concurrent note — click to fold';
            mode.addEventListener('click', () => {
                session.update((project) => {
                    const tr = project.tracks.find(o => o.id === t.track.id);
                    if (!tr) return;
                    if (tr.compact) delete tr.compact; else tr.compact = true;
                }, 'tracker');
            });
            head.appendChild(mode);
            // Track speed: 1× moves with the Section; ½×, ⅓×, … hold each
            // row for 2, 3, … ticks — this track's own playhead moves that
            // much slower and its notes last that much longer. Click
            // cycles; Shift+click cycles back.
            const div = dividerOf(t.track.divider);
            const divBtn = document.createElement('button');
            divBtn.className = 'tracker-speed' + (div > 1 ? ' active' : '');
            const label = SPEED_LABELS[div] || ('1/' + div + '×');
            divBtn.textContent = label;
            divBtn.title = div > 1
                ? `Speed ${label}: this track's playhead moves one row every ${div} ticks — ${div} times slower than the Section; click for slower, Shift+click for faster`
                : 'Speed 1×: this track moves with the Section — click to slow it (½×, ⅓×, …), Shift+click to go back';
            divBtn.addEventListener('click', (e) => {
                const i = SPEEDS.indexOf(div);
                const next = SPEEDS[(i + (e.shiftKey ? -1 : 1) + SPEEDS.length) % SPEEDS.length];
                session.update((project) => {
                    const tr = project.tracks.find(o => o.id === t.track.id);
                    if (!tr) return;
                    if (next > 1) tr.divider = next; else delete tr.divider;
                }, 'tracker');
            });
            head.appendChild(divBtn);
            // Humanize (Player phase 5): ≈ cycles off → ¼ → ½ → 1, timing and
            // velocity together; Shift+click cycles back. Stored on the
            // track, omitted when off.
            const hz = humanizeOf(t.track.humanize);
            const level = hz ? Math.max(hz.timing, hz.velocity) : 0;
            const li = HUMANIZE_LEVELS.findIndex(l => Math.abs(l - level) < 1e-9);
            const names = ['off', '¼', '½', '1'];
            const hzBtn = document.createElement('button');
            hzBtn.className = 'tracker-humanize' + (level > 0 ? ' active' : '');
            hzBtn.textContent = '≈' + (level > 0 ? names[li >= 0 ? li : 3] : '');
            hzBtn.title = level > 0
                ? `Humanize ${names[li >= 0 ? li : 3]}: this track's notes are nudged in time (up to ±${Math.round(level * 50)}% of a row) and velocity (up to ±${Math.round(level * 32)}) — every pass differs, every Play repeats; click for more, Shift+click for less`
                : 'Humanize off: click to nudge this track\'s timing and velocity a little (¼), more with each click; Shift+click to go back';
            hzBtn.addEventListener('click', (e) => {
                const i = li >= 0 ? li : 0;
                const next = HUMANIZE_LEVELS[(i + (e.shiftKey ? -1 : 1) + HUMANIZE_LEVELS.length) % HUMANIZE_LEVELS.length];
                session.update((project) => {
                    const tr = project.tracks.find(o => o.id === t.track.id);
                    if (!tr) return;
                    if (next > 0) tr.humanize = { timing: next, velocity: next }; else delete tr.humanize;
                }, 'tracker');
            });
            head.appendChild(hzBtn);
            heads.appendChild(head);
        }
    }

    function draw() {
        // The layout's width, not `inner.offsetWidth`: on a reload the
        // project is ready before the dock is in the document, so the first
        // render runs detached, where every measurement is 0 — and the grid
        // stayed a bare ruler until something else redrew it.
        const w = Math.max(gridW, RULER_W + 1);
        const h = rows * ROW_H;
        canvas.width = w;
        canvas.height = h;
        canvas.style.top = HEAD_H + 'px';
        const ctx = canvas.getContext('2d');
        pencils = [];
        if (!ctx) return;

        ctx.fillStyle = '#101020';
        ctx.fillRect(0, 0, w, h);

        // Row shading and the ruler. Every 4th row lifted, bar rows lined,
        // and a hairline between all other rows so the steps inside a beat
        // can be told apart.
        ctx.font = '10px monospace';
        ctx.textBaseline = 'middle';
        for (let r = 0; r < rows; r++) {
            const y = r * ROW_H;
            if (r % 4 === 0) {
                ctx.fillStyle = r % COLS_PER_MEASURE === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(255,255,255,0.025)';
                ctx.fillRect(0, y, w, ROW_H);
            }
            if (r % COLS_PER_MEASURE !== 0) {
                ctx.strokeStyle = 'rgba(255,255,255,0.04)';
                ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
            }
            if (r % COLS_PER_MEASURE === 0) {
                ctx.strokeStyle = 'rgba(255,255,255,0.14)';
                ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
                ctx.fillStyle = '#9ab';
                ctx.fillText(String(r / COLS_PER_MEASURE + 1), 4, y + ROW_H / 2);
            } else {
                ctx.fillStyle = '#445';
                ctx.fillText(String(r % COLS_PER_MEASURE).padStart(2, '0'), 4, y + ROW_H / 2);
            }
        }

        activeClip = opts.getActiveClipId ? opts.getActiveClipId() : null;
        for (const t of layout) drawTrack(ctx, t);

        const active = bySlot(activeSlot);
        if (active) {
            ctx.fillStyle = 'rgba(233, 69, 96, 0.05)';
            ctx.fillRect(active.x, 0, active.w, h);
        }
        drawSelection(ctx);
        drawCursor(ctx);
        drawDrag(ctx);
        reportCursor('tracker', shown && bySlot(cursor.slot) ? { sectionId: session.getSectionId(), slot: cursor.slot, lane: cursor.lane, col: cursor.col } : null);
        drawBlockMove(ctx);
        drawStamp(ctx);
        drawGhosts(ctx);
        syncCopyBtn();
        const here = notesHere();
        timing.sync(here.notes, here.pattern);
        const on = beatsHere();
        beat.sync(on ? on.beats.map(b => stepsOf(on.pattern, b)) : []);
        reportViewport();
    }

    /** The cells of the beats divided into triplets, over the rows; marked down their left edge. */
    function drawTriplets(ctx, t) {
        const w = t.viewLanes * t.laneW;
        for (const b of t.blocks) {
            const pc = patternCols(b.pattern);
            for (const [beat, steps] of Object.entries(b.pattern.beats || {})) {
                for (let from = b.startCol + beat * COLS_PER_BEAT; from < b.endCol; from += pc) {
                    const y = from * ROW_H;
                    const h = Math.min(COLS_PER_BEAT, b.endCol - from) * ROW_H;
                    ctx.fillStyle = '#101020';
                    ctx.fillRect(t.x, y, w, h);
                    ctx.fillStyle = 'rgba(255,255,255,0.025)';
                    ctx.fillRect(t.x, y, w, Math.min(h, COLS_PER_BEAT / steps * ROW_H));
                    ctx.fillStyle = 'rgba(127, 200, 169, 0.35)';
                    for (let i = 1; i < steps; i++) {
                        const dy = i * COLS_PER_BEAT / steps * ROW_H;
                        if (dy < h) ctx.fillRect(t.x, Math.round(y + dy), w, 1);
                    }
                    ctx.fillStyle = '#7fc8a9';
                    ctx.fillRect(t.x - 1, y + 1, 2, h - 2);
                }
            }
        }
    }

    function drawTrack(ctx, t) {
        drawTriplets(ctx, t);
        // Lane separators, faint; the spare lane (if any) a shade darker.
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        for (let l = 0; l <= t.viewLanes; l++) {
            const x = t.x + l * t.laneW;
            ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, rows * ROW_H); ctx.stroke();
        }
        if (t.viewLanes > t.lanes && !t.track.compact) {
            ctx.fillStyle = 'rgba(0,0,0,0.18)';
            ctx.fillRect(t.x + t.lanes * t.laneW, 0, t.laneW, rows * ROW_H);
        }
        // The effects column: a shade of its own, and a right edge.
        const fxX = t.x + t.viewLanes * t.laneW;
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(fxX, 0, FX_W, rows * ROW_H);
        ctx.beginPath(); ctx.moveTo(fxX + FX_W + 0.5, 0); ctx.lineTo(fxX + FX_W + 0.5, rows * ROW_H); ctx.stroke();

        // The active clip, whose pattern Play Pattern plays, stands out.
        for (const b of t.blocks) {
            const y = b.startCol * ROW_H;
            const bh = (b.endCol - b.startCol) * ROW_H;
            const lit = b.clip.id === activeClip;
            ctx.fillStyle = tint(b.pattern.color, lit ? 0.34 : 0.13);
            ctx.fillRect(t.x, y, t.w, bh);
            // The clip's start, as a line in the pattern's colour.
            ctx.fillStyle = tint(b.pattern.color, lit ? 1 : 0.7);
            ctx.fillRect(t.x, y, t.w, 2);

            // Repeat seams, so a 3× clip reads as three passes.
            const len = b.pattern.measures * COLS_PER_MEASURE;
            ctx.strokeStyle = tint(b.pattern.color, 0.4);
            for (let c = b.startCol + len; c < b.endCol; c += len) {
                ctx.beginPath(); ctx.moveTo(t.x, c * ROW_H + 0.5); ctx.lineTo(t.x + t.w, c * ROW_H + 0.5); ctx.stroke();
            }

            // The margin, top→bottom: ⤒ cap, ✎ edit, name, + add, ⤓ cap.
            const gx = t.x + t.w;
            ctx.fillStyle = tint(b.pattern.color, lit ? 0.5 : 0.22);
            ctx.fillRect(gx + 2, y, GAP_W - 4, bh);

            const drawCap = (cy, kind, glyph) => {
                const active = capDrag && capDrag.block === b && capDrag.cap === kind;
                ctx.fillStyle = active ? 'rgba(255,255,255,0.25)' : tint(b.pattern.color, 0.35);
                ctx.fillRect(gx + 3, cy + 2, GAP_W - 6, ROW_H - 4);
                ctx.fillStyle = '#cdd';
                ctx.font = 'bold 9px sans-serif';
                ctx.fillText(glyph, gx + 4, cy + ROW_H / 2 + 2);
                ctx.font = '10px monospace';
                pencils.push({ x: gx, y: cy, w: GAP_W, h: ROW_H, track: t, block: b, kind });
            };

            // 1. Top cap.
            drawCap(y, 'capTop', '⤒');
            // 2. Edit.
            if (bh >= 2 * ROW_H) {
                ctx.fillStyle = '#cdd';
                ctx.fillText('✎', gx + 3, y + ROW_H + ROW_H / 2);
                pencils.push({ x: gx, y: y + ROW_H, w: GAP_W, h: ROW_H, track: t, block: b, kind: 'edit' });
            }
            // 4. + (second-to-last row) and 5. bottom cap (last row).
            const grow = bh >= 4 * ROW_H;
            const hasBottom = bh >= 3 * ROW_H;
            if (grow) {
                const gy = y + bh - 2 * ROW_H;
                ctx.fillStyle = tint(b.pattern.color, 0.5);
                ctx.fillRect(gx + 3, gy + 2, GAP_W - 6, ROW_H - 4);
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 12px monospace';
                ctx.fillText('+', gx + 5, gy + ROW_H / 2 + 1);
                ctx.font = '10px monospace';
                pencils.push({ x: gx, y: gy, w: GAP_W, h: ROW_H, track: t, block: b, kind: 'grow' });
            }
            if (hasBottom) {
                drawCap(y + bh - ROW_H, 'capBottom', '⤓');
            }
            // 3. Name between edit and the bottom cluster.
            const room = y + bh - (grow ? 2 * ROW_H : (hasBottom ? ROW_H : 0)) - (y + 2 * ROW_H) - 6;
            if (room > 12) {
                ctx.save();
                ctx.translate(gx + GAP_W / 2, y + 2 * ROW_H + 2);
                ctx.rotate(Math.PI / 2);
                ctx.font = 'bold 9px sans-serif';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = '#ddd';
                ctx.fillText(clipName(b), 0, 0, room);
                ctx.restore();
                ctx.font = '10px monospace';
            }
        }

        // Ghost: the block the loop-point drag is about to shrink.
        if (restDrag && restDrag.shrink && restDrag.shrink.block) {
            const sb = restDrag.shrink.block;
            if (t.blocks.includes(sb)) {
                const y = sb.startCol * ROW_H;
                const oldH = (sb.endCol - sb.startCol) * ROW_H;
                const newRows = restDrag.shrink.newMeasures != null
                    ? restDrag.shrink.newMeasures * COLS_PER_MEASURE
                    : restDrag.shrink.newLengthCols;
                const newH = newRows * ROW_H;
                // Dim the portion that will be removed.
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.fillRect(t.x, y + newH, t.w, oldH - newH);
                // Dashed outline at the new end.
                ctx.save();
                ctx.setLineDash([4, 3]);
                ctx.strokeStyle = 'rgba(255,255,255,0.7)';
                ctx.strokeRect(t.x + 1.5, y + 1.5, t.w + GAP_W - 3, newH - 3);
                ctx.restore();
            }
        }

        // Ghost: a cap drag shows where the clip's edge will land.
        if (capDrag && capDrag.block && t.blocks.includes(capDrag.block)) {
            const cb = capDrag.block;
            const ns = capDrag.cap === 'capTop' ? capDrag.startCol : cb.startCol;
            const ne = capDrag.cap === 'capBottom' ? capDrag.endCol : cb.endCol;
            const y = ns * ROW_H;
            const h = (ne - ns) * ROW_H;
            // Dim the portion that will be trimmed.
            if (capDrag.cap === 'capTop' && ns > cb.startCol) {
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.fillRect(t.x, cb.startCol * ROW_H, t.w, (ns - cb.startCol) * ROW_H);
            }
            if (capDrag.cap === 'capBottom' && ne < cb.endCol) {
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.fillRect(t.x, ne * ROW_H, t.w, (cb.endCol - ne) * ROW_H);
            }
            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = 'rgba(100,181,246,0.8)';
            ctx.strokeRect(t.x + 1.5, y + 1.5, t.w + GAP_W - 3, h - 3);
            ctx.restore();
        }

        drawRests(ctx, t);
        drawLoneKnob(ctx, t);
        if (t.track.compact) drawCompact(ctx, t);
        else drawExpanded(ctx, t);
        drawFx(ctx, t);
    }

    /**
     * The track's rests: a dashed outline, nothing inside. The final one
     * gets the loop icon on its last row, in the margin — the handle that
     * resizes it (a `rest` hotspot). Mid-drag, the length is the drag's.
     */
    function drawRests(ctx, t) {
        for (const r of t.rests || []) {
            const dragging = restDrag && restDrag.clip.id === r.clip.id;
            const len = dragging ? restDrag.len : r.endCol - r.startCol;
            const y = r.startCol * ROW_H;
            const gx = t.x + t.w;
            if (len > 0) {
                ctx.save();
                ctx.setLineDash([4, 3]);
                ctx.strokeStyle = dragging ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.4)';
                ctx.strokeRect(t.x + 1.5, y + 1.5, t.w + GAP_W - 3, len * ROW_H - 3);
                ctx.restore();
            }
            if (!r.final) continue;
            // Rest consumed mid-drag: the knob rides the block's new end.
            let hy;
            if (dragging && len <= 0 && restDrag.shrink) {
                const sb = restDrag.shrink.block;
                const newRows = restDrag.shrink.newMeasures != null
                    ? restDrag.shrink.newMeasures * COLS_PER_MEASURE
                    : restDrag.shrink.newLengthCols;
                hy = (sb.startCol + newRows - 1) * ROW_H;
            } else {
                hy = (r.startCol + Math.max(len, 1) - 1) * ROW_H;
            }
            drawKnob(ctx, gx, hy, dragging);
            pencils.push({ x: gx, y: hy, w: GAP_W, h: ROW_H, track: t, rest: r, kind: 'rest' });
        }
    }

    /** The loop icon in a round button, in the margin at row-top `y`. */
    function drawKnob(ctx, gx, y, hot) {
        ctx.fillStyle = hot ? '#e94560' : '#2a2a44';
        ctx.beginPath();
        ctx.arc(gx + GAP_W / 2, y + ROW_H / 2, ROW_H / 2 - 1, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = '#fff';
        const fa = typeof document !== 'undefined' && document.fonts && document.fonts.check && document.fonts.check(LOOP_FONT);
        ctx.font = fa ? LOOP_FONT : '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(fa ? LOOP_GLYPH : '↻', gx + GAP_W / 2, y + ROW_H / 2 + 1);
        ctx.textAlign = 'start';
        ctx.font = '10px monospace';
    }

    /** The lone knob under the cursor's last pattern (see `loneKnobBlock`). */
    function drawLoneKnob(ctx, t) {
        if (restDrag || t.track.slot !== cursor.slot) return;
        const b = loneKnobBlock();
        if (!b) return;
        const gx = t.x + t.w;
        const y = b.endCol * ROW_H;
        drawKnob(ctx, gx, y, false);
        pencils.push({ x: gx, y, w: GAP_W, h: ROW_H, track: t, block: b, kind: 'knob' });
    }

    /** The lone knob pressed: a one-row rest after the pattern, already being dragged. */
    function startLoneKnob(hit, p) {
        const startCol = hit.block.endCol;
        let made = null;
        if (session.beginEdit) session.beginEdit({ sectionId: session.getSectionId() }, 'tracker');
        try {
            session.update((project, section) => {
                made = addClip(project, section, { trackId: hit.block.clip.trackId, rest: true, startCol, lengthCols: 1 });
            }, 'tracker');
        } catch (err) {
            say(err.message === 'Clip overlaps' ? 'No room: the next clip is in the way' : err.message);
            return;
        }
        startRestDrag({ rest: { clip: made } }, p);
        rebuild();
        draw();
    }

    // --- The cap handles: drag the clip's top or bottom edge ---

    function startCapDrag(hit, p) {
        const b = hit.block;
        capDrag = { block: b, cap: hit.kind, y0: p.y, startCol: b.startCol, endCol: b.endCol };
        say(hit.kind === 'capTop' ? 'Top cap — drag up to extend, down to trim' : 'Bottom cap — drag down to extend, up to trim');
        document.addEventListener('mousemove', onCapMove);
        document.addEventListener('mouseup', onCapEnd);
    }

    function onCapMove(e) {
        if (!capDrag) return;
        const p = pointAt(e);
        const delta = Math.round((p.y - capDrag.y0) / ROW_H);
        const b = capDrag.block;
        if (capDrag.cap === 'capTop') {
            // Top edge follows the mouse; bottom stays fixed.
            let ns = Math.max(0, b.startCol + delta);
            if (ns >= capDrag.endCol - 4) ns = capDrag.endCol - 4; // ≥ 1 beat
            if (ns !== capDrag.startCol) {
                capDrag.startCol = ns;
                say('Top at row ' + ns);
                draw();
            }
        } else {
            // Bottom edge follows the mouse; top stays fixed.
            // b.endCol is the immutable original — capDrag.endCol mutates each move.
            let ne = b.endCol + delta;
            ne = Math.max(b.startCol + 4, ne); // ≥ 1 beat
            if (ne !== capDrag.endCol) {
                capDrag.endCol = ne;
                say('Bottom at row ' + ne);
                draw();
            }
        }
    }

    function onCapEnd(e) {
        document.removeEventListener('mousemove', onCapMove);
        document.removeEventListener('mouseup', onCapEnd);
        if (!capDrag) return;
        onCapMove(e);
        const { block, cap, startCol, endCol } = capDrag;
        capDrag = null;
        const b = block;
        if (cap === 'capTop' && startCol === b.startCol) { say(''); draw(); return; }
        if (cap === 'capBottom' && endCol === b.endCol) { say(''); draw(); return; }
        if (session.beginEdit) session.beginEdit({ sectionId: session.getSectionId() }, 'tracker');
        try {
            session.update((project, section) => {
                if (cap === 'capTop') {
                    const plan = planPush(project, section, b.clip.id, { startCol });
                    if (plan) applyPush(project, section, b.clip.id, plan, { startCol: plan.startCol });
                } else {
                    const len = endCol - b.startCol;
                    updateClip(project, section, b.clip.id, { lengthCols: len });
                }
            }, 'tracker');
            say('');
        } catch (err) {
            say(err.message === 'Clip overlaps' ? 'No room: something is in the way' : err.message);
            render();
        }
    }

    // The canvas does not load a web font by itself: ask once, redraw when it is in.
    if (typeof document !== 'undefined' && document.fonts && document.fonts.load) {
        document.fonts.load(LOOP_FONT, LOOP_GLYPH).then(() => { if (shown) draw(); }, () => {});
    }

    // --- The final rest's handle: drag to resize, to its start to remove ---

    function startRestDrag(hit, p) {
        restDrag = { clip: hit.rest.clip, y0: p.y, len: hit.rest.clip.lengthCols, shrink: null };
        // The block directly above the rest — dragging past the rest's start
        // consumes it from the bottom. (startLoneKnob passes no track.)
        restDrag.blockAbove = null;
        if (hit.track && hit.rest.startCol != null) {
            const restStart = hit.rest.startCol;
            let above = null;
            for (const b of hit.track.blocks || []) {
                if (b.endCol <= restStart && (!above || b.endCol > above.endCol)) above = b;
            }
            restDrag.blockAbove = above;
        }
        say('Rest: ' + restDrag.len + ' rows — drag up to its first row to remove it');
        document.addEventListener('mousemove', onRestMove);
        document.addEventListener('mouseup', onRestEnd);
    }

    function onRestMove(e) {
        if (!restDrag) return;
        const p = pointAt(e);   // its y is not clamped to the grid
        const raw = restDrag.clip.lengthCols + Math.round((p.y - restDrag.y0) / ROW_H);
        const len = Math.max(0, raw);
        const excess = Math.max(0, -raw);

        // Past the rest's start: the excess consumes the pattern above.
        // First try reducing measures; at 1 bar, shrink the clip instead
        // (a clip may be shorter than its pattern).
        let shrink = null;
        if (excess > 0 && restDrag.blockAbove) {
            const b = restDrag.blockAbove;
            const blockRows = b.endCol - b.startCol;
            const targetRows = Math.max(4, blockRows - excess); // ≥ 1 beat
            if (targetRows < blockRows) {
                const targetMeasures = Math.ceil(targetRows / COLS_PER_MEASURE);
                if (targetMeasures < b.pattern.measures) {
                    shrink = { block: b, newMeasures: targetMeasures };
                } else {
                    shrink = { block: b, newLengthCols: targetRows };
                }
            }
        }

        if (len === restDrag.len && JSON.stringify(shrink) === JSON.stringify(restDrag.shrink)) return;
        restDrag.len = len;
        restDrag.shrink = shrink;
        if (shrink) {
            if (shrink.newMeasures != null) {
                say('Pattern: ' + shrink.block.pattern.measures + ' → ' + shrink.newMeasures + ' bars — release to shrink');
            } else {
                say('Clip: ' + (shrink.block.endCol - shrink.block.startCol) + ' → ' + shrink.newLengthCols + ' rows — release to shrink');
            }
        } else if (len > 0) {
            say('Rest: ' + len + ' rows');
        } else {
            say('Release to remove the rest');
        }
        rebuild();
        draw();
    }

    function onRestEnd(e) {
        document.removeEventListener('mousemove', onRestMove);
        document.removeEventListener('mouseup', onRestEnd);
        if (!restDrag) return;
        onRestMove(e);
        const { clip, len, shrink } = restDrag;
        restDrag = null;
        if (len === clip.lengthCols && !shrink) { say(''); render(); return; }
        if (session.beginEdit) session.beginEdit({ sectionId: session.getSectionId() }, 'tracker');
        try {
            session.update((project, section) => {
                if (len > 0) updateClip(project, section, clip.id, { lengthCols: len });
                else removeClip(section, clip.id);
            }, 'tracker');
            if (shrink) {
                if (shrink.newMeasures != null) {
                    session.updatePattern(shrink.block.pattern.id,
                        { measures: shrink.newMeasures }, 'tracker');
                    say('Pattern shrunk to ' + shrink.newMeasures + ' bar' + (shrink.newMeasures > 1 ? 's' : ''));
                } else {
                    session.update((project, section) => {
                        updateClip(project, section, shrink.block.clip.id,
                            { lengthCols: shrink.newLengthCols });
                    }, 'tracker');
                    say('Clip shortened to ' + shrink.newLengthCols + ' rows');
                }
            } else {
                say(len > 0 ? '' : 'Rest removed');
            }
        } catch (err) {
            say(err.message === 'Clip overlaps' ? 'No room: the next clip is in the way' : err.message);
            render();
        }
    }

    /** The track's effects commands, down its FX column. */
    function drawFx(ctx, t) {
        const section = session.getSection();
        if (!section) return;
        const x = t.x + t.viewLanes * t.laneW + 4;
        for (const e of sectionFx(section, t.track.id)) {
            if (e.row >= rows) continue;
            // A letter the Player knows reads bright; one with no meaning yet, dim.
            ctx.fillStyle = commandByLetter(e.cmd) ? '#d0a85c' : '#7a6a4a';
            ctx.fillText(e.cmd + e.arg, x, e.row * ROW_H + ROW_H / 2, FX_W - 8);
        }
    }

    function clipName(b) {
        const r = clipRepeats(b.clip, b.pattern);
        return b.pattern.name + (r !== 1 ? ' ×' + (Number.isInteger(r) ? r : r.toFixed(2)) : '');
    }

    /** A note as track `t` calls it: a drum by its two letters. */
    function nameOn(t, midi) {
        const drums = t && t.track.engine === ENGINE_PERCUSSION;
        return drums ? DRUM_NAMES[drumOfNote(midi)].short : noteName(midi);
    }

    /** Ticks and hits, small, in what the note's name leaves of its cell. */
    function drawMark(ctx, t, e, x) {
        const mark = timingMark(e.note, ticksInCell(e.pattern, e.note));
        if (!mark) return;
        const w = ctx.measureText(nameOn(t, e.midi)).width + 2;
        ctx.fillStyle = '#7fc8a9';
        textIn(ctx, t, e.col, mark, x + w, LANE_W - 5 - w);
    }

    function drawExpanded(ctx, t) {
        drawDoubles(ctx, t);
        for (const e of t.events) {
            const x = t.x + e.lane * t.laneW + 4;
            const dbl = doubles.get(e.note);
            ctx.fillStyle = drag && drag.event === e ? '#666' : dbl ? MERGE : '#e8e8f0';
            textIn(ctx, t, e.col, nameOn(t, e.midi), x);
            drawMark(ctx, t, e, x);
            // The lane's velocity sub-cell: the note's, dim at the default.
            const v = e.note.vel;
            ctx.fillStyle = v != null ? '#9fb4d8' : quiet(t, e.col, '#454a5e');
            textIn(ctx, t, e.col, String(v != null ? v : DEFAULT_VELOCITY), x + LANE_W, VEL_W - 6);
            if (e.off) {
                ctx.fillStyle = quiet(t, e.end, '#667');
                textIn(ctx, t, e.end, 'OFF', x);
                // Beside it, the velocity its hits end at: dim where they are all alike.
                const to = e.note.velEnd;
                if (to != null || e.note.hits > 1) {
                    ctx.fillStyle = to != null ? '#9fb4d8' : quiet(t, e.end, '#454a5e');
                    textIn(ctx, t, e.end, String(to ?? v ?? DEFAULT_VELOCITY), x + LANE_W, VEL_W - 6);
                }
            }
        }
    }

    /** The colour of what is said quietly on `row`: grey, or near black on the active clip's fill, where grey drowns. */
    function quiet(t, row, grey) {
        const lit = t.blocks.some(b => b.clip.id === activeClip && row >= b.startCol && row < b.endCol);
        return lit ? '#0a0a14' : grey;
    }

    function drawCompact(ctx, t) {
        for (const [col, cell] of t.cells) {
            const n = cell.starts.length + cell.offs.length;
            if (n === 0) continue;
            const first = cell.starts[0];
            const label = (first ? nameOn(t, first.midi) : 'OFF') + (n > 1 ? ' +' + (n - 1) : '');
            const dbl = cell.starts.some(e => doubles.has(e.note));
            ctx.fillStyle = dbl ? MERGE : first ? '#e8e8f0' : quiet(t, col, '#667');
            textIn(ctx, t, col, label, t.x + 4, t.laneW - 8);
            if (first && n === 1) drawMark(ctx, t, first, t.x + 4);
        }
    }

    /**
     * Doubles waiting for the commit: each evicted one tinted, a notch on
     * its left edge pointing at the note it joins; the kept one marked
     * down its lane to where the merged note will end.
     */
    function drawDoubles(ctx, t) {
        if (doubles.size === 0) return;
        for (const e of t.events) {
            const dbl = doubles.get(e.note);
            if (!dbl) continue;
            const x = t.x + e.lane * t.laneW;
            const y = e.col * ROW_H;
            const h = cellH(t, e.col);
            if (dbl.gone) {
                ctx.fillStyle = 'rgba(240, 160, 48, 0.14)';
                ctx.fillRect(x + 1, y + 1, LANE_W - 2, h - 2);
                ctx.fillStyle = MERGE;
                ctx.beginPath();
                ctx.moveTo(x + 1, y + h / 2);
                ctx.lineTo(x + 5, y + 3);
                ctx.lineTo(x + 5, y + h - 3);
                ctx.closePath();
                ctx.fill();
            } else {
                const block = t.blocks.find(b => e.col >= b.startCol && e.col < b.endCol);
                const end = Math.min(e.col + dbl.dur, block ? block.endCol : rows);
                ctx.fillStyle = 'rgba(240, 160, 48, 0.55)';
                ctx.fillRect(x + 1, y + 2, 2, h - 4);
                ctx.fillStyle = 'rgba(240, 160, 48, 0.25)';
                ctx.fillRect(x + 1, y + h, 2, (end - e.col) * ROW_H - h);
            }
        }
    }

    /** The merge just made: doubles gliding into the kept note, fading. */
    function drawGhosts(ctx) {
        if (!ghosts) return;
        const k = ghosts.frame / GHOST_FRAMES;
        const ease = 1 - (1 - k) * (1 - k);
        for (const g of ghosts.items) {
            const t = bySlot(g.slot);
            if (!t) continue;
            const kept = t.events.find(e => e.note === g.keep && e.col === g.col);
            const to = kept ? kept.lane : 0;
            const x = t.x + (g.lane + (to - g.lane) * ease) * t.laneW;
            const y = g.col * ROW_H;
            const h = cellH(t, g.col);
            ctx.globalAlpha = 1 - k;
            ctx.fillStyle = 'rgba(16, 16, 32, 0.8)';
            ctx.fillRect(x + 1, y + 1, LANE_W - 2, h - 2);
            ctx.fillStyle = MERGE;
            ctx.fillText(nameOn(t, g.midi), x + 4, y + h / 2);
            if (kept) {
                ctx.strokeStyle = MERGE;
                ctx.strokeRect(t.x + to * t.laneW + 0.5, y + 0.5, LANE_W - 1, h - 1);
            }
            ctx.globalAlpha = 1;
        }
    }

    function stopGhosts() {
        if (ghosts) clearTimeout(ghosts.timer);
        ghosts = null;
    }

    function stepGhosts() {
        if (!ghosts) return;
        ghosts.frame++;
        if (ghosts.frame >= GHOST_FRAMES) { ghosts = null; draw(); return; }
        draw();
        ghosts.timer = setTimeout(stepGhosts, GHOST_STEP_MS);
    }

    /** The others' cells — those in the tracker on this section; nothing follows them. */
    function drawRemoteCursors(ctx) {
        const sid = session.getSectionId();
        for (const r of cursorsIn('tracker', { sectionId: sid })) {
            const t = bySlot(r.where.slot);
            if (!t || r.where.lane >= t.viewLanes) continue;
            const x = t.x + r.where.lane * t.laneW;
            const y = r.where.col * ROW_H;
            ctx.strokeStyle = r.color;
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 1, y + 1, LANE_W - 2, cellH(t, r.where.col) - 2);
            ctx.lineWidth = 1;
            ctx.fillStyle = r.color;
            ctx.font = 'bold 9px sans-serif';
            ctx.textBaseline = 'top';
            ctx.fillText(r.alias, x + 2, y - 10 < 0 ? y + ROW_H : y - 10);
            ctx.font = '10px monospace';
            ctx.textBaseline = 'middle';
        }
    }

    /** What the cursor is on: 'note', 'vel', or 'fx'. */
    function cellKind(t = bySlot(cursor.slot)) {
        if (!t) return 'note';
        if (cursor.lane >= t.viewLanes) return 'fx';
        return cursor.sub === 1 && !t.track.compact ? 'vel' : 'note';
    }

    /** The cursor cell's box on track `t`. */
    function cellRect(t) {
        const kind = cellKind(t);
        if (kind === 'fx') return { x: t.x + t.viewLanes * t.laneW, w: FX_W, kind };
        const x = t.x + Math.min(cursor.lane, t.viewLanes - 1) * t.laneW;
        if (kind === 'vel') return { x: x + LANE_W, w: VEL_W, kind };
        return { x, w: LANE_W, kind };
    }

    function drawCursor(ctx) {
        const t = bySlot(cursor.slot);
        if (!t) return;
        drawRemoteCursors(ctx);
        const { x, w } = cellRect(t);
        const y = cursor.col * ROW_H;
        const cell = cellFor(t, cursor.lane, cursor.col);
        const h = (cell.to - cell.from) * ROW_H;
        const lit = focused || padOn;
        ctx.fillStyle = lit ? 'rgba(233, 69, 96, 0.22)' : 'rgba(233, 69, 96, 0.08)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = lit ? '#e94560' : 'rgba(233, 69, 96, 0.5)';
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        // A hold that armed a drag: the pressed cell, ringed in blue.
        const a = armed && bySlot(armed.slot);
        if (a) {
            ctx.strokeStyle = '#2196f3';
            ctx.lineWidth = 2;
            ctx.strokeRect(a.x + armed.lane * a.laneW + 1, armed.row * ROW_H + 1, LANE_W - 2, cellH(a, armed.row) - 2);
            ctx.lineWidth = 1;
        }
    }

    function drawDrag(ctx) {
        if (!drag || drag.row === drag.event.col) return;
        const t = drag.track;
        const x = t.x + drag.event.lane * t.laneW + 4;
        ctx.fillStyle = '#e94560';
        textIn(ctx, t, drag.row, nameOn(t, drag.event.midi), x);
    }

    // --- The ✎ popover: Edit, the clip's repeats, and a new bar for the pattern ---

    let popover = null;

    function closePopover() {
        if (popover) { popover.remove(); popover = null; }
    }

    /** One more bar on the block's pattern — every clip playing it follows; refused when a clip would collide. */
    function growPattern(block) {
        const measures = block.pattern.measures + 1;
        const why = growBlocker(session.get(), block.pattern.id, measures);
        if (why) { say('No room: ' + why); return; }
        makeWay(block.pattern.id, measures);
        session.updatePattern(block.pattern.id, { measures }, 'tracker');
        // A cut clip (lengthCols) grows alongside its pattern.
        if (block.clip.lengthCols != null) {
            session.update((project, section) => {
                updateClip(project, section, block.clip.id,
                    { lengthCols: block.clip.lengthCols + COLS_PER_MEASURE });
            }, 'tracker');
        }
    }

    /** Rests in the way of a pattern growing to `measures` shrink first. */
    function makeWay(patternId, measures) {
        const project = session.get();
        if (!project || giveWay(project, patternId, measures, { dryRun: true }) === 0) return;
        session.update((p) => { giveWay(p, patternId, measures); }, 'tracker');
    }

    function openPopover(hit) {
        closePopover();
        const { block } = hit;
        popover = document.createElement('div');
        popover.className = 'tracker-popover';
        popover.style.left = (hit.x + GAP_W) + 'px';
        popover.style.top = (HEAD_H + hit.y) + 'px';

        const title = document.createElement('div');
        title.className = 'tracker-popover-title';
        title.textContent = block.pattern.name;
        popover.appendChild(title);

        // Edit: open this clip in the Pattern editor, as the Section pane
        // does — pending edits committed first, the project position
        // parked on this clip so the roll's Play loops it.
        if (opts.onOpenPattern) {
            const edit = document.createElement('button');
            edit.className = 'tracker-btn tracker-popover-edit';
            edit.textContent = 'Edit';
            edit.title = 'Open the pattern in the Pattern editor';
            edit.addEventListener('click', () => {
                commit();
                closePopover();
                if (transport && transport.setSectionPosition) transport.setSectionPosition(block.clip.startCol);
                opts.onOpenPattern(block.clip.id, block.clip.trackId, block.pattern.id);
            });
            popover.appendChild(edit);
        }

        // Repeats: only meaningful on a clip spelled in repeats; a clip cut
        // to a column count keeps its cut (the Section pane resizes those).
        if (block.clip.repeats != null) {
            const row = document.createElement('div');
            row.className = 'tracker-popover-row';
            const label = document.createElement('span');
            label.textContent = 'Repeats';
            row.appendChild(label);
            const mk = (txt, delta) => {
                const b = document.createElement('button');
                b.className = 'tracker-btn';
                b.textContent = txt;
                b.addEventListener('click', () => {
                    const next = block.clip.repeats + delta;
                    if (next < 1) return;
                    try {
                        session.update((project, section) => {
                            updateClip(project, section, block.clip.id, { repeats: next });
                        }, 'tracker');
                    } catch (e) {
                        say(e.message === 'Clip overlaps' ? 'No room: the next clip is in the way' : e.message);
                    }
                    closePopover();
                });
                return b;
            };
            row.appendChild(mk('−', -1));
            const count = document.createElement('span');
            count.className = 'tracker-popover-count';
            count.textContent = '×' + block.clip.repeats;
            row.appendChild(count);
            row.appendChild(mk('+', 1));
            popover.appendChild(row);
        }

        const addBar = document.createElement('button');
        addBar.className = 'tracker-btn tracker-popover-addbar';
        addBar.textContent = '+ Bar to pattern';
        addBar.title = 'Lengthen the pattern itself by one bar — every clip playing it follows';
        addBar.addEventListener('click', () => {
            growPattern(block);
            closePopover();
        });
        popover.appendChild(addBar);

        inner.appendChild(popover);
    }

    // --- Selection ---

    /** The block and repeat holding `row` on track `t`, or null outside a clip: from `lo` to `end`, `hi` its last cell. */
    function repeatAt(t, row) {
        const block = t.blocks.find(b => row >= b.startCol && row < b.endCol);
        if (!block) return null;
        const pc = patternCols(block.pattern);
        const lo = block.startCol + Math.floor((row - block.startCol) / pc) * pc;
        const end = Math.min(lo + pc, block.endCol);
        return { block, lo, end, hi: cellOf(t, end - TICK).from };
    }

    /** Start a selection anchored at a cell; false outside a clip. */
    function startSelection(slot, lane, col) {
        const t = bySlot(slot);
        const at = t && repeatAt(t, col);
        if (!at) { sel = null; return false; }
        const ln = t.track.compact ? 0 : Math.min(t.viewLanes - 1, Math.max(0, lane));
        sel = { slot, clipId: at.block.clip.id, lo: at.lo, hi: at.hi, a: { lane: ln, col }, h: { lane: ln, col } };
        return true;
    }

    /** Move the selection's free corner, held inside its track and repeat. */
    function extendSelection(lane, col) {
        const t = sel && bySlot(sel.slot);
        if (!t) return;
        sel.h = {
            lane: t.track.compact ? 0 : Math.max(0, Math.min(t.viewLanes - 1, lane)),
            col: Math.max(sel.lo, Math.min(sel.hi, col)),
        };
        cursor.lane = sel.h.lane;
        cursor.col = sel.h.col;
        const r = selRect();
        if (r) {
            let down = 0;
            for (let c = r.c0; c <= r.c1; c = cellOf(t, c).to) down++;
            const cells = (r.l1 - r.l0 + 1) * down;
            const every = Math.max(1, step) + ' row' + (Math.max(1, step) > 1 ? 's' : '');
            say(cells + ' cells selected — a note fills '
                + (r.l1 > r.l0 ? 'the first lane' : 'them') + ' every ' + every);
        }
        draw();
        revealCursor();
    }

    /** The selected block, or null when there is none (or just one cell). */
    function selRect() {
        if (!sel) return null;
        const r = {
            l0: Math.min(sel.a.lane, sel.h.lane), l1: Math.max(sel.a.lane, sel.h.lane),
            c0: Math.min(sel.a.col, sel.h.col), c1: Math.max(sel.a.col, sel.h.col),
        };
        return r.l0 === r.l1 && r.c0 === r.c1 ? null : r;
    }

    function clearSelection() {
        if (!sel) return;
        sel = null;
        say('');
    }

    /**
     * After a rebuild: the selection survives only while its clip is still
     * there and still covers it; lanes are re-clamped to the track.
     */
    function revalidateSelection() {
        if (!sel) return;
        const t = bySlot(sel.slot);
        const at = t && repeatAt(t, sel.a.col);
        if (!at || at.block.clip.id !== sel.clipId) { sel = null; return; }
        sel.lo = at.lo;
        sel.hi = at.hi;
        const max = t.track.compact ? 0 : t.viewLanes - 1;
        for (const c of [sel.a, sel.h]) {
            c.lane = Math.min(max, c.lane);
            c.col = cellOf(t, Math.max(sel.lo, Math.min(sel.hi, c.col))).from;
        }
    }

    /** Extend from the cursor (starting a selection there if need be). */
    function extendFromCursor(lane, col) {
        if (!sel && !startSelection(cursor.slot, cursor.lane, cursor.col)) return false;
        if (sel.slot !== cursor.slot) return false;
        extendSelection(lane, col);
        selectionMade('tracker');
        return true;
    }

    function drawSelection(ctx) {
        const r = selRect();
        const t = r && bySlot(sel.slot);
        if (!t) return;
        const x = t.x + r.l0 * t.laneW;
        const y = r.c0 * ROW_H;
        const w = (r.l1 - r.l0 + 1) * t.laneW;
        const h = (cellOf(t, r.c1).to - r.c0) * ROW_H;
        ctx.fillStyle = 'rgba(33, 150, 243, 0.16)';
        ctx.fillRect(x, y, w, h);
        // The rows a note would land on, marked down the left edge.
        ctx.fillStyle = 'rgba(33, 150, 243, 0.6)';
        for (let c = r.c0; c <= r.c1; c = cellsOn(at => cellOf(t, at), c, Math.max(1, step))) ctx.fillRect(x, c * ROW_H + 1, 3, cellH(t, c) - 2);
        ctx.strokeStyle = '#2196f3';
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }

    // --- Cursor ---

    function clampCursor() {
        revalidateSelection();
        if (layout.length === 0) return;
        let t = bySlot(cursor.slot);
        if (!t) { t = bySlot(activeSlot) || layout[0]; cursor.slot = t.track.slot; }
        cursor.lane = Math.max(0, Math.min(t.viewLanes, cursor.lane));   // viewLanes = the FX column
        cursor.sub = cursor.sub === 1 && !t.track.compact && cursor.lane < t.viewLanes ? 1 : 0;
        cursor.col = cellFor(t, cursor.lane, Math.max(0, Math.min(rows - TICK, cursor.col))).from;
    }

    /**
     * The block the lone knob belongs to: the cursor's track's last clip,
     * when that is a pattern (no final rest) and the cursor is inside it.
     * Read off the project, so `rebuild` can ask before the layout exists.
     */
    function loneKnobBlock() {
        const project = session.get();
        const section = session.getSection();
        const track = project && project.tracks.find(tr => tr.slot === cursor.slot);
        if (!track || !section) return null;
        const r = expandTrack(project, section, track);
        if (r.rests.some(x => x.final)) return null;
        const last = r.blocks.reduce((a, b) => (!a || b.endCol > a.endCol ? b : a), null);
        if (!last || cursor.col < last.startCol || cursor.col >= last.endCol) return null;
        return last;
    }

    function setCursor(slot, lane, col, sub = 0) {
        const knobBefore = loneKnobBlock();
        if (cursor.slot !== slot || cursor.lane !== lane || cursor.col !== col || cursor.sub !== sub) typing = null;
        cursor.slot = slot;
        cursor.lane = lane;
        cursor.col = col;
        cursor.sub = sub;
        if (slot !== activeSlot) { selectTrack(slot); return; }   // re-renders
        clampCursor();
        activate();
        if (loneKnobBlock() !== knobBefore && (loneKnobBlock() || knobBefore)) rebuild();
        draw();
        revealCursor();
    }

    function revealCursor() {
        const y = cursor.col * ROW_H;
        const viewH = scroll.clientHeight - HEAD_H;
        if (y < scroll.scrollTop) scroll.scrollTop = y;
        else if (viewH > ROW_H && y + ROW_H > scroll.scrollTop + viewH) scroll.scrollTop = y + ROW_H - viewH;
        const t = bySlot(cursor.slot);
        if (!t) return;
        const { x, w } = cellRect(t);
        if (x < scroll.scrollLeft + RULER_W) scroll.scrollLeft = Math.max(0, x - RULER_W);
        else if (x + w > scroll.scrollLeft + scroll.clientWidth) scroll.scrollLeft = x + w - scroll.clientWidth;
    }

    /**
     * Left/right, one sub-cell at a time: note, vel, next lane's note, …,
     * the FX column, then the next track. Compact tracks have no vel cells.
     */
    function moveLane(delta) {
        const i = layout.findIndex(t => t.track.slot === cursor.slot);
        if (i < 0) return;
        const t = layout[i];
        const subs = t.track.compact ? 1 : 2;
        const last = t.viewLanes * subs;                    // the FX column's index
        let at = cursor.lane >= t.viewLanes ? last : cursor.lane * subs + cursor.sub;
        at += delta;
        if (at >= 0 && at <= last) {
            if (at === last) { setCursor(cursor.slot, t.viewLanes, cursor.col); return; }
            setCursor(cursor.slot, Math.floor(at / subs), cursor.col, at % subs);
            return;
        }
        const j = i + (delta > 0 ? 1 : -1);
        if (j < 0 || j >= layout.length) return;
        const n = layout[j];
        if (delta > 0) setCursor(n.track.slot, 0, cursor.col);
        else setCursor(n.track.slot, n.viewLanes, cursor.col);   // its FX column
    }

    function moveTrack(delta) {
        const i = layout.findIndex(t => t.track.slot === cursor.slot);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= layout.length) return;
        setCursor(layout[j].track.slot, 0, cursor.col);
    }

    /** `col` in `lane` of track `t`, `by` cells on; held inside the grid. */
    function moved(t, lane, col, by) {
        return Math.max(0, Math.min(cellFor(t, lane, rows - TICK).from, cellsOn(at => cellFor(t, lane, at), col, by)));
    }

    function moveRow(delta) {
        const t = bySlot(cursor.slot);
        if (t) setCursor(cursor.slot, cursor.lane, moved(t, cursor.lane, cursor.col, delta));
    }

    // --- Editing ---

    /** Where an entry at the cursor lands, or null after saying why not. */
    function target() {
        const project = session.get();
        const section = session.getSection();
        const t = bySlot(cursor.slot);
        if (!project || !section || !t) return null;
        if (cursor.lane >= t.viewLanes) return null;   // the FX column: not a note cell
        const loc = locate(project, section, t.track, cursor.col);
        if (!loc) {
            say('No pattern here — place one in Section, or grow a clip with ✎');
            return null;
        }
        return { ...loc, track: t.track, lane: t.track.compact ? 0 : cursor.lane };
    }

    /** The clip under the cursor becomes the active one; off any clip the last one stays. */
    function activate() {
        const t = bySlot(cursor.slot);
        const at = t && repeatAt(t, cursor.col);
        if (at && opts.onActivateClip) opts.onActivateClip(at.block.clip, at.block);
    }

    function edited(pattern) {
        activate();
        // The first keystroke into a pattern opens an edit; the commit
        // (touchPattern below) closes it. Nothing of it travels in between.
        if (!dirty.has(pattern.id) && session.beginEdit) session.beginEdit({ patternId: pattern.id }, 'tracker');
        dirty.set(pattern.id, pattern);
        if (session.markEdit) session.markEdit({ patternId: pattern.id }, 'tracker');
        // Audible on the next pass without waiting for the commit.
        if (transport && transport.refresh) transport.refresh();
        clearTimeout(commitTimer);
        commitTimer = setTimeout(commit, COMMIT_MS);
        render();
        say('Editing ' + pattern.name + '…' + doublesNote());
    }

    /** The status's word on doubles waiting to merge, or ''. */
    function doublesNote() {
        for (const t of layout) {
            const e = t.events.find(v => doubles.get(v.note)?.gone);
            if (e) {
                const more = [...doubles.values()].filter(v => v.keep).length - 1;
                const n = doubles.get(e.note).of;
                return ' ' + nameOn(t, e.midi) + (n === 2 ? ' twice' : ' ×' + n) + ' on row ' + Math.floor(e.col)
                    + (more > 0 ? ' (and ' + more + ' more)' : '')
                    + ' — merged into one when you stop typing';
            }
        }
        return '';
    }

    /** Merge doubled notes, pack lanes afresh and tell everyone. Called
     * after the quiet time, or on leaving. */
    function commit() {
        clearTimeout(commitTimer);
        commitTimer = null;
        if (dirty.size === 0) return;
        const patterns = [...dirty.values()];
        // Where the doubles sit now, for the merge to be seen.
        const items = [];
        let mergedOn = null;
        for (const t of layout) {
            for (const e of t.events) {
                if (!doubles.get(e.note)?.gone) continue;
                const m = findDuplicates(e.pattern).merges.find(v => v.gone.includes(e.note));
                if (m) mergedOn = mergedOn || t;
                if (m) items.push({ slot: t.track.slot, lane: e.lane, col: e.col, midi: e.midi, keep: m.keep });
            }
        }
        dirty.clear();
        let merged = 0;
        let first = null;
        for (const p of patterns) {
            for (const m of mergeDuplicates(p)) {
                merged += m.gone.length;
                first = first || m.keep;
            }
            relane(p, { fresh: true });
            session.touchPattern(p.id, 'tracker');
        }
        stopGhosts();
        if (items.length && shown) {
            ghosts = { items, frame: 0, timer: setTimeout(stepGhosts, GHOST_STEP_MS) };
        }
        say(merged
            ? 'Merged ' + (merged === 1 ? 'a doubled ' + nameOn(mergedOn, first.midi) : merged + ' doubled notes')
                + ' into one note'
            : '');
        render();
    }

    /**
     * The selected block as pattern columns, or null. It never leaves one
     * repeat of one clip, so pattern column = row − the repeat's first row.
     */
    function selTarget() {
        const r = selRect();
        const t = r && bySlot(sel.slot);
        const at = t && repeatAt(t, r.c0);
        if (!at || at.block.clip.id !== sel.clipId) return null;
        return { ...r, slot: sel.slot, track: t.track, pattern: at.block.pattern, p0: onTick(r.c0 - at.lo), p1: onTick(r.c1 - at.lo) };
    }

    /** The cursor's cell in the same shape, or null off any clip: what
     * Copy takes when nothing is selected. */
    function cursorTarget() {
        const t = bySlot(cursor.slot);
        if (t && cursor.lane >= t.viewLanes) return null;   // the FX column
        const at = t && repeatAt(t, cursor.col);
        if (!at) return null;
        const lane = t.track.compact ? 0 : cursor.lane;
        return {
            l0: lane, l1: lane, c0: cursor.col, c1: cursor.col,
            slot: t.track.slot, track: t.track, pattern: at.block.pattern,
            p0: onTick(cursor.col - at.lo), p1: onTick(cursor.col - at.lo),
        };
    }

    /** The notes that start in the selection, or in the cursor's cell, and their pattern. */
    function notesHere() {
        const at = selTarget() || cursorTarget();
        if (!at) return { notes: [] };
        const last = at.track.compact ? MAX_LANES - 1 : at.l1;
        return { pattern: at.pattern, notes: blockNotes(at.pattern, at.p0, at.p1, at.l0, last) };
    }

    /** The beats the selection or the cursor's cell touches, and their pattern; null off any clip. */
    function beatsHere() {
        const at = selTarget() || cursorTarget();
        return at && { pattern: at.pattern, beats: beatsIn(at.p0, cellAt(at.pattern, at.p1).to) };
    }

    function divideHere(steps) {
        const on = beatsHere();
        if (on && setBeats(on.pattern, on.beats, steps)) edited(on.pattern);
    }

    function hitHere(hits) {
        const { pattern, notes } = notesHere();
        if (setHits(notes, hits)) edited(pattern);
    }

    function endHere(vel) {
        const { pattern, notes } = notesHere();
        if (setEndVelocity(notes, vel)) edited(pattern);
    }

    function nudgeHere(by) {
        const { pattern, notes } = notesHere();
        if (!notes.length) return;
        if (nudgeNotes(notes, by, { pattern, inCell: true })) edited(pattern);
        else say('A nudge stays within the row, or a triplet’s step: move the note to go further');
    }

    /**
     * Fill (midi) or OFF (null) or empty ('clear') the selected block. A
     * note goes into the block's first lane only — the same note again in
     * the track's other lanes would be redundant (user, 2026-11-09) — and
     * the other lanes are left as they are. OFF and clear take every lane.
     */
    function applyToSelection(st, midi, vel) {
        const last = typeof midi === 'number' ? st.l0 : st.l1;
        for (let lane = st.l0; lane <= last; lane++) {
            if (midi === 'clear') clearRange(st.pattern, st.p0, st.p1, lane);
            else fillRange(st.pattern, st.p0, st.p1, lane, midi, step, vel);
        }
        edited(st.pattern);
    }

    function enterNote(semis) {
        enterMidi(Math.max(0, Math.min(127, (octave + 1) * 12 + semis)));
    }

    /**
     * A note into the selection (filled every Step rows) or at the cursor
     * (then the cursor advances). `audition: false` when the caller has
     * already sounded it — the on-screen keyboard.
     */
    function enterMidi(midi, { audition = true, vel } = {}) {
        const st = selTarget();
        if (st) {
            applyToSelection(st, midi, vel);
            if (audition && opts.playNote) opts.playNote(midi, st.track.slot);
            chord = { st, pattern: st.pattern, lanes: [st.l0] };
            return;
        }
        const at = target();
        if (!at) return;
        putNote(at.pattern, at.patternCol, at.lane, midi);
        if (vel !== undefined) setVelocity(at.pattern, at.patternCol, at.lane, playedVelocity(vel));
        if (audition && opts.playNote) opts.playNote(midi, at.track.slot);
        lastNote.set(at.track.slot, midi);
        chord = { pattern: at.pattern, patternCol: at.patternCol, lanes: [at.lane] };
        edited(at.pattern);
        moveRow(step);
    }

    // The chord being played in from a MIDI keyboard: where its first note
    // went (the cell, or the selection) and the lanes taken so far. Later
    // notes of it share that row, one lane each, and the cursor does not
    // move again — it advanced once, for the whole chord.
    let chord = null;

    /** A further note of the chord: the next free lane on the chord's row — after the first note's lane, then before it. */
    function enterChordNote(midi, vel) {
        const free = [];
        const first = chord.lanes[0];
        for (let l = first + 1; l < MAX_LANES; l++) free.push(l);
        for (let l = 0; l < first; l++) free.push(l);
        const lane = free.find(l => !chord.lanes.includes(l));
        if (lane == null) { say(`A chord of more than ${MAX_LANES} notes: the rest are heard, not entered`); return; }
        chord.lanes.push(lane);
        if (chord.st) {
            const st = chord.st;
            fillRange(st.pattern, st.p0, st.p1, lane, midi, step, vel);
        } else {
            putNote(chord.pattern, chord.patternCol, lane, midi);
            if (vel !== undefined) setVelocity(chord.pattern, chord.patternCol, lane, playedVelocity(vel));
        }
        edited(chord.pattern);
    }

    /**
     * The on-screen keyboard or a MIDI controller, while the tab is on
     * screen: the key goes into the selection or the cursor's cell. Quietly
     * false (the key is just heard) when neither is in a pattern — no
     * nagging on every key. From a controller, `vel` is stored on the note
     * (100, the default, as none), and `chord` — another of its keys still
     * held from an entry — puts the note on that entry's row, in the next
     * lane, instead of at the cursor.
     */
    function enterKey(midi, { vel, chord: inChord = false } = {}) {
        if (!shown) return false;
        if (inChord && chord && session.getPattern(chord.pattern.id)) {
            enterChordNote(midi, vel);
            return true;
        }
        chord = null;
        if (!selTarget()) {
            const t = bySlot(cursor.slot);
            if (!t || !locate(session.get(), session.getSection(), t.track, cursor.col)) return false;
        }
        enterMidi(midi, { audition: false, vel });
        return true;
    }

    function enterOff() {
        const st = selTarget();
        if (st) { applyToSelection(st, null); return; }
        const at = target();
        if (!at) return;
        if (!putOff(at.pattern, at.patternCol, at.lane)) { say('Nothing sounding here to stop'); return; }
        edited(at.pattern);
        moveRow(step);
    }

    function clearHere() {
        const st = selTarget();
        if (st) { applyToSelection(st, 'clear'); return; }
        const at = target();
        if (!at) return;
        if (!clearCell(at.pattern, at.patternCol, at.lane)) { moveRow(step); return; }
        edited(at.pattern);
        moveRow(step);
    }

    /** Digits rolled into the cell under the cursor (vel or fx arg). */
    function rollDigits(d, max) {
        const here = cursor.slot + ':' + cursor.lane + ':' + cursor.col + ':' + cursor.sub;
        if (!typing || typing.at !== here) typing = { at: here, digits: '' };
        typing.digits = (typing.digits + d).slice(-3);
        return Math.min(max, parseInt(typing.digits, 10));
    }

    /** A digit into the velocity cell: the note's velocity, rolled up. */
    function enterVelocity(d) {
        const at = target();
        if (!at) return;
        const v = Math.max(1, rollDigits(d, 127));
        const note = setVelocity(at.pattern, at.patternCol, at.lane, v);
        if (!note) { say('No note starts here — velocity sits on a note, or on its OFF'); return; }
        edited(at.pattern);
        if (note.start === at.patternCol) say('Velocity ' + v);
        else say('End velocity ' + v + (note.hits > 1 ? '' : ' — heard once the note has more than one hit'));
    }

    function clearVelocity() {
        const at = target();
        if (!at) return;
        const note = setVelocity(at.pattern, at.patternCol, at.lane, null);
        if (!note) { moveRow(step); return; }
        edited(at.pattern);
        say(note.start === at.patternCol ? 'Velocity back to the default (' + DEFAULT_VELOCITY + ')' : 'End velocity cleared: every hit alike');
        moveRow(step);
    }

    /** The FX column: a letter is the command, digits roll its argument. */
    function enterFxCmd(letter) {
        const t = bySlot(cursor.slot);
        const section = session.getSection();
        if (!t || !section) return;
        const was = fxAt(section, t.track.id, cursor.col);
        const arg = was ? was.arg : 0;
        session.update((project, sec) => {
            setSectionFx(sec, t.track.id, cursor.col, { cmd: letter, arg });
        }, 'tracker');
        say(describeCommand({ cmd: letter, arg }) + ' — digits set the argument');
    }

    function enterFxArg(d) {
        const t = bySlot(cursor.slot);
        const section = session.getSection();
        if (!t || !section) return;
        const was = fxAt(section, t.track.id, cursor.col);
        if (!was) { say('Type a command letter first (A–Z)'); return; }
        const arg = rollDigits(d, MAX_FX_ARG);
        session.update((project, sec) => {
            setSectionFx(sec, t.track.id, cursor.col, { cmd: was.cmd, arg });
        }, 'tracker');
        say(describeCommand({ cmd: was.cmd, arg }));
    }

    function clearFx() {
        const t = bySlot(cursor.slot);
        const section = session.getSection();
        if (!t || !section) return;
        if (!fxAt(section, t.track.id, cursor.col)) { moveRow(step); return; }
        session.update((project, sec) => { setSectionFx(sec, t.track.id, cursor.col, null); }, 'tracker');
        moveRow(step);
    }

    canvas.addEventListener('keydown', (e) => {
        const eat = () => { e.preventDefault(); e.stopPropagation(); };
        // Ctrl/Cmd+C / +X: the selection becomes a stamp (X: a cut).
        // Stopped here, so the Section's and the roll's own keys stay out.
        if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[cxCX]$/.test(e.key)) {
            if (armStamp(e.key === 'x' || e.key === 'X')) eat();
            return;
        }
        // An armed stamp owns the keys that move and place it.
        if (stamp) {
            const steps = {
                ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
                PageUp: [0, -COLS_PER_MEASURE], PageDown: [0, COLS_PER_MEASURE],
            };
            if (e.key in steps && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
                nudgeStamp(...steps[e.key]);
                eat();
                return;
            }
            if (e.key === 'Enter' || ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'v' || e.key === 'V'))) {
                placeStampHere();
                eat();
                return;
            }
            if (e.key === 'Escape') {
                forgetClipboard();
                eat();
                return;
            }
        }
        // No stamp armed: Ctrl+V pastes the clipboard at the cursor —
        // after Escape there is none, and nothing happens.
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'v' || e.key === 'V')) {
            if (clip) { pasteAtCursor(); eat(); }
            return;
        }
        if (e.key === 'Escape' && clip) {
            forgetClipboard();
            eat();
            return;
        }
        // Alt+arrows: the ticks run down with the rows, the hits across.
        if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^Arrow/.test(e.key)) {
            const by = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') nudgeHere(by);
            else hitHere(Math.max(1, ...notesHere().notes.map(n => n.hits || 1)) + by);
            eat();
            return;
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        let handled = true;
        const arrows = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
        if (e.shiftKey && e.key in arrows) {
            const [dl, dc] = arrows[e.key];
            const from = sel ? sel.h : cursor;
            const t = bySlot(cursor.slot);
            if (t) extendFromCursor(from.lane + dl, moved(t, 0, from.col, dc));
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        if (e.key === 'Escape' && sel) {
            clearSelection();
            draw();
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        // Moving the cursor drops the selection; entries keep it, so a
        // second note can replace the first.
        if (/^(Arrow|Page|Home$|End$|Tab$)/.test(e.key)) clearSelection();
        const kind = cellKind();
        const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
        if (kind === 'vel' && digit) enterVelocity(digit[1]);
        else if (kind === 'vel' && (e.key === 'Delete' || e.key === 'Backspace')) clearVelocity();
        else if (kind === 'fx' && !e.shiftKey && /^Key[A-Z]$/.test(e.code)) enterFxCmd(e.code.slice(3));
        else if (kind === 'fx' && digit) enterFxArg(digit[1]);
        else if (kind === 'fx' && (e.key === 'Delete' || e.key === 'Backspace')) clearFx();
        else if (kind !== 'note' && ((e.code in NOTE_KEYS && !e.shiftKey) || e.code === 'Digit1')) { /* note keys mean nothing off the note cell */ }
        else if (e.code in NOTE_KEYS && !e.shiftKey) enterNote(NOTE_KEYS[e.code]);
        else if (e.code === 'Digit1') enterOff();
        else if (e.key === 'Delete' || e.key === 'Backspace') clearHere();
        else if (e.key === 'ArrowUp') moveRow(-1);
        else if (e.key === 'ArrowDown') moveRow(1);
        else if (e.key === 'PageUp') moveRow(-COLS_PER_MEASURE);
        else if (e.key === 'PageDown') moveRow(COLS_PER_MEASURE);
        else if (e.key === 'Home') moveRow(-rows);
        else if (e.key === 'End') moveRow(rows);
        else if (e.key === 'ArrowLeft') moveLane(-1);
        else if (e.key === 'ArrowRight') moveLane(1);
        else if (e.key === 'Tab') moveTrack(e.shiftKey ? -1 : 1);
        else if (e.code === 'NumpadAdd') { octave = Math.min(8, octave + 1); octaveSel.value = String(octave); }
        else if (e.code === 'NumpadSubtract') { octave = Math.max(0, octave - 1); octaveSel.value = String(octave); }
        else handled = false;
        if (handled) {
            // Keep the Section's Delete, the roll's tools, the keyboard's
            // shortcuts out of it: the tracker has the keys while focused.
            e.preventDefault();
            e.stopPropagation();
        }
    });

    // The shadow leaves with the pointer; the stamp stays armed.
    canvas.addEventListener('mouseleave', () => {
        if (stamp && stamp.at) { stamp.at = null; draw(); }
    });

    canvas.addEventListener('focus', () => { focused = true; draw(); });
    canvas.addEventListener('blur', () => { focused = false; draw(); });

    // One selection on screen at a time (selection-bus.js). The tracker was
    // off the bus: its canvas keeps DOM focus when a Section clip is pressed
    // (that mousedown preventDefaults), so it went on eating Delete while a
    // clip looked selected. Now it drops its selection, stamp and focus
    // whenever another editor claims the keys.
    onSelectionElsewhere('tracker', () => {
        const hadSel = !!sel;
        if (stamp) cancelStamp();
        clearSelection();
        if (document.activeElement === canvas && canvas.blur) canvas.blur();
        if (hadSel) draw();
    });

    // --- Pointer: ✎, cursor placement, and note drags ---

    function pointAt(e) {
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        return { x, y, at: Math.max(0, Math.min(rows - TICK, y / ROW_H)), row: Math.max(0, Math.min(rows - 1, Math.floor(y / ROW_H))) };
    }

    canvas.addEventListener('mousedown', (e) => {
        // Any press here makes the tracker the active editor: the Section's
        // clips and the roll's notes drop theirs (selection-bus.js).
        selectionMade('tracker');
        const p = pointAt(e);
        // An armed stamp: the press is where the copy goes, nothing else.
        if (stamp) {
            if (canvas.focus) canvas.focus({ preventScroll: true });
            placeStamp(p);
            return;
        }
        const hit = pencils.find(h => p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h);
        if (hit && hit.kind === 'grow') { closePopover(); growPattern(hit.block); return; }
        if (hit && (hit.kind === 'capTop' || hit.kind === 'capBottom')) { closePopover(); startCapDrag(hit, p); return; }
        if (hit && hit.kind === 'rest') { closePopover(); startRestDrag(hit, p); return; }
        if (hit && hit.kind === 'knob') { closePopover(); startLoneKnob(hit, p); return; }
        if (hit) { openPopover(hit); return; }
        closePopover();
        // preventScroll: a plain focus() scrolls the (tall) canvas into
        // view, which tucks the top rows under the sticky heads.
        if (canvas.focus) canvas.focus({ preventScroll: true });
        const t = trackAt(p.x);
        if (!t) return;
        const hitAt = hitCell(t, p.x);
        // The FX column: just the cursor there — no selections, no holds.
        if (hitAt.fx) { clearSelection(); setCursor(t.track.slot, t.viewLanes, p.row); return; }
        const lane = hitAt.lane;
        const row = rowIn(t, p.at * ROW_H);
        // Shift: extend from the cursor in this track, and keep extending
        // while the button is held.
        if (e.shiftKey && t.track.slot === cursor.slot && extendFromCursor(lane, row)) {
            selDrag = { slot: t.track.slot };
            document.addEventListener('mousemove', onSelMove);
            document.addEventListener('mouseup', onSelEnd);
            return;
        }
        // A press inside the selection keeps it — held, it moves the block.
        const r = selRect();
        const inSel = !!r && sel.slot === t.track.slot
            && lane >= r.l0 && lane <= r.l1 && row >= r.c0 && row <= r.c1;
        if (!inSel) clearSelection();
        setCursor(t.track.slot, lane, row, hitAt.sub);
        startPress(t.track.slot, lane, row, inSel);
    });

    /**
     * The cell of track `t` at canvas x: the lane and its sub-cell
     * (0 note, 1 velocity), or the FX column. Lanes clamp to the track.
     */
    function hitCell(t, x) {
        const off = x - t.x;
        if (off >= t.viewLanes * t.laneW) return { fx: true, lane: t.viewLanes, sub: 0 };
        if (t.track.compact) return { fx: false, lane: 0, sub: 0 };
        const lane = Math.max(0, Math.min(t.viewLanes - 1, Math.floor(off / t.laneW)));
        return { fx: false, lane, sub: off - lane * t.laneW >= LANE_W ? 1 : 0 };
    }

    /**
     * A press, until it becomes a gesture. Off its cell first: a selection
     * dragged out from it. Released first: a click. Held still HOLD_MS:
     * inside the selection, the block moves; on a note's first row, the
     * note; elsewhere nothing — and moving after still selects.
     */
    function startPress(slot, lane, row, inSel) {
        cancelPress();
        pending = { slot, lane, row, inSel };
        pending.timer = setTimeout(armHold, HOLD_MS);
        document.addEventListener('mousemove', onPressMove);
        document.addEventListener('mouseup', onPressUp);
    }

    function onPressMove(e) {
        if (!pending) return;
        const t = bySlot(pending.slot);
        if (!t) { cancelPress(); return; }
        const c = cellIn(t, e);
        if (c.lane === pending.lane && c.row === pending.row) return;
        const { slot, lane, row } = pending;
        cancelPress();
        // Left the cell before any hold: drag out a selection from it.
        if (!startSelection(slot, lane, row)) { say('Select inside a pattern: there is no clip here'); draw(); return; }
        selDrag = { slot };
        document.addEventListener('mousemove', onSelMove);
        document.addEventListener('mouseup', onSelEnd);
        extendSelection(c.lane, c.row);
    }

    function onPressUp() {
        const p = pending;
        cancelPress();
        // A click inside the selection drops it, as a click elsewhere did.
        if (p && p.inSel) { clearSelection(); draw(); }
    }

    function cancelPress() {
        if (!pending) return;
        clearTimeout(pending.timer);
        pending = null;
        document.removeEventListener('mousemove', onPressMove);
        document.removeEventListener('mouseup', onPressUp);
    }

    function armHold() {
        const p = pending;
        const t = p && bySlot(p.slot);
        if (!t) { cancelPress(); return; }
        // Read against the layout as it is now: a press can re-render (a
        // new active track), so nothing from the press itself is trusted.
        const st = p.inSel ? selTarget() : null;
        const ev = !st && !t.track.compact && t.events.find(v => v.col === p.row && v.lane === p.lane);
        if (!st && !ev) { p.timer = null; return; }   // nothing to move: still a press
        cancelPress();
        if (st) {
            blockMove = { st, slot: p.slot, row: p.row, lane: p.lane, dr: 0, dl: 0 };
            document.addEventListener('mousemove', onBlockMove);
            document.addEventListener('mouseup', onBlockEnd);
            say('Move the selection');
        } else {
            drag = { event: ev, track: t, row: p.row };
            document.addEventListener('mousemove', onDragMove);
            document.addEventListener('mouseup', onDragEnd);
            say('Drag ' + nameOn(t, ev.midi) + ' up or down');
        }
        armed = { slot: p.slot, lane: t.track.compact ? 0 : p.lane, row: p.row };
        canvas.style.cursor = 'grabbing';
        draw();
    }

    function disarm() {
        armed = null;
        canvas.style.cursor = '';
    }

    // --- Copy: the stamp ---

    /**
     * Copy: the selected block becomes a stamp, its shadow starting over
     * the selection itself so the arrows can steer it at once. With no
     * selection, the cursor's cell is the block.
     */
    function armStamp(cut = false) {
        // Already armed: Ctrl+C / Ctrl+X just switch it between copy and cut.
        if (stamp) {
            stamp.cut = cut;
            sayStamp();
            draw();
            return true;
        }
        const st = selTarget() || cursorTarget();
        if (!st) return false;
        commit();
        stamp = {
            block: copyBlock(st.pattern, st.p0, st.p1, st.l0, st.l1),
            at: null,
            cut,
            source: {
                pattern: st.pattern,
                notes: blockNotes(st.pattern, st.p0, st.p1, st.l0, st.l1),
                slot: st.slot, l0: st.l0, l1: st.l1, c0: st.c0, c1: st.c1,
            },
        };
        stamp.at = stampTargetAt(bySlot(st.slot), st.l0, st.c0);
        sayStamp();
        draw();
        selectionMade('tracker');
        return true;
    }

    function sayStamp() {
        say(stamp.cut
            ? 'Arrows move the cut block — Enter, Ctrl+V or a click places it (the original goes then), Escape cancels'
            : 'Arrows move the copy — Enter, Ctrl+V or a click places it, Escape cancels');
    }

    function cancelStamp() {
        if (!stamp) return;
        stamp = null;
        canvas.style.cursor = '';
        say('');
        draw();
    }

    /**
     * Where the stamp's top-left cell lands for a canvas point: the track
     * and cell under it, pulled back so the block stays inside that
     * repeat of the pattern and the track's lanes. Null off any clip.
     */
    function stampTarget(p) {
        const t = trackAt(p.x);
        if (!t) return null;
        const lane = t.track.compact ? 0 : hitCell(t, p.x).lane;
        return stampTargetAt(t, lane, rowIn(t, p.at * ROW_H));
    }

    /** The same, from a cell: track `t`, lane, section row. */
    function stampTargetAt(t, lane, row, block = stamp.block) {
        const at = t && repeatAt(t, row);
        if (!at) return null;
        const { rows, lanes } = block;
        const room = Math.max(t.track.compact ? 1 : t.viewLanes, lanes);
        return {
            slot: t.track.slot,
            lane: Math.max(0, Math.min(room - lanes, t.track.compact ? 0 : lane)),
            col: cellOf(t, Math.max(at.lo, Math.min(at.end - rows, row))).from,
            lo: at.lo,
            end: at.end,
            pattern: at.block.pattern,
            clipId: at.block.clip.id,
        };
    }

    /**
     * Steer the shadow by `dl` lanes and `dc` rows. Pinned against a
     * repeat's edge, a row step hops into the next repeat (or clip);
     * pinned against the track's lanes, a lane step crosses into the
     * neighbouring track. A step with nowhere to go does nothing.
     */
    function nudgeStamp(dl, dc) {
        // The pointer may have carried the shadow off the grid: restart
        // from where the copy came from, or the cursor.
        const cur = stamp.at
            || (sel && stampTargetAt(bySlot(sel.slot), Math.min(sel.a.lane, sel.h.lane), Math.min(sel.a.col, sel.h.col)))
            || stampTargetAt(bySlot(cursor.slot), cursor.lane, cursor.col);
        if (!cur) return;
        let t = bySlot(cur.slot);
        if (!t) return;
        let lane = cur.lane + dl;
        const lanes = t.track.compact ? 1 : t.viewLanes;
        if (dl && (lane < 0 || lane + stamp.block.lanes > lanes)) {
            const j = layout.indexOf(t) + (dl > 0 ? 1 : -1);
            if (j < 0 || j >= layout.length) return;
            t = layout[j];
            lane = dl > 0 ? 0 : (t.track.compact ? 0 : t.viewLanes) - stamp.block.lanes;
        }
        let at = stampTargetAt(t, lane, cellsOn(c => cellOf(t, c), cur.col, dc));
        // Clamped back where it was: hop over the repeat's edge.
        if (dc && at && t.track.slot === cur.slot && at.col === cur.col && at.lane === cur.lane) {
            at = stampTargetAt(t, lane, dc > 0 ? cur.end : cur.lo - TICK);
        }
        if (!at) return;
        stamp.at = at;
        stamp.led = false;
        draw();
        revealStamp();
    }

    /** Keep the shadow's corner on screen while the arrows steer it. */
    function revealStamp() {
        const at = stamp && stamp.at;
        const t = at && bySlot(at.slot);
        if (!t) return;
        const y = at.col * ROW_H;
        const viewH = scroll.clientHeight - HEAD_H;
        if (y < scroll.scrollTop) scroll.scrollTop = y;
        else if (viewH > ROW_H && y + ROW_H > scroll.scrollTop + viewH) scroll.scrollTop = y + ROW_H - viewH;
        const x = t.x + at.lane * t.laneW;
        if (x < scroll.scrollLeft + RULER_W) scroll.scrollLeft = Math.max(0, x - RULER_W);
        else if (x + t.laneW > scroll.scrollLeft + scroll.clientWidth) scroll.scrollLeft = x + t.laneW - scroll.clientWidth;
    }

    function followStamp(p) {
        const at = stampTarget(p);
        const was = stamp.at;
        if (was && at && was.slot === at.slot && was.lane === at.lane && was.col === at.col) return;
        if (!was && !at) return;
        stamp.at = at;
        stamp.led = true;
        canvas.style.cursor = at ? 'copy' : 'not-allowed';
        draw();
    }

    /** A click: the copy goes down under the pointer. */
    function placeStamp(p) {
        stamp.at = stampTarget(p);
        placeStampHere();
    }

    /** Enter / Ctrl+V / the click: the copy goes down where the shadow is,
     * becomes the selection, and the stamp is spent. */
    function placeStampHere() {
        // Read afresh: the layout may have changed since the last move.
        const at = stamp.at && stampTargetAt(bySlot(stamp.at.slot), stamp.at.lane, stamp.at.col);
        stamp.at = at;
        if (!at) { say('Not in a pattern — move the copy over a clip, or Escape'); return; }
        const { block, cut, source } = stamp;
        stamp = null;
        canvas.style.cursor = '';
        // A cut takes the original away first, so a destination that
        // overlaps it keeps the pasted notes.
        if (cut) removeNotes(source.pattern, source.notes);
        pasteBlock(at.pattern, onTick(at.col - at.lo), at.lane, block);
        const on = bySlot(at.slot);
        const c1 = cellOf(on, Math.min(at.end, at.col + block.rows) - TICK).from;
        sel = {
            slot: at.slot, clipId: at.clipId, lo: at.lo, hi: cellOf(on, at.end - TICK).from,
            a: { lane: at.lane, col: at.col }, h: { lane: at.lane + block.lanes - 1, col: c1 },
        };
        cursor.slot = at.slot;
        cursor.lane = at.lane;
        cursor.col = at.col;
        if (at.slot !== activeSlot) selectTrack(at.slot);
        if (cut && source.pattern !== at.pattern) edited(source.pattern);
        // The block stays on the clipboard; the shadow goes. A cut has
        // done its removing — from here on it pastes copies.
        clip = { block };
        edited(at.pattern);
        say((cut ? 'Moved' : 'Copied') + ' — move the cursor and Ctrl+V to paste it again, Escape to forget it');
    }

    /**
     * Ctrl+V with the clipboard and no stamp armed: paste with the
     * block's top-left at the cursor, exactly there — rows past the end of
     * that repeat are dropped, never shifted up. Nothing without a pattern
     * under the cursor. The pasted block becomes the selection.
     */
    function pasteAtCursor() {
        const t = bySlot(cursor.slot);
        const at = t && repeatAt(t, cursor.col);
        if (!at) { say('No pattern under the cursor — nothing pasted'); return; }
        const { block } = clip;
        const rows = Math.min(block.rows, at.end - cursor.col);
        const lane = t.track.compact ? 0 : Math.min(cursor.lane, Math.max(0, MAX_LANES - block.lanes));
        const fit = { rows, lanes: block.lanes, items: block.items.filter(i => i.dCol < rows) };
        pasteBlock(at.block.pattern, onTick(cursor.col - at.lo), lane, fit);
        sel = {
            slot: t.track.slot, clipId: at.block.clip.id, lo: at.lo, hi: at.hi,
            a: { lane, col: cursor.col }, h: { lane: lane + block.lanes - 1, col: cellOf(t, cursor.col + rows - TICK).from },
        };
        cursor.lane = lane;
        edited(at.block.pattern);
        say('Pasted at row ' + Math.floor(cursor.col) + ' — Ctrl+V again elsewhere, Escape to forget it');
    }

    /** Escape: no clipboard, no move in flight, no selection. */
    function forgetClipboard() {
        clip = null;
        cancelStamp();
        clearSelection();
        say('');
        draw();
    }

    /** A cut in flight: its source dimmed and outlined in red — what will go. */
    function drawCutSource(ctx) {
        const src = stamp && stamp.cut && stamp.source;
        const t = src && bySlot(src.slot);
        if (!t) return;
        const x = t.x + src.l0 * t.laneW;
        const y = src.c0 * ROW_H;
        const w = (src.l1 - src.l0 + 1) * t.laneW;
        const h = (cellOf(t, src.c1).to - src.c0) * ROW_H;
        ctx.fillStyle = 'rgba(16, 16, 32, 0.6)';
        ctx.fillRect(x, y, w, h);
        ctx.setLineDash && ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#e94560';
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        ctx.setLineDash && ctx.setLineDash([]);
    }

    /** The shadow: the block's outline and its notes where the click would put them. */
    function drawStamp(ctx) {
        drawCutSource(ctx);
        const at = stamp && stamp.at;
        const t = at && bySlot(at.slot);
        if (!t) return;
        const { rows, lanes, items } = stamp.block;
        const x = t.x + at.lane * t.laneW;
        const y = at.col * ROW_H;
        const h = Math.min(rows, at.end - at.col) * ROW_H;
        // Covers the cells beneath, so the copy's notes read on their own.
        ctx.fillStyle = 'rgba(16, 16, 32, 0.9)';
        ctx.fillRect(x, y, lanes * t.laneW, h);
        ctx.fillStyle = 'rgba(76, 175, 80, 0.12)';
        ctx.fillRect(x, y, lanes * t.laneW, h);
        ctx.setLineDash && ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#4caf50';
        ctx.strokeRect(x + 0.5, y + 0.5, lanes * t.laneW - 1, h - 1);
        ctx.setLineDash && ctx.setLineDash([]);
        ctx.fillStyle = '#81c784';
        for (const it of items) {
            const col = onTick(at.col + it.dCol);
            if (col >= at.end) continue;
            textIn(ctx, t, col, nameOn(t, it.midi), x + it.dLane * t.laneW + 4);
        }
    }

    // --- Moving the selection ---

    /** Follow the pointer, the block held inside its repeat and its track's lanes. */
    function onBlockMove(e) {
        const m = blockMove;
        const t = m && bySlot(m.slot);
        if (!t) return;
        const c = cellIn(t, e);
        const { st } = m;
        const maxLane = t.track.compact ? 0 : t.viewLanes - 1;
        const at = repeatAt(t, st.c0);
        const top = Math.max(at.lo, Math.min(at.end - (cellOf(t, st.c1).to - st.c0), st.c0 + c.row - m.row));
        const dr = onTick(cellOf(t, top).from - st.c0);
        const dl = Math.max(-st.l0, Math.min(maxLane - st.l1, c.lane - m.lane));
        if (dr !== m.dr || dl !== m.dl) { m.dr = dr; m.dl = dl; draw(); }
    }

    function onBlockEnd(e) {
        document.removeEventListener('mousemove', onBlockMove);
        document.removeEventListener('mouseup', onBlockEnd);
        disarm();
        if (!blockMove) return;
        onBlockMove(e);
        const { st, dr, dl } = blockMove;
        blockMove = null;
        say('');
        if (!dr && !dl) { draw(); return; }
        moveBlock(st.pattern, st.p0, st.p1, st.l0, st.l1, dr, dl);
        // The selection travels with what it held.
        for (const c of [sel.a, sel.h]) { c.col = onTick(c.col + dr); c.lane += dl; }
        cursor.col = onTick(cursor.col + dr);
        cursor.lane += dl;
        edited(st.pattern);
    }

    /** While moving: the block's outline and its notes, where they would land. */
    function drawBlockMove(ctx) {
        const m = blockMove;
        const t = m && bySlot(m.slot);
        if (!t || (!m.dr && !m.dl)) return;
        const { st } = m;
        const x = t.x + (st.l0 + m.dl) * t.laneW;
        const y = (st.c0 + m.dr) * ROW_H;
        const h = (cellOf(t, st.c1).to - st.c0) * ROW_H;
        // Covers the cells beneath, which the move will overwrite anyway.
        ctx.fillStyle = 'rgba(16, 16, 32, 0.9)';
        ctx.fillRect(x, y, (st.l1 - st.l0 + 1) * t.laneW, h);
        ctx.setLineDash && ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#2196f3';
        ctx.strokeRect(x + 0.5, y + 0.5, (st.l1 - st.l0 + 1) * t.laneW - 1, h - 1);
        ctx.setLineDash && ctx.setLineDash([]);
        ctx.fillStyle = '#64b5f6';
        for (const ev of t.events) {
            if (ev.col < st.c0 || ev.col > st.c1 || ev.lane < st.l0 || ev.lane > st.l1) continue;
            textIn(ctx, t, onTick(ev.col + m.dr), nameOn(t, ev.midi), t.x + (ev.lane + m.dl) * t.laneW + 4);
        }
    }

    /** The cell of track `t` at canvas y; the grid goes on below its end. */
    const rowIn = (t, y) => cellOf(t, Math.floor(Math.max(0, y / ROW_H) * TICKS_PER_ROW) / TICKS_PER_ROW).from;

    /** The cell under a client point, read against the selection's track. */
    function cellIn(t, e) {
        const p = pointAt(e);
        return {
            lane: t.track.compact ? 0 : Math.min(t.viewLanes - 1, Math.max(0, Math.floor((p.x - t.x) / t.laneW))),
            row: rowIn(t, p.y),
        };
    }

    function onSelMove(e) {
        if (!selDrag) return;
        const t = bySlot(selDrag.slot);
        if (!t) return;
        const c = cellIn(t, e);
        extendSelection(c.lane, c.row);
    }

    function onSelEnd() {
        document.removeEventListener('mousemove', onSelMove);
        document.removeEventListener('mouseup', onSelEnd);
        selDrag = null;
    }

    function onDragMove(e) {
        if (!drag) return;
        const row = rowIn(drag.track, e.clientY - canvas.getBoundingClientRect().top);
        if (row !== drag.row) { drag.row = row; draw(); }
    }

    function onDragEnd(e) {
        document.removeEventListener('mousemove', onDragMove);
        document.removeEventListener('mouseup', onDragEnd);
        disarm();
        if (!drag) return;
        say('');
        onDragMove(e);
        const { event, row } = drag;
        drag = null;
        const delta = row - event.col;
        if (delta === 0) { draw(); return; }
        const pattern = event.pattern;
        const start = onTick(event.patternCol + delta);
        if (start < 0) { say('A note cannot move before its pattern starts'); draw(); return; }
        // Past the end: the pattern grows by the bars it takes to hold it.
        const need = measuresFor(start);
        if (need > pattern.measures) {
            const why = growBlocker(session.get(), pattern.id, need);
            if (why) { say('No room: ' + why); draw(); return; }
            makeWay(pattern.id, need);
            pattern.measures = need;
        }
        moveNote(pattern, event.note, start);
        cursor.col = row;
        edited(pattern);
    }

    // --- New patterns: double-click empty space, or a library drop ---

    /** The track whose lanes — or the gap right of them — hold x. */
    const trackOrGapAt = (x) => layout.find(t => x >= t.x && x < t.x + t.w + GAP_W) || null;

    /**
     * Place `patternId` on `t` at `row`, refusing (with a message) where a
     * clip already is or the next one leaves no room. True when placed.
     */
    function placePattern(t, patternId, row) {
        const inside = t.blocks.find(b => row >= b.startCol && row < b.endCol);
        if (inside) { say('There is a clip here already: ' + inside.pattern.name); return false; }
        let placed = null;
        try {
            session.update((p, section) => {
                placed = addClip(p, section, { trackId: t.track.id, patternId, startCol: row });
            }, 'tracker');
        } catch (e) {
            say(e.message === 'Clip overlaps' ? 'No room: the next clip is in the way' : e.message);
            return false;
        }
        return !!placed;
    }

    /** Room on track `t` from `row` to the next clip's start (Infinity: none). */
    function roomAt(t, row) {
        let next = Infinity;
        for (const b of t.blocks) if (b.startCol >= row) next = Math.min(next, b.startCol);
        return next - row;
    }

    /** A new one-bar pattern on empty space of `t`, at `row`. Returns it, or null with the reason said. */
    function newPatternAt(t, row) {
        // Checked before creating: a refused one must not leave
        // an orphan pattern in the library.
        if (roomAt(t, row) < COLS_PER_MEASURE) { say('No room for a bar here: the next clip is in the way'); return null; }
        commit();
        const pattern = session.createPattern({ name: defaultPatternName(session.get(), session.getSection(), t.track.slot), measures: 1 }, 'tracker');
        if (!pattern) return null;
        if (!placePattern(t, pattern.id, row)) { session.removePattern(pattern.id, 'tracker'); return null; }
        setCursor(t.track.slot, 0, row);
        return pattern;
    }

    const clipAt = (t, row) => t.blocks.find(b => row >= b.startCol && row < b.endCol) || null;

    canvas.addEventListener('dblclick', (e) => {
        const p = pointAt(e);
        const t = trackAt(p.x);
        if (!t || clipAt(t, p.row)) return;     // a clip: that is editing
        const pattern = newPatternAt(t, p.row);
        if (pattern) say(pattern.name + ' — type notes into it');
    });

    // --- The handheld controls (tracker-pad.js) ---
    //
    // What its buttons do, in LSDJ's manner: A puts the last note down and,
    // held, turns the D-pad into the value's own control; the cursor stays
    // where it is (Step is for typing). Everything lands through the same
    // functions as the keys.

    const lastNote = new Map();     // slot → the note A puts down next
    let lastFx = COMMANDS[0].letter;
    let selecting = false;          // the D-pad stretches the selection instead of moving on

    const isKit = (t) => t.track.engine === ENGINE_PERCUSSION;

    /** Do `fn` without the cursor advancing after it. */
    function staying(fn) {
        const was = step;
        step = 0;
        try { fn(); } finally { step = was; }
    }

    /** The note starting in the cursor's cell, or null. */
    const noteUnder = () => notesHere().notes[0] || null;

    function rememberNote(t, midi) {
        lastNote.set(t.track.slot, midi);
        if (opts.playNote) opts.playNote(midi, t.track.slot);
    }

    /** `midi` moved by the D-pad: semitones and octaves, or from drum to drum. */
    function noteStepped(t, midi, dx, dy) {
        if (!isKit(t)) return midi + (dx || -dy * 12);
        const drums = Object.keys(DRUM_NAMES);
        const i = drums.indexOf(drumOfNote(midi)) + (dx || -dy);
        return drumNote(drums[(i + drums.length) % drums.length]);
    }

    /** A + D-pad on notes: all of them, or none where one would leave the range. */
    function stepNotes(t, dx, dy) {
        const { pattern, notes } = notesHere();
        if (!notes.length) { say('No note here to change'); return; }
        const to = notes.map(n => noteStepped(t, n.midi, dx, dy));
        if (to.some(m => m < 0 || m > 127)) { say('That is as far as the notes go'); return; }
        notes.forEach((n, i) => { n.midi = to[i]; });
        edited(pattern);
        rememberNote(t, to[0]);
    }

    function stepVelocity(dx, dy) {
        const at = target();
        if (!at) return;
        // Set and read back in one: the cell is a note's own velocity, or
        // the end velocity on its OFF, which starts from the note's.
        const by = dx || -dy * 10;
        const all = blockNotes(at.pattern, 0, patternCols(at.pattern), at.lane, at.lane);
        const starts = noteUnder();
        const here = starts || all.find(n => onTick(n.start + n.dur) === at.patternCol);
        if (!here) { say('No note starts here — velocity sits on a note, or on its OFF'); return; }
        const own = here.vel ?? DEFAULT_VELOCITY;
        const v = Math.max(1, Math.min(127, (starts ? own : here.velEnd ?? own) + by));
        setVelocity(at.pattern, at.patternCol, at.lane, v);
        edited(at.pattern);
        say((starts ? 'Velocity ' : 'End velocity ') + v);
    }

    function stepFx(t, dx, dy) {
        const was = fxAt(session.getSection(), t.track.id, cursor.col);
        if (!was) { say('No effect here to change'); return; }
        const i = COMMANDS.findIndex(c => c.letter === was.cmd);
        const cmd = dy ? COMMANDS[(i + dy + COMMANDS.length) % COMMANDS.length].letter : was.cmd;
        const arg = Math.max(0, Math.min(MAX_FX_ARG, was.arg + dx));
        lastFx = cmd;
        session.update((project, sec) => setSectionFx(sec, t.track.id, cursor.col, { cmd, arg }), 'tracker');
        say(describeCommand({ cmd, arg }));
    }

    const pad = {
        /** The D-pad: one cell; `far` (B held) a bar, or a track. */
        move(dx, dy, far = false) {
            const rowsBy = dy * (far ? COLS_PER_MEASURE : 1);
            if (stamp) { nudgeStamp(dx, rowsBy); return; }
            const t = bySlot(cursor.slot);
            if (!t) return;
            selecting = selecting && !!sel;
            if (selecting) { extendFromCursor(sel.h.lane + dx, moved(t, 0, sel.h.col, rowsBy)); return; }
            clearSelection();
            if (dx) { if (far) moveTrack(dx); else moveLane(dx); }
            // Down a column of velocities it stays among them.
            else setCursor(cursor.slot, cursor.lane, moved(t, cursor.lane, cursor.col, rowsBy), cursor.sub);
            draw();
        },
        /** A goes down: place the copy, or put the last note (or effect) here; on a note, take it as the last. */
        press() {
            if (stamp) { placeStampHere(); if (!stamp) say('Placed — Paste puts it down again'); return; }
            const t = bySlot(cursor.slot);
            if (!t) { say('No track yet — put a sound on one in the Mixer'); return; }
            if (selTarget()) return;                // held, the D-pad changes all of it
            const kind = cellKind(t);
            if (kind === 'fx') {
                if (!fxAt(session.getSection(), t.track.id, cursor.col)) enterFxCmd(lastFx);
                return;
            }
            if (kind === 'vel') return;
            if (!clipAt(t, cursor.col)) { say('No pattern here — + Pattern makes one'); return; }
            const there = noteUnder();
            if (there) { rememberNote(t, there.midi); return; }
            const at = target();
            const midi = lastNote.get(t.track.slot) ?? (isKit(t) ? drumNote('kick') : Math.min(127, (octave + 1) * 12));
            putNote(at.pattern, at.patternCol, at.lane, midi);
            edited(at.pattern);
            rememberNote(t, midi);
        },
        /** The D-pad with A held: the value under the cursor, or every note selected. */
        change(dx, dy) {
            const t = bySlot(cursor.slot);
            if (!t || stamp) return;
            const kind = selTarget() ? 'note' : cellKind(t);
            if (kind === 'fx') stepFx(t, dx, dy);
            else if (kind === 'vel') stepVelocity(dx, dy);
            else stepNotes(t, dx, dy);
        },
        clear() {
            if (stamp) { cancelStamp(); return; }
            const kind = selTarget() ? 'note' : cellKind();
            staying(kind === 'fx' ? clearFx : kind === 'vel' ? clearVelocity : clearHere);
        },
        off() { if (!stamp) staying(enterOff); },
        /** B let go with nothing done: out of whatever is going on. */
        cancel() {
            selecting = false;
            if (stamp) { cancelStamp(); return; }
            clearSelection();
            draw();
        },
        select() {
            if (stamp) return;
            if (selecting && sel) { pad.cancel(); return; }
            selecting = startSelection(cursor.slot, cursor.lane, cursor.col);
            say(selecting ? 'The D-pad stretches the selection — B or Select drops it' : 'No pattern here to select in');
            draw();
        },
        copy(cut = false) {
            selecting = false;
            say(armStamp(cut) ? 'The D-pad moves the ' + (cut ? 'cut block' : 'copy') + ' — A places it, B cancels' : 'Nothing here to copy');
        },
        paste() {
            if (stamp) { pad.press(); return; }
            if (!clip) { say('Nothing copied yet'); return; }
            selecting = false;
            pasteAtCursor();
            say('Pasted');
        },
        newPattern() {
            const t = bySlot(cursor.slot);
            if (!t) { say('No track yet — put a sound on one in the Mixer'); return; }
            const here = clipAt(t, cursor.col);
            if (here) { say('There is a clip here already: ' + here.pattern.name); return; }
            // On the bar, where that is free.
            const bar = Math.floor(cursor.col / COLS_PER_MEASURE) * COLS_PER_MEASURE;
            const pattern = newPatternAt(t, clipAt(t, bar) || roomAt(t, bar) < COLS_PER_MEASURE ? cursor.col : bar);
            if (pattern) say(pattern.name + ' — A puts a note down');
        },
        isSelecting: () => selecting && !!sel,
        setOn(on) { padOn = on; if (shown) { draw(); revealCursor(); } },     // the grid's size has just changed
    };

    /**
     * A pattern dragged from the Section pane's library, released at a
     * client point. False when the point is not over the grid (the caller
     * tries its own targets); true when it was — placed, or refused with a
     * message.
     */
    function dropPattern(clientX, clientY, patternId) {
        if (!shown || !session.getPattern(patternId)) return false;
        const view = scroll.getBoundingClientRect();
        if (clientX < view.left || clientX >= view.right || clientY < view.top + HEAD_H || clientY >= view.bottom) return false;
        const r = canvas.getBoundingClientRect();
        const x = clientX - r.left;
        const y = clientY - r.top;
        const t = trackOrGapAt(x);
        if (!t || y < 0) return false;
        const row = Math.min(rows - 1, Math.floor(y / ROW_H));
        commit();
        if (placePattern(t, patternId, row)) {
            say(session.getPattern(patternId).name + ' placed at row ' + row);
            setCursor(t.track.slot, 0, row);
        }
        return true;
    }

    // Compact `+` cells carry their full story in the canvas title.
    canvas.addEventListener('mousemove', (e) => {
        const p = pointAt(e);
        // The browser also reports a pointer at rest, when the page scrolled
        // or changed under it: that must not take the shadow from the keys.
        const still = pointerAt === e.clientX + ':' + e.clientY;
        pointerAt = e.clientX + ':' + e.clientY;
        if (stamp) { if (!still || stamp.led) followStamp(p); return; }
        const t = trackAt(p.x);
        let tip = '';
        const button = pencils.find(h => p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h);
        if (button) {
            tip = button.kind === 'knob'
                ? `Loop point of ${button.block.pattern.name} — press and drag down to add a rest after it`
                : button.kind === 'rest'
                ? `Loop point — the rest ends here (${button.rest.endCol - button.rest.startCol} rows); drag to resize, up to its first row to remove`
                : button.kind === 'grow'
                ? `Add a bar to ${button.block.pattern.name} (${button.block.pattern.measures} → ${button.block.pattern.measures + 1}) — every clip playing it follows`
                : button.kind === 'capTop'
                ? `Top cap of ${button.block.pattern.name} — drag up to extend, down to trim`
                : button.kind === 'capBottom'
                ? `Bottom cap of ${button.block.pattern.name} — drag down to extend, up to trim`
                : `${button.block.pattern.name}: Edit, repeats, + Bar`;
        } else if (t && t.track.compact && t.cells) {
            const cell = t.cells.get(rowIn(t, p.at * ROW_H));
            if (cell && cell.starts.length + cell.offs.length > 1) {
                tip = cell.starts.map(ev => nameOn(t, ev.midi) + timingMark(ev.note, ticksInCell(ev.pattern, ev.note)) + ' (lane ' + (ev.lane + 1) + ')')
                    .concat(cell.offs.map(ev => 'OFF (lane ' + (ev.lane + 1) + ')'))
                    .join(', ');
            }
        }
        if (canvas.title !== tip) canvas.title = tip;
    });

    document.addEventListener('mousedown', (e) => {
        if (popover && !popover.contains(e.target) && e.target !== canvas) closePopover();
    }, true);

    // --- Track selection ---

    function selectTrack(slot) {
        activeSlot = slot;
        cursor.slot = slot;
        if (opts.onSelectTrack) opts.onSelectTrack(slot);
        render();
        activate();
        draw();
        revealCursor();
    }

    // --- Playhead + follow ---

    function moveTo(col, heads = []) {
        // The tracks' own heads, where they differ from the global line.
        for (const [id, el] of headLines) {
            const t = layout.find(o => o.track.id === id);
            const h = col >= 0 && t && heads.find(o => o.trackId === id);
            if (!h || h.row === col) { el.style.display = 'none'; continue; }
            el.style.display = '';
            el.style.top = (HEAD_H + h.row * ROW_H) + 'px';
            el.style.left = t.x + 'px';
            el.style.width = t.w + 'px';
            el.classList.toggle('stopped', !!h.stopped);
        }
        for (const h of heads) if (col >= 0 && !headLines.has(h.trackId) && layout.some(t => t.track.id === h.trackId)) { headLine(h.trackId); return moveTo(col, heads); }
        if (!(col >= 0)) { playheadEl.style.display = 'none'; return; }
        playheadEl.style.display = '';
        playheadEl.style.top = (HEAD_H + col * ROW_H) + 'px';
        if (followPlayhead && shown) {
            const y = col * ROW_H;
            if (y < scroll.scrollTop || y > scroll.scrollTop + scroll.clientHeight - ROW_H * 4) {
                scroll.scrollTop = Math.max(0, y - scroll.clientHeight / 3);
            }
        }
    }

    if (transport) {
        transport.subscribe((pos) => {
            moveTo(pos.playing || pos.recording ? pos.sectionCol : -1, pos.heads || []);
        });
    }

    // --- Viewport, for the Section pane's rectangle ---

    function viewport() {
        // The heads are sticky inside the scroller, so the rows on screen
        // start at scrollTop and fill what is left under the heads.
        const startCol = Math.floor(scroll.scrollTop / ROW_H);
        const endCol = Math.min(rows, Math.ceil((scroll.scrollTop + Math.max(0, scroll.clientHeight - HEAD_H)) / ROW_H));
        return { startCol, endCol: Math.max(startCol + 1, endCol) };
    }

    function reportViewport() {
        if (!opts.onViewport) return;
        opts.onViewport(shown ? viewport() : null);
    }
    scroll.addEventListener('scroll', reportViewport);
    // The rows on screen also change when the scroller is laid out at all
    // (the first render of a reload runs before the dock is in the
    // document, and reported a one-row viewport) or resized with its pane.
    if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => { if (shown) reportViewport(); }).observe(scroll);
    }

    // --- Render + wiring ---

    function render() {
        rebuild();
        renderHeads();
        draw();
    }

    onPresence(() => { if (shown) render(); });
    onCursors(() => { if (shown) draw(); });
    session.subscribe((ev) => {
        if (ev.kind === 'patches') return;   // canvas drags; nothing of ours
        // Another editor changed a pattern we hold uncommitted: ours is the
        // same object, so nothing is lost — but commit now, so the lanes
        // and the event order stay simple.
        if (ev.source !== 'tracker' && dirty.size) commit();
        closePopover();
        render();
    });

    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('pagehide', commit);
    }

    return {
        element: container,
        render,
        /** The dock shows/hides panels with CSS; a hidden canvas measures 0. */
        setShown(on) {
            shown = !!on;
            if (shown) render();
            else { cancelStamp(); commit(); reportViewport(); }
        },
        setActiveSlot(slot) {
            if (slot === activeSlot) return;
            activeSlot = slot;
            cursor.slot = slot;
            if (shown) render();
        },
        getViewport: viewport,
        /** Another clip is the active one now. */
        redraw() { if (shown) draw(); },
        /** Announce what was typed now, without waiting for the pause. */
        commit,
        dropPattern,
        enterKey,
        pad,
        /** A control at the start of the tools line (the toolbar's switch). */
        addControl(el) { controls.insertBefore(el, controls.firstChild); },
        /**
         * The slot an entry would land on right now: the selected block's
         * track if there is a selection, else the cursor's. The Mixer's
         * record light uses it to blink the strip that just took a note.
         */
        entrySlot() {
            const st = selTarget();
            return st ? st.slot : cursor.slot;
        },
        /** For tests: the selected block in section rows, or null. */
        getSelection: () => {
            const r = selRect();
            return r && { slot: sel.slot, lanes: [r.l0, r.l1], rows: [r.c0, r.c1] };
        },
        /** For tests and the e2e: commit pending edits now. */
        flush: commit,
        getCursor: () => ({ ...cursor }),
    };
}
