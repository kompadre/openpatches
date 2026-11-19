// The Mixer's meters (P2): a bar per strip, fed from the engine's frames,
// with a clip light that latches.
//
// Two things here are easy to get wrong and are the reason this file exists:
// the strip index IS the engine channel (AGENTS.md), so a frame must not be
// shifted by a gap in the slots; and the Mixer rebuilds every strip for any
// edit, so a clip light has to outlive a re-render.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let createVoiceBank, makeProjectSession, meterFraction;
let session = null;
let emit = null;        // pushes a frame into the bank under test

before(async () => {
    installBrowserEnv();
    ({ createVoiceBank } = await import('../html/components/voicebank.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
    ({ meterFraction } = await import('../html/components/meters.js'));
});

beforeEach(() => {
    localStorage.clear();
    session = null;
    emit = null;
});

function build(slots = [0, 1]) {
    session = session || makeProjectSession();
    const bank = createVoiceBank({
        session,
        subscribeMeters: (cb) => { emit = cb; return () => { emit = null; }; },
    });
    for (const i of slots) bank._assignToSlot(i, { name: 'V' + i, voiceData: 'd' + i });
    return bank;
}

/** A frame with the given per-channel peaks (and optional clip counts). */
function frame(peaks = {}, clips = {}) {
    return {
        peaks: Array.from({ length: 16 }, (_, i) => peaks[i] || 0),
        clips: Array.from({ length: 16 }, (_, i) => clips[i] || 0),
        master: 0,
        masterClips: 0,
    };
}

const strips = (bank) => Array.from(bank.querySelectorAll('.voicebank-item'));
const meterOf = (bank, slot) => strips(bank)[slot].querySelector('.meter-wrap');
const lvl = (el) => parseFloat(el.style.getPropertyValue('--lvl'));

describe('the Mixer\'s meters', () => {
    test('an occupied strip has a meter beside its fader; an empty one has none', () => {
        const bank = build([0]);
        const first = strips(bank)[0];
        assert.ok(first.querySelector('.meter-wrap'), 'slot 0 is filled and metered');
        const row = first.querySelector('.voicebank-fader-row');
        assert.ok(row, 'the fader and the meter share a row');
        assert.ok(row.querySelector('.voicebank-fader'), 'the fader moved into it');
        assert.ok(row.querySelector('.meter-wrap'), 'and the meter stands beside it');
        assert.equal(strips(bank)[1].querySelector('.meter-wrap'), null,
            'an empty slot has nothing to meter');
    });

    test('a frame drives each strip from its own channel', () => {
        const bank = build([0, 1]);
        emit(frame({ 0: 1, 1: 0.1 }));

        assert.equal(lvl(meterOf(bank, 0)), 1);
        assert.ok(Math.abs(lvl(meterOf(bank, 1)) - meterFraction(0.1)) < 0.002);
    });

    test('a gap in the slots does not shift the channels', () => {
        // Slot 2 only: it must read channel 2, not "the first filled one".
        const bank = build([2]);
        emit(frame({ 0: 1, 2: 0.5 }));
        assert.ok(Math.abs(lvl(meterOf(bank, 2)) - meterFraction(0.5)) < 0.002,
            'slot 2 shows channel 2');
    });

    test('the clip light latches, and survives the strip being rebuilt', () => {
        const bank = build([0, 1]);
        emit(frame({ 0: 1.2 }, { 0: 3 }));
        assert.ok(meterOf(bank, 0).classList.contains('clipped'));
        assert.equal(meterOf(bank, 1).classList.contains('clipped'), false);

        // Any edit rebuilds every strip — the light must come back lit.
        bank._toggleMute(1);
        assert.ok(meterOf(bank, 0).classList.contains('clipped'),
            'a clip the user has not acknowledged is still news after a re-render');
    });

    test('clicking the light clears it for good', () => {
        const bank = build([0]);
        emit(frame({ 0: 1.2 }, { 0: 1 }));
        meterOf(bank, 0).querySelector('.meter-clip').click();
        assert.equal(meterOf(bank, 0).classList.contains('clipped'), false);

        // Quiet frames must not bring it back...
        emit(frame({ 0: 0.2 }));
        assert.equal(meterOf(bank, 0).classList.contains('clipped'), false);
        // ...and it survives a re-render as cleared.
        bank._toggleMute(0);
        assert.equal(meterOf(bank, 0).classList.contains('clipped'), false);
    });

    test('clicking the light does not select the strip it sits on', () => {
        let selected = 0;
        session = makeProjectSession();
        const bank = createVoiceBank({
            session,
            onSelect: () => { selected++; },
            subscribeMeters: (cb) => { emit = cb; return () => {}; },
        });
        bank._assignToSlot(0, { name: 'A', voiceData: 'a' });
        selected = 0;          // filling a slot selects it; that is not the click
        emit(frame({ 0: 1.2 }, { 0: 1 }));
        meterOf(bank, 0).querySelector('.meter-clip').click();
        assert.equal(selected, 0, 'the click belongs to the light, not the strip');
    });

    test('a new voice in the slot starts with a clean light', () => {
        const bank = build([0]);
        emit(frame({ 0: 1.2 }, { 0: 1 }));
        assert.ok(meterOf(bank, 0).classList.contains('clipped'));

        bank._assignToSlot(0, { name: 'Other', voiceData: 'x' });
        assert.equal(meterOf(bank, 0).classList.contains('clipped'), false);
    });

    test('the bars fall back to silence when the frames stop', () => {
        const bank = build([0]);
        emit(frame({ 0: 1 }));
        assert.equal(lvl(meterOf(bank, 0)), 1);

        bank._stopMeters();
        assert.equal(lvl(meterOf(bank, 0)), 0,
            'a frozen bar would read as sound that is not playing');
    });

    test('a frame for a slot with no strip is simply ignored', () => {
        const bank = build([0]);
        assert.doesNotThrow(() => emit(frame({ 5: 1 })));
    });
});
