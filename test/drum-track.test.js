// A track may hold a drum kit instead of a patch (`engine`, `kit`). One
// record passes through many hands — the factory, the Mixer, the engine
// snapshot, files, project cards, auditioning, a shared session — and each of
// them used to ask "is there voiceData?". Here is each of them with a kit.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';

import { DEFAULT_KIT, ENGINE_PERCUSSION, kitBytes } from '../html/synth/perc-params.js';
import {
    createProject, createTrack, normalizeProject, setTrackSound, hasSound, SCHEMA_VERSION,
} from '../html/components/project-model.js';
import { exportProject, importProject, ImportError } from '../html/components/project-io.js';
import { diffGroups, readAtom, parseAtom } from '../html/components/collab-ops.js';
import { describeAtom } from '../html/components/collab-panel.js';
import { createReferee } from '../html/components/collab-referee.js';
import { assignChannels } from '../html/synth/audition.js';

const VOICE = Buffer.alloc(128, 7).toString('base64');
const louder = () => { const k = structuredClone(DEFAULT_KIT); k.kick.level = 127; k.snare.tune = 3; return k; };
const drums = (over = {}) => ({ id: 'd', name: 'Drums', slot: 0, engine: ENGINE_PERCUSSION, kit: louder(), ...over });
const json = (v) => JSON.parse(JSON.stringify(v));

let createVoiceBank, projectSummary, audio, makeProjectSession;
const sent = [];

before(async () => {
    installBrowserEnv();
    globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
    globalThis.AudioContext = class {
        constructor() { this.state = 'running'; this.destination = {}; this.audioWorklet = { addModule: async () => {} }; }
    };
    globalThis.AudioWorkletNode = class {
        constructor() {
            this.port = {
                postMessage: (m) => sent.push(m),
                set onmessage(fn) { setTimeout(() => fn({ data: { type: 'ready' } }), 0); },
            };
        }
        connect() {}
    };
    audio = await import('../html/synth/audio-manager.js');
    await audio.acquire();
    ({ createVoiceBank } = await import('../html/components/voicebank.js'));
    ({ projectSummary } = await import('../html/components/project-shelf.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
});

beforeEach(() => { sent.length = 0; });

describe('the track record', () => {
    test('keeps its kit, complete, and carries no patch', () => {
        const t = createTrack(drums({ voiceData: VOICE, patchId: 'p1', kit: { kick: { tune: 5 } } }));
        assert.equal(t.engine, ENGINE_PERCUSSION);
        assert.equal(t.kit.kick.tune, 5);
        assert.equal(t.kit.kick.level, DEFAULT_KIT.kick.level);
        assert.deepEqual(t.kit.openHat, DEFAULT_KIT.openHat);
        assert.equal(t.voiceData, null);
        assert.equal(t.patchId, null);
    });

    test('an FM or a bare track stores neither field; an unknown engine is none', () => {
        for (const t of [createTrack({ voiceData: VOICE }), createTrack({}), createTrack({ engine: 'organ', voiceData: VOICE })]) {
            assert.ok(!('engine' in t) && !('kit' in t));
        }
    });

    test('hasSound: a patch or a kit, not a bare track', () => {
        assert.ok(hasSound(createTrack(drums())));
        assert.ok(hasSound(createTrack({ voiceData: VOICE })));
        assert.ok(!hasSound(createTrack({})) && !hasSound(null));
    });

    test('keeps what its other engine had, and drops what makes no sense there', () => {
        const parked = {
            dx7: { name: 'Bass', patchId: 'p', voiceData: VOICE },
            percussion: { name: 'Drums', kit: louder() },
            organ: { name: 'x' },
        };
        assert.deepEqual(createTrack(drums({ parked })).parked, { dx7: parked.dx7 });
        assert.deepEqual(createTrack({ voiceData: VOICE, parked }).parked, { percussion: parked.percussion });
        assert.ok(!('parked' in createTrack({ parked })), 'a silent track has nothing to swap');
        assert.ok(!('parked' in createTrack({ voiceData: VOICE, parked: { percussion: null, dx7: 3 } })));
    });

    test('never shares a kit with what it was made from', () => {
        const kit = louder();
        createTrack(drums({ kit })).kit.kick.level = 1;
        const t = setTrackSound(createTrack({}), { engine: ENGINE_PERCUSSION });
        t.kit.kick.level = 2;
        assert.equal(kit.kick.level, 127);
        assert.equal(DEFAULT_KIT.kick.level, 115);
    });
});

describe('files', () => {
    test('a kit survives export and import', () => {
        const p = createProject({ tracks: [drums(), { id: 'k', slot: 1, voiceData: VOICE }] });
        const back = importProject(json(exportProject(p)));
        assert.deepEqual(back.tracks, p.tracks);
        assert.deepEqual(back.tracks[0].kit, louder());
    });

    test('are of the current format, which a reader of an older one refuses', () => {
        const doc = exportProject(createProject({ tracks: [drums()] }));
        assert.equal(doc.schemaVersion, SCHEMA_VERSION);
        assert.throws(() => importProject({ ...doc, schemaVersion: SCHEMA_VERSION + 1 }), ImportError);
    });

    test('a format-2 file opens with its tracks as they were', () => {
        const doc = json(exportProject(createProject({ tracks: [{ id: 'k', slot: 1, voiceData: VOICE, patchId: 'p' }] })));
        doc.schemaVersion = 2;
        const [t] = importProject(doc).tracks;
        assert.deepEqual([t.voiceData, t.patchId, 'engine' in t], [VOICE, 'p', false]);
    });

    test('normalizing twice changes nothing', () => {
        const p = createProject({ tracks: [drums()] });
        assert.deepEqual(normalizeProject(json(p)).tracks, p.tracks);
    });
});

describe('the Mixer', () => {
    function build(tracks = []) {
        const session = makeProjectSession({ tracks });
        const snapshots = [];
        const bank = createVoiceBank({ session, onSnapshot: (e) => snapshots.push(e.map(x => x && (x.engine || 'fm'))) });
        return { session, bank, snapshots, track: (slot) => session.get().tracks.find(t => t.slot === slot) };
    }
    /** [+] on an empty strip, then the engine at `pick` in its menu. */
    const press = (bank, slot, pick = 1) => {
        bank.querySelectorAll('.voicebank-item')[slot].querySelector('.voicebank-add').click();
        document.body.querySelectorAll('.patch-menu-item')[pick].click();
    };

    test('Drums from [+] on an empty strip puts the default kit on that track', () => {
        const { bank, track, snapshots } = build();
        press(bank, 3);
        assert.equal(track(3).name, 'Drums');
        assert.equal(track(3).engine, ENGINE_PERCUSSION);
        assert.deepEqual(track(3).kit, DEFAULT_KIT);
        assert.equal(snapshots.at(-1)[3], ENGINE_PERCUSSION, 'and the engine is told');
        assert.equal(bank._getActive().name, 'Drums', 'and it is the voice being played');
    });

    test('DX7 from the same menu starts with the INIT VOICE', () => {
        const { bank, track } = build();
        press(bank, 2, 0);
        assert.deepEqual([track(2).name, 'engine' in track(2), hasSound(track(2))], ['INIT VOICE', false, true]);
    });

    test('a bare track with notes keeps them and its identity', () => {
        const { bank, track } = build([{ id: 'mine', name: 'Slot 1', slot: 0 }]);
        press(bank, 0);
        assert.equal(track(0).id, 'mine');
        assert.ok(hasSound(track(0)));
    });

    test('only an empty strip offers it, and it never overwrites', () => {
        const { bank, track } = build([{ slot: 0, voiceData: VOICE }]);
        assert.equal(bank.querySelectorAll('.voicebank-add').length, 7);
        assert.equal(bank._addEngine(0, ENGINE_PERCUSSION), false);
        assert.equal(track(0).voiceData, VOICE);
    });

    test('a volume change or a mute keeps the kit', () => {
        const { bank, track } = build([drums()]);
        bank._toggleMute(0);
        assert.equal(track(0).mute, true);
        assert.deepEqual(track(0).kit, louder());
    });

    test('a patch on the strip makes it FM again, the kit gone', () => {
        const { bank, track } = build([drums()]);
        bank._assignToSlot(0, { name: 'Bass', voiceData: VOICE, patchId: 'p' });
        const t = track(0);
        assert.deepEqual([t.id, t.name, t.voiceData, t.patchId], ['d', 'Bass', VOICE, 'p']);
        assert.ok(!('engine' in t) && !('kit' in t));
    });

    test('the engine button swaps the engine and gives each back its sound and name', () => {
        const { bank, track, snapshots } = build([{ id: 'b', name: 'Bass', slot: 1, voiceData: VOICE, patchId: 'p', volume: 70, fx: { drive: true } }]);
        const button = () => bank.querySelectorAll('.voicebank-item')[1].querySelector('.voicebank-engine');
        assert.equal(button().textContent, 'DX7');
        button().click();
        assert.equal(button().textContent, 'Drums');
        assert.deepEqual([track(1).name, track(1).engine, track(1).kit], ['Drums', ENGINE_PERCUSSION, DEFAULT_KIT]);
        assert.deepEqual([track(1).id, track(1).volume, track(1).fx.drive], ['b', 70, true]);
        assert.equal(snapshots.at(-1)[1], ENGINE_PERCUSSION);
        bank._getEntries()[1].kit.kick.tune = 99;
        button().click();
        assert.deepEqual([track(1).name, track(1).voiceData, track(1).patchId], ['Bass', VOICE, 'p']);
        assert.ok(!('engine' in track(1)) && !('kit' in track(1)));
        button().click();
        assert.equal(track(1).kit.kick.tune, 99, 'the kit as it was left');
    });

    test('drums that never had a patch swap to INIT VOICE', () => {
        const { bank, track } = build([drums()]);
        bank._swapEngine(0);
        assert.equal(track(0).name, 'INIT VOICE');
        assert.equal(typeof track(0).voiceData, 'string', 'stored as every patch is');
        assert.equal(Buffer.from(track(0).voiceData, 'base64').length, 128);
        assert.equal(bank._swapEngine(5), false, 'nothing to swap on an empty strip');
    });

    test('a patch dropped on drums parks the kit; one dropped on a patch keeps what waits', () => {
        const { bank, track } = build([drums()]);
        const other = Buffer.alloc(128, 9).toString('base64');
        bank._assignToSlot(0, { name: 'Bass', voiceData: VOICE });
        bank._assignToSlot(0, { name: 'Lead', voiceData: other });
        bank._swapEngine(0);
        assert.deepEqual(track(0).kit, louder());
        bank._swapEngine(0);
        assert.deepEqual([track(0).name, track(0).voiceData], ['Lead', other]);
    });

    test('removing the strip leaves a bare track', () => {
        const { bank, track } = build([drums()]);
        bank._removeEntry('d');
        assert.ok(track(0) && !hasSound(track(0)) && !('kit' in track(0)) && !('parked' in track(0)));
    });

    test('two drum tracks have a kit each', () => {
        const { bank, session, track } = build();
        press(bank, 0);
        press(bank, 1);
        session.update(() => { track(0).kit.kick.level = 1; }, 'test', 'tracks');
        assert.equal(track(1).kit.kick.level, DEFAULT_KIT.kick.level);
        assert.equal(bank._getEntries()[0].kit.kick.level, 1, 'the strip follows the track');
    });
});

describe('the engine', () => {
    const kits = () => sent.filter(m => m.type === 'kit');

    test('gets a kit as its bytes, once, and again when a knob moves', () => {
        const entry = { engine: ENGINE_PERCUSSION, kit: louder(), volume: 90 };
        audio.sendVoiceSnapshot([null, null, entry]);
        assert.deepEqual(kits().map(m => m.slot), [2]);
        assert.deepEqual(new Uint8Array(kits()[0].data), kitBytes(louder()));
        assert.ok(sent.some(m => m.type === 'channel-volume' && m.channel === 2 && m.volume === 90));
        audio.sendVoiceSnapshot([null, null, entry]);
        assert.equal(kits().length, 1);
        entry.kit.clap.color = 1;
        audio.sendVoiceSnapshot([null, null, entry]);
        assert.equal(kits().length, 2);
    });

    test('gets the patch back when the strip turns FM, and the kit after an emergency stop', () => {
        const entry = { engine: ENGINE_PERCUSSION, kit: louder() };
        audio.sendVoiceSnapshot([entry]);
        audio.sendVoiceSnapshot([{ voiceData: VOICE }]);
        assert.deepEqual(sent.filter(m => m.type === 'voice-snapshot').flatMap(m => m.voices.map(v => v.slot)), [0]);
        audio.sendVoiceSnapshot([entry]);
        audio.emergencyStop();
        sent.length = 0;
        audio.sendVoiceSnapshot([entry]);
        assert.equal(kits().length, 1);
    });

    test('hears a knob while it is dragged, and not again when it is let go', () => {
        const entry = { engine: ENGINE_PERCUSSION, kit: louder() };
        audio.sendVoiceSnapshot([entry]);
        sent.length = 0;
        entry.kit.kick.tune = 77;
        audio.setKitLive(0, entry.kit);
        audio.sendVoiceSnapshot([entry]);
        assert.deepEqual(kits().map(m => new Uint8Array(m.data)), [kitBytes(entry.kit)]);
    });

    test('takes a kit on a guest channel, and only there', () => {
        assert.equal(audio.loadGuestSound(8, drums()), true);
        assert.equal(audio.loadGuestSound(9, { voiceData: VOICE }), true);
        assert.deepEqual(sent.map(m => [m.type, m.slot]), [['kit', 8], ['patch', 9]]);
        assert.equal(audio.loadGuestSound(3, drums()), false);
        assert.equal(audio.loadGuestSound(10, {}), false);
    });
});

describe('a closed project', () => {
    const body = () => createProject({ tracks: [drums({ slot: 4 }), { slot: 1, voiceData: VOICE }, { slot: 2 }] });
    test('shows its drums on the card', () => {
        assert.deepEqual(projectSummary(body()).tracks.map(t => [t.slot, t.patch]), [[1, 'Track'], [4, 'Drums']]);
    });
    test('gives them a channel when auditioned', () => {
        assert.deepEqual([...assignChannels(body()).channels], [[1, 8], [4, 9]]);
    });
});

describe('a shared session', () => {
    const base = () => createProject({ id: 'x', tracks: [{ id: 't', name: 'Bass', slot: 0, voiceData: VOICE, patchId: 'p' }] });
    const edit = (from, mutate, over = {}) => {
        const next = createProject(json(from));
        mutate(next.tracks[0]);
        return { id: 'e' + Math.random(), peer: 'A', alias: 'A', module: 'mixer', base: 0, start: 1, end: 2, groups: diffGroups(from, next), ...over };
    };
    const toDrums = (t) => {
        const { name, patchId, voiceData } = t;
        setTrackSound(t, { engine: ENGINE_PERCUSSION, kit: louder(), parked: { dx7: { name, patchId, voiceData } } });
        t.name = 'Drums';
    };
    const kind = (t) => [t.engine || 'fm', !!t.kit, !!t.voiceData];

    test('changing engine travels as one edit, and lands whole', () => {
        const host = base();
        const e = edit(host, toDrums);
        assert.equal(e.groups.length, 1);
        const out = createReferee().judge(e, host);
        assert.equal(out.rejected.length, 0);
        assert.deepEqual(kind(host.tracks[0]), ['percussion', true, false]);
        assert.deepEqual(host.tracks[0].kit, louder());
        assert.equal(host.tracks[0].parked.dx7.name, 'Bass');
        const back = createReferee().judge(edit(host, (t) => { setTrackSound(t, { voiceData: VOICE, patchId: 'p' }); t.name = 'Bass'; }), host);
        assert.equal(back.rejected.length, 0);
        assert.deepEqual(kind(host.tracks[0]), ['fm', false, true]);
        assert.deepEqual(host.tracks, base().tracks);
    });

    test('losing to a patch someone else put there, it leaves nothing behind', () => {
        const host = base();
        const mirror = base();
        const ref = createReferee();
        ref.judge(edit(mirror, (t) => { t.voiceData = Buffer.alloc(128, 9).toString('base64'); }, { peer: 'B', start: 0, end: 1 }), host);
        const out = ref.judge(edit(mirror, toDrums, { start: 5, end: 6 }), host);
        assert.equal(out.rejected.length, 1);
        assert.deepEqual(kind(host.tracks[0]), ['fm', false, true]);
    });

    test('a drum is one atom; a name change beside it stands alone', () => {
        const host = createProject({ tracks: [drums()] });
        const e = edit(host, (t) => { t.kit.kick.drop = 9; t.name = 'Beat'; });
        assert.deepEqual(e.groups.map(g => g.map(o => o.atom)).sort(), [['track/d/kit/kick'], ['track/d/name']]);
        createReferee().judge(e, host);
        assert.equal(JSON.parse(readAtom(host, 'track/d/kit/kick')).drop, 9);
    });

    test('two people on two drums of one kit both land; on one drum, the first', () => {
        const host = createProject({ tracks: [drums()] });
        const mirror = createProject(json(host));
        const ref = createReferee();
        const turn = (drum, v, over) => ref.judge(edit(mirror, (t) => { t.kit[drum].tune = v; }, over), host).rejected.length;
        assert.equal(turn('kick', 40, { peer: 'A', start: 1, end: 2 }), 0);
        assert.equal(turn('snare', 50, { peer: 'B', start: 1, end: 3 }), 0);
        assert.equal(turn('kick', 99, { peer: 'B', start: 4, end: 5 }), 1);
        assert.deepEqual([host.tracks[0].kit.kick.tune, host.tracks[0].kit.snare.tune], [40, 50]);
    });

    test('names a drum in words, and knows no eighth one', () => {
        const host = createProject({ tracks: [drums()] });
        assert.equal(describeAtom('track/d/kit/openHat', host), 'Drums › Open hat');
        for (const a of ['track/d/kit', 'track/d/kit/gong', 'track/d/kit/toString']) assert.equal(parseAtom(a), null, a);
    });
});
