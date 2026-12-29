// account-name.js: whose name wins, and when.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

installBrowserEnv();
const { createAccountName } = await import('../html/components/account-name.js');
const { profileStore, PEER_COLORS } = await import('../html/components/profile-store.js');

const [red, orange] = PEER_COLORS;
const ann = { alias: 'Ann', color: red };
const bea = { alias: 'Bea', color: orange };
let there, api, name, heard;

beforeEach(() => {
    localStorage.clear();
    there = { declared: false, alias: '', color: '' };
    heard = [];
    api = {
        in: true, down: false, puts: 0, loggedIn: () => api.in,
        account: async () => { if (api.down) throw new Error('down'); return { ...there }; },
        setName: async (id) => { if (api.down) throw new Error('down'); api.puts++; Object.assign(there, id); },
    };
    name = createAccountName({ api });
    name.subscribe(id => heard.push(id));
    console.warn = () => {};      // "not synced: down"
});

test('the account has one: it is taken over, and said', async () => {
    Object.assign(there, ann);
    profileStore.setIdentity(bea);
    await name.loggedIn();
    assert.deepEqual([profileStore.identity(), heard, api.puts], [ann, [ann], 0]);
    await name.refresh();
    assert.equal(heard.length, 1, 'the same again is no news');
});

test('the account has none: it gets the one used here; none at all is fine', async () => {
    await name.loggedIn();
    assert.equal(api.puts, 0);
    profileStore.setIdentity(ann);
    await name.refresh();
    assert.deepEqual([there.alias, there.color, heard], ['Ann', red, []]);
});

test('changed while the server is away: not undone, sent the next time', async () => {
    Object.assign(there, ann);
    await name.loggedIn();
    profileStore.setIdentity(bea);
    api.down = true;
    await name.changed();
    api.down = false;
    await name.refresh();
    assert.deepEqual([profileStore.identity(), there.alias], [bea, 'Bea']);
});

test('logged out it stays here', async () => {
    api.in = false;
    profileStore.setIdentity(ann);
    await name.changed();
    await name.refresh();
    assert.deepEqual([api.puts, profileStore.identity()], [0, ann]);
});

test('refused: said, and the name before stays; one that will do ends it', async () => {
    const said = [];
    name.subscribe((id, refused) => said.push(refused));
    const setName = api.setName;
    api.setName = async (id) => { if (id.alias === 'Zed') throw Object.assign(new Error('That name is taken'), { status: 409 }); return setName(id); };
    const zed = { alias: 'Zed', color: red };

    profileStore.setIdentity(zed);
    await name.loggedIn();
    assert.deepEqual([said, profileStore.identity()], [[true], zed], 'the account has none to go back to');
    profileStore.setIdentity(ann);
    await name.changed();
    assert.deepEqual([said, there.alias], [[true, false], 'Ann']);
    profileStore.setIdentity(zed);
    await name.changed();
    assert.deepEqual([said, profileStore.identity()], [[true, false, true], ann]);
});
