// The recent patches behind a strip's name: what gets on the list, and what
// picking one does to the strip.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let createVoiceBank, makeProjectSession, R;
const voice = (n) => Buffer.alloc(128, n).toString('base64');
const patch = (n) => ({ name: 'P' + n, voiceData: voice(n), patchId: 'id' + n });

before(async () => {
    installBrowserEnv();
    ({ createVoiceBank } = await import('../html/components/voicebank.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
    R = await import('../html/components/recent-patches.js');
});
beforeEach(() => { localStorage.clear(); document.body.children.length = 0; });

const names = () => R.recentPatches().map(p => p.name);

describe('the list', () => {
    test('newest first, each voice once, no more than fit', () => {
        for (let i = 1; i <= R.RECENT_MAX + 2; i++) R.noteRecent(patch(i));
        assert.equal(names().length, R.RECENT_MAX);
        assert.equal(names()[0], 'P' + (R.RECENT_MAX + 2));
        R.noteRecent({ ...patch(5), name: 'Renamed' });
        assert.deepEqual(names().slice(0, 2), ['Renamed', 'P' + (R.RECENT_MAX + 2)]);
        assert.equal(names().length, R.RECENT_MAX);
    });

    test('a patch of the project goes on it too; one without a voice does not', () => {
        R.noteRecent(patch(1));
        R.notePatch({ id: 'x', name: 'Heard', voice_data: voice(2) });
        R.notePatch({ id: 'y', name: 'Empty', voice_data: null });
        assert.deepEqual(R.recentPatches().map(p => [p.name, p.patchId]), [['Heard', 'x'], ['P1', 'id1']]);
    });

    test('survives junk in storage', () => {
        for (const junk of ['{', '7', 'null', '[1,null,{"name":"x"}]']) {
            localStorage.setItem('openpatches_recent_patches', junk);
            assert.deepEqual(names(), []);
        }
    });
});

describe('on a strip', () => {
    function build(tracks) {
        const session = makeProjectSession({ tracks });
        const bank = createVoiceBank({ session, onSnapshot: () => {} });
        const strip = (i) => bank.querySelectorAll('.voicebank-item')[i];
        const open = (i) => {
            strip(i).querySelector('.voicebank-name').click();
            return document.body.querySelectorAll('.patch-menu-item');
        };
        return { bank, strip, open, track: (slot) => session.get().tracks.find(t => t.slot === slot) };
    }

    test('patches put on strips are on it, and so are the ones they replaced', () => {
        const { bank } = build([{ slot: 0, ...patch(1) }]);
        bank._assignToSlot(0, patch(2));
        bank._assignToSlot(1, patch(3));
        bank._addEngine(2, 'percussion');
        assert.deepEqual(names(), ['P3', 'P2', 'P1']);
    });

    test('a list with nothing on it yet shows the patches on the strips', () => {
        const { open } = build([{ slot: 0, ...patch(1) }, { slot: 3, ...patch(2) }]);
        assert.deepEqual(open(3).map(i => i.textContent), ['P1', 'P2']);
        assert.deepEqual(open(0).map(i => i.getAttribute('aria-checked')), ['true', 'false']);
    });

    test('picking one changes the patch and nothing else', () => {
        const { open, track } = build([
            { id: 'a', slot: 0, ...patch(1), volume: 55, mute: true, fx: { drive: true } }, { slot: 3, ...patch(2) },
        ]);
        open(0)[1].click();
        const t = track(0);
        assert.deepEqual([t.id, t.name, t.voiceData, t.patchId, t.volume, t.mute, t.fx.drive],
            ['a', 'P2', voice(2), 'id2', 55, true, true]);
        assert.equal(document.body.querySelector('.patch-menu'), null);
        assert.deepEqual(names(), ['P2', 'P1'], 'and the way back is next on the list');
    });

    test('picking the one that is there does nothing; a second press folds it', () => {
        const { open, track } = build([{ slot: 0, ...patch(1) }]);
        open(0)[0].click();
        assert.equal(track(0).name, 'P1');
        assert.deepEqual(names(), []);
        assert.equal(open(0).length, 1);
        assert.equal(open(0).length, 0);
    });

    test('a drum strip\'s name opens nothing', () => {
        const { open } = build([{ slot: 0, name: 'Drums', engine: 'percussion' }]);
        assert.equal(open(0).length, 0);
    });
});
