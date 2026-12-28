// The Tracker's handheld controls: what each button does to the project
// (tracker.pad), and which way a thumb on the D-pad points. The fingers
// themselves — two at once, held, rolling — are e2e/tracker-pad.spec.js.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let createTracker, dirAt, makeProjectSession, seedPattern, fxAt;
let session, played;

before(async () => {
    installBrowserEnv();
    ({ createTracker } = await import('../html/components/tracker.js'));
    ({ dirAt } = await import('../html/components/tracker-pad.js'));
    ({ fxAt } = await import('../html/components/project-model.js'));
    ({ makeProjectSession, seedPattern } = await import('./project-fixture.js'));
});

beforeEach((t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    localStorage.clear();
    document.body.children.length = 0;
    session = makeProjectSession();
    played = [];
});

function build() {
    const tracker = createTracker({
        session, transport: null, log: () => {}, getSlotData: () => null,
        playNote: (midi, slot) => played.push([midi, slot]),
    });
    document.body.appendChild(tracker.element);
    tracker.setShown(true);
    const says = () => tracker.element.querySelector('.tracker-status').textContent;
    return { tracker, pad: tracker.pad, says };
}

const note = (midi, start, dur = 4, more = {}) => ({ midi, start, dur, ...more });
const read = (p) => p.notes.map((n) => [n.midi, n.start]);

describe('A', () => {
    test('puts the last note down, and the cursor stays', () => {
        const { pattern } = seedPattern(session, { notes: [note(67, 0)] });
        const { tracker, pad } = build();
        pad.press();                                    // on a note: that is the last one now
        assert.deepEqual(read(pattern), [[67, 0]]);
        for (let i = 0; i < 8; i++) pad.move(0, 1);
        pad.press();
        assert.deepEqual(read(pattern), [[67, 0], [67, 8]]);
        assert.equal(tracker.getCursor().col, 8);
        assert.deepEqual(played, [[67, 0], [67, 0]]);
    });

    test('held, the D-pad changes the note: semitones across, octaves up and down', () => {
        const { pattern } = seedPattern(session, { notes: [note(60, 0)] });
        const { pad, says } = build();
        pad.change(1, 0);
        pad.change(0, -1);
        assert.deepEqual(read(pattern), [[73, 0]]);
        pad.change(-1, 0);
        pad.change(0, 1);
        assert.deepEqual(read(pattern), [[60, 0]]);
        for (let i = 0; i < 9; i++) pad.change(0, -1);
        assert.deepEqual(read(pattern), [[120, 0]], 'the top octave, not past it');
        assert.match(says(), /as far as/);
    });

    test('on a drum track it goes from drum to drum', () => {
        const { pattern, track } = seedPattern(session, { notes: [] });
        session.update(() => { track.engine = 'percussion'; }, 'test');
        const { pad } = build();
        pad.press();
        assert.deepEqual(read(pattern), [[36, 0]], 'the kick to start with');
        pad.change(1, 0);
        assert.deepEqual(read(pattern), [[38, 0]], 'the snare');
        pad.change(-1, 0);
        pad.change(-1, 0);
        assert.deepEqual(read(pattern), [[47, 0]], 'round to the high tom');
    });

    test('velocity by one and by ten; on the OFF, the end velocity', () => {
        const { pattern } = seedPattern(session, { notes: [note(60, 0)] });
        const { pad, says } = build();
        pad.move(1, 0);
        pad.change(1, 0);
        pad.change(0, 1);
        assert.equal(pattern.notes[0].vel, 91);
        for (let i = 0; i < 4; i++) pad.move(0, 1);
        pad.change(-1, 0);
        assert.equal(pattern.notes[0].velEnd, 90);
        assert.equal(pattern.notes[0].vel, 91);
        pad.move(0, 1);
        pad.change(1, 0);
        assert.match(says(), /No note starts here/);
    });

    test('in the effects column: the command up and down, its argument across', () => {
        const { track } = seedPattern(session, { notes: [note(60, 0)] });
        const { tracker, pad } = build();
        const lane = () => tracker.getCursor().lane;
        const at = () => { const f = fxAt(session.getSection(), track.id, 0); return f && [f.cmd, f.arg]; };
        let was = -1;
        while (lane() !== was || tracker.getCursor().sub) { was = lane(); pad.move(1, 0); if (!tracker.getCursor().sub) continue; was = -1; }
        pad.press();
        const [cmd, arg] = at();
        assert.equal(arg, 0);
        pad.change(1, 0);
        pad.change(1, 0);
        assert.deepEqual(at(), [cmd, 2]);
        pad.change(0, 1);
        assert.notEqual(at()[0], cmd);
        pad.clear();
        assert.equal(at(), null);
    });
});

describe('B, Select and the rest', () => {
    test('with B the D-pad goes by bars and tracks', () => {
        seedPattern(session, { slot: 0, notes: [note(60, 0)] });
        seedPattern(session, { slot: 1, notes: [note(60, 0)] });
        const { tracker, pad } = build();
        pad.move(0, 1, true);
        assert.equal(tracker.getCursor().col, 16);
        pad.move(1, 0, true);
        assert.equal(tracker.getCursor().slot, 1);
    });

    test('delete empties the cell and stays there', () => {
        const { pattern } = seedPattern(session, { notes: [note(60, 0), note(62, 4)] });
        const { tracker, pad } = build();
        pad.clear();
        assert.deepEqual(read(pattern), [[62, 4]]);
        assert.equal(tracker.getCursor().col, 0);
    });

    test('Off ends the note sounding at the cursor', () => {
        const { pattern } = seedPattern(session, { notes: [note(60, 0, 8)] });
        const { tracker, pad } = build();
        pad.move(0, 1); pad.move(0, 1);
        pad.off();
        assert.equal(pattern.notes[0].dur, 2);
        assert.equal(tracker.getCursor().col, 2);
    });

    test('Select, stretch, change it all, copy, move, place, paste again', () => {
        const { pattern } = seedPattern(session, { notes: [note(60, 0, 1), note(62, 1, 1)] });
        const { tracker, pad } = build();
        pad.select();
        assert.equal(pad.isSelecting(), true);
        pad.move(0, 1);
        assert.deepEqual(tracker.getSelection().rows, [0, 1]);
        pad.press();
        pad.change(1, 0);
        assert.deepEqual(read(pattern), [[61, 0], [63, 1]]);
        pad.copy();
        for (let i = 0; i < 4; i++) pad.move(0, 1);
        pad.press();
        assert.deepEqual(read(pattern), [[61, 0], [63, 1], [61, 4], [63, 5]]);
        for (let i = 0; i < 4; i++) pad.move(0, 1);
        assert.equal(tracker.getSelection(), null, 'moving on drops the selection');
        pad.paste();
        assert.deepEqual(read(pattern).slice(4), [[61, 8], [63, 9]]);
    });

    test('Cut moves; B cancels and nothing is lost', () => {
        const { pattern } = seedPattern(session, { notes: [note(60, 0, 1)] });
        const { pad } = build();
        pad.copy(true);
        pad.move(0, 1);
        pad.cancel();
        assert.deepEqual(read(pattern), [[60, 0]]);
        pad.copy(true);
        for (let i = 0; i < 3; i++) pad.move(0, 1);
        pad.press();
        assert.deepEqual(read(pattern), [[60, 3]]);
    });

    test('B drops a selection', () => {
        seedPattern(session, { notes: [note(60, 0)] });
        const { tracker, pad } = build();
        pad.select();
        pad.move(0, 1);
        pad.cancel();
        assert.equal(tracker.getSelection(), null);
        assert.equal(pad.isSelecting(), false);
    });

    test('+ Pattern on empty space, on the bar; refused inside a clip', () => {
        const { pattern } = seedPattern(session, { notes: [note(60, 0)] });
        const { tracker, pad, says } = build();
        pad.newPattern();
        assert.match(says(), /already/);
        pad.move(0, 1, true);
        for (let i = 0; i < 3; i++) pad.move(0, 1);
        pad.press();
        assert.match(says(), /No pattern here/);
        pad.newPattern();
        const clips = session.getSection().clips;
        assert.equal(clips.length, 2);
        assert.equal(clips[1].startCol, 16);
        assert.equal(tracker.getCursor().col, 16);
        pad.press();
        const made = session.getPattern(clips[1].patternId);
        assert.notEqual(made.id, pattern.id);
        assert.equal(made.notes.length, 1);
    });

    test('an empty project says what is missing instead of failing', () => {
        const { pad, says } = build();
        for (const fn of [() => pad.press(), () => pad.move(0, 1), () => pad.change(1, 0), () => pad.clear(), () => pad.off(),
            () => pad.select(), () => pad.copy(), () => pad.paste(), () => pad.cancel()]) fn();
        pad.newPattern();
        assert.match(says(), /No track yet/);
    });
});

test('the D-pad: four ways, and nothing in the middle', () => {
    const r = { left: 100, top: 50, width: 144, height: 144 };
    const at = (fx, fy) => dirAt(r, r.left + fx * 144, r.top + fy * 144);
    assert.equal(at(0.5, 0.1), 'up');
    assert.equal(at(0.5, 0.95), 'down');
    assert.equal(at(0.1, 0.5), 'left');
    assert.equal(at(0.9, 0.6), 'right');
    assert.equal(at(0.5, 0.52), null);
    assert.equal(at(0.1, -0.6), 'up', 'a thumb that slid off keeps pointing');
});
