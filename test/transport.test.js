// The transport: one owner of the clock.
//
// Before this the roll listened to the tick worker and the toolbar started
// it separately for recording — two owners of one clock. Everything about
// what sounds, when, and where the playhead is now comes from here.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let createTransport, makeProjectSession, M;

before(async () => {
    installBrowserEnv();
    ({ createTransport } = await import('../html/synth/transport.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
    M = await import('../html/components/project-model.js');
});

beforeEach(() => localStorage.clear());

function makeTickWorker() {
    const handlers = [];
    return {
        started: [], stopped: 0,
        postMessage() {},
        addEventListener(type, fn) { if (type === 'message') handlers.push(fn); },
        tick(col, { stale = false, at = stale ? Date.now() - 1000 : undefined } = {}) {
            // A stale tick arrives long after it was due (STALE_TICK_MS).
            for (const fn of handlers) fn({ data: { type: 'tick', col, at } });
        },
    };
}

const BANK = [{ name: 'A', voiceData: 'a' }, { name: 'B', voiceData: 'b' }, { name: 'C', voiceData: 'c' }];

/**
 * A project whose `tracks` (slots) each carry one clip of a pattern in the
 * edited section, and a transport over it. `edit` picks which track the
 * roll is "editing".
 */
function build(opts = {}) {
    const { tracks = [], mode = null, edit = 0 } = opts;   // mode: null = whatever was persisted
    const session = makeProjectSession();
    const made = [];
    session.update((project, section) => {
        for (const spec of tracks) {
            const pattern = M.addPattern(project, {
                name: 'p' + spec.slot, measures: spec.measures || 1, notes: spec.notes || [],
            });
            const track = M.createTrack({ slot: spec.slot });
            project.tracks.push(track);
            const clip = M.addClip(project, section, {
                trackId: track.id, patternId: pattern.id,
                startCol: (spec.at || 0) * M.COLS_PER_MEASURE, repeats: spec.repeats || 1,
            });
            made.push({ pattern, track, clip, slot: spec.slot });
        }
    }, 'test');

    const played = [];
    const positions = [];
    const stops = [];
    const logs = [];
    const tickWorker = makeTickWorker();
    let editIdx = edit;
    const transport = createTransport({
        session, tickWorker,
        startWorker: (w, bpm, col) => w.started.push({ bpm, col }),
        stopWorker: (w) => { w.stopped++; },
        playNote: (midi, durMs, voiceData, slot, noteOpts) => {
            if (opts.throwOnPlay) throw new Error('no audio');
            played.push({ midi, durMs, voiceData, slot, noteOpts });
        },
        getSlotData: (slot) => BANK[slot] || null,
        getPattern: (id) => made.find(m => m.pattern.id === id)?.pattern || session.getPattern(id),
        output: opts.output || undefined,
        getEditTarget: () => {
            const m = made[editIdx];
            return m ? { trackId: m.track.id, clipId: m.clip.id, pattern: m.pattern, slot: m.slot } : null;
        },
        onStop: () => stops.push(1),
        log: (msg) => logs.push(msg),
    });
    if (mode && mode !== transport.getMode()) transport.setMode(mode);
    transport.subscribe(p => positions.push(p));
    return {
        transport, session, made, played, positions, stops, logs, tickWorker,
        setEdit: (i) => { editIdx = i; },
        last: () => positions[positions.length - 1],
    };
}

const note = (midi, start, dur = 1) => ({ midi, start, dur });

describe('modes', () => {
    test('section is the default — the arrangement, as the roll always did', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        assert.equal(h.transport.getMode(), 'section');
    });

    test('the choice is remembered', () => {
        const a = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        a.transport.setMode('pattern');
        assert.equal(build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] }).transport.getMode(), 'pattern');
    });

    test('a note velocity rides in noteOpts; a note without one rides none (the output defaults to 100)', () => {
        const h = build({ tracks: [{ slot: 0, notes: [
            { midi: 60, start: 0, dur: 1, vel: 42 },
            { midi: 62, start: 1, dur: 1 },
        ] }] });
        h.transport.setMode('section');
        h.transport.play();
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.equal(h.played[0].noteOpts.velocity, 42);
        h.played.length = 0;
        h.tickWorker.tick(1);
        assert.deepEqual(h.played[0].noteOpts, { sustained: true },
            'absent: no velocity — and the note is held open, its off explicit (phase 2)');
    });

    test('section mode sounds every track; pattern mode the window of the edited one, with company', () => {
        const h = build({
            tracks: [
                { slot: 0, notes: [note(60, 0)] },
                { slot: 1, notes: [note(48, 0)] },          // alongside the edited pattern
                { slot: 2, notes: [note(52, 0)], at: 3 },   // elsewhere in the section
            ],
            edit: 0,
        });
        h.transport.play();
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played.map(p => [p.midi, p.slot]).sort(), [[48, 1], [60, 0]]);
        h.played.length = 0;
        h.tickWorker.tick(48);
        // Bar 4: the one-bar tracks on slots 0 and 1 have looped back to
        // their row 0 (the Player's per-track loop, 2026-11-17) and sound
        // again beside slot 2's bar-4 clip.
        assert.deepEqual(h.played.map(p => p.midi).sort(), [48, 52, 60], 'section mode reaches bar 4; short tracks loop');

        h.transport.setMode('pattern');
        h.transport.play();
        assert.deepEqual(h.transport.getSequence().range, { startCol: 0, endCol: 16 }, 'the placement, not the section');
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played.map(p => [p.midi, p.slot]).sort(), [[48, 1], [60, 0]],
            'the track placed alongside accompanies');
        h.played.length = 0;
        h.tickWorker.tick(48);
        assert.deepEqual(h.played.map(p => [p.midi, p.slot]).sort(), [[48, 1], [60, 0]],
            'raw tick 48 wraps into the window: bar 4 is never reached');
    });

    test('pattern mode loops the pattern, not the section', () => {
        const h = build({
            tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] }, { slot: 1, measures: 1, notes: [note(48, 0)], at: 3 }],
            edit: 0, mode: 'pattern',
        });
        h.transport.play();
        assert.deepEqual(h.transport.getSequence().range, { startCol: 0, endCol: 16 });
        h.played.length = 0;
        h.tickWorker.tick(16);
        assert.deepEqual(h.played.map(p => p.midi), [60], 'wrapped back to the pattern start');
    });

    test('switching mode while running stops first — the ranges differ', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        h.transport.play();
        assert.equal(h.transport.isPlaying(), true);
        h.transport.setMode('pattern');
        assert.equal(h.transport.isPlaying(), false);
        assert.equal(h.tickWorker.stopped, 1);
        assert.equal(h.stops.length, 1, 'sounding notes released');
    });

    test('an unknown mode is ignored', () => {
        const h = build();
        assert.equal(h.transport.setMode('nonsense'), 'section');
    });

    test('play({mode}) is how the buttons name their scope — switched to and remembered', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        assert.equal(h.transport.play({ mode: 'pattern' }), true);
        assert.equal(h.transport.getMode(), 'pattern');
        assert.equal(localStorage.getItem('openpatches_transport_mode'), 'pattern');
        h.transport.play({ mode: 'section' });
        assert.equal(h.transport.getMode(), 'section');
        assert.equal(h.transport.isPlaying(), true);
    });
});

// Pattern mode loops one *placement* of the edited pattern: a window of the
// section, so the other tracks accompany it. A pattern placed several times
// (several clips, or repeats) loops the placement nearest the section position.
describe('pattern mode placements', () => {
    // A second clip of track 0's pattern at `measure`, on the same track.
    function placeAgain(h, measure, repeats = 1) {
        const m = h.made[0];
        let id = null;
        h.session.update((project, section) => {
            id = M.addClip(project, section, {
                trackId: m.track.id, patternId: m.pattern.id,
                startCol: measure * M.COLS_PER_MEASURE, repeats,
            }).id;
        }, 'test');
        return id;
    }

    test('the placement nearest the parked song position is the one looped', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] }], mode: 'pattern' });
        const second = placeAgain(h, 4);
        h.transport.setSectionPosition(4 * 16 + 3);
        h.transport.play();
        assert.deepEqual(h.transport.getSequence().range, { startCol: 64, endCol: 80 });
        assert.equal(h.transport.getPlacement().clipId, second);
        h.transport.stop();
        h.transport.setSectionPosition(10);
        h.transport.play();
        assert.deepEqual(h.transport.getSequence().range, { startCol: 0, endCol: 16 });
        assert.equal(h.transport.getPlacement().clipId, h.made[0].clip.id);
    });

    test('between two placements the closer edge wins; a tie goes to the earlier', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] }], mode: 'pattern' });
        placeAgain(h, 4);                       // 0..16 and 64..80
        h.transport.setSectionPosition(50);        // 35 past the first's end, 14 before the second
        h.transport.play();
        assert.equal(h.transport.getSequence().range.startCol, 64);
        h.transport.stop();
        h.transport.setSectionPosition(39);        // 24 past the first (15 is its last col), 25 before the second
        h.transport.play();
        assert.equal(h.transport.getSequence().range.startCol, 0);
    });

    test('each repeat is its own placement, one pattern long', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)], repeats: 3 }], mode: 'pattern' });
        h.transport.setSectionPosition(20);
        h.transport.play();
        assert.deepEqual(h.transport.getSequence().range, { startCol: 16, endCol: 32 });
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.equal(h.last().col, 16);
        assert.deepEqual(h.last().edit, { clipId: h.made[0].clip.id, patternCol: 0 }, 'placement-relative');
        h.tickWorker.tick(21);
        assert.deepEqual(h.last().edit, { clipId: h.made[0].clip.id, patternCol: 5 });
        assert.equal(h.last().sectionCol, 21, 'the Section tab still has a column to draw');
    });

    test('the last section column played is the anchor once the section is stopped', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)], repeats: 6 }] });
        h.transport.play();
        h.tickWorker.tick(70);
        h.transport.stop();
        assert.equal(h.transport.getSectionPosition(), 70);
        h.transport.play({ mode: 'pattern' });
        assert.deepEqual(h.transport.getSequence().range, { startCol: 64, endCol: 80 });
    });

    test('a pattern placed nowhere loops alone, with no section column', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] }], mode: 'pattern' });
        h.session.update((project, section) => { section.clips = []; }, 'test');
        h.transport.play();
        assert.equal(h.transport.getSequence().kind, 'pattern');
        assert.equal(h.transport.getPlacement(), null);
        h.tickWorker.tick(3);
        assert.equal(h.last().col, 3);
        assert.equal(h.last().sectionCol, -1);
        assert.deepEqual(h.last().edit, { clipId: h.made[0].clip.id, patternCol: 3 });
    });

    test('an empty pattern still plays when something inside its window has notes', () => {
        const h = build({
            tracks: [{ slot: 0, measures: 1, notes: [] }, { slot: 1, measures: 1, notes: [note(48, 0)] }],
            edit: 0, mode: 'pattern',
        });
        assert.equal(h.transport.play(), true, 'the backing alone is worth hearing');
        h.transport.stop();
        h.session.update((project, section) => { section.clips[1].startCol = 32; }, 'test');
        assert.equal(h.transport.play(), false, 'nothing inside the window');
    });
});

// Whether the rest of the section is heard inside the pattern window. It never
// changes the window: a take is one pattern long either way. (The user's
// report that sent this back: the two had been conflated into one toggle.)
describe('accompaniment', () => {
    function two(mode = 'pattern') {
        return build({
            tracks: [
                { slot: 0, measures: 1, notes: [note(60, 0)] },        // edited
                { slot: 1, measures: 1, notes: [note(48, 0)], repeats: 4 },
            ],
            edit: 0, mode,
        });
    }

    test('on by default, and remembered', () => {
        const h = two();
        assert.equal(h.transport.getAccompany(), true);
        h.transport.setAccompany(false);
        assert.equal(localStorage.getItem('openpatches_transport_accompany'), 'off');
        assert.equal(two().transport.getAccompany(), false, 'a fresh transport picks it up');
    });

    test('off: only the pattern being written sounds — the window is unchanged', () => {
        const h = two();
        h.transport.setAccompany(false);
        h.transport.play();
        assert.deepEqual(h.transport.getSequence().range, { startCol: 0, endCol: 16 },
            'still one pattern long');
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played.map(p => [p.midi, p.slot]), [[60, 0]]);

        h.transport.setAccompany(true);
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played.map(p => [p.midi, p.slot]).sort(), [[48, 1], [60, 0]],
            'switched mid-flight, without losing the loop');
        assert.deepEqual(h.transport.getSequence().range, { startCol: 0, endCol: 16 });
    });

    test('a take is one pattern long whether or not the section plays along', () => {
        for (const on of [true, false]) {
            localStorage.clear();
            const h = two('pattern');
            h.transport.setAccompany(on);
            h.transport.startRecording();
            assert.deepEqual(h.transport.getSequence().range, { startCol: 0, endCol: 16 }, `accompany=${on}`);
            h.tickWorker.tick(16);
            assert.equal(h.last().col, 0, `accompany=${on}: wrapped at the pattern end`);
            assert.equal(h.last().seam, true);
        }
    });

    test('with it off, an empty pattern has nothing to play even with a backing', () => {
        const h = build({
            tracks: [{ slot: 0, measures: 1, notes: [] }, { slot: 1, measures: 1, notes: [note(48, 0)] }],
            edit: 0, mode: 'pattern',
        });
        h.transport.setAccompany(false);
        assert.equal(h.transport.play(), false);
        h.transport.setAccompany(true);
        assert.equal(h.transport.play(), true);
    });

    test('section mode ignores it — the Section tab plays the arrangement', () => {
        const h = two('section');
        h.transport.setAccompany(false);
        h.transport.play();
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played.map(p => [p.midi, p.slot]).sort(), [[48, 1], [60, 0]]);
    });

    test('the section position cannot be moved under a running transport', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] }] });
        h.transport.play();
        assert.equal(h.transport.setSectionPosition(40), false);
        h.transport.stop();
        assert.equal(h.transport.setSectionPosition(40), true);
        assert.equal(h.transport.getSectionPosition(), 40);
    });
});

describe('play / stop', () => {
    test('play starts the worker and refuses an empty section', () => {
        const empty = build();
        assert.equal(empty.transport.play(), false);
        assert.equal(empty.tickWorker.started.length, 0);

        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        assert.equal(h.transport.play(), true);
        assert.deepEqual(h.tickWorker.started, [{ bpm: 120, col: 0 }]);
    });

    test('a section of empty patterns is still nothing to play', () => {
        const h = build({ tracks: [{ slot: 0, notes: [] }] });
        assert.equal(h.transport.play(), false);
    });

    test('stop releases sounding notes and reports the rest position', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        h.transport.play();
        h.transport.stop();
        assert.equal(h.transport.isPlaying(), false);
        assert.equal(h.stops.length, 1);
        assert.equal(h.last().col, -1);
        assert.equal(h.last().edit, null);
    });

    test('stop on an idle transport releases nothing', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        assert.equal(h.transport.stop(), false);
        assert.equal(h.stops.length, 0);
    });

    test('ticks are ignored once stopped', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        h.transport.play();
        h.transport.stop();
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played, []);
    });

    test('play while recording is refused — one clock, one job', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        h.transport.startRecording();
        assert.equal(h.transport.play(), false);
        assert.equal(h.transport.isRecording(), true);
    });

    test('durations come from the section tempo', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0, 4)] }] });
        h.session.update((project) => { project.bpm = 60; }, 'test');
        h.transport.play();
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.equal(h.played[0].durMs, 4 * (60000 / 60 / 4));
    });

    test('repeated play errors stop the transport rather than spinning', () => {
        const h = build({
            tracks: [{ slot: 0, notes: [note(60, 0), note(62, 0), note(64, 0)] }],
            throwOnPlay: true,
        });
        h.transport.play();
        assert.equal(h.transport.isPlaying(), true);
        h.tickWorker.tick(0);          // three throwing notes in one column
        assert.equal(h.transport.isPlaying(), false, 'gave up instead of erroring every tick');
        assert.equal(h.stops.length, 1, 'and released what was sounding');
    });
});

describe('position reporting', () => {
    test('every tick reports the section column and the pattern-local one', () => {
        const h = build({ tracks: [{ slot: 0, measures: 2, notes: [note(60, 0)], at: 1 }], edit: 0 });
        h.transport.play();
        h.positions.length = 0;
        h.tickWorker.tick(20);
        const p = h.last();
        assert.equal(p.col, 20);
        assert.equal(p.playing, true);
        assert.deepEqual(p.edit, { clipId: h.made[0].clip.id, patternCol: 4 }, 'bar 2 col 4 of a clip starting at bar 2');
    });

    test('no playhead where the edited pattern is not placed', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)], at: 2 }], edit: 0 });
        h.transport.play();
        h.tickWorker.tick(0);
        assert.equal(h.last().col, 0);
        assert.equal(h.last().edit, null, 'the clip starts at bar 3');
        h.tickWorker.tick(32);
        assert.deepEqual(h.last().edit, { clipId: h.made[0].clip.id, patternCol: 0 });
    });

    test('the seam is flagged exactly at the wrap', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] }] });
        h.transport.play();
        const seams = [];
        for (const raw of [0, 1, 15, 16, 17, 32]) {
            h.tickWorker.tick(raw);
            seams.push([raw, h.last().seam]);
        }
        assert.deepEqual(seams, [[0, false], [1, false], [15, false], [16, true], [17, false], [32, true]]);
    });

    test('a loop range confines the columns reported', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)], repeats: 4 }] });
        h.session.update((project, section) => { section.loop = { start: 1, end: 2 }; }, 'test');
        h.transport.play();
        h.tickWorker.tick(0);
        assert.equal(h.last().col, 16);
        h.tickWorker.tick(16);
        assert.equal(h.last().col, 16, 'wrapped inside the loop');
    });

    test('a subscriber that throws does not stop the others', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        const origWarn = console.warn; console.warn = () => {};
        let reached = false;
        h.transport.subscribe(() => { throw new Error('boom'); });
        h.transport.subscribe(() => { reached = true; });
        try { h.transport.play(); } finally { console.warn = origWarn; }
        assert.equal(reached, true);
    });
});

describe('recording', () => {
    test('startRecording runs the clock and sounds the arrangement', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }, { slot: 1, notes: [note(48, 0)] }] });
        h.transport.startRecording();
        assert.equal(h.transport.isRecording(), true);
        assert.deepEqual(h.tickWorker.started, [{ bpm: 120, col: 0 }]);
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played.map(p => p.midi).sort(), [48, 60], 'the backing is audible while recording');
    });

    test('a note just played in is not echoed back on the same pass', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        const justRecorded = h.made[0].pattern.notes[0];
        justRecorded._recordedInSession = true;
        h.transport.startRecording();
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played, [], 'suppressed');
        delete justRecorded._recordedInSession;
        h.tickWorker.tick(16);
        assert.deepEqual(h.played.map(p => p.midi), [60], 'and plays once the flag is cleared at the seam');
    });

    test('the flag is only honoured while recording', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        h.made[0].pattern.notes[0]._recordedInSession = true;
        h.transport.play();
        h.played.length = 0;
        h.tickWorker.tick(0);
        assert.deepEqual(h.played.map(p => p.midi), [60], 'plain playback ignores it');
    });

    test('stopRecording stops the clock and releases notes', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        h.transport.startRecording();
        assert.equal(h.transport.stopRecording(), true);
        assert.equal(h.transport.isRecording(), false);
        assert.equal(h.stops.length, 1);
        assert.equal(h.transport.stopRecording(), false, 'already stopped');
    });

    test('startRecording({mode}) names the scope like play — a roll take loops the placement, not the section', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)], repeats: 4 }] });
        assert.equal(h.transport.getMode(), 'section');
        h.transport.startRecording({ mode: 'pattern' });
        assert.equal(h.transport.getMode(), 'pattern');
        assert.deepEqual(h.transport.getSequence().range, { startCol: 0, endCol: 16 });
        h.tickWorker.tick(16);
        assert.equal(h.last().col, 0, 'wrapped at the pattern end instead of running on to bar 4');
        assert.equal(h.last().seam, true);
    });

    test('recording into an empty section still works — it is the first-use flow', () => {
        const h = build();
        h.transport.startRecording();
        assert.equal(h.transport.isRecording(), true);
        assert.deepEqual(h.transport.mapRecordColumn(5, 0), { fresh: true });
    });
});

describe('explicit note-offs through the output (phase 2)', () => {
    /** A transport over one track, sounding into a fake output. */
    function withOutput(notes) {
        const log = [];
        const output = {
            noteOn: (ev) => log.push(['on', ev.midi, ev.vel == null ? 0 : ev.vel]),
            noteOff: (slot, midi) => log.push(['off', midi]),
            allOff: () => log.push(['allOff']),
        };
        const h = build({ tracks: [{ slot: 0, measures: 1, notes }], output });
        return { h, log };
    }

    test('a note goes off dur ticks after its on; Stop flushes the output', () => {
        const { h, log } = withOutput([note(60, 0, 4)]);
        h.transport.play();
        for (let raw = 0; raw <= 5; raw++) h.tickWorker.tick(raw);
        assert.deepEqual(log, [['on', 60, 0]].concat([['off', 60]]));
        h.transport.stop();
        assert.deepEqual(log.pop(), ['allOff']);
    });

    test('a stale tick sends only the offs — dropped notes stay dropped, nothing hangs', () => {
        const { h, log } = withOutput([note(60, 0, 2), note(64, 2, 2)]);
        h.transport.play();
        h.tickWorker.tick(0);                           // on 60
        h.tickWorker.tick(1, { stale: true });          // nothing due
        h.tickWorker.tick(2, { stale: true });          // off 60 flows; on 64 dropped
        h.tickWorker.tick(3);
        h.tickWorker.tick(4);                           // 64's off: never on — the output no-ops
        assert.deepEqual(log, [['on', 60, 0], ['off', 60], ['off', 64]]);
    });
});

describe('per-track heads (phase 4)', () => {
    test('the position broadcast carries every track\'s head; a looped short track reads at its own row', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] },
                                   { slot: 1, measures: 2, notes: [note(48, 0)] }] });
        h.transport.play();
        for (let raw = 0; raw <= 20; raw++) h.tickWorker.tick(raw);
        const pos = h.last();
        assert.equal(pos.col, 20);
        const bySlot = Object.fromEntries(pos.heads.map(x => [x.slot, x]));
        assert.equal(bySlot[0].row, 4);
        assert.equal(bySlot[0].looped, true);
        assert.equal(bySlot[1].row, 20);
        h.transport.stop();
        assert.deepEqual(h.last().heads, [], 'none at rest');
    });

    test('an edit mid-play hands the heads over: no refire, no seek by the nominal column', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0), note(62, 6)] }] });
        h.transport.play();
        for (let raw = 0; raw <= 5; raw++) h.tickWorker.tick(raw);
        h.played.length = 0;
        h.transport.refresh();                              // what every edit does
        h.tickWorker.tick(6);
        assert.deepEqual(h.played.map(p => p.midi), [62], 'row 6 fires once, row 5 does not fire again');
        assert.equal(h.last().col, 6);
    });
});

describe('what is due off the tick goes out with its time', () => {
    const ROW = 60000 / 120 / 4;                                 // 125 ms at 120

    /** A transport whose output writes down what it is given; `at` counted in rows from the first tick. */
    function recorded(t, notes, humanize) {
        t.mock.timers.enable({ apis: ['Date'] });
        const log = [];
        const zero = performance.now();
        t.mock.method(performance, 'now', () => zero + Date.now());
        const rows = (at) => (at == null ? 'now' : Math.round((at - zero) / ROW * 1000) / 1000);
        const output = {
            noteOn: (ev, durMs, voiceData, at) => log.push(['on', ev.midi, rows(at)]),
            noteOff: (slot, midi, at) => log.push(['off', midi, rows(at)]),
            allOff: () => log.push(['all off']),
        };
        const h = build({ tracks: [{ slot: 0, measures: 1, notes }], output });
        if (humanize) h.session.update((project) => { project.tracks[0].humanize = humanize; }, 'test');
        const play = (from, to) => {
            for (let raw = from; raw <= to; raw++) { h.tickWorker.tick(raw); t.mock.timers.tick(ROW); }
        };
        return { h, log, play };
    }

    test('a humanized note is due within half a row of its tick, not on it', (t) => {
        const { h, log, play } = recorded(t, [note(60, 0, 2), note(62, 8, 2)], { timing: 1, velocity: 0 });
        h.transport.play();
        play(0, 8);
        const on = log.find(e => e[0] === 'on' && e[1] === 62);
        assert.ok(Math.abs(on[2] - 8) <= 0.5, 'near tick 8: ' + on[2]);
        assert.notEqual(on[2], 8);
    });

    test('a ratchet: the first hit now, the others and their offs ahead, evenly', (t) => {
        const { h, log, play } = recorded(t, [{ ...note(60, 1, 1), hits: 4 }]);
        h.transport.play();
        play(0, 2);
        assert.deepEqual(log.filter(e => e[1] === 60), [
            ['on', 60, 'now'],
            ['off', 60, 1.25], ['on', 60, 1.25],
            ['off', 60, 1.5], ['on', 60, 1.5],
            ['off', 60, 1.75], ['on', 60, 1.75],
            ['off', 60, 'now'],
        ]);
    });

    test('a late tick does not move them: the time counts from when the tick was due', (t) => {
        const { h, log } = recorded(t, [{ ...note(60, 0, 2), tick: 3 }]);
        h.transport.play();
        t.mock.timers.tick(40);
        h.tickWorker.tick(0, { at: 0 });
        assert.deepEqual(log.filter(e => e[0] === 'on'), [['on', 60, 0.5]]);
    });

    test('a stale tick sounds none of them, but lets go at once', (t) => {
        const { h, log } = recorded(t, [{ ...note(60, 0, 1), hits: 2 }, { ...note(62, 1, 1), hits: 2 }]);
        h.transport.play();
        h.tickWorker.tick(0);
        log.length = 0;
        t.mock.timers.tick(5000);
        h.tickWorker.tick(1, { stale: true });
        assert.deepEqual(log.filter(e => e[0] === 'on'), []);
        assert.deepEqual(log[0], ['off', 60, 'now']);
    });

    test('Stop lets everything go, what is still to come included', (t) => {
        const { h, log } = recorded(t, [{ ...note(60, 0, 1), hits: 2 }]);
        h.transport.play();
        h.tickWorker.tick(0);
        h.transport.stop();
        assert.deepEqual(log.at(-1), ['all off']);
    });
});

describe('mapRecordColumn', () => {
    test('pattern mode wraps on the edited pattern', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] }], mode: 'pattern' });
        h.transport.play();
        assert.equal(h.transport.mapRecordColumn(3, 0).patternCol, 3);
        assert.equal(h.transport.mapRecordColumn(19, 0).patternCol, 3, 'second pass');
        assert.equal(h.transport.mapRecordColumn(-1, 0).patternCol, 15);
    });

    test('pattern mode with a placement maps through the section path — the take starts at the window', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)], at: 2 }], mode: 'pattern' });
        h.transport.startRecording();
        assert.deepEqual(h.transport.getSequence().range, { startCol: 32, endCol: 48 });
        const m = h.transport.mapRecordColumn(3, 0);
        assert.equal(m.patternCol, 3);
        assert.equal(m.clipId, h.made[0].clip.id);
        assert.equal(h.transport.mapRecordColumn(19, 0).patternCol, 3, 'second pass');
    });

    test('section mode maps through the clip under the playhead', () => {
        const h = build({ tracks: [{ slot: 0, measures: 2, notes: [note(60, 0)], at: 1 }] });
        h.transport.play();
        const m = h.transport.mapRecordColumn(20, 0);
        assert.equal(m.patternCol, 4);
        assert.equal(m.clipId, h.made[0].clip.id);
    });

    test('without a slot the take writes into the track on screen — the edit target, whatever the bank thinks', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] },
                                   { slot: 1, measures: 1, notes: [note(48, 0)] }], edit: 1 });
        h.transport.startRecording();
        const m = h.transport.mapRecordColumn(3);
        assert.equal(m.clipId, h.made[1].clip.id, 'slot 1: the pattern on screen');
        assert.equal(m.patternCol, 3);
    });

    test('during a take the column is where the track\'s head was — a looped short track records into its own bar', () => {
        // Slot 0 (on screen): one bar. Slot 1: two bars. The take runs 32
        // ticks; slot 0's head has wrapped at 16, so a key at tick 20 lands
        // at pattern column 4 — where today's nominal column (20) would have
        // found no clip and dropped the note.
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] },
                                   { slot: 1, measures: 2, notes: [note(48, 0)] }], edit: 0 });
        h.transport.startRecording();
        for (let raw = 0; raw <= 20; raw++) h.tickWorker.tick(raw);
        const m = h.transport.mapRecordColumn(20);
        assert.equal(m.patternCol, 4);
        assert.equal(m.clipId, h.made[0].clip.id);
        // A tick the take has not reached yet falls back to the nominal column.
        assert.equal(h.transport.mapRecordColumn(21, 1).patternCol, 21, 'slot 1 at the nominal column');
        h.transport.stop();
        assert.equal(h.transport.mapRecordColumn(20, 0), null, 'the log is gone with the take; nominal 20 is past the one-bar clip');
    });

    test('a slowed track records at its head\'s row and says how many ticks a row lasts', () => {
        // Slot 0 at ½× (on screen), slot 1 at 1×: at tick 20 the slow head
        // is on row 10 — a key there writes at pattern column 10, and the
        // recorder sizes the note in the track's rows.
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)] },
                                   { slot: 1, measures: 1, notes: [note(48, 0)] }], edit: 0 });
        h.session.update((project) => { project.tracks.find(t => t.slot === 0).divider = 2; }, 'test');
        h.transport.startRecording();
        for (let raw = 0; raw <= 20; raw++) h.tickWorker.tick(raw);
        const m = h.transport.mapRecordColumn(20);
        assert.equal(m.patternCol, 10);
        assert.equal(m.ticksPerRow, 2);
        assert.equal(h.transport.mapRecordColumn(20, 1).ticksPerRow, 1);
    });

    test('a voice with clips but none under the playhead records nothing, and says so once', () => {
        const h = build({ tracks: [{ slot: 0, measures: 1, notes: [note(60, 0)], at: 2, repeats: 1 },
                                   { slot: 1, measures: 1, notes: [note(48, 0)], at: 0, repeats: 4 }] });
        h.transport.play();
        assert.equal(h.transport.mapRecordColumn(0, 0), null, 'slot 0 is only at bar 3');
        assert.equal(h.transport.mapRecordColumn(4, 0), null);
        assert.equal(h.logs.filter(l => /not recorded/.test(l)).length, 1, 'warned once, not per note');
        assert.ok(h.transport.mapRecordColumn(32, 0), 'inside the clip it maps');
    });

    test('a voice with nothing placed is `fresh`, so the caller starts a clip', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        h.transport.play();
        assert.deepEqual(h.transport.mapRecordColumn(5, 2), { fresh: true }, 'voice 3 has no track');
    });
});

// A guest (Projects as modules, P2): an auditioned project riding this clock.
describe('a guest on the clock', () => {
    const guestOf = () => {
        const g = { ticks: [], stops: 0 };
        g.tick = (t) => g.ticks.push(t);
        g.stopped = () => { g.stops++; };
        return g;
    };

    test('ticked after the host, with the host column and the column length', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        const g = guestOf();
        h.transport.setGuest(g);
        h.transport.play();
        h.tickWorker.tick(0);
        h.tickWorker.tick(1);
        assert.deepEqual(g.ticks.map(t => t.hostCol), [0, 1]);
        assert.ok(g.ticks[0].msPerCol > 0);
        assert.equal(g.ticks[0].stale, false);
        assert.equal(h.played.length, 1, 'the host still plays');
    });

    test('with nothing of the host’s, a guest may run the clock alone', () => {
        const h = build({ tracks: [] });
        assert.equal(h.transport.play(), false, 'no guest: refused, as ever');
        const g = guestOf();
        h.transport.setGuest(g);
        assert.equal(h.transport.play(), true);
        assert.ok(h.transport.isPlaying());
        h.tickWorker.tick(0);
        h.tickWorker.tick(1);
        assert.deepEqual(g.ticks.map(t => t.hostCol), [-1, -1]);
    });

    test('host muted: the host’s note-ons are dropped, the guest still ticks', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0), note(62, 1)] }] });
        const g = guestOf();
        h.transport.setGuest(g);
        h.transport.setHostMuted(true);
        h.transport.play();
        h.tickWorker.tick(0);
        h.tickWorker.tick(1);
        assert.equal(h.played.length, 0);
        assert.equal(g.ticks.length, 2);
        h.transport.setHostMuted(false);
        h.tickWorker.tick(2);
        assert.equal(h.transport.isHostMuted(), false);
    });

    test('Stop tells the guest; clearing the guest leaves the clock and unmutes the host', () => {
        const h = build({ tracks: [{ slot: 0, notes: [note(60, 0)] }] });
        const g = guestOf();
        h.transport.setGuest(g);
        h.transport.play();
        h.transport.stop();
        assert.equal(g.stops, 1);

        h.transport.play();
        h.transport.setHostMuted(true);
        h.transport.clearGuest(g);
        assert.ok(h.transport.isPlaying());
        assert.equal(h.transport.isHostMuted(), false);
        assert.equal(h.transport.getGuest(), null);
    });

    test('a new guest replaces the old, which is told', () => {
        const h = build({ tracks: [] });
        const a = guestOf();
        const b = guestOf();
        h.transport.setGuest(a);
        h.transport.setGuest(b);
        assert.equal(a.stops, 1);
        assert.equal(h.transport.getGuest(), b);
    });
});
