// Patches with a name like an instrument's (patch-finder.js).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

installBrowserEnv();
const { soundWords, rankPatches, createPatchSearch } = await import('../html/components/patch-finder.js');

const items = (...names) => names.map((n, i) => (Array.isArray(n) ? { id: 'i' + i, name: n[0], tags: n.slice(1) } : { id: 'i' + i, name: n, tags: [] }));
const names = (list) => list.map(i => i.name);

test('the words looked for: without what says nothing of the sound, unless that is all', () => {
    assert.deepEqual(['Track 3', 'Track 3: Slap Bass 1', 'Violins (left)', 'E.Piano 1', 'Acoustic Bass', 'acoustic', 'Partita Flute', '4', '', 'Гитара'].map(s => soundWords(s).join(' ')),
        ['track', 'slap bass', 'violins', 'piano', 'bass', 'acoustic', 'partita flute', '', '', 'гитара']);
});

describe('rankPatches', () => {
    test('ten letters are enough; tags count, names count more; nothing in common is out', () => {
        assert.deepEqual(names(rankPatches(items('ORGAN 1', ['Tinkle', 'glockenspiel'], 'Glockensp', 'GLOCK-BOX'), 'Glockenspiel')), ['Glockensp', 'GLOCK-BOX', 'Tinkle']);
    });
    test('the rare word before the common one', () => {
        const list = items('BASS    1', 'BASS    2', 'BASS    3', 'FRETLESS 1', ['Deep', 'bass']);
        assert.deepEqual(names(rankPatches(list, 'Fretless Bass')), ['FRETLESS 1', 'BASS    1', 'BASS    2', 'BASS    3', 'Deep']);
    });
    test('the whole name, whatever is between the letters', () => {
        assert.equal(names(rankPatches(items('CastePiano', 'PIANO 1', 'E.PIANO  2', 'E.PIANO  1'), 'E.Piano 1'))[0], 'E.PIANO  1');
    });
});

describe('createPatchSearch', () => {
    const refuse = (status) => { throw Object.assign(new Error('no ' + status), { status }); };

    test('both places, every page, each patch once', async () => {
        const voices = Array.from({ length: 150 }, (_, i) => ({ id: 'c' + i, name: 'BASS ' + i, tags: [] }));
        const search = createPatchSearch({
            loggedIn: () => true,
            list: async ({ q, kind }) => { assert.equal(kind, 'patch'); return { items: q === 'fretl' ? [] : [{ id: 's', name: 'Fretless Bass', tags: [] }, { id: 'gone', name: 'Bass', tags: [], removed: 'why' }], more: false }; },
            codebook: async ({ q, limit, offset }) => (q === 'bass' ? { items: voices.slice(offset, offset + limit), more: voices.length > offset + limit } : { items: [], more: false }),
        });
        const got = await search('Fretless Bass');
        assert.deepEqual([got.length, got[0].id, got[1].codebook, new Set(got.map(i => i.id)).size, got.some(i => i.id === 'gone')], [40, 's', true, 40, false]);
        const last = await search('Bass 149');
        assert.equal(last[0].name, 'BASS 149', 'from the second page');
    });
    test('an account the codebook is closed to is asked for once; without one, never', async () => {
        let asked = 0;
        const api = { loggedIn: () => true, list: async () => ({ items: items('Bass') }), codebook: async () => { asked++; refuse(403); } };
        const search = createPatchSearch(api);
        assert.deepEqual([names(await search('slap bass')), names(await search('bass')), asked], [['Bass'], ['Bass'], 1]);
        await createPatchSearch({ ...api, loggedIn: () => false })('bass');
        assert.equal(asked, 1);
    });
    test('one of the two away: what the other has; both, or nothing found: said', async () => {
        const good = { loggedIn: () => true, list: async () => ({ items: items('Bass') }), codebook: async () => ({ items: items('Bass 2') }) };
        const noList = { ...good, list: async () => refuse(0) }, noBook = { ...good, codebook: async () => refuse(500) };
        assert.deepEqual([names(await createPatchSearch(noList)('bass')), names(await createPatchSearch(noBook)('bass'))], [['Bass 2'], ['Bass']]);
        await assert.rejects(createPatchSearch({ ...noList, ...{ codebook: noBook.codebook } })('bass'), /no 0/);
    });
});
