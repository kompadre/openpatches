// Sharing: what leaves, what is let in, and the talk with the server.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

installBrowserEnv();
const { publicProject, projectDocument, patchDocument, containerDocument, shareableContainers, readShared, codebookPatch, hasMusic } = await import('../html/components/share-model.js');
const { createShareApi } = await import('../html/components/share-api.js');
const { createSharedPreview } = await import('../html/synth/shared-preview.js');
const { createSharedTab } = await import('../html/components/shared-tab.js');
const pm = await import('../html/components/project-model.js');

const voice = (n = 1) => btoa(String.fromCharCode(n).repeat(128));
const settle = () => new Promise(r => setTimeout(r, 5));

function song() {
    const p = pm.createProject({
        name: 'Song',
        tracks: [{ slot: 0, name: 'Bass', voiceData: voice(), patchId: 'p1' }],
        patches: {
            p1: { id: 'p1', name: 'Bass', voice_data: voice(), algorithm: 5, source: 'wav', tags: ['low'] },
            broken: { id: 'broken', name: 'x', voice_data: 'AAAA' },
        },
        patchNames: { p1: 'My bass', gone: 'x' },
        canvas: {
            containers: {
                c1: { id: 'c1', name: 'granny on the phone', jobId: 'job_1', patchIds: ['p1', 'gone'], left: 5, top: 6, width: 300, groups: [{ label: 'BEST', patchIds: ['p1'] }] },
                c2: { id: 'c2', name: 'Favourites', patchIds: [] },
            },
            patches: { p1: { containerId: 'c1', left: 1, top: 2, minified: true } },
        },
        jobs: { job_1: { id: 'job_1', fileName: 'granny on the phone.wav' } },
    });
    const pat = pm.createPattern({ name: 'Riff', notes: [{ midi: 40, start: 0, dur: 4 }] });
    p.patterns[pat.id] = pat;
    pm.addClip(p, p.sections[0], { trackId: p.tracks[0].id, patternId: pat.id, startCol: 0 });
    return p;
}

describe('what leaves', () => {
    test('music, patches and their places, and no trace of the recordings', () => {
        const doc = projectDocument(song(), 'New name');
        assert.doesNotMatch(JSON.stringify(doc), /granny|job_1/);
        assert.equal(doc.project.name, 'New name');
        assert.deepEqual(Object.values(doc.project.canvas.containers).map(c => c.name), ['Import 1', 'Favourites']);
        assert.deepEqual(Object.keys(doc.project.patches), ['p1']);
    });

    test('and it comes back whole', () => {
        const { project } = readShared(JSON.parse(JSON.stringify(projectDocument(song(), 'Song'))));
        assert.ok(hasMusic(project));
        assert.equal(Object.values(project.patterns)[0].notes.length, 1);
        assert.equal(project.sections[0].clips.length, 1);
        assert.deepEqual(project.patchNames, { p1: 'My bass' });
        const c = project.canvas.containers.c1;
        assert.deepEqual([c.patchIds, c.groups, c.left, c.width, c.jobId], [['p1'], [{ label: 'BEST', patchIds: ['p1'] }], 5, 300, null]);
        assert.equal(project.canvas.patches.p1.containerId, 'c1');
    });

    test('sharing changes nothing in the open project', () => {
        const p = song();
        const before = JSON.stringify(p);
        projectDocument(p, 'x');
        assert.equal(JSON.stringify(p), before);
    });

    test('a patch, under the name it was given', () => {
        const doc = JSON.parse(JSON.stringify(patchDocument(song().patches.p1, 'Fat bass')));
        assert.doesNotMatch(JSON.stringify(doc), /wav/);
        const { patch } = readShared(doc);
        assert.deepEqual([patch.name, patch.voice_data, patch.algorithm, patch.tags, patch.source], ['Fat bass', voice(), 5, ['low'], 'shared']);
        assert.equal(readShared(doc).patch.id, patch.id, 'the same patch twice is one patch');
        assert.throws(() => patchDocument({ voice_data: 'AAAA' }, 'x'), /no sound/);
    });
});

test('a voice of the codebook becomes a patch like any other; a broken one is refused', () => {
    const raw = String.fromCharCode(1).repeat(110) + String.fromCharCode(31, 8 | 6) + 'x'.repeat(16);
    const p = codebookPatch({ name: 'E.PIANO 1', tags: ['piano'], voice_data: btoa(raw) });
    assert.deepEqual([p.name, p.algorithm, p.feedback, p.tags, p.voice_data], ['E.PIANO 1', 31, 6, ['piano'], btoa(raw)]);
    assert.equal(codebookPatch({ name: 'E.PIANO 1', tags: [], voice_data: btoa(raw) }).id, p.id);
    for (const voice_data of [undefined, 5, 'AAAA', 'not base64!']) assert.throws(() => codebookPatch({ name: 'x', voice_data }), /no sound/);
});

describe('containers', () => {
    test('those with patches, by the names the user sees, and never by a recording\'s', () => {
        const got = shareableContainers(song(), p => (p.id === 'p1' ? 'My bass' : p.name));
        assert.deepEqual(got.map(c => [c.id, c.name, c.patches.map(p => p.name)]), [['c1', 'Import', ['My bass']]]);
        const doc = JSON.parse(JSON.stringify(containerDocument(got[0].patches, 'Basses')));
        assert.doesNotMatch(JSON.stringify(doc), /granny|wav/);
        const { patches } = readShared(doc);
        assert.deepEqual(patches.map(p => [p.name, p.voice_data, p.source]), [['My bass', voice(), 'shared']]);
    });

    test('an empty or odd one is refused in words', () => {
        assert.throws(() => containerDocument([], 'x'), /no sound/);
        for (const container of [null, 5, {}, { patches: 'x' }, { patches: [null, { voice_data: 'AAAA' }] }]) {
            assert.throws(() => readShared({ kind: 'openpatches.container', schemaVersion: 1, container }), /no sound/);
        }
        assert.throws(() => readShared({ kind: 'openpatches.container', schemaVersion: 9 }), /newer version/);
    });
});

describe('what is let in', () => {
    const doc = (project) => ({ kind: 'openpatches.project', schemaVersion: 3, project });

    test('junk becomes nothing, and nothing throws later', () => {
        for (const junk of [null, 7, 'x', [], [null, 5], { a: null, b: 5, c: [], '../x': {} }]) {
            const { project } = readShared(doc({
                name: junk, tracks: [{ slot: 0, voiceData: 'not base64!' }, { slot: 1, voiceData: voice(), name: junk }], sections: Array.isArray(junk) ? [] : junk, patterns: Array.isArray(junk) ? [] : {}, patches: junk, patchNames: junk,
                canvas: { containers: { c: { name: junk, patchIds: junk, groups: junk, tags: junk, left: junk }, d: 7 }, patches: junk },
            }));
            assert.deepEqual(project.patches, {});
            assert.deepEqual(Object.keys(project.canvas.containers), ['c']);
            assert.deepEqual(project.canvas.containers.c.patchIds, []);
            assert.equal(typeof project.canvas.containers.c.name, 'string');
            assert.equal(project.tracks.filter(pm.hasSound).length, 1);
        }
        const { project } = readShared(doc({ canvas: 5, patches: JSON.parse(`{"__proto__": {"voice_data": "${voice()}"}}`) }));
        assert.deepEqual(project.canvas, { containers: {}, patches: {} });
        assert.equal(Object.keys(project.patches).length, 0);
    });

    test('a damaged one is refused in words', () => {
        assert.throws(() => readShared(doc({ sections: [null] })), /damaged/);
        assert.throws(() => readShared(doc({ patterns: { a: null } })), /damaged/);
    });

    test('newer and foreign documents are refused in words', () => {
        assert.throws(() => readShared({ kind: 'openpatches.project', schemaVersion: 99, project: {} }), /newer version/);
        assert.throws(() => readShared({ kind: 'openpatches.patch', schemaVersion: 99, patch: {} }), /newer version/);
        assert.throws(() => readShared({ kind: 'page' }), /not an OpenPatches/);
        assert.throws(() => readShared(null), /not an OpenPatches/);
    });
});

describe('the client', () => {
    beforeEach(() => localStorage.clear());
    const server = (answers) => {
        const calls = [];
        const api = createShareApi({ fetch: async (url, o) => {
            calls.push({ url, ...o });
            const [status, body] = answers.shift();
            return { ok: status < 400, status, json: async () => { if (body === undefined) throw new Error('not JSON'); return body; } };
        } });
        return { api, calls };
    };

    test('remembers the token, not the code', async () => {
        const { api, calls } = server([[201, { code: 'a b c d e f', token: 'T' }], [200, { declared: false }]]);
        assert.equal(api.loggedIn(), false);
        assert.equal(await api.createAccount(), 'a b c d e f');
        assert.doesNotMatch(localStorage.getItem('openpatches_account'), /a b c/);
        assert.equal(await api.declared(), false);
        assert.equal(calls[1].headers.Authorization, 'Bearer T');
    });

    test('what is shared and what is saved are kept apart, and outlive a logout but not the account', async () => {
        const { api, calls } = server([[201, { code: 'c', token: 'T' }], [204], [200, { token: 'U' }], [204]]);
        await api.createAccount();
        api.rememberShared('p', { id: 'pub', name: 'Song' });
        api.rememberShared('p', { id: 'own', name: 'Song wip', private: true });
        await api.logout();
        assert.equal(calls[1].headers.Authorization, 'Bearer T');
        assert.equal(api.loggedIn(), false);
        assert.doesNotMatch(localStorage.getItem('openpatches_account'), /"T"/);
        await api.login('c');
        assert.deepEqual([api.sharedAs('p').id, api.sharedAs('p', true).id, api.sharedAs('q', true)], ['pub', 'own', null]);
        await api.deleteAccount();
        assert.equal(calls[3].method, 'DELETE');
        assert.equal(localStorage.getItem('openpatches_account'), null);
    });

    test('logged out here even if the server does not answer', async () => {
        localStorage.setItem('openpatches_account', JSON.stringify({ token: 'T', shared: {} }));   // as phase 2 wrote it
        const api = createShareApi({ fetch: async () => { throw new TypeError('x'); } });
        assert.equal(api.loggedIn(), true);
        await api.logout();
        assert.equal(api.loggedIn(), false);
    });

    test('a question with everything in it', async () => {
        const { api, calls } = server([[200, { items: [], more: false }]]);
        await api.list({ q: 'a&b', tags: ['x y', 'z'], kind: 'patch', mine: true, offset: 24 });
        assert.equal(calls[0].url, '/api/shared?q=a%26b&tag=x+y&tag=z&kind=patch&mine=1&offset=24');
    });

    test('errors are sentences; an ended session logs out, a wrong code does not', async () => {
        const { api } = server([[201, { code: 'c', token: 'T' }], [401, { error: 'There is no account with that code' }], [401, { error: 'Log in first' }], [404, undefined]]);
        await api.createAccount();
        await assert.rejects(api.login('x'), /no account/);
        assert.equal(api.loggedIn(), true);
        await assert.rejects(api.remove('a'), (e) => e.status === 401);
        assert.equal(api.loggedIn(), false);
        await assert.rejects(api.tags(), /has no shared projects/);
        const dead = createShareApi({ fetch: async () => { throw new TypeError('x'); } });
        await assert.rejects(dead.tags(), /does not answer/);
    });
});

describe('the preview', () => {
    function setup() {
        const workers = [];
        const stops = new Set();
        const played = [];
        globalThis.Audio = class extends EventTarget { constructor(u) { super(); this.url = u; } pause() { this.paused = true; } };
        URL.createObjectURL ??= () => 'blob:x';
        URL.revokeObjectURL ??= () => {};
        const preview = createSharedPreview({
            soundOf: (t) => (t.voiceData ? { type: 'patch', bytes: new Uint8Array(128) } : null),
            playFile: async (a) => { played.push(a); },
            trackSound: (stop) => { stops.add(stop); return () => stops.delete(stop); },
            createWorker: () => { const w = { postMessage(j) { this.job = j; }, terminate() { this.dead = true; } }; workers.push(w); return w; },
        });
        const finish = (w) => w.onmessage({ data: { type: 'done', chunks: [new Int16Array(4)], length: 4 } });
        return { preview, workers, stops, played, finish };
    }

    test('renders, plays, ends', async () => {
        const s = setup();
        const playing = s.preview.play('a', song());
        assert.deepEqual(s.preview.state(), { id: 'a', phase: 'rendering' });
        assert.ok(s.workers[0].job.notes.some(n => n.midi === 40));
        s.finish(s.workers[0]);
        await playing;
        assert.deepEqual(s.preview.state(), { id: 'a', phase: 'playing' });
        s.played[0].dispatchEvent(new Event('ended'));
        assert.equal(s.preview.state(), null);
    });

    test('the emergency stop reaches it while it renders; another one replaces it', async () => {
        const s = setup();
        const first = s.preview.play('a', song());
        [...s.stops][0]();
        await first;
        assert.ok(s.workers[0].dead);
        assert.equal(s.preview.state(), null);
        s.preview.play('b', song());
        s.preview.play('c', song());
        assert.ok(s.workers[1].dead);
        assert.equal(s.preview.state().id, 'c');
        assert.equal(s.stops.size, 1);
    });

    test('a container: every patch in turn, and each key let go, also when stopped', async () => {
        const log = [];
        let onWait = () => {};
        const stops = new Set();
        const preview = createSharedPreview({
            trackSound: (stop) => { stops.add(stop); return () => stops.delete(stop); },
            startNote: async (p) => { log.push('+' + p); return () => log.push('-' + p); },
            wait: async () => onWait(),
        });
        const seen = [];
        preview.subscribe(st => seen.push(st && st.index));
        await preview.playPatches('c', ['a', 'b']);
        assert.deepEqual(log, ['+a', '-a', '+b', '-b']);
        assert.deepEqual(seen, [0, 1, null]);
        log.length = 0;
        onWait = () => { for (const stop of [...stops]) stop(); };
        await preview.playPatches('c', ['a', 'b']);
        assert.deepEqual(log, ['+a', '-a']);
        assert.equal(preview.state(), null);
        assert.equal(stops.size, 0);
    });

    test('nothing in the piece: its first section; nothing at all: said so', async () => {
        const s = setup();
        s.preview.play('a', { ...song(), arrangement: [] });
        assert.ok(s.workers[0].job.notes.length > 0);
        await assert.rejects(s.preview.play('b', pm.createProject({})), /nothing to play/);
    });
});

test('an answer to an older question is not drawn over a newer one', async () => {
    const waiting = [];
    const api = {
        loggedIn: () => false, tags: async () => [],
        list: () => new Promise(r => waiting.push(r)),
    };
    const tab = createSharedTab({ api, preview: { subscribe() {}, state: () => null, stop() {} }, actions: {}, showError() {} });
    const names = () => tab.querySelectorAll('.project-card-name').map(n => n.textContent);
    tab.refresh();
    tab.refresh();
    waiting[1]({ items: [{ id: 'n', kind: 'patch', name: 'new', tags: [] }], more: false });
    await settle();
    waiting[0]({ items: [{ id: 'o', kind: 'patch', name: 'old', tags: [] }], more: false });
    await settle();
    assert.deepEqual(names(), ['new']);
});

describe('the Shared tab', () => {
    const items = [
        { id: 'a', kind: 'patch', name: 'Bells', tags: [], mine: true, removed: 'a claim by X' },
        { id: 'b', kind: 'patch', name: 'Gong', tags: [] },
    ];
    const make = (api, actions = {}, asked = []) => createSharedTab({
        api: { loggedIn: () => true, tags: async () => [], list: async () => ({ items, more: false }), ...api },
        preview: { subscribe() {}, state: () => null, stop() {} }, actions, showError() {}, confirm: (m) => { asked.push(m); return false; },
    });

    test('says why something of one\'s own was taken down, and lets others be reported', async () => {
        const reported = [], asked = [];
        const tab = make({}, { report: (i) => reported.push(i.id) }, asked);
        await tab.refresh();
        const [mine, other] = tab.querySelectorAll('.shared-card');
        assert.match(mine.querySelector('.shared-card-mine').children[0].textContent, /Taken down.*a claim by X/);
        assert.equal(mine.querySelector('.shared-report'), null);
        mine.querySelector('.shared-remove').click();
        assert.match(asked[0], /^Delete “Bells”/);
        other.querySelector('.shared-report').click();
        assert.deepEqual(reported, ['b']);
    });

    test('shows waiting messages to the one who runs the server', async () => {
        for (const [reports, want] of [[undefined, 'Profile…'], [0, 'Profile…'], [1, 'Profile… (1 message)'], [3, 'Profile… (3 messages)']]) {
            const tab = make({ account: async () => ({ declared: true, reports }) });
            await tab.refresh();
            assert.equal(tab.querySelector('.shared-account').textContent, want);
        }
        const broken = make({ account: async () => { throw new Error('x'); } });
        await broken.refresh();
        assert.equal(broken.querySelector('.shared-account').textContent, 'Profile…');
    });
});
