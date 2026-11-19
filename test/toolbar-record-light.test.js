// The record light, driven by the toolbar (P3).
//
// The display half is in voicebank-record-light.test.js; this is the half
// that decides *when*: the light is armed for the voice a take or a step
// record would write into — the roll's active slot, the same one a key
// sounds on — and blinks on each note that is actually kept.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv, installMidiStub } from './harness.js';

let createToolbar, makeProjectSession, M;
let midi;

before(async () => {
    installBrowserEnv();
    installMidiStub();
    midi = await import('../html/synth/midi-manager.js');
    ({ createToolbar } = await import('../html/components/toolbar.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
    M = await import('../html/components/project-model.js');
});

/**
 * Put a bar of pattern on the track the voice bank already made for `slot`.
 * (seedPattern() would push a *second* track for that slot, and the Tracker
 * would find the empty one first.)
 */
function placePattern(dock, slot) {
    const session = dock._session;
    const pattern = session.createPattern({ name: 'P', measures: 1, notes: [] }, 'test');
    session.update((project, section) => {
        const track = project.tracks.find((t) => t.slot === slot);
        M.addClip(project, section, { trackId: track.id, patternId: pattern.id, startCol: 0 });
    }, 'test');
    return pattern;
}

function makeTickWorker() {
    const handlers = [];
    return {
        postMessage() {},
        addEventListener(type, fn) { if (type === 'message') handlers.push(fn); },
        tick(col) { for (const fn of handlers) fn({ data: { type: 'tick', col } }); },
    };
}

const ev = { button: 0, preventDefault() {} };

function build(slots = [0, 1]) {
    const dock = createToolbar({
        session: makeProjectSession(),
        playNoteFn: () => Promise.resolve(() => {}),
        stopNoteFn: () => {},
        tickWorker: makeTickWorker(),
        startWorker: () => {},
        stopWorker: () => {},
    });
    const bank = dock._voiceBank;
    for (const i of slots) bank._assignToSlot(i, { name: 'V' + i, voiceData: 'd' + i });
    // Filling a slot makes it the active one, so the last assigned would be
    // the record target. Start from the first, so a test says what it means.
    bank._setActiveSlot(slots[0]);
    const keys = dock.querySelectorAll('.key');     // keys[0] is C2 (36)
    return {
        dock,
        bank,
        rec: dock.querySelector('.transport-record'),
        roll: dock._pianoroll,
        dot: (slot) => Array.from(bank.querySelectorAll('.voicebank-item'))[slot]
            .querySelector('.voicebank-record'),
        armed: (slot) => Array.from(bank.querySelectorAll('.voicebank-item'))[slot]
            .querySelector('.voicebank-record').classList.contains('armed'),
        hit: (slot) => Array.from(bank.querySelectorAll('.voicebank-item'))[slot]
            .querySelector('.voicebank-record').classList.contains('hit'),
        down: (m) => keys[m - 36].dispatch('mousedown', ev),
        up: (m) => keys[m - 36].dispatch('mouseup', ev),
    };
}

beforeEach(() => {
    localStorage.clear();
    midi._reset();
});

describe('what the light follows', () => {
    test('nothing is lit until something is armed', () => {
        const h = build();
        assert.equal(h.armed(0), false);
        assert.equal(h.armed(1), false);
    });

    test('Rec arms the light on the voice the roll is editing', () => {
        const h = build();
        h.bank._setActiveSlot(1);
        h.rec.dispatch('click');          // clock stopped: a step record
        assert.equal(h.armed(1), true, 'the voice on screen takes what you play');
        assert.equal(h.armed(0), false);
    });

    test('Rec again puts it out', () => {
        const h = build();
        h.rec.dispatch('click');
        assert.equal(h.armed(0), true);
        h.rec.dispatch('click');
        assert.equal(h.armed(0), false);
    });

    test('changing voice while armed moves the light with it', () => {
        const h = build();
        h.rec.dispatch('click');
        assert.equal(h.armed(0), true);

        h.bank._setActiveSlot(1);
        assert.equal(h.armed(1), true, 'the new voice is the one receiving now');
        assert.equal(h.armed(0), false, 'and the old one is not');
    });

    test('a step-recorded note blinks the strip it was written to', (t) => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const h = build();
        h.bank._setActiveSlot(1);
        h.rec.dispatch('click');

        h.down(60);
        assert.equal(h.hit(1), true, 'the note landed here');
        assert.equal(h.hit(0), false);
        assert.equal(h.armed(1), true, 'still armed under the blink');

        t.mock.timers.tick(300);
        assert.equal(h.hit(1), false, 'a blink, not a latch');
        h.up(60);
    });

    test('a key played with nothing armed does not blink — it is only heard', () => {
        const h = build();
        h.down(60);
        assert.equal(h.hit(0), false, 'nothing was recorded');
        assert.equal(h.armed(0), false);
        h.up(60);
    });
});

// Typing into the Tracker is also an input that gets recorded — there is
// just nothing to arm first, since the Tracker always writes. So the strip
// blinks with no semi-lit state before it.
describe('notes typed into the Tracker', () => {
    test('blink the strip of the track they land on', (t) => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const h = build();
        placePattern(h.dock, 1);
        h.bank._setActiveSlot(1);
        h.dock.querySelector('.dock-tab-tracker').dispatch('click');

        h.down(60);
        assert.equal(h.hit(1), true, 'the track the cursor is on took it');
        assert.equal(h.armed(1), false, 'nothing was armed — the Tracker always writes');
        h.up(60);

        t.mock.timers.tick(300);
        assert.equal(h.hit(1), false);
    });

    test('a key that enters nothing does not blink', (t) => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const h = build();
        // No pattern under the cursor: the note is heard and refused.
        h.dock.querySelector('.dock-tab-tracker').dispatch('click');
        h.down(60);
        assert.equal(h.hit(0), false, 'nothing was written, so nothing blinks');
        h.up(60);
    });
});
