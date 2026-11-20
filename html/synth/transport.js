// Transport — the one owner of the clock.
//
// Before this, the piano roll listened to the tick worker, decided what to
// play and drew its own playhead, while the toolbar separately started the
// worker for recording. Two owners of one clock is how a Play during a take
// used to route ticks to the wrong handler. Now the worker is subscribed to
// here, exactly once, and everything else listens to this.
//
// Three modes:
//   piece   — play every section in order, end to end. The Section pane
//             follows: as the playhead enters a section, that section
//             becomes the edited one, so what is on screen is what sounds.
//   section — play the arrangement of the edited section.
//   pattern — loop the pattern being edited (the roll's Play and Record):
//             one placement of that pattern, from its start to its end, and
//             never longer — a take is always one pattern long. A pattern
//             placed several times loops the placement nearest the
//             section position (`sectionPos`: the last column played, or
//             where the Section tab parked it by opening a clip). A pattern
//             nowhere loops alone.
//
// Orthogonal to the mode: **accompaniment** (persisted). It decides whether
// the rest of the section is heard inside the pattern window, or only the
// pattern being written. It never changes the window — that is the mode's
// job, and the reason the two are separate settings.
//
// Recording runs in either. The clock is the same; what differs is where a
// recorded column lands, which is `mapRecordColumn()`.
//
// This clock can also be heard outside: when MIDI clock out is switched on,
// start, stop and every column are handed to midi-manager, which turns each
// column into its six 24-PPQN ticks. Nothing here changes if it is off, and
// the transport never asks whether a device is listening.
//
// And it can be someone else's: with "sync to external clock" on, Play (or
// Record) only **arms** — the worker is not started, and the columns come
// from midi-manager's clock-in events once the device sends Start. The
// device's Stop pauses us but leaves us armed, so its next Start or
// Continue is followed too; our own Stop disarms. Song Position (the MIDI
// message) is ignored, so Continue resumes from wherever we were. Note
// durations use the device's measured tempo, falling back to ours until it is
// known.

import {
    createSectionSequence, createPatternSequence, createPieceSequence, msPerColumn,
    patternPlacements, nearestPlacement,
} from './section-sequencer.js';
import { createPlayer } from './player.js';
import { createNoteOutput } from './note-output.js';
import { COLS_PER_MEASURE, clipCols, bpmAt, pieceLayout } from '../components/project-model.js';
import * as midiManager from './midi-manager.js';

const MODE_KEY = 'openpatches_transport_mode';
const ACCOMPANY_KEY = 'openpatches_transport_accompany';
export const MODES = ['piece', 'section', 'pattern'];
const MAX_CONSECUTIVE_ERRORS = 3;

function loadAccompany() {
    try {
        return localStorage.getItem(ACCOMPANY_KEY) !== 'off';   // default: play along
    } catch { return true; }
}

function loadMode() {
    try {
        const m = localStorage.getItem(MODE_KEY);
        return MODES.includes(m) ? m : 'section';
    } catch { return 'section'; }
}

/**
 * @param {object} opts
 * @param {object} opts.session        the shared project session
 * @param {function} opts.getPattern   id → the live pattern (the roll's copy)
 * @param {function} opts.getEditTarget () → { trackId, clipId, pattern, slot } | null
 * @param {function} opts.playNote     (midi, durMs, voiceData, slot, noteOpts) — noteOpts carries `velocity`
 * @param {function} opts.getSlotData  slot → voice bank entry
 * @param {function} [opts.onStop]     release whatever is still sounding
 */
export function createTransport(opts) {
    const {
        session, tickWorker, startWorker, stopWorker, tempoWorker,
        playNote, getSlotData, getEditTarget, getPattern, onStop,
    } = opts;
    const log = opts.log || (() => {});

    let mode = loadMode();
    let accompany = loadAccompany();   // hear the rest of the section inside the pattern window
    let playing = false;
    let recording = false;
    let sequence = null;
    let lastCol = -1;
    // The Player (player.js) owns the heads — where every track is and what
    // fires; it is rebuilt with the sequence and re-seeked to `lastCol`.
    // `nextRaw` is the worker count the next tick should carry; any other
    // (the first tick, an external `continue`, a skipped tick) seeks first.
    let player = null;
    let nextRaw = null;
    // While a take runs: the heads' rows per worker tick, so a note played
    // at tick k is written where its track's head *was* — a looped short
    // track records into its own bar, not at the nominal column.
    let takeLog = null;
    let sectionPos = 0;       // section column the pattern loop anchors to (see header)
    let placement = null;     // the placement pattern mode is looping, null when alone
    let consecutiveErrors = 0;
    let warnedOutsideClip = false;
    let armed = null;         // 'play' | 'record' while waiting on, or following, an external clock
    let pendingStart = false; // pressed, but waiting out an autosave — see deferIfSaving()
    let startGen = 0;         // bumped by every start/stop, so a deferred start can tell it is stale
    const subscribers = new Set();
    // A **guest**: another sequence riding this clock — an auditioned
    // project (synth/audition.js). It is ticked after the host's own events
    // with the same tick, staleness and due time, and told when the clock
    // stops. `hostMuted` drops the host's note-ons (offs still pass, so
    // nothing hangs) — hearing the guest alone without touching a Mixer
    // mute, which is project data.
    let guest = null;
    let hostMuted = false;

    function editTarget() {
        return getEditTarget ? getEditTarget() : null;
    }

    function buildSequence() {
        placement = null;
        const project = session.get();
        const section = project && session.getSection();
        if (!project || !section) return createPatternSequence(null, 0);
        if (mode === 'piece') return createPieceSequence(project);
        if (mode === 'pattern') {
            const t = editTarget();
            if (!t || !t.pattern) return createPatternSequence(null, 0);
            const places = patternPlacements(project, section, t.pattern.id);
            if (places.length === 0) return createPatternSequence(t.pattern, t.slot);
            placement = nearestPlacement(places, sectionPos);
            return createSectionSequence(project, section, {
                onlyTrackId: accompany ? null : t.trackId,
                range: { startCol: placement.startCol, endCol: placement.endCol },
            });
        }
        return createSectionSequence(project, section);
    }

    /**
     * Rebuild after any edit — the sequencer snapshots patterns on purpose.
     *
     * The tempo rides along, because BPM is one of the things an edit can
     * change and the worker is told its rate once, at start: without this a
     * BPM typed mid-playback would be used for note *durations* (they read
     * the session on every tick) while the columns kept arriving at the old
     * rate, and the clock we send out would disagree with both.
     */
    function refresh() {
        sequence = buildSequence();
        // The new Player adopts what the old one has sounding, so those
        // notes still get their offs; forgetting `nextRaw` makes the next
        // tick seek to its own column — the heads land on the right row
        // and the row already fired is not fired again.
        const snap = player ? player.snapshot() : null;
        const held = player ? player.sounding() : [];
        player = createPlayer(sequence);
        // Phase 4: the heads carry on from where they are (a jump-stretched
        // Section has no honest nominal column to seek by); only when the
        // state does not fit the new sequence does the next tick seek.
        if (!(snap && player.restore(snap))) {
            player.adopt(held);
            nextRaw = null;
        }
        retempo();
        return sequence;
    }

    /** Position the Player at `col` for a fresh start; the first tick seeks anyway. */
    function placePlayer(col) {
        if (!player) player = createPlayer(sequence);
        if (col >= 0 && sequence.range) player.start(col);
        nextRaw = null;
    }

    /** Where the playhead is, for `notify`: the Player's heads when it stands at `col`. */
    function locateAt(col) {
        if (player && player.ready() && player.col() === col) return player.locate();
        return sequence.locate(col);
    }

    /**
     * Push the project's tempo at a running worker. A no-op when we are not
     * the one keeping time: stopped, or following an external clock, where
     * the columns come from the device and the worker is not running.
     */
    function retempo() {
        if (!playing && !recording) return false;
        if (armed || !tempoWorker) return false;
        sentTempo = Math.round(getBpm() * 1000);
        tempoWorker(tickWorker, getBpm());
        return true;
    }

    /**
     * The tempo *here*: the project's, or the section's override, ramped
     * towards the section's end tempo by where the playhead is (`bpmAt`).
     * In piece mode "the section" is the one the playhead is in. At rest
     * (no column) it is the edited section's start tempo.
     */
    function getBpm() {
        const project = session.get();
        const here = whereInSection(lastCol);
        return bpmAt(project, here.section, here.col);
    }

    /** The section a transport column is in, and the column inside it. */
    function whereInSection(col) {
        if (col >= 0 && sequence && sequence.kind === 'piece') return sequence.localize(col);
        const section = session.getSection();
        return { section, sectionId: section ? section.id : null, col: col >= 0 ? col : 0 };
    }

    /**
     * Hand a ramp's tempo on, every tick it changes. The worker re-anchors
     * on its last tick, so each step is seamless; the tempo is an integer
     * of milli-BPM across the buffer, which is what is compared here.
     */
    let sentTempo = 0;
    function rampTempo() {
        if (!tempoWorker || armed) return;
        const t = Math.round(getBpm() * 1000);
        if (t === sentTempo) return;
        sentTempo = t;
        tempoWorker(tickWorker, t / 1000);
    }

    /**
     * The tempo notes are timed with: the device's when we follow one and
     * it is known, else the project's (as overridden by the section).
     *
     * Deliberately *not* named `effectiveBpm` — project-model exports one
     * of that name, imported here as `sectionBpm`, and a local of the same
     * name would shadow it inside this closure and make `getBpm()` recurse
     * into itself. It did, briefly.
     */
    function playbackBpm() {
        if (armed) {
            const ext = midiManager.getExternalBpm();
            if (ext) return ext;
        }
        return getBpm();
    }

    const slaved = () => midiManager.getSyncToClock();
    /** Armed and the device has not started us (yet, or again). */
    const waiting = () => !!armed && !playing && !recording;

    function notify(extra = {}) {
        const t = editTarget();
        const col = extra.col != null ? extra.col : lastCol;
        let edit = null;
        if (col >= 0 && sequence) {
            if (mode === 'pattern' && placement) {
                edit = { clipId: placement.clipId, patternCol: col - placement.startCol };
            } else if (mode === 'pattern') {
                edit = t ? { clipId: t.clipId, patternCol: col } : null;
            } else if (t) {
                const here = locateAt(col).tracks[t.trackId];
                // Only when the clip under the playhead is the one being
                // edited: the same track may carry several clips.
                if (here && here.clipId === t.clipId) {
                    edit = { clipId: here.clipId, patternCol: here.patternCol };
                }
            }
        }
        // `sectionCol` is the position on the edited section's timeline,
        // for the Section pane's playhead: the same as `col` whenever the
        // sequence is the section (both modes, except a lone pattern); in
        // piece mode the column inside the section the playhead is in, if
        // that is the edited one; -1 otherwise.
        const sectionCol = sectionColumn(col);
        // `heads`: every track's own playhead (section rows, with `looped`
        // and `stopped`), for the views to draw where it differs from `col`.
        const heads = player && player.ready() && col >= 0 ? player.positions() : [];
        const pos = {
            playing, recording, mode, col, sectionCol, edit, seam: false, rawCol: -1,
            waiting: waiting(), pending: pendingStart, bpm: playbackBpm(), heads,
            ...extra,
        };
        for (const fn of [...subscribers]) {
            try { fn(pos); } catch (e) { console.warn('[transport] subscriber failed:', e); }
        }
    }

    function sectionColumn(col) {
        if (col < 0 || !sequence) return -1;
        if (sequence.kind === 'section') return col;
        if (sequence.kind === 'piece') {
            const here = sequence.localize(col);
            const edited = session.getSection();
            return edited && here.sectionId === edited.id ? here.col : -1;
        }
        return -1;
    }

    function startWorkerAt(startCol) {
        const bpm = getBpm();
        sentTempo = Math.round(bpm * 1000);
        if (startWorker) startWorker(tickWorker, bpm, startCol);
        else if (tickWorker) tickWorker.postMessage({ type: 'start', bpm, startCol });
    }

    function stopTheWorker() {
        if (stopWorker) stopWorker(tickWorker);
        else if (tickWorker) tickWorker.postMessage({ type: 'stop' });
    }

    // The one interface everything sounds through (note-output.js): ons held
    // open, offs explicit, and an all-off for Stop. The Player says what and
    // when; this says how.
    const output = opts.output || createNoteOutput(playNote);

    /**
     * Sound the events the Player armed for this tick — offs first (they are
     * ordered so by the Player), then ons. A stale tick sends only the offs:
     * its notes are dropped, and an off whose on was never sent is a no-op.
     */
    function fire(events, stale = false, at = Date.now(), early = []) {
        const ms = msPerColumn(playbackBpm());
        const sound = (ev) => {
            if (hostMuted) return;
            const entry = getSlotData(ev.slot);
            output.noteOn(ev, ev.dur * ms, entry ? entry.voiceData : null);
        };
        // A humanized note is due off the tick: `offset` rows from this
        // tick's due time, measured on the same clock, so the worker's
        // lateness is not added to the nudge. Early notes of the next row
        // are due a row further on (minus their nudge). A Stop meanwhile
        // cancels them (`startGen`).
        const gen = startGen;
        const later = (fn, dueMs) => {
            setTimeout(() => {
                if (gen !== startGen || !(playing || recording)) return;
                try { fn(); } catch (e) { log('[transport] a humanized note failed: ' + (e && e.message)); }
            }, Math.max(0, dueMs - Date.now()));
        };
        if (!stale) {
            for (const ev of early) {
                const due = at + (1 + ev.offset) * ms;
                if (ev.type === 'off') later(() => output.noteOff(ev.slot, ev.midi), due);
                else later(() => sound(ev), due);
            }
        }
        for (const ev of events) {
            if (ev.type === 'off') { output.noteOff(ev.slot, ev.midi); continue; }
            if (stale) continue;
            // A note just played in by the user must not be echoed back at
            // them on the same pass; the flag is cleared at the loop seam.
            if (recording && ev.note && ev.note._recordedInSession) continue;
            if (ev.offset > 0) { later(() => sound(ev), at + ev.offset * ms); continue; }
            try {
                sound(ev);
                consecutiveErrors = 0;
            } catch (e) {
                consecutiveErrors++;
                if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
                    log('[transport] stopping after repeated playback errors');
                    stop();
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * How late a worker tick may arrive and still sound. A window that loses
     * focus mid-playback (Chrome's download bubble, say) can have its ticks
     * held back and then delivered all at once; sounding them would play
     * every missed note in one cluster. Late ticks only move the playhead.
     */
    const STALE_TICK_MS = 150;

    /** Hand the tick on to the guest, if there is one. `hostCol` -1: no host range. */
    function tickGuest(rawCol, stale, at, hostCol) {
        if (!guest) return;
        try {
            guest.tick({ rawCol, stale, at, hostCol, msPerCol: msPerColumn(playbackBpm()) });
        } catch (e) {
            log('[transport] the guest failed a tick: ' + (e && e.message));
        }
    }

    function onTick(rawCol, stale = false, at = Date.now()) {
        if (!playing && !recording) return;
        if (!sequence || !sequence.range) {
            // Nothing of the host's to play — but a guest may have started
            // the clock on its own (play() lets it).
            if (playing) tickGuest(rawCol, stale, at, -1);
            return;
        }
        // First, before any note work: these are timestamps for the device.
        // A stale tick (see STALE_TICK_MS) moves the playhead and nothing
        // else: no clock burst to the device, no notes.
        if (!stale) midiManager.clockColumn(rawCol, getBpm());
        // The Player walks the heads; a tick the worker count did not lead
        // up to (the first, an external continue, a skipped one) seeks first.
        if (!player) player = createPlayer(sequence);
        const seeked = rawCol !== nextRaw;
        if (seeked) player.start(sequence.columnForTick(rawCol));
        nextRaw = rawCol + 1;
        if (recording && takeLog) takeLog.set(rawCol, player.positions());
        // The seam is the first row of a new pass — the heads realigned; the
        // recorder finalises notes held across it. A seek that lands on the
        // range's first column counts too (the worker wrapped us there).
        // The heads as they stand for this tick — read before it advances them.
        const heads = player.positions();
        const step = player.tick();
        const { col, events } = step;
        const seam = step.seam || (seeked && rawCol > 0 && col === sequence.range.startCol);
        lastCol = col;
        if (sequence.kind === 'section') sectionPos = col;
        if (sequence.kind === 'piece') followPiece(col);
        if (!stale) rampTempo();
        if (!fire(events, stale, at, step.early || [])) return;
        tickGuest(rawCol, stale, at, col);
        notify({ col, rawCol, seam, heads });
    }

    /**
     * Piece mode: the Section pane shows the section being played. Switching
     * the edited section announces a 'section' change, which the editors
     * re-render on; this sequence is not rebuilt by it (nothing here listens
     * to the session), so the position is kept.
     */
    function followPiece(col) {
        const here = sequence.localize(col);
        const edited = session.getSection();
        if (edited && here.sectionId !== edited.id) {
            session.setSection(here.sectionId, 'transport');
        }
        if (edited && here.sectionId === edited.id) sectionPos = here.col;
    }

    if (tickWorker && tickWorker.addEventListener) {
        tickWorker.addEventListener('message', (e) => {
            if (!e.data || e.data.type !== 'tick') return;
            if (armed) return;             // following a device: its clock, not the worker's
            const at = e.data.at;
            onTick(e.data.col, typeof at === 'number' && Date.now() - at > STALE_TICK_MS,
                typeof at === 'number' ? at : Date.now());
        });
    }

    // The external clock. Only heard while armed — pressing Play is still
    // the user's decision; the device decides when.
    midiManager.subscribeClockIn((ev) => {
        if (ev.type === 'sync') {
            // Switched off under us: whatever we were waiting for will not
            // come. Switched on while running: the worker's take ends.
            if (armed || playing || recording) stop();
            return;
        }
        if (!armed) return;
        if (ev.type === 'start' || ev.type === 'continue') {
            const fromTop = ev.type === 'start' || lastCol < 0;
            refresh();
            // A take into an empty section has no range and still runs (the
            // recorder keeps its own time); playback with nothing to play
            // was refused at Play, so this guard is for safety.
            if (armed === 'record') recording = true;
            else if (sequence.range) playing = true;
            else return;
            if (fromTop) lastCol = sequence.range ? sequence.range.startCol : 0;
            placePlayer(lastCol);
            consecutiveErrors = 0;
            log(`[transport] external clock ${ev.type}`);
            notify({ col: lastCol });
        } else if (ev.type === 'stop') {
            if (!playing && !recording) return;
            playing = false;
            recording = false;
            log('[transport] external clock stopped — still armed');
            notify({ col: lastCol });
            if (onStop) onStop();
        } else if (ev.type === 'column') {
            onTick(ev.rawCol);
        }
    });

    /** The edited section's clips — the arrangement the transport plays. */
    function clipsHere() {
        const section = session.getSection();
        return section ? section.clips : [];
    }

    function hasAnythingToPlay() {
        if (!sequence || !sequence.range) return false;
        if (mode === 'pattern' && sequence.kind === 'pattern') {
            const t = editTarget();
            return !!(t && t.pattern && t.pattern.notes.length > 0);
        }
        if (mode === 'pattern' && !accompany) {
            const t = editTarget();
            return !!(t && t.pattern && t.pattern.notes.length > 0);
        }
        if (mode === 'pattern') {
            // Anything with notes inside the window counts — the backing
            // alone is worth hearing while the pattern is still empty.
            const { startCol, endCol } = sequence.range;
            return clipsHere().some(c => {
                const p = getPattern(c.patternId);
                const span = p && clipCols(c, p);
                return !!span && p.notes.length > 0
                    && span.startCol < endCol && span.endCol > startCol;
            });
        }
        // The piece is what the arrangement places, not the whole library:
        // an unplaced section does not play.
        const project = session.get();
        const sections = mode === 'piece'
            ? (project ? pieceLayout(project).parts.map(p => p.section) : [])
            : [session.getSection()];
        return sections.some(sec => sec && sec.clips.some(c => {
            const p = getPattern(c.patternId);
            return !!p && p.notes.length > 0;
        }));
    }

    /**
     * Start. `mode` names the scope the button means — the Section tab's
     * Play is section, the roll's is pattern — and is switched to (and remembered)
     * first; without it the current mode plays. `fromCol` starts part-way
     * through the range (the Piece panel's "play from this block"); it is
     * clamped into the range, and ignored when following a device clock,
     * which starts us where it starts.
     */
    function play({ mode: wanted, fromCol } = {}) {
        if (recording) return false;      // the take owns the clock
        if (wanted) api.setMode(wanted);
        if (playing || armed) stop();
        refresh();
        if (!hasAnythingToPlay()) {
            // A guest alone may run the clock: the host's playhead stays
            // parked (-1) and only the guest is ticked. Not under an external
            // clock — arming for a device on a guest's behalf is a step too far.
            if (!guest || slaved()) return false;
            lastCol = -1;
            consecutiveErrors = 0;
            return deferIfSaving(() => {
                playing = true;
                notify({ col: -1 });
                startWorkerAt(0);
            });
        }
        const { startCol, endCol } = sequence.range;
        lastCol = Number.isFinite(fromCol)
            ? Math.min(Math.max(Math.floor(fromCol), startCol), Math.max(startCol, endCol - 1))
            : startCol;
        consecutiveErrors = 0;
        if (slaved()) { lastCol = startCol; placePlayer(lastCol); return arm('play'); }
        placePlayer(lastCol);
        return deferIfSaving(() => {
            playing = true;
            notify({ col: lastCol });
            midiManager.clockStart(lastCol);
            // The worker counts from the offset into the range;
            // columnForTick() lands it back on lastCol.
            startWorkerAt(lastCol - startCol);
        });
    }

    /**
     * Pressing Play the millisecond an autosave begins must not start the
     * clock mid-write: the save is a synchronous clone of the whole project
     * on this thread, and the first columns would be scheduled late.
     *
     * So the press is taken — `pending` goes out in the position broadcast,
     * and the button shows itself held down — and the start runs when the
     * store goes quiet. `whenIdle()` resolves immediately when nothing is
     * being written, which is every press but the unlucky one, so the
     * common path costs a microtask and nothing is visible.
     *
     * A Stop (or anything else that moves the transport) while deferred
     * wins: `startGen` is bumped by every start and stop, so a start that
     * is no longer the current intent quietly does nothing.
     */
    function deferIfSaving(start) {
        if (!session.whenIdle || !session.isSaving || !session.isSaving()) {
            start();
            return true;
        }
        const gen = ++startGen;
        pendingStart = true;
        notify({ col: lastCol });
        session.whenIdle().then(() => {
            pendingStart = false;
            if (gen !== startGen) return;    // stopped, or restarted, meanwhile
            start();
        });
        return true;
    }

    /**
     * Wait for the device. The playhead is parked at the start column and
     * the position broadcast says `waiting`, so the buttons can show it.
     */
    function arm(what) {
        armed = what;
        log(`[transport] armed for ${what}, waiting for MIDI clock start`);
        notify({ col: lastCol });
        return true;
    }

    function stop() {
        const wasRunning = playing || recording || !!armed || pendingStart;
        startGen++;               // a deferred start is no longer wanted
        pendingStart = false;
        playing = false;
        recording = false;
        armed = null;
        lastCol = -1;
        nextRaw = null;
        takeLog = null;
        warnedOutsideClip = false;
        midiManager.clockStop();
        stopTheWorker();
        output.allOff();
        if (guest && wasRunning) {
            try { guest.stopped(); } catch (e) { log('[transport] the guest failed to stop: ' + (e && e.message)); }
        }
        notify({ col: -1 });
        // Stopping the clock only stops new note-ons; whatever is ringing
        // has to be cut explicitly.
        if (wasRunning && onStop) onStop();
        return wasRunning;
    }

    /** Start a take. `mode` names the scope, as for play(). */
    function startRecording({ mode: wanted } = {}) {
        if (wanted) api.setMode(wanted);
        // A take is into one section: the piece has no single pattern
        // window to write into, so recording from piece mode records the
        // edited section.
        if (mode === 'piece') api.setMode('section');
        if (playing || armed) stop();
        refresh();
        if (!sequence.range) {
            // Nothing placed yet: a pattern-length loop so the take has a
            // grid to land on.
            log('[transport] recording into an empty section');
        }
        lastCol = sequence.range ? sequence.range.startCol : 0;
        placePlayer(lastCol);
        takeLog = new Map();
        consecutiveErrors = 0;
        warnedOutsideClip = false;
        if (slaved()) return arm('record');
        recording = true;
        notify({ col: lastCol });
        midiManager.clockStart(lastCol);
        startWorkerAt(0);
        return true;
    }

    function stopRecording() {
        if (!recording) return false;
        return stop();
    }

    const api = {
        getMode() { return mode; },
        /**
         * Park the section position while at rest — what pattern mode anchors
         * its choice of placement to. The Section tab calls it when a clip is
         * opened, so that clip is the one that loops.
         */
        setSectionPosition(col) {
            if (playing || recording) return false;
            sectionPos = Math.max(0, Math.floor(col) || 0);
            if (mode === 'pattern') refresh();
            return true;
        },
        getSectionPosition() { return sectionPos; },
        /**
         * Is the rest of the section heard inside the pattern window? Takes
         * effect immediately, mid-take included: it changes what sounds,
         * never the loop, so there is no position to lose.
         */
        getAccompany() { return accompany; },
        setAccompany(on) {
            accompany = !!on;
            try { localStorage.setItem(ACCOMPANY_KEY, accompany ? 'on' : 'off'); } catch { /* ignore */ }
            refresh();
            return accompany;
        },
        getPlacement() { return placement; },
        /**
         * Switch mode. Stops first: the two modes have different ranges, so
         * carrying a column across would land the playhead anywhere.
         */
        setMode(next) {
            if (!MODES.includes(next) || next === mode) return mode;
            if (playing || recording || armed) stop();
            mode = next;
            try { localStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
            refresh();
            notify({ col: -1 });
            return mode;
        },
        play, stop, refresh, getBpm,
        /**
         * Ride this clock: `g.tick({rawCol, stale, at, hostCol, msPerCol})`
         * every tick while it runs, `g.stopped()` when it stops. One guest
         * at a time; a new one replaces the old (whose `stopped()` runs).
         */
        setGuest(g) {
            if (guest && guest !== g) { try { guest.stopped(); } catch { /* replaced anyway */ } }
            guest = g || null;
        },
        /** Drop `g` if it is still the guest. Leaves the clock running. */
        clearGuest(g) {
            if (guest === g) guest = null;
            if (!guest) hostMuted = false;
        },
        getGuest() { return guest; },
        /** Silence the host's note-ons (a guest heard alone). Offs still pass. */
        setHostMuted(on) {
            hostMuted = !!on;
            if (hostMuted) output.allOff();
            return hostMuted;
        },
        isHostMuted() { return hostMuted; },
        startRecording, stopRecording,
        isPlaying() { return playing; },
        isRecording() { return recording; },
        /** Armed for an external clock that has not started us (yet, or again). */
        isWaiting() { return waiting(); },
        /** Playing, recording, or armed and waiting — anything Stop would end. */
        isRunning() { return playing || recording || !!armed; },
        getEffectiveBpm() { return playbackBpm(); },
        getSequence() { return sequence; },
        /** The Player (player.js): the heads, for the views and tests. */
        getPlayer() { return player; },
        getColumn() { return lastCol; },
        /** The playhead on the edited section's timeline, -1 when it is not there. */
        getSectionColumn() { return sectionColumn(lastCol); },
        hasAnythingToPlay() { return hasAnythingToPlay(); },

        subscribe(fn) {
            subscribers.add(fn);
            return () => subscribers.delete(fn);
        },

        /**
         * Where a recorded column lands in the pattern being written to.
         * `absCol` counts sixteenths since the take began — the worker's
         * tick count. The take writes into **the track on screen** (the edit
         * target); `slot` names another track instead (tests, legacy). The
         * column is where that track's head was at that tick (the take
         * log) — so a looped short track records into its own bar; without
         * a log entry (no take running, a tick not yet reached) the
         * nominal column stands in.
         *
         * Three answers:
         *   { patternCol, clipId }  — a clip is under the playhead here
         *   { fresh: true }         — this voice has nothing placed at all,
         *                             so the caller should start one (the
         *                             first-note-on-an-empty-section flow)
         *   null                    — the voice has clips but none here:
         *                             the note was heard, there is nowhere
         *                             to write it
         */
        mapRecordColumn(absCol, slot) {
            if (mode === 'pattern' && sequence && sequence.kind === 'pattern') {
                const t = editTarget();
                if (!t || !t.pattern) return { fresh: true };
                const len = t.pattern.measures * COLS_PER_MEASURE;
                return {
                    patternCol: ((absCol % len) + len) % len,
                    clipId: t.clipId,
                    patternId: t.pattern.id,
                };
            }
            // Tracks are the project's band; clips belong to the section.
            const project = session.get();
            const t = slot == null ? editTarget() : null;
            const track = project && (slot != null
                ? project.tracks.find(x => x.slot === slot)
                : t && project.tracks.find(x => x.id === t.trackId));
            const placed = track && clipsHere().some(c => c.trackId === track.id);
            if (!placed) return { fresh: true };
            if (!sequence || !sequence.range) return { fresh: true };
            const logged = takeLog && takeLog.get(absCol);
            const head = logged && logged.find(h => h.trackId === track.id);
            const col = head ? head.row : sequence.columnForTick(absCol);
            const here = sequence.locate(col).tracks[track.id];
            if (!here) {
                if (!warnedOutsideClip) {
                    warnedOutsideClip = true;
                    log(`[record] nothing placed on voice ${slot + 1} here — notes are heard but not recorded`);
                }
                return null;
            }
            // `ticksPerRow`: the track's speed, so the recorder can size the
            // note in rows of a slowed track rather than in ticks.
            const ticksPerRow = sequence.ticksPerRow ? sequence.ticksPerRow(track.id) : 1;
            return { patternCol: here.patternCol, clipId: here.clipId, patternId: here.patternId, ticksPerRow };
        },
    };
    return api;
}
