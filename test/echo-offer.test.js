// The delay found on an imported sound: offered, applied to the right
// tracks, and never changed under another track without asking.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let echoSettings, applyEcho, renderEchoOffer, canvasStore, patchStore, createPatch, bindProjectSession, makeProjectSession, createTrack;
let session;

before(async () => {
    installBrowserEnv();
    ({ echoSettings, applyEcho, renderEchoOffer } = await import('../html/components/echo-offer.js'));
    ({ canvasStore, patchStore, createPatch, bindProjectSession } = await import('../html/components/patch-model.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
    ({ createTrack } = await import('../html/components/project-model.js'));
});

const voice = (n) => btoa(String.fromCharCode(n).repeat(128));
const echo = { time_ms: 300.02, feedback: 0.36, mix: 0.28 };
const track = (name) => session.get().tracks.find(t => t.name === name);

beforeEach(() => {
    localStorage.clear();
    session = makeProjectSession();
    bindProjectSession(session);
    const patch = createPatch({ name: 'NEAREST #1', voice_data: voice(1) });
    patchStore.bulkPut([patch]);
    canvasStore.putContainer({ id: 'ctr_1', name: 'pluck', left: 0, top: 0, width: 260, patchIds: [patch.id] });
    session.update((p) => {
        p.tracks = [
            createTrack({ slot: 0, name: 'BASS', voiceData: voice(9) }),
            createTrack({ slot: 1, name: 'PLUCK', voiceData: voice(1) }),
        ];
    }, 'test', 'tracks');
});

const apply = (ask = () => assert.fail('nothing to ask about')) =>
    applyEcho({ session, containerId: 'ctr_1', settings: echoSettings(echo), ask });

describe('echoSettings()', () => {
    test('keeps the delay inside what the engine can do', () => {
        assert.deepEqual(echoSettings(echo), { delayTime: 300, delayFeedback: 0.36, delayMix: 0.28 });
        assert.deepEqual(echoSettings({ time_ms: 900, feedback: 2, mix: 3 }), { delayTime: 750, delayFeedback: 0.95, delayMix: 1 });
    });
    test('no delay, or a broken one, is no offer', () => {
        for (const e of [undefined, null, {}, { time_ms: 'x', feedback: 0, mix: 1 }, { time_ms: 300, feedback: 0, mix: 0 }]) {
            assert.equal(echoSettings(e), null);
        }
        assert.equal(renderEchoOffer({ echo: undefined, containerId: 'ctr_1', session }), null);
    });
});

describe('applyEcho()', () => {
    test('switches the delay on for the track playing the import, and only that one', () => {
        assert.equal(apply(), 'On: PLUCK');
        assert.equal(session.get().fx.delayTime, 300);
        assert.equal(session.get().fx.delayFeedback, 0.36);
        assert.equal(track('PLUCK').fx.delay, true);
        assert.equal(track('PLUCK').fx.delayMix, 0.28);
        assert.equal(track('BASS').fx.delay, false);
    });

    test('without a track to put it on, nothing changes', () => {
        session.update((p) => { p.tracks = p.tracks.filter(t => t.name === 'BASS'); }, 'test', 'tracks');
        const before = JSON.stringify(session.get().fx);
        assert.match(apply(), /on a track first/);
        assert.equal(JSON.stringify(session.get().fx), before);
    });

    test('asks before changing the delay another track uses', () => {
        session.update((p) => { p.tracks[0].fx.delay = true; }, 'test', 'tracks');
        const before = session.get().fx.delayTime;
        let asked = '';
        assert.equal(apply((q) => { asked = q; return false; }), null);
        assert.match(asked, /BASS/);
        assert.equal(session.get().fx.delayTime, before);
        assert.equal(track('PLUCK').fx.delay, false);

        assert.equal(apply(() => true), 'On: PLUCK');
        assert.equal(session.get().fx.delayTime, 300);
        // Applied already: nothing changes for BASS, so nothing to ask.
        assert.equal(apply(), 'On: PLUCK');
    });
});
