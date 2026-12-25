// On a drum track the piano roll's rows and the Tracker's cells carry drum
// names; on every other track, notes as before.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';
import { setTrackSound } from '../html/components/project-model.js';

let createPianoroll, createTracker, makeProjectSession, seedPattern, session;

before(async () => {
    installBrowserEnv();
    ({ createPianoroll } = await import('../html/components/pianoroll.js'));
    ({ createTracker } = await import('../html/components/tracker.js'));
    ({ makeProjectSession, seedPattern } = await import('./project-fixture.js'));
});

const N = (midi, start) => ({ midi, start, dur: 1 });
const become = (sound) => session.update((p) => setTrackSound(p.tracks[0], sound), 'voicebank', 'tracks');

beforeEach(() => {
    localStorage.clear();
    session = makeProjectSession();
    // Two octaves of kick, one of them on a black key; a snare; an open hat.
    seedPattern(session, { notes: [N(36, 0), N(61, 2), N(38, 4), N(58, 6)] });
});

const texts = (canvas) => canvas.getContext('2d')._calls.filter(c => c.fn === 'fillText').map(c => String(c.args[0]));

describe('drum names', () => {
    test('on the roll\'s rows, as soon as the track is a kit, and only then', () => {
        const roll = createPianoroll({
            session, playNoteFn() {}, onNotesChange() {}, activeSlot: 0,
            tickWorker: { postMessage() {}, addEventListener() {} },
            startWorker() {}, stopWorker() {}, getSlotData: () => null,
        });
        const canvas = roll.element.querySelector('.pianoroll-canvas');
        const labels = () => { canvas.getContext('2d')._calls.length = 0; roll.redraw ? roll.redraw() : roll.setActiveSlot(0); return texts(canvas); };
        assert.ok(labels().includes('F#3') && !labels().includes('Kick'));
        become({ engine: 'percussion' });
        const drums = labels();
        for (const name of ['Kick', 'Snare', 'Clap', 'ClHat', 'LoTom', 'OpHat', 'HiTom']) assert.ok(drums.includes(name), name);
        assert.ok(!drums.includes('F#3'));
        become({ voiceData: 'AAAA' });
        assert.ok(labels().includes('F#3') && !labels().includes('Kick'));
    });

    test('in the Tracker\'s cells, short', () => {
        const tracker = createTracker({ session, transport: null, log() {}, getSlotData: () => null });
        document.body.appendChild(tracker.element);
        tracker.setShown(true);
        const canvas = tracker.element.querySelector('.tracker-canvas');
        const cells = () => { canvas.getContext('2d')._calls.length = 0; tracker.render(); return texts(canvas); };
        assert.ok(cells().includes('C#4'));
        become({ engine: 'percussion' });
        assert.deepEqual(cells().filter(t => /^([A-Z]{2}|[A-G][-#]\d)$/.test(t)), ['BD', 'BD', 'SD', 'OH']);
    });
});
