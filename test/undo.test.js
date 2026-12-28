// Undo watches the session: whatever an editor announces comes back exactly,
// in the units a user would expect.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

let createUndo, makeProjectSession, pm, ops;
let session, undo, clock;

before(async () => {
    installBrowserEnv();
    ({ createUndo } = await import('../html/components/undo.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
    pm = await import('../html/components/project-model.js');
    ops = await import('../html/components/collab-ops.js');
});

const voice = (n) => btoa(String.fromCharCode(n).repeat(128));
/** The state equals `want` (from state()); on failure, says which atoms differ. */
const same = (want, label) => {
    const diff = ops.diffAtoms(new Map(JSON.parse(want)), session.get());
    assert.deepEqual(diff, [], label);
};
const tick = () => Promise.resolve();
const state = () => JSON.stringify([...ops.readAtoms(session.get())].sort());
const track = (id) => session.get().tracks.find(t => t.id === id);

let pat, lead;
beforeEach(() => {
    localStorage.clear();
    session = makeProjectSession();
    pat = session.createPattern({ name: 'Bassline', measures: 2 }, 'test').id;
    session.update((p, s) => {
        lead = pm.createTrack({ slot: 0, name: 'LEAD', voiceData: voice(1) });
        p.tracks.push(lead);
        lead = lead.id;
        pm.addClip(p, s, { trackId: lead, patternId: pat, startCol: 0 });
    }, 'test', 'tracks');
    clock = 0;
    undo = createUndo({ session, now: () => clock });
});

const note = (midi, start) => {
    session.getPattern(pat).notes.push({ midi, start, dur: 2, lane: 0 });
    session.touchPattern(pat, 'roll');
};
const volume = (v) => session.update((p) => { p.tracks[0].volume = v; }, 'voicebank', 'tracks');

describe('undo and redo', () => {
    test('a note goes and comes back; the editors keep their array', async () => {
        const notes = session.getPattern(pat).notes;
        note(60, 0); await tick();
        note(62, 4); await tick();
        assert.match(undo.next(), /notes in Bassline/);
        assert.equal(undo.undo().applied, true);
        assert.deepEqual(notes.map(n => n.midi), [60]);
        undo.redo();
        assert.deepEqual(notes.map(n => n.midi), [60, 62]);
        assert.equal(session.getPattern(pat).notes, notes);
        assert.equal(undo.redo(), null);
    });

    test('transposing the project is one step, over all its patterns', async () => {
        const other = session.createPattern({ name: 'Other', notes: [{ midi: 48, start: 0, dur: 1 }] }, 'test').id;
        note(60, 0); note(72, 0); await tick();
        const before = state();
        pm.transposeProject(session.get(), 12);
        session.update(() => {}, 'transpose'); await tick();
        assert.equal(undo.next(), 'notes in 2 patterns');
        undo.undo();
        assert.equal(state(), before);
        undo.redo();
        assert.deepEqual([pat, other].map(id => session.getPattern(id).notes.map(n => n.midi).sort()), [[72, 84], [60]]);
    });

    test('a removed track returns with its sound, effects and clips', async () => {
        session.update((p) => { p.tracks[0].fx.delay = true; }, 'voicebank-fx', 'tracks'); await tick();
        const before = state();
        session.update((p) => {
            p.tracks = [];
            for (const s of p.sections) s.clips = [];
        }, 'voicebank', 'tracks'); await tick();
        assert.equal(undo.next(), 'track LEAD removed');
        undo.undo();
        assert.equal(state(), before);
        assert.equal(track(lead).fx.delay, true);
    });

    test('several announcements by one action are one step', async () => {
        const before = state();
        const made = session.createPattern({ name: 'New' }, 'section-editor');
        session.update((p, s) => { pm.addClip(p, s, { trackId: lead, patternId: made.id, startCol: 64 }); }, 'section-editor');
        await tick();
        undo.undo();
        assert.equal(state(), before);
        assert.equal(undo.next(), null);
    });

    test('a slider moved in one go is one step, moved again later is another', async () => {
        const start = track(lead).volume;
        for (const v of [50, 40, 30]) { volume(v); await tick(); clock += 200; }
        clock += 5000;
        volume(90); await tick();
        undo.undo();
        assert.equal(track(lead).volume, 30);
        undo.undo();
        assert.equal(track(lead).volume, start);
    });

    test('a new edit drops what could be redone', async () => {
        note(60, 0); await tick();
        undo.undo();
        volume(20); await tick();
        assert.equal(undo.nextRedo(), null);
    });

    test('similar changes go one by one, until something else packs them into one', async () => {
        for (const m of [60, 62, 64, 65]) { note(m, m - 60); await tick(); clock += 3000; }
        const clip = (col) => session.update((p, s) => { s.clips[0].startCol = col; }, 'section-editor');
        const mine = () => session.getPattern(pat).notes.length;
        undo.undo();
        assert.equal(mine(), 3);
        undo.redo();
        clip(16); await tick();
        undo.undo();
        assert.equal(mine(), 4, 'the clip first, by itself');
        assert.equal(undo.next(), 'notes in Bassline (4 changes)');
        undo.undo();
        assert.equal(mine(), 0, 'then all four notes');
        assert.equal(undo.next(), null);
        undo.redo();
        assert.equal(mine(), 4);
        // More notes on top of the packet go one by one again.
        note(70, 12); await tick(); note(71, 13); await tick();
        undo.undo();
        assert.equal(mine(), 5);
    });

    test('undone in the same moment it was done, it can be redone', () => {
        note(60, 0);
        undo.undo();
        assert.equal(session.getPattern(pat).notes.length, 0);
        assert.ok(undo.redo());
        assert.equal(session.getPattern(pat).notes.length, 1);
    });

    test('changes that cancel out leave no empty packet', async () => {
        note(60, 0); await tick();
        session.getPattern(pat).notes.length = 0; session.touchPattern(pat, 'roll'); await tick();
        volume(20); await tick();
        undo.undo();
        assert.equal(undo.next(), null);
    });

    test('typing announced in one go is undone keystroke by keystroke', async () => {
        const type = async (midi, start) => {
            session.beginEdit({ patternId: pat }, 'tracker');
            session.getPattern(pat).notes.push({ midi, start, dur: 1, lane: 0 });
            session.markEdit({ patternId: pat }, 'tracker');
            await tick();
        };
        await type(60, 0); await type(62, 1); await type(62, 1);     // the last one doubled
        session.getPattern(pat).notes.pop();                          // merged by the commit
        session.touchPattern(pat, 'tracker'); await tick();
        const mine = () => session.getPattern(pat).notes.map(n => n.midi);
        undo.undo(); assert.deepEqual(mine(), [60]);
        undo.undo(); assert.deepEqual(mine(), []);
        undo.redo(); undo.redo(); assert.deepEqual(mine(), [60, 62]);
    });

    test('mute, solo and canvas changes are no steps, and do not drop the redo', async () => {
        note(60, 0); await tick();
        undo.undo();
        session.update((p) => { p.tracks[0].mute = true; }, 'voicebank', 'tracks'); await tick();
        session.update((p) => { p.canvas = { patches: { x: { id: 'x' } } }; }, 'patches', 'patches'); await tick();
        assert.equal(undo.next(), null);
        undo.redo();
        assert.equal(session.getPattern(pat).notes.length, 1);
        assert.equal(track(lead).mute, true);
    });

    test('a take is one step, and cannot be undone while it runs', async () => {
        session.beginEdit({ recording: true }, 'record');
        note(60, 0); await tick();
        note(62, 4); await tick();
        assert.equal(undo.undo(), null);
        session.endEdit('record');
        undo.undo();
        assert.equal(session.getPattern(pat).notes.length, 0);
    });

    test('what an editor is still holding is announced first', async () => {
        const typed = () => {
            session.getPattern(pat).notes.push({ midi: 60, start: 0, dur: 1, lane: 0 });
            session.beginEdit({ patternId: pat }, 'tracker');
        };
        undo.destroy();
        let held = false;
        undo = createUndo({ session, settle: () => { if (held) { held = false; session.touchPattern(pat, 'tracker'); } } });
        typed(); held = true;
        volume(20); await tick();
        assert.match(undo.next(), /volume/, 'the note is not in this step');
        undo.undo();
        assert.equal(session.getPattern(pat).notes.length, 0);
        assert.equal(track(lead).volume, 20);
    });

    test('another project starts afresh', async () => {
        note(60, 0); await tick();
        session.createNew('Other', 'menu'); await tick();
        assert.equal(undo.next(), null);
        assert.equal(undo.undo(), null);
    });
});

describe('in a shared project', () => {
    const theirs = (list) => {
        const moved = ops.applyOps(session.get(), list);
        if (moved.structure) session.update(() => {}, 'collab', 'project');
        else for (const id of moved.patterns) session.notifyPattern(id, 'collab');
    };

    test('only my own edits are undone', async () => {
        note(60, 0); await tick();
        theirs([{ atom: `pattern/${pat}/note/8:70`, before: null, after: '4' }]); await tick();
        undo.undo();
        assert.deepEqual(session.getPattern(pat).notes.map(n => n.midi), [70]);
        assert.equal(undo.next(), null);
    });

    test('what someone changed since stays theirs', async () => {
        volume(50); await tick();
        theirs([{ atom: `track/${lead}/volume`, before: '50', after: '70' }]); await tick();
        assert.equal(undo.undo().applied, false);
        assert.equal(track(lead).volume, 70);
    });

    test('an undo that would pull something from under their work does nothing', async () => {
        session.update((p) => { p.tracks.push(pm.createTrack({ id: 'trk_new', slot: 1, name: 'PAD', voiceData: voice(2) })); }, 'voicebank', 'tracks'); await tick();
        const at = `section/${session.getSectionId()}/clip/clip_t`;
        theirs([
            { atom: at, before: null, after: '1' }, { atom: at + '/trackId', before: null, after: '"trk_new"' },
            { atom: at + '/patternId', before: null, after: JSON.stringify(pat) }, { atom: at + '/startCol', before: null, after: '0' }, { atom: at + '/repeats', before: null, after: '1' },
        ]); await tick();
        const before = state();
        assert.equal(undo.undo().applied, false);
        assert.equal(state(), before);
        assert.ok(track('trk_new'));
    });
});

test('any run of edits undoes to the start and redoes to the end', async () => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
    const pick = (list) => list[rnd(list.length)];
    const edits = [
        () => { const p = pick(session.listPatterns()); if (!p) return; const n = { midi: 40 + rnd(30), start: rnd(16), dur: 1 + rnd(3), lane: 0 }; if (!p.notes.some(x => x.midi === n.midi && x.start === n.start)) p.notes.push(n); session.touchPattern(p.id, 'roll'); },
        () => { const p = pick(session.listPatterns()); if (!p) return; p.notes.splice(rnd(p.notes.length + 1), 1); session.touchPattern(p.id, 'roll'); },
        () => { const p = pick(session.listPatterns()); if (p) session.updatePattern(p.id, { name: 'P' + rnd(99), measures: 1 + rnd(3) }, 'section-editor'); },
        () => session.createPattern({ name: 'N' + rnd(99) }, 'section-editor'),
        () => { const p = pick(session.listPatterns()); if (p) session.removePattern(p.id, 'section-editor'); },
        () => session.update((p) => { const used = p.tracks.map(t => t.slot), s = [0, 1, 2, 3, 4, 5, 6, 7].find(i => !used.includes(i)); if (s != null) p.tracks.push(pm.createTrack({ slot: s, name: 'T' + rnd(99), voiceData: voice(rnd(9)) })); }, 'voicebank', 'tracks'),
        () => session.update((p) => { const t = pick(p.tracks); if (!t) return; p.tracks = p.tracks.filter(x => x !== t); for (const s of p.sections) s.clips = s.clips.filter(c => c.trackId !== t.id); }, 'voicebank', 'tracks'),
        () => session.update((p) => { const t = pick(p.tracks); if (t) { t.volume = rnd(100); t.fx.driveAmount = 1 + rnd(9); t.fx.drive = rnd(2) === 1; } }, 'voicebank', 'tracks'),
        () => session.update((p, s) => { const t = pick(p.tracks), q = pick(Object.values(p.patterns)); if (t && q) pm.addClip(p, s, { trackId: t.id, patternId: q.id, startCol: 200 * (1 + s.clips.length) }); }, 'section-editor'),
        () => session.addSection({}, 'section-editor'),
        () => session.duplicateSection(session.getSectionId(), 'section-editor'),
        () => session.removeSection(session.getSectionId(), 'section-editor'),
        () => session.setSectionTempo({ bpm: 60 + rnd(100), bpmEnd: rnd(2) ? null : 90 }, 'section-editor'),
        () => session.update((p) => { p.bpm = 60 + rnd(120); p.fx.delayTime = 100 + rnd(300); }, 'transport-bar'),
        () => session.placeSection(session.getSectionId(), 0, 'section-editor'),
    ];
    const start = state();
    const seen = [];
    for (let i = 0; i < 180; i++) { pick(edits)(); await tick(); clock += 5000; if (seen[seen.length - 1] !== state()) seen.push(state()); }
    const end = state();
    let steps = 0;
    const met = new Set([start, ...seen]);
    while (undo.next()) { const out = undo.undo(); assert.equal(out.complete, true, out.label); steps++; assert.ok(met.has(state()), out.label); }
    assert.ok(steps > 80, `${steps} steps`);
    same(start, 'the start');
    while (undo.nextRedo()) assert.equal(undo.redo().complete, true);
    same(end, 'the end');
});
