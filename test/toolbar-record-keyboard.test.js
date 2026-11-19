// The Record button and the collapsible keyboard.
//
// Record sits on the transport bar above the tabs, on every viewport. It
// used to live in the mobile-only kb-controls row (which is how it quietly
// disappeared for desktop users) and then also in the piano roll's control
// row; the bar is the one place now.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv, installMidiStub } from './harness.js';

let createToolbar;
let makeProjectSession;
let midi;

before(async () => {
    installBrowserEnv();
    installMidiStub();
    midi = await import('../html/synth/midi-manager.js');
    ({ createToolbar } = await import('../html/components/toolbar.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
});

function makeTickWorker() {
    const handlers = [];
    return {
        postMessage() {},
        addEventListener(type, fn) { if (type === 'message') handlers.push(fn); },
        tick(col) { for (const fn of handlers) fn({ data: { type: 'tick', col } }); },
    };
}

let started;
let stopped;

function build() {
    started = [];
    stopped = 0;
    const tickWorker = makeTickWorker();
    const dock = createToolbar({
        session: makeProjectSession(),
        playNoteFn: () => Promise.resolve(() => {}),
        stopNoteFn: () => {},
        tickWorker,
        startWorker: (w, bpm, col) => started.push({ bpm, col }),
        stopWorker: () => { stopped++; },
    });
    const controls = dock.querySelector('.pianoroll-controls');
    return {
        dock,
        tickWorker,
        roll: dock._pianoroll,
        controls,
        bar: dock.querySelector('.transport-bar'),
        recDesktop: dock.querySelector('.transport-record'),
        playRoll: dock.querySelector('.transport-play'),
        kbToggle: dock.querySelector('.kb-toggle'),
        kbWrapper: dock.querySelector('.keyboard-wrapper'),
    };
}

const flush = () => new Promise(r => setImmediate(r));

beforeEach(() => {
    localStorage.clear();
    midi._reset();
});

describe('desktop Record button', () => {
    test('sits in the transport bar, right after Stop', () => {
        const { bar, recDesktop } = build();
        assert.ok(recDesktop, 'a Record button in the bar desktop users actually see');
        const kids = bar.children;
        const stopIdx = kids.findIndex(k => k.classList.contains('transport-stop'));
        assert.ok(stopIdx >= 0);
        assert.equal(kids[stopIdx + 1], recDesktop);
    });

    test('starts a recording session and stops it again', () => {
        const { recDesktop, playRoll, roll } = build();
        // With the clock stopped, Rec is a step record (toolbar-step-record
        // test); a live take is Rec over a running clock.
        roll.addNote({ midi: 60, start: 0, dur: 1, slot: 0 });
        roll.startPlayback();
        started.length = 0;
        recDesktop.dispatch('click');
        assert.deepEqual(started, [{ bpm: 120, col: 0 }], 'the tick worker is restarted for the recorder');
        assert.ok(recDesktop.classList.contains('active'));
        assert.match(recDesktop.textContent, /Stop/);
        assert.equal(playRoll.disabled, true, 'Play would be a silent no-op meanwhile');

        recDesktop.dispatch('click');
        assert.ok(stopped >= 1);
        assert.equal(recDesktop.classList.contains('active'), false);
        assert.match(recDesktop.textContent, /Rec$/);
        assert.equal(playRoll.disabled, false);
        assert.equal(roll.isPlaying(), false);
    });

    test('a key pressed during the session is recorded into the roll', async () => {
        const { dock, recDesktop, roll } = build();
        // A live take (Rec over a running clock); a quick tap into a step
        // record would be a rest — see toolbar-step-record.test.js.
        roll.addNote({ midi: 60, start: 4, dur: 1, slot: 0 });
        roll.startPlayback();
        recDesktop.dispatch('click');
        const key = dock.querySelectorAll('.key')[0];   // C2
        const ev = { button: 0, preventDefault() {} };
        key.dispatch('mousedown', ev);
        await flush();
        key.dispatch('mouseup', ev);
        await flush();
        recDesktop.dispatch('click');

        const notes = roll.getNotes();
        assert.equal(notes.length, 2);
        assert.equal(notes[1].midi, 36);
    });

    test('recording replaces running playback instead of stacking on it', () => {
        const { roll, recDesktop } = build();
        roll.addNote({ midi: 60, start: 0, dur: 1, slot: 0 });
        roll.startPlayback();
        assert.equal(roll.isPlaying(), true);
        recDesktop.dispatch('click');
        assert.equal(roll.isPlaying(), false);
        assert.ok(recDesktop.classList.contains('active'));
    });
});

describe('collapsible keyboard', () => {
    test('starts expanded, with the keys inside the wrapper the toggle controls', () => {
        const { dock, kbToggle, kbWrapper } = build();
        assert.ok(kbToggle && kbWrapper);
        assert.equal(kbWrapper.classList.contains('collapsed'), false);
        assert.match(kbToggle.textContent, /Keyboard/);
        assert.equal(kbToggle.getAttribute('aria-expanded'), 'true');
        assert.ok(kbWrapper.querySelector('.key'), 'the keys live in the wrapper');
        assert.equal(dock.querySelector('.pianoroll-container').closest('.keyboard-wrapper'), null,
            'the piano roll is not folded away with it');
    });

    test('the toggle collapses it and the choice is persisted', () => {
        const { dock, kbToggle, kbWrapper } = build();
        kbToggle.dispatch('click');
        assert.equal(kbWrapper.classList.contains('collapsed'), true);
        assert.equal(kbToggle.getAttribute('aria-expanded'), 'false');
        assert.equal(dock._isKeyboardCollapsed(), true);
        assert.equal(localStorage.getItem('openpatches_kb_collapsed'), '1');

        kbToggle.dispatch('click');
        assert.equal(kbWrapper.classList.contains('collapsed'), false);
        assert.equal(localStorage.getItem('openpatches_kb_collapsed'), '0');
    });

    test('a collapsed keyboard stays collapsed across a rebuild', () => {
        localStorage.setItem('openpatches_kb_collapsed', '1');
        const { dock, kbToggle } = build();
        assert.equal(dock._isKeyboardCollapsed(), true);
        assert.match(kbToggle.textContent, /^▸/, 'the chevron points right when folded');
    });

    test('collapsing does not interfere with recording', () => {
        const { dock, kbToggle, recDesktop } = build();
        kbToggle.dispatch('click');
        recDesktop.dispatch('click');
        assert.ok(recDesktop.classList.contains('active'), 'a step record is armed');
        assert.equal(dock._isKeyboardCollapsed(), true);
    });
});

describe('a take writes into the track on screen (Player phase 3)', () => {
    test('the roll on a voiceless slot: the take lands there, not on the bank\'s active slot', async () => {
        const { dock, recDesktop, roll } = build();
        // Two tracks; the bank has no voices at all, so its active slot never
        // moves — exactly the state that used to strand the recorder on slot 0.
        roll.addNote({ midi: 60, start: 0, dur: 1, slot: 0 });
        roll.addNote({ midi: 62, start: 0, dur: 1, slot: 1 });
        roll.setActiveSlot(1);
        roll.startPlayback();
        recDesktop.dispatch('click');
        const key = dock.querySelectorAll('.key')[0];   // C2
        const ev = { button: 0, preventDefault() {} };
        key.dispatch('mousedown', ev);
        await flush();
        key.dispatch('mouseup', ev);
        await flush();
        recDesktop.dispatch('click');
        const project = dock._session.get();
        const bySlot = (slot) => {
            const track = project.tracks.find(t => t.slot === slot);
            const clip = project.sections[0].clips.find(c => c.trackId === track.id);
            return project.patterns[clip.patternId].notes.map(n => n.midi);
        };
        assert.deepEqual(bySlot(1), [62, 36], 'recorded into the pattern on screen');
        assert.deepEqual(bySlot(0), [60], 'the other track untouched');
    });
});

describe('a take carries MIDI velocity', () => {
    test('a MIDI note-on during the session records its velocity on the note; 100 is not stored', async () => {
        const stub = installMidiStub();
        const { roll, recDesktop } = build();
        await midi.requestMidi();
        midi.setSelectedInput('in0');
        roll.addNote({ midi: 60, start: 4, dur: 1, slot: 0 });
        roll.startPlayback();
        recDesktop.dispatch('click');
        const input = stub.inputs[0];
        input.receive([0x90, 64, 42]);          // note-on, velocity 42
        await flush();
        input.receive([0x80, 64, 0]);           // note-off
        await flush();
        input.receive([0x90, 65, 100]);         // the default velocity
        await flush();
        input.receive([0x80, 65, 0]);
        await flush();
        recDesktop.dispatch('click');
        const notes = roll.getNotes();
        const took = notes.find(n => n.midi === 64);
        assert.equal(took.vel, 42);
        const plain = notes.find(n => n.midi === 65);
        assert.equal('vel' in plain, false, 'the default is not stored');
    });
});

describe('MIDI input enters the Tracker, like the on-screen keyboard', () => {
    async function withTracker() {
        const stub = installMidiStub();
        const built = build();
        const { seedPattern } = await import('./project-fixture.js');
        const session = built.dock._session;
        const { pattern } = seedPattern(session, { slot: 0, notes: [] });
        await midi.requestMidi();
        midi.setSelectedInput('in0');
        built.dock.querySelector('.dock-tab-tracker').dispatch('click');
        const input = stub.inputs[0];
        const play = async (note) => {
            input.receive([0x90, note, 90]); await flush();
            input.receive([0x80, note, 0]); await flush();
        };
        const notes = () => session.getPattern(pattern.id).notes.map(n => [n.midi, n.start]);
        const on = async (note, vel = 100) => { input.receive([0x90, note, vel]); await flush(); };
        const off = async (note) => { input.receive([0x80, note, 0]); await flush(); };
        // [midi, row, lane, vel] — lane 0 and the default velocity as stored: absent.
        const cells = () => session.getPattern(pattern.id).notes
            .map(n => [n.midi, n.start, n.lane || 0, n.vel == null ? 100 : n.vel, 'vel' in n])
            .sort((x, y) => x[1] - y[1] || x[2] - y[2]);
        return { ...built, session, pattern, play, notes, on, off, cells };
    }

    test('a note played on the controller goes in at the cursor, which moves on by the step', async () => {
        const { play, notes, dock } = await withTracker();
        await play(64);
        await play(67);
        dock._tracker.flush();
        assert.deepEqual(notes(), [[64, 0], [67, 1]], 'row 0, then the next row');
    });

    test('the same rules as the on-screen key: nothing entered off the Tracker tab, or while recording', async () => {
        const { play, dock, recDesktop } = await withTracker();
        const entered = [];
        const real = dock._tracker.enterKey;
        dock._tracker.enterKey = (m) => { entered.push(m); return real(m); };
        dock.querySelector('.dock-tab-pianoroll').dispatch('click');
        await play(64);
        assert.deepEqual(entered, [], 'not from the Pattern tab');
        dock.querySelector('.dock-tab-tracker').dispatch('click');
        recDesktop.dispatch('click');
        await play(65);
        recDesktop.dispatch('click');
        assert.deepEqual(entered, [], 'not while recording: the take writes into the Pattern editor');
        await play(67);
        assert.deepEqual(entered, [67], 'and on the Tracker, stopped, it does');
        assert.equal(dock._tracker.getCursor().col, 1, 'the cursor moved on');
    });

    test('a controller keeps its velocity; 100, the default, is not stored', async () => {
        const { on, off, cells, dock } = await withTracker();
        await on(64, 42); await off(64);
        await on(65, 100); await off(65);
        dock._tracker.flush();
        assert.deepEqual(cells(), [[64, 0, 0, 42, true], [65, 1, 0, 100, false]]);
    });

    test('a chord goes onto one row, a lane a note, each with its velocity; the cursor moves on once', async () => {
        const { on, off, cells, dock } = await withTracker();
        await on(60, 90); await on(64, 70); await on(67, 50);
        assert.equal(dock._tracker.getCursor().col, 1, 'one step for the whole chord');
        await off(64);
        await on(65, 80);                        // 60 and 67 still down: still the chord
        await off(60); await off(67); await off(65);
        await on(72, 100); await off(72);        // all keys up: a new entry, at the cursor
        // Before the commit: the lanes as entered, after the first note's.
        assert.deepEqual(cells().map(c => [c[0], c[1], c[2]]),
            [[60, 0, 0], [64, 0, 1], [67, 0, 2], [65, 0, 3], [72, 1, 0]]);
        dock._tracker.flush();
        // The commit re-derives the sub-lanes (by pitch); the row and each
        // note's velocity are what the chord keeps.
        const row0 = cells().filter(c => c[1] === 0);
        assert.deepEqual(row0.map(c => [c[0], c[3]]).sort((x, y) => x[0] - y[0]),
            [[60, 90], [64, 70], [65, 80], [67, 50]]);
        assert.equal(new Set(row0.map(c => c[2])).size, 4, 'four lanes');
        assert.deepEqual(cells().filter(c => c[1] === 1), [[72, 1, 0, 100, false]]);
        assert.equal(dock._tracker.getCursor().col, 2);
    });

    test('a chord wider than the lanes: the rest is heard, not entered, and the status says so', async () => {
        const { on, cells, dock } = await withTracker();
        for (const m of [60, 62, 64, 65, 67]) await on(m);
        assert.match(dock.querySelector('.tracker-status').textContent, /more than 4 notes/);
        dock._tracker.flush();
        assert.deepEqual(cells().map(c => c[0]), [60, 62, 64, 65]);
    });

    test('the on-screen keyboard stays as it was: no velocity, one note a row', async () => {
        const { cells, dock } = await withTracker();
        const keys = dock.querySelectorAll('.key');
        const ev = { button: 0, preventDefault() {} };
        const at = (title) => keys.find(k => k.title === title);
        at('C4').dispatch('mousedown', ev);
        at('E4').dispatch('mousedown', ev);      // C4 still down: not a chord from the screen
        at('C4').dispatch('mouseup', ev);
        at('E4').dispatch('mouseup', ev);
        dock._tracker.flush();
        assert.deepEqual(cells(), [[60, 0, 0, 100, false], [64, 1, 0, 100, false]]);
    });
});
