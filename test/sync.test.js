// Sync: two browsers, one account, one server, and everything that can cross.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

installBrowserEnv();
const { createSync } = await import('../html/components/sync.js');
const { createProjectSession } = await import('../html/components/project-session.js');
const { createProjectStore, createMemoryBackend } = await import('../html/components/project-store.js');
const { profileStore } = await import('../html/components/profile-store.js');
const { fingerprint, projectDocument, readShared } = await import('../html/components/share-model.js');
const pm = await import('../html/components/project-model.js');

const voice = (n = 1) => btoa(String.fromCharCode(n).repeat(128));

/** What the server does (pkg/share/sync.go). */
function server() {
    const items = new Map();
    let n = 0;
    const s = { items, puts: 0, down: false, before: null };
    const refuse = (status, message) => Object.assign(new Error(message), { status });
    s.client = () => {
        const c = { in: true, loggedIn: () => c.in };
        const call = async () => {
            if (s.before) { const f = s.before; s.before = null; await f(); }
            if (s.down) throw refuse(0, 'The server does not answer.');
        };
        c.listSynced = async () => { await call(); return [...items.values()].map(({ doc, ...i }) => i); };
        c.getSynced = async (id) => { await call(); if (!items.has(id)) throw refuse(404, 'no'); return structuredClone(items.get(id)); };
        c.putSynced = async (id, { name, base, modified, doc }) => {
            const sent = JSON.parse(JSON.stringify(doc));
            await call();
            const old = items.get(id);
            if (!old && base) throw refuse(404, 'no');
            if (old && old.version !== base) throw refuse(409, 'changed');
            s.puts++;
            delete sent.project.jobs;
            items.set(id, { id, name, modified, version: 'v' + ++n, doc: sent });
            return { id, name, modified, version: 'v' + n };
        };
        c.removeSynced = async (id) => { await call(); items.delete(id); };
        return c;
    };
    return s;
}

/** localStorage is one for the process: each browser puts its own in place before it does anything. */
function browser(srv, { ls = {}, backend = createMemoryBackend() } = {}) {
    const b = { answer: null, asked: [], log: [], busy: false, live: false, replaced: 0, ls, backend };
    const enter = () => {
        localStorage.clear();
        for (const [k, v] of Object.entries(b.ls)) localStorage.setItem(k, v);
    };
    const leave = () => {
        b.ls = {};
        for (const k of ['openpatches_sync', 'openpatches_profile']) { const v = localStorage.getItem(k); if (v != null) b.ls[k] = v; }
    };
    b.do = async (fn) => {
        enter();
        try { return await fn(b); } finally {
            for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
            leave();
        }
    };
    b.start = () => b.do(async () => {
        const store = createProjectStore({ backend, intervalMs: 0, bindLifecycle: false });
        b.session = createProjectSession(store);
        b.api = srv.client();
        b.sync = createSync({
            session: b.session, api: b.api, hasProject: (id) => profileStore.has(id),
            busy: () => b.busy, canReplace: () => !b.live, appendLog: (m) => b.log.push(m), onReplaced: () => b.replaced++,
            ask: async (q) => { b.asked.push(q); return b.answer; },
            setTimer: (fn, ms) => { b.timer = { fn, ms }; return b.timer; }, clearTimer: () => { b.timer = null; },
        });
        await b.session.init();
    });
    b.edit = (bpm) => b.do(async () => { b.session.update(p => { p.bpm = bpm; }, 'test'); await b.session.flush(); });
    b.check = () => b.do(() => b.sync.check());
    b.bpm = () => b.session.get().bpm;
    return b;
}

let srv, a, b;
/** Browser a syncs a project; b has opened it from the list. */
beforeEach(async () => {
    srv = server();
    a = browser(srv);
    b = browser(srv);
    await a.start();
    await b.start();
    await a.do(async () => {
        a.session.update((p) => {
            p.name = 'Song';
            p.tracks.push(pm.createTrack({ name: 'Bass', slot: 0, voiceData: voice(), patchId: 'p1' }));
            p.patches = { p1: { id: 'p1', name: 'Bass', voice_data: voice() } };
            p.canvas = { containers: { c1: { id: 'c1', name: 'granny', jobId: 'job_1', patchIds: ['p1'], left: 1, top: 1, width: 200 } }, patches: {} };
            p.jobs = { job_1: { id: 'job_1', fileName: 'granny.wav' } };
        }, 'test');
        await a.sync.turnOn();
    });
    await b.do(async () => b.sync.open((await b.sync.list())[0]));
});

describe('one place at a time', () => {
    test('switched on it goes up; opened elsewhere it is the same project, without the recording\'s name', async () => {
        assert.equal(srv.items.size, 1);
        assert.doesNotMatch(JSON.stringify([...srv.items.values()]), /granny/);
        assert.equal(b.session.getId(), a.session.getId());
        assert.equal(b.session.get().canvas.containers.c1.name, 'Import 1');
        assert.deepEqual([a, b].map(x => x.sync.status().state), ['idle', 'idle']);
        await a.check();
        await b.check();
        assert.equal(srv.puts, 1, 'nothing changed, nothing sent');
    });

    test('a change here goes there and back, and the recording stays with the container it made', async () => {
        await a.edit(100);
        await a.check();
        await b.check();
        assert.equal(b.bpm(), 100);
        await b.do(() => { b.session.update(p => { p.bpm = 90; p.canvas.containers.c1.left = 50; }, 'test'); return b.sync.check(); });
        await a.check();
        const c = a.session.get().canvas.containers.c1;
        assert.deepEqual([a.bpm(), c.name, c.jobId, c.left], [90, 'granny', 'job_1', 50]);
        assert.ok(a.session.get().jobs.job_1);
        assert.deepEqual([...a.asked, ...b.asked], []);
        // It is stored, too.
        assert.equal(a.backend._peek ? 90 : (await a.backend.load(a.session.getId())).bpm, 90);
    });

    test('the date is the one of the change, wherever it is read', async () => {
        await a.edit(100);
        await a.check();
        await b.check();
        assert.equal(b.session.get().modified, a.session.get().modified);
    });

    test('after a save it goes up by itself, but not more than once a minute', async () => {
        await a.edit(100);
        assert.ok(a.timer.ms > 50_000, 'just uploaded: waits');
        await a.do(() => a.timer.fn());
        assert.equal(srv.puts, 2);
    });

    test('back at the window it looks twice: what the other one sent may still be under way', async () => {
        await b.do(() => b.sync.back());
        assert.equal(b.timer.ms, 2000);
        await a.edit(100);
        await a.check();
        await b.do(() => b.timer.fn());
        assert.equal(b.bpm(), 100);
    });

    test('on the way out at once', async () => {
        await a.do(async () => { a.session.update(p => { p.bpm = 77; }, 'test'); a.sync.leaving(); });
        await b.check();
        assert.equal(b.bpm(), 77);
        await a.do(async () => a.sync.leaving());
        assert.equal(srv.puts, 2, 'nothing new, nothing sent');
    });
});

describe('changed in both places', () => {
    beforeEach(async () => {
        await a.edit(100);
        await a.check();
        await b.edit(80);
    });

    test('the user is asked with both dates; putting it off changes nothing and does not ask again', async () => {
        await b.check();
        assert.deepEqual(b.asked, [{ name: 'Song', here: b.session.get().modified, online: a.session.get().modified }]);
        assert.equal(b.sync.status().state, 'conflict');
        await b.check();
        await b.edit(81);
        assert.equal(b.asked.length, 1);
        assert.equal(b.bpm(), 81);
        assert.equal(srv.puts, 2);
    });

    test('this one', async () => {
        b.answer = 'here';
        await b.check();
        assert.equal(b.sync.status().state, 'idle');
        await a.check();
        assert.deepEqual([a.bpm(), b.bpm()], [80, 80]);
    });

    test('the online one', async () => {
        b.answer = 'online';
        await b.check();
        await a.check();
        assert.deepEqual([a.bpm(), b.bpm(), srv.puts], [100, 100, 2]);
    });

    test('both: what is here goes on as a project of its own, the old one is what it is online', async () => {
        b.answer = 'both';
        const id = b.session.getId();
        await b.check();
        await b.do(async () => {
            assert.deepEqual(profileStore.list().map(p => p.name).sort(), ['Song', 'Song (other version)', 'Untitled project']);
            assert.notEqual(b.session.getId(), id);
            assert.deepEqual([b.session.get().name, b.bpm(), b.sync.status().on, b.sync.status().state], ['Song (other version)', 80, true, 'idle']);
            assert.equal((await b.session.read(id)).bpm, 100);
        });
        assert.deepEqual(Object.fromEntries([...srv.items.values()].map(i => [i.name, i.doc.project.bpm])), { Song: 100, 'Song (other version)': 80 });
        // In the other window nothing changes, and nobody is asked again.
        await a.do(() => a.sync.back());
        assert.deepEqual([a.bpm(), a.session.get().name], [100, 'Song']);
        await b.do(() => b.session.open(id, 'test'));
        await b.check();
        assert.deepEqual([b.bpm(), a.asked.length, b.asked.length, srv.puts], [100, 0, 1, 3]);
        // Both go on by themselves.
        await a.edit(120);
        await a.check();
        await b.check();
        assert.equal(b.bpm(), 120);
    });

    test('both, but the copy cannot be stored: the old project is still ours', async () => {
        b.answer = 'both';
        const id = b.session.getId();
        const save = b.backend.save;
        b.backend.save = async () => { throw new Error('full'); };
        await b.check();
        b.backend.save = save;
        assert.equal(b.bpm(), 80);
        assert.equal((await b.backend.load(id)).bpm, 80);
        assert.equal(srv.puts, 2);
    });

    test('to the same: nobody is asked', async () => {
        await b.edit(100);
        await b.check();
        assert.deepEqual([b.asked.length, b.sync.status().state, srv.puts], [0, 'idle', 2]);
    });

    test('undecided, it is still a conflict after a reload, whatever another tab has noted', async () => {
        const seen = a.ls.openpatches_sync;         // the later version, as a second tab would have written it
        b.ls.openpatches_sync = seen;
        await b.check();
        b.sync.close();
        const again = browser(srv, { ls: b.ls, backend: b.backend });
        await again.start();
        assert.equal(again.asked.length, 1);
        assert.equal(srv.puts, 2, 'nothing was overwritten');
    });

    test('someone is faster than the upload: refused, then asked', async () => {
        b.answer = 'here';
        srv.before = null;
        const put = b.api.putSynced;
        b.api.putSynced = async (...args) => {
            b.api.putSynced = put;
            await a.api.putSynced(a.session.getId(), { name: 'Song', base: 'v2', modified: 5, doc: projectDocument({ ...a.session.get(), bpm: 101 }, 'Song') });
            return put(...args);
        };
        await b.check();
        assert.equal(b.asked.length, 2);
        assert.equal(b.asked[1].online, 5);
        assert.equal([...srv.items.values()][0].doc.project.bpm, 80);
    });
});

describe('not now', () => {
    test('while something plays, nothing happens; it is tried again', async () => {
        await a.edit(100);
        await a.check();
        b.busy = true;
        await b.check();
        assert.equal(b.bpm(), 120);
        assert.equal(b.timer.ms, 5000);
        b.busy = false;
        await b.do(() => { b.timer.fn(); return b.sync.check(); });
        assert.equal(b.bpm(), 100);
    });

    test('a live session keeps its project, but goes up', async () => {
        await a.edit(100);
        await a.check();
        b.live = true;
        await b.check();
        assert.equal(b.bpm(), 120);
        a.live = true;
        await a.edit(101);
        await a.check();
        assert.equal(srv.puts, 3);
    });

    test('a change made while the answer is on its way is not lost', async () => {
        await a.edit(100);
        await a.check();
        const get = b.api.getSynced;
        b.api.getSynced = async (id) => { const got = await get(id); b.session.update(p => { p.bpm = 60; }, 'test'); return got; };
        await b.check();
        assert.equal(b.bpm(), 60);
        assert.equal(b.asked.length, 1);
    });

    test('no server: said, and tried again; logged out: said', async () => {
        srv.down = true;
        await a.edit(100);
        await a.check();
        assert.deepEqual([a.sync.status().state, a.timer.ms], ['offline', 60_000]);
        srv.down = false;
        a.api.in = false;
        await a.check();
        assert.equal(a.sync.status().state, 'loggedout');
        a.api.in = true;
        await a.check();
        assert.equal(a.sync.status().state, 'idle');
        assert.equal(srv.puts, 2);
    });

    test('too big: said, and not tried over and over', async () => {
        a.timer = null;
        a.api.putSynced = async () => { throw Object.assign(new Error('It is too big'), { status: 413 }); };
        await a.do(() => { a.session.update(p => { p.bpm = 99; }, 'test'); return a.sync.check(); });
        assert.deepEqual([a.sync.status().state, a.sync.status().message], ['error', 'It is too big']);
    });
});

describe('switched off, removed, deleted', () => {
    test('off: the online copy stays; on again with changes on both sides: asked', async () => {
        await b.do(() => b.sync.turnOff());
        await b.edit(80);
        await b.check();
        assert.equal(srv.items.size, 1);
        assert.equal(srv.puts, 1);
        await a.edit(100);
        await a.check();
        await b.do(() => b.sync.turnOn());
        assert.equal(b.asked.length, 1);
    });

    test('removed online elsewhere: off here, the project stays, and nothing goes back up', async () => {
        await a.do(() => a.sync.remove(a.session.getId()));
        await b.edit(80);
        await b.check();
        assert.equal(b.sync.status().on, false);
        assert.equal(b.bpm(), 80);
        assert.equal(srv.items.size, 0);
        assert.match(b.log.at(-1), /off: its online copy has been removed/);
    });

    test('another project open: that one is not touched', async () => {
        await a.edit(100);
        await a.check();
        await b.do(async () => { b.session.createNew('Other', 'test'); await b.sync.check(); });
        assert.equal(b.session.get().name, 'Other');
        assert.equal(srv.items.size, 1);
        const id = a.session.getId();
        await b.do(async () => { await b.session.open(id, 'menu'); await b.sync.check(); });
        assert.equal(b.bpm(), 100, 'and is brought up to date when it is opened');
    });

    test('what was changed just before opening another project goes up as well', async () => {
        const id = b.session.getId();
        await b.do(async () => {
            b.session.update(p => { p.bpm = 70; }, 'test');
            b.session.createNew('Other', 'test');
        });
        assert.equal(srv.items.get(id).doc.project.bpm, 70);
        await b.do(async () => { await b.session.open(id, 'menu'); await b.sync.check(); });
        assert.deepEqual([srv.puts, b.asked.length, b.sync.status().state], [2, 0, 'idle']);
    });

    test('a project deleted here is forgotten here only', async () => {
        await b.do(async () => { await b.session.remove(b.session.getId(), 'menu'); b.sync.projectsChanged(); });
        assert.equal(b.ls.openpatches_sync, undefined);
        assert.equal(srv.items.size, 1);
    });

    test('someone else\'s project, watched live, is never sent', async () => {
        await b.do(async () => {
            b.session.joinAsGuest({ id: a.session.getId(), name: 'Theirs', bpm: 66 }, {}, 'collab');
            await b.sync.check();
            assert.equal(b.sync.status().on, false);
            await b.session.leaveGuest('collab');
            await b.sync.check();
        });
        assert.equal(srv.puts, 1);
        assert.equal(b.sync.status().on, true);
    });
});

test('fingerprints: the same after the trip and in any order, another for any change', () => {
    const p = a.session.get();
    const there = readShared(JSON.parse(JSON.stringify(projectDocument(p, p.name)))).project;
    assert.equal(fingerprint(there), fingerprint(p));
    assert.equal(fingerprint({ ...p, modified: 1, created: 2, id: 'x' }), fingerprint(p));
    assert.equal(fingerprint({ ...p, patches: { p1: { ...p.patches.p1, created: 7 } } }), fingerprint(p));
    for (const change of [{ bpm: 99 }, { name: 'x' }, { patches: {} }]) assert.notEqual(fingerprint({ ...p, ...change }), fingerprint(p));
});
