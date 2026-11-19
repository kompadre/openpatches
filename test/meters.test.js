// The meter bar: the scale, the ballistics, the latching clip light, and the
// rule that frames are only taken while the thing showing them is on screen
// (P2 of the metering task).
//
// None of this needs audio: a frame is a plain object, so the bar can be fed
// a scripted one and the clock can be handed to it.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let meterFraction, createMeterBar, watchMeters, METER_FLOOR_DB;

before(async () => {
    installBrowserEnv();
    ({ meterFraction, createMeterBar, watchMeters, METER_FLOOR_DB } =
        await import('../html/components/meters.js'));
});

const lvl = (bar) => parseFloat(bar.element.style.getPropertyValue('--lvl'));
const peak = (bar) => parseFloat(bar.element.style.getPropertyValue('--peak'));
/** The amplitude that sits at a given dBFS. */
const atDb = (db) => 10 ** (db / 20);

describe('meterFraction — the dB scale', () => {
    test('silence is empty and full scale is full', () => {
        assert.equal(meterFraction(0), 0);
        assert.equal(meterFraction(1), 1);
    });

    test('the floor and the half-way point are where the scale says', () => {
        assert.equal(meterFraction(atDb(METER_FLOOR_DB)), 0, 'the floor is empty');
        assert.ok(Math.abs(meterFraction(atDb(-30)) - 0.5) < 0.001, '-30 dB is half way');
        assert.ok(Math.abs(meterFraction(atDb(-6)) - 0.9) < 0.01, '-6 dB is near the top');
    });

    test('a quiet signal still reads — the point of not being linear', () => {
        // -20 dBFS is 0.1 of full amplitude: a tenth of a linear bar, a third
        // of this one.
        const f = meterFraction(0.1);
        assert.ok(f > 0.6 && f < 0.7, `-20 dBFS should be two thirds up, got ${f}`);
    });

    test('louder than full scale reads full, not more', () => {
        assert.equal(meterFraction(1.4), 1);
    });

    test('nonsense reads empty', () => {
        assert.equal(meterFraction(-1), 0);
        assert.equal(meterFraction(NaN), 0);
        assert.equal(meterFraction(undefined), 0);
    });
});

describe('the meter bar', () => {
    let bar;
    beforeEach(() => { bar = createMeterBar(); });

    test('starts empty', () => {
        assert.equal(lvl(bar), 0);
        assert.equal(peak(bar), 0);
        assert.equal(bar.element.classList.contains('lit'), false);
    });

    test('takes a peak at once', () => {
        bar.push(1, 0);
        assert.equal(lvl(bar), 1);
        assert.ok(bar.element.classList.contains('lit'));
    });

    test('falls back smoothly rather than dropping out', () => {
        bar.push(1, 0);
        bar.push(0, 100);          // a tenth of a second of silence
        const after100 = lvl(bar);
        assert.ok(after100 > 0 && after100 < 1, `should be on its way down, got ${after100}`);

        bar.push(0, 1200);
        assert.equal(lvl(bar), 0, 'and reaches the bottom');
    });

    test('a rise is immediate even mid-fall', () => {
        bar.push(1, 0);
        bar.push(0, 200);
        bar.push(atDb(-6), 220);
        assert.ok(Math.abs(lvl(bar) - meterFraction(atDb(-6))) < 0.001);
    });

    test('the hold marker stays at the loudest point, then follows it down', () => {
        bar.push(1, 0);
        bar.push(0, 300);
        assert.equal(peak(bar), 1, 'still holding 300 ms later');
        assert.ok(lvl(bar) < 1, 'while the level itself has fallen');

        bar.push(0, 1500);
        assert.ok(peak(bar) < 1, 'and comes down once the hold is over');
    });

    test('the hold marker never sits under the level', () => {
        bar.push(1, 0);
        for (let t = 100; t <= 4000; t += 100) bar.push(atDb(-12), t);
        assert.ok(peak(bar) >= lvl(bar) - 0.001, `peak ${peak(bar)} vs level ${lvl(bar)}`);
    });

    test('reset puts it back to silence', () => {
        bar.push(1, 0);
        bar.reset();
        assert.equal(lvl(bar), 0);
        assert.equal(peak(bar), 0);
        assert.equal(bar.element.classList.contains('lit'), false);
    });

    test('the clip light latches until it is clicked', () => {
        const cleared = [];
        const b = createMeterBar({ onClipClear: () => cleared.push(true) });
        assert.equal(b.isClipped(), false);

        b.setClipped(true);
        assert.ok(b.element.classList.contains('clipped'));

        // Quiet again for a long while: the light must not go out by itself.
        for (let t = 0; t <= 5000; t += 100) b.push(0, t);
        assert.ok(b.isClipped(), 'a clip that nobody saw is still worth knowing about');

        b.element.querySelector('.meter-clip').click();
        assert.equal(b.isClipped(), false);
        assert.deepEqual(cleared, [true], 'and the owner is told, so its latch clears too');
    });

    test('a click on the light does not reach the strip under it', () => {
        let strip = 0;
        const b = createMeterBar();
        const host = document.createElement('div');
        host.addEventListener('click', () => { strip++; });
        host.appendChild(b.element);
        b.element.querySelector('.meter-clip').click();
        assert.equal(strip, 0, 'the strip would otherwise change the active voice');
    });

    test('lying down is a class, not a different bar', () => {
        const h = createMeterBar({ horizontal: true });
        assert.ok(h.element.classList.contains('meter-h'));
        h.push(1, 0);
        assert.equal(parseFloat(h.element.style.getPropertyValue('--lvl')), 1);
    });
});

describe('watchMeters', () => {
    test('with no IntersectionObserver it simply subscribes', () => {
        let subs = 0;
        let unsubs = 0;
        const stop = watchMeters(null, { onFrame() {} }, {
            subscribe: () => { subs++; return () => { unsubs++; }; },
            IntersectionObserver: null,
        });
        assert.equal(subs, 1);
        stop();
        assert.equal(unsubs, 1);
    });

    test('frames reach the handler', () => {
        const seen = [];
        let emit = null;
        watchMeters(null, { onFrame: (f) => seen.push(f) }, {
            subscribe: (cb) => { emit = cb; return () => {}; },
            IntersectionObserver: null,
        });
        emit({ master: 0.5 });
        assert.equal(seen.length, 1);
        assert.equal(seen[0].master, 0.5);
    });

    test('it only subscribes while the element is on screen', () => {
        let subs = 0;
        let unsubs = 0;
        let idle = 0;
        let fire = null;
        class FakeIO {
            constructor(cb) { fire = cb; }
            observe() {}
            disconnect() { this.gone = true; }
        }
        const el = document.createElement('div');
        const stop = watchMeters(el, { onFrame() {}, onIdle: () => { idle++; } }, {
            subscribe: () => { subs++; return () => { unsubs++; }; },
            IntersectionObserver: FakeIO,
        });

        assert.equal(subs, 0, 'nothing until the observer reports');

        fire([{ isIntersecting: true }]);
        assert.equal(subs, 1);

        fire([{ isIntersecting: true }]);
        assert.equal(subs, 1, 'already watching');

        fire([{ isIntersecting: false }]);
        assert.equal(unsubs, 1, 'hidden: the worklet can stop posting');
        assert.equal(idle, 1, 'and the bars are told to fall back to silence');

        fire([{ isIntersecting: true }]);
        assert.equal(subs, 2, 'and back again when it returns');

        stop();
        assert.equal(unsubs, 2);
    });
});
