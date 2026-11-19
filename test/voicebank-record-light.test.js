// The Mixer's record light (P3): "what you play lands here".
//
// Two states, both pushed in by the toolbar — semi-lit while a take or a
// step record is armed, and a blink each time a note is actually written.
// This file is the display half: the states, and the fact that neither is
// lost when the Mixer rebuilds its strips (which it does for any edit).

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let createVoiceBank, makeProjectSession;
let session = null;

before(async () => {
    installBrowserEnv();
    ({ createVoiceBank } = await import('../html/components/voicebank.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
});

beforeEach(() => {
    localStorage.clear();
    session = null;
});

function build(slots = [0, 1, 2]) {
    session = session || makeProjectSession();
    const bank = createVoiceBank({ session });
    for (const i of slots) bank._assignToSlot(i, { name: 'V' + i, voiceData: 'd' + i });
    return bank;
}

const strips = (bank) => Array.from(bank.querySelectorAll('.voicebank-item'));
const dot = (bank, slot) => strips(bank)[slot].querySelector('.voicebank-record');
const armed = (bank, slot) => dot(bank, slot).classList.contains('armed');
const hit = (bank, slot) => dot(bank, slot).classList.contains('hit');

describe('the record light', () => {
    test('every voice has one, and it starts dark', () => {
        const bank = build([0, 1]);
        assert.ok(dot(bank, 0), 'slot 0 has a light');
        assert.equal(armed(bank, 0), false);
        assert.equal(hit(bank, 0), false);
    });

    test('an empty slot has none — there is nothing to record into', () => {
        const bank = build([0]);
        assert.equal(strips(bank)[1].querySelector('.voicebank-record'), null);
    });

    test('arming lights the strip that will receive what you play', () => {
        const bank = build();
        bank._setRecordState({ armed: true, slot: 1 });
        assert.equal(armed(bank, 1), true);
        assert.equal(armed(bank, 0), false, 'and only that one');
        assert.equal(armed(bank, 2), false);
    });

    test('it follows the voice while armed', () => {
        const bank = build();
        bank._setRecordState({ armed: true, slot: 1 });
        bank._setRecordState({ armed: true, slot: 2 });
        assert.equal(armed(bank, 1), false, 'the old strip goes dark');
        assert.equal(armed(bank, 2), true);
    });

    test('disarming puts it out', () => {
        const bank = build();
        bank._setRecordState({ armed: true, slot: 0 });
        bank._setRecordState({ armed: false, slot: 0 });
        assert.equal(armed(bank, 0), false);
    });

    test('armed survives the strips being rebuilt', () => {
        const bank = build();
        bank._setRecordState({ armed: true, slot: 1 });
        bank._toggleMute(2);              // any edit re-renders every strip
        assert.equal(armed(bank, 1), true);
    });

    test('a recorded note blinks its own strip, and only for a moment', (t) => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const bank = build();
        bank._pulseRecord(1);
        assert.equal(hit(bank, 1), true);
        assert.equal(hit(bank, 0), false, 'the note landed on 1, not 0');

        t.mock.timers.tick(300);
        assert.equal(hit(bank, 1), false, 'a blink, not a latch');
    });

    test('notes in quick succession each get their own blink', (t) => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const bank = build();
        bank._pulseRecord(0);
        t.mock.timers.tick(100);
        bank._pulseRecord(0);             // re-armed before the first ended
        t.mock.timers.tick(200);
        assert.equal(hit(bank, 0), true, 'the second blink is still running');
        t.mock.timers.tick(100);
        assert.equal(hit(bank, 0), false);
    });

    test('a blink on an armed strip leaves it armed', (t) => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const bank = build();
        bank._setRecordState({ armed: true, slot: 0 });
        bank._pulseRecord(0);
        assert.equal(armed(bank, 0), true);
        t.mock.timers.tick(300);
        assert.equal(armed(bank, 0), true, 'armed outlasts the blink');
    });

    test('a blink for an empty slot is simply ignored', () => {
        const bank = build([0]);
        assert.doesNotThrow(() => bank._pulseRecord(5));
    });
});
