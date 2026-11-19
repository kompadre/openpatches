// The Scope component (P4): the trigger, the cards, the drawing.
//
// The harness's canvas context records every call with the style in force,
// so a test can ask what was stroked in which colour without pixels.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let createScope, triggerIndex, windowPeak;

before(async () => {
    installBrowserEnv();
    ({ createScope, triggerIndex, windowPeak } = await import('../html/components/scope.js'));
});

const LEN = 64;
/** A frame whose channel `ch` is a sine of `cycles` cycles at `amp`; others flat. */
function frame(ch, amp = 0.5, cycles = 2) {
    const samples = new Float32Array(8 * LEN);
    for (let i = 0; i < LEN; i++) samples[ch * LEN + i] = amp * Math.sin((2 * Math.PI * cycles * i) / LEN);
    return { channels: 8, length: LEN, sampleRate: 44100, samples };
}
const entries = (...slots) => Array.from({ length: 8 }, (_, i) =>
    (slots.includes(i) ? { id: 'v' + i, name: 'Voice ' + i, color: '#abcde' + i } : null));

describe('triggerIndex', () => {
    test('finds the first rising zero crossing with a full span after it', () => {
        const s = new Float32Array([1, 1, -1, -1, 1, 1, -1, -1, 1, 1]);
        assert.equal(triggerIndex(s, 0, 10, 4), 4, 'index 4 is the first rise');
    });

    test('ignores a rise too close to the end to draw a full span from', () => {
        const s = new Float32Array([1, 1, 1, 1, 1, 1, -1, 1, 1, 1]);
        assert.equal(triggerIndex(s, 0, 10, 8), 0, 'falls back to the start');
    });

    test('respects the channel offset', () => {
        const s = new Float32Array(20);
        s.set([1, -1, 1, 1, 1, 1, 1, 1, 1, 1], 10);
        assert.equal(triggerIndex(s, 10, 10, 4), 12);
    });

    test('silence draws from the start', () => {
        assert.equal(triggerIndex(new Float32Array(16), 0, 16, 8), 0);
    });
});

describe('windowPeak', () => {
    // Float32 holds 0.7 as 0.699999988…, so compare to the array's own value.
    test('is the largest magnitude either way up', () => {
        const s = new Float32Array([0.1, -0.7, 0.3]);
        assert.equal(windowPeak(s, 0, 3), -s[1]);
    });
    test('only looks inside the channel', () => {
        const s = new Float32Array([0.9, 0.1, 0.2]);
        assert.equal(windowPeak(s, 1, 2), s[2]);
    });
});

describe('the Scope', () => {
    let emit = null;
    let subs = 0;
    let unsubs = 0;
    const subscribe = (cb) => { subs++; emit = cb; return () => { unsubs++; emit = null; }; };
    let scope;

    beforeEach(() => {
        subs = 0; unsubs = 0; emit = null;
        scope = createScope({ subscribeScope: subscribe });
    });

    const calls = (slot) => scope.cardFor(slot).querySelector('canvas').getContext('2d')._calls;
    const strokes = (slot, color) => calls(slot).filter((c) => c.fn === 'stroke' && c.strokeStyle === color);

    test('subscribes (there is no observer in the stub), and says so when empty', () => {
        assert.equal(subs, 1);
        assert.match(scope.element.querySelector('.scope-empty').textContent, /voice/i);
    });

    test('one card per filled slot, in the voice\'s colour and name', () => {
        scope.setEntries(entries(0, 2));
        assert.ok(scope.cardFor(0));
        assert.equal(scope.cardFor(1), null);
        assert.ok(scope.cardFor(2));
        assert.equal(scope.cardFor(2).querySelector('.scope-card-name').textContent, 'Voice 2');
        assert.equal(scope.cardFor(2).querySelector('.scope-card-num').textContent, '3');
        assert.equal(scope.element.querySelector('.scope-empty').style.display, 'none');
    });

    test('a frame strokes the played card in its colour and leaves the silent one flat', () => {
        scope.setEntries(entries(0, 1));
        calls(0).length = 0;
        calls(1).length = 0;
        emit(frame(0, 0.5));

        assert.ok(strokes(0, '#abcde0').length >= 1, 'voice 0 drawn in its colour');
        assert.equal(strokes(1, '#abcde1').length, 0, 'voice 1 is silent: no coloured trace');
        assert.ok(scope.cardFor(0).classList.contains('live'));
        assert.equal(scope.cardFor(1).classList.contains('live'), false);
    });

    test('the trace is scaled to the card, not to full scale', () => {
        scope.setEntries(entries(0));
        calls(0).length = 0;
        emit(frame(0, 0.1));             // a fifth of nothing much, as a real voice is
        const ys = calls(0).filter((c) => c.fn === 'lineTo' && c.strokeStyle === '#abcde0').map((c) => c.args[1]);
        const h = scope.cardFor(0).querySelector('canvas').height;
        const swing = Math.max(...ys) - Math.min(...ys);
        assert.ok(swing > h * 0.6, `a quiet wave still fills the card (swing ${swing} of ${h})`);
    });

    test('under the floor the card stays flat rather than amplifying noise', () => {
        scope.setEntries(entries(0));
        calls(0).length = 0;
        emit(frame(0, 0.001));
        assert.equal(strokes(0, '#abcde0').length, 0);
        assert.equal(scope.cardFor(0).classList.contains('live'), false);
    });

    test('cards are not rebuilt by a snapshot that changes nothing', () => {
        scope.setEntries(entries(0));
        const before = scope.cardFor(0);
        scope.setEntries(entries(0));
        assert.equal(scope.cardFor(0), before, 'the same element, so the canvas keeps its trace');
        scope.setEntries(entries(0, 1));
        assert.notEqual(scope.cardFor(0), before, 'a real change rebuilds');
    });

    test('a slot emptied loses its card', () => {
        scope.setEntries(entries(0, 1));
        scope.setEntries(entries(1));
        assert.equal(scope.cardFor(0), null);
        assert.ok(scope.cardFor(1));
    });

    test('destroy lets go of the feed', () => {
        scope.destroy();
        assert.equal(unsubs, 1);
    });
});
