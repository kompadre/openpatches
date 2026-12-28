// The project shelf (Projects as modules, P1): the other projects as cards
// above the Patches canvas, read-only, with Open.

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

installBrowserEnv();
const { createProjectShelf, projectSummary } = await import('../html/components/project-shelf.js');

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('projectSummary', () => {
    test('voiced tracks in slot order, with the patch’s display name', () => {
        const s = projectSummary({
            id: 'a', name: 'Drums', bpm: 128,
            sections: [{ name: 'Intro' }, { name: 'Verse' }],
            tracks: [
                { slot: 3, name: 'Hat', voiceData: 'x', patchId: 'p3', volume: 80 },
                { slot: 0, name: 'Kick', voiceData: 'x', patchId: 'p0', mute: true },
                { slot: 1, name: 'Bare' },                       // no voice: not shown
                { slot: 2, name: 'Snare', voiceData: 'x' },      // no patch record
            ],
            patches: { p0: { name: 'BD 909' }, p3: { name: 'HH closed' } },
            patchNames: { p3: 'Hat (mine)' },
        });
        assert.equal(s.name, 'Drums');
        assert.equal(s.bpm, 128);
        assert.deepEqual(s.sections, ['Intro', 'Verse']);
        assert.deepEqual(s.tracks.map(t => [t.slot, t.patch, t.mute]), [
            [0, 'BD 909', true],
            [2, 'Snare', false],
            [3, 'Hat (mine)', false],
        ]);
        assert.equal(s.tracks[2].volume, 80);
    });

    test('total over junk', () => {
        const s = projectSummary(null);
        assert.equal(s.name, 'Untitled project');
        assert.deepEqual(s.tracks, []);
        assert.deepEqual(s.sections, []);
    });
});

/** A session stub: an index, stored bodies, and a record of what was asked. */
function fakeSession({ index, bodies, current }) {
    const subs = new Set();
    const calls = { read: [], open: [] };
    const session = {
        calls,
        currentId: current,
        list: () => index.slice(),
        getId: () => session.currentId,
        read: async (id) => { calls.read.push(id); return bodies[id] ? structuredClone(bodies[id]) : null; },
        open: async (id) => {
            calls.open.push(id);
            if (!bodies[id]) return null;
            session.currentId = id;
            for (const fn of subs) fn({ kind: 'project', projectId: id });
            return bodies[id];
        },
        subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
        emit: (e) => { for (const fn of subs) fn(e); },
    };
    return session;
}

const cards = (shelf) => shelf.querySelectorAll('.project-card');
const cardFor = (shelf, id) => cards(shelf).find(c => c.dataset.projectId === id);

describe('the shelf', () => {
    let session;
    beforeEach(() => {
        localStorage.clear();
        session = fakeSession({
            current: 'mine',
            index: [
                { id: 'mine', name: 'Mine', modified: 3 },
                { id: 'beat', name: 'Beat', modified: 2 },
                { id: 'tune', name: 'Tune', modified: 1 },
            ],
            bodies: {
                mine: { id: 'mine', name: 'Mine', tracks: [], sections: [{ name: 'S' }] },
                beat: {
                    id: 'beat', name: 'Beat', bpm: 100, sections: [{ name: 'A' }],
                    tracks: [{ slot: 0, name: 'Kick', voiceData: 'x' }],
                },
                tune: { id: 'tune', name: 'Tune', sections: [{ name: 'A' }, { name: 'B' }], tracks: [] },
            },
        });
    });

    test('a card per other project — not the open one — filled from a read, never an open', async () => {
        const shelf = createProjectShelf({ session });
        assert.deepEqual(cards(shelf).map(c => c.dataset.projectId), ['beat', 'tune']);
        await tick();
        assert.deepEqual(session.calls.read.sort(), ['beat', 'tune']);
        assert.deepEqual(session.calls.open, [], 'drawing a card opens nothing');

        const beat = cardFor(shelf, 'beat');
        assert.equal(beat.querySelector('.project-card-meta').textContent, '1 section · 100 BPM');
        assert.equal(beat.querySelectorAll('.project-card-track').length, 1);
        assert.equal(beat.querySelector('.project-card-patch').textContent, 'Kick');
        const tune = cardFor(shelf, 'tune');
        assert.equal(tune.querySelector('.project-card-meta').textContent, '2 sections');
        assert.ok(tune.querySelector('.project-card-empty'), 'a project with no voices says so');
    });

    test('an unchanged project is not read again', async () => {
        const shelf = createProjectShelf({ session });
        await tick();
        session.calls.read.length = 0;
        shelf.refresh();
        await tick();
        assert.deepEqual(session.calls.read, []);
        assert.ok(cardFor(shelf, 'beat').querySelector('.project-card-track'), 'drawn from the cache');
    });

    test('Open switches project; the shelf then shows the one that was open', async () => {
        let opened = null;
        const shelf = createProjectShelf({ session, onOpened: (p) => { opened = p; } });
        await tick();
        cardFor(shelf, 'beat').querySelector('.project-card-open').click();
        await tick();
        assert.deepEqual(session.calls.open, ['beat']);
        assert.equal(opened && opened.id, 'beat');
        assert.deepEqual(cards(shelf).map(c => c.dataset.projectId), ['mine', 'tune']);
    });

    test('a body that is gone marks its card and disables Open', async () => {
        session.list = () => [{ id: 'mine', name: 'Mine', modified: 1 }, { id: 'ghost', name: 'Ghost', modified: 1 }];
        const shelf = createProjectShelf({ session });
        await tick();
        const ghost = cardFor(shelf, 'ghost');
        assert.ok(ghost.classList.contains('missing'));
        assert.equal(ghost.querySelector('.project-card-open').disabled, true);
    });

    test('folded, it reads no bodies; the fold persists', async () => {
        const shelf = createProjectShelf({ session });
        await tick();
        shelf.querySelector('.project-shelf-fold').click();
        assert.ok(shelf.classList.contains('folded'));
        session.calls.read.length = 0;
        const again = createProjectShelf({ session });
        await tick();
        assert.ok(again.classList.contains('folded'), 'remembered');
        assert.deepEqual(session.calls.read, []);
        assert.equal(again.querySelector('.project-shelf-count').textContent, '2', 'the count still shows');
    });

    test('only project events redraw it', async () => {
        const shelf = createProjectShelf({ session });
        await tick();
        const before = cards(shelf)[0];
        session.emit({ kind: 'pattern' });
        assert.equal(cards(shelf)[0], before);
        session.emit({ kind: 'project' });
        assert.notEqual(cards(shelf)[0], before);
    });

    test('no other projects: a line saying so', () => {
        session.list = () => [{ id: 'mine', name: 'Mine', modified: 1 }];
        const shelf = createProjectShelf({ session });
        assert.equal(cards(shelf).length, 0);
        assert.ok(shelf.querySelector('.project-shelf-none'));
        assert.ok(shelf.classList.contains('empty'));
    });
});

describe('auditioning from a card', () => {
    function fakeAudition() {
        const subs = new Set();
        let st = null;
        const a = {
            started: [],
            start(body) { a.started.push(body.id); st = { id: body.id, name: body.name, solo: false, dropped: 0, channels: [{ slot: 0, channel: 8 }] }; emit(); return true; },
            stop() { st = null; emit(); },
            setSolo(on) { st.solo = on; emit(); },
            state: () => st,
            isAuditioning: (id) => !!st && (id == null || st.id === id),
            subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
            _setDropped(n) { st.dropped = n; emit(); },
        };
        function emit() { for (const fn of subs) fn(st); }
        return a;
    }
    let session;
    beforeEach(() => {
        localStorage.clear();
        session = fakeSession({
            current: 'mine',
            index: [{ id: 'mine', name: 'Mine', modified: 2 }, { id: 'beat', name: 'Beat', modified: 1 }, { id: 'tune', name: 'Tune', modified: 1 }],
            bodies: {
                mine: { id: 'mine', name: 'Mine', tracks: [], sections: [] },
                beat: { id: 'beat', name: 'Beat', sections: [{ name: 'A' }], tracks: [{ slot: 0, voiceData: 'x' }] },
                tune: { id: 'tune', name: 'Tune', sections: [{ name: 'A' }], tracks: [{ slot: 0, voiceData: 'x' }] },
            },
        });
    });

    test('Play auditions a copy: audio first, a fresh read, never an open', async () => {
        const audition = fakeAudition();
        let audioUp = 0;
        const shelf = createProjectShelf({ session, audition, ensureAudio: async () => { audioUp++; } });
        await tick();
        session.calls.read.length = 0;
        cardFor(shelf, 'beat').querySelector('.project-card-play').click();
        await tick(); await tick();
        assert.equal(audioUp, 1);
        assert.deepEqual(session.calls.read, ['beat'], 're-read at the press, not the cached summary');
        assert.deepEqual(audition.started, ['beat']);
        assert.deepEqual(session.calls.open, []);

        const card = cardFor(shelf, 'beat');
        assert.ok(card.classList.contains('auditioning'));
        assert.equal(card.querySelector('.project-card-play').textContent, '■ Stop');
        assert.equal(card.querySelector('.project-card-alone').hidden, false);
        assert.equal(cardFor(shelf, 'tune').querySelector('.project-card-alone').hidden, true, 'only on the playing card');
    });

    test('Alone toggles solo; Stop ends it', async () => {
        const audition = fakeAudition();
        const shelf = createProjectShelf({ session, audition });
        await tick();
        const card = cardFor(shelf, 'beat');
        card.querySelector('.project-card-play').click();
        await tick(); await tick();
        card.querySelector('.project-card-alone').click();
        assert.equal(audition.state().solo, true);
        assert.ok(card.querySelector('.project-card-alone').classList.contains('active'));
        card.querySelector('.project-card-play').click();
        assert.equal(audition.state(), null);
        assert.ok(!card.classList.contains('auditioning'));
        assert.equal(card.querySelector('.project-card-play').textContent, '▶ Play');
    });

    test('voices past the seventh are reported on the card', async () => {
        const audition = fakeAudition();
        const shelf = createProjectShelf({ session, audition });
        await tick();
        cardFor(shelf, 'beat').querySelector('.project-card-play').click();
        await tick(); await tick();
        audition._setDropped(1);
        assert.equal(cardFor(shelf, 'beat').querySelector('.project-card-note').textContent, '1 of 2 voices heard');
    });

    test('switching project ends the audition; a rename does not', async () => {
        const audition = fakeAudition();
        const shelf = createProjectShelf({ session, audition });
        await tick();
        cardFor(shelf, 'beat').querySelector('.project-card-play').click();
        await tick(); await tick();
        session.emit({ kind: 'project' });            // same project: a rename
        assert.ok(audition.state());
        await session.open('tune');
        assert.equal(audition.state(), null);
        assert.ok(shelf);
    });
});

describe('Import parts…', () => {
    const make = (bodies) => fakeSession({
        current: 'mine', bodies,
        index: [{ id: 'mine', name: 'Mine', modified: 2 }, { id: 'beat', name: 'Beat', modified: 1 }],
    });
    const beat = { id: 'beat', name: 'Beat', sections: [], tracks: [] };

    test('hands the stored project over, read at the press, never opened', async () => {
        const session = make({ beat });
        const got = [];
        const shelf = createProjectShelf({ session, importParts: (body) => got.push(body.name) });
        await tick();
        session.calls.read.length = 0;
        cardFor(shelf, 'beat').querySelector('.project-card-parts').click();
        await tick(); await tick();
        assert.deepEqual(got, ['Beat']);
        assert.deepEqual(session.calls.read, ['beat']);
        assert.deepEqual(session.calls.open, []);
        assert.equal(cardFor(shelf, 'beat').querySelector('.project-card-parts').disabled, false);
    });

    test('off when its data is missing', async () => {
        const got = [];
        const shelf = createProjectShelf({ session: make({}), importParts: (body) => got.push(body) });
        await tick(); await tick();
        assert.equal(cardFor(shelf, 'beat').querySelector('.project-card-parts').disabled, true);
        assert.deepEqual(got, []);
    });
});
