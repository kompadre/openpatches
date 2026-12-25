// Audition (Projects as modules, P2): a closed project on channels 8–14,
// ticked by the open project's transport.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
    createAudition, assignChannels, firstSection, AUDITION_FIRST_CHANNEL,
} from '../html/synth/audition.js';
import {
    createProject, addTrack, addPattern, addClip, addSection,
} from '../html/components/project-model.js';

const N = (midi, start, dur) => ({ midi, start, dur });

/** A one-bar beat: a kick on every beat on slot 0, a hat on slot 3. */
function beat() {
    const p = createProject({ name: 'Beat' });
    const kick = addTrack(p, { name: 'Kick', slot: 0, voiceData: 'a2ljaw==', volume: 90 });
    const hat = addTrack(p, { name: 'Hat', slot: 3, voiceData: 'aGF0', volume: 70 });
    const kp = addPattern(p, { notes: [N(36, 0, 1), N(36, 4, 1), N(36, 8, 1), N(36, 12, 1)] });
    const hp = addPattern(p, { notes: [N(42, 2, 1)] });
    addClip(p, p.sections[0], { trackId: kick.id, patternId: kp.id, startCol: 0 });
    addClip(p, p.sections[0], { trackId: hat.id, patternId: hp.id, startCol: 0 });
    return p;
}

/** The transport's guest surface, driven by hand. */
function fakeTransport() {
    const t = {
        guest: null, running: false, hostMuted: false, plays: 0, stops: 0,
        setGuest(g) { if (t.guest && t.guest !== g) t.guest.stopped(); t.guest = g; },
        clearGuest(g) { if (t.guest === g) t.guest = null; },
        setHostMuted(on) { t.hostMuted = !!on; },
        isRunning: () => t.running,
        play() { t.plays++; t.running = true; return true; },
        stop() { t.stops++; t.running = false; if (t.guest) t.guest.stopped(); },
        /** One tick; `hostCol` -1 = the host has no playhead. */
        tick(hostCol, stale = false) { if (t.guest) t.guest.tick({ rawCol: 0, stale, at: 0, hostCol, msPerCol: 100 }); },
    };
    return t;
}

function fakeEngine() {
    const e = { patches: new Map(), volumes: new Map(), ons: [], offs: [] };
    e.loadSound = (ch, t) => e.patches.set(ch, t.engine || t.voiceData);
    e.setVolume = (ch, v) => e.volumes.set(ch, v);
    e.noteOn = (ch, midi) => { e.ons.push([ch, midi]); return () => e.offs.push([ch, midi]); };
    return e;
}

describe('which section, which channels', () => {
    test('the first part of the piece with something in it, else the first filled section', () => {
        const p = beat();
        const verse = p.sections[0];
        const empty = addSection(p, { name: 'Empty' }, { place: false });
        const chorus = addSection(p, { name: 'Chorus' }, { place: false });
        addClip(p, chorus, { trackId: p.tracks[0].id, patternId: verse.clips[0].patternId, startCol: 0 });

        p.arrangement = [{ sectionId: empty.id }, { sectionId: chorus.id }, { sectionId: verse.id }];
        assert.equal(firstSection(p), chorus, 'the empty part is skipped');
        p.arrangement = [];
        assert.equal(firstSection(p), verse, 'no piece: the first section with clips');
        assert.equal(firstSection({}), null);
    });

    test('voiced tracks in slot order onto 8.., at most seven', () => {
        const p = createProject({ name: 'Big' });
        for (const slot of [7, 0, 3, 1, 2, 4, 5, 6]) addTrack(p, { slot, voiceData: 'eA==' });
        addTrack(p, { slot: 7 });   // no-op: slot taken; and a bare track is never assigned anyway
        const { channels, dropped } = assignChannels(p);
        assert.deepEqual([...channels.entries()], [[0, 8], [1, 9], [2, 10], [3, 11], [4, 12], [5, 13], [6, 14]]);
        assert.deepEqual(dropped.map(t => t.slot), [7]);
    });
});

describe('the audition', () => {
    test('loads voices and levels onto 8.., starts the clock, and plays in time', () => {
        const t = fakeTransport();
        const e = fakeEngine();
        const a = createAudition({ transport: t, engine: e });
        assert.equal(a.start(beat()), true);
        assert.equal(t.plays, 1, 'it started the clock');
        assert.deepEqual([...e.patches.keys()], [8, 9]);
        assert.deepEqual([...e.volumes.entries()], [[8, 90], [9, 70]]);

        for (let col = 0; col < 16; col++) t.tick(-1);   // host has nothing: in at once
        assert.deepEqual(e.ons.filter(([ch]) => ch === 8).length, 4, 'four kicks on channel 8');
        assert.deepEqual(e.ons.filter(([ch]) => ch === 9).map(([, m]) => m), [42], 'one hat on 9');
        // And round again: the section loops.
        for (let col = 0; col < 16; col++) t.tick(-1);
        assert.equal(e.ons.filter(([ch]) => ch === 8).length, 8);
    });

    test('with the host playing it comes in on the host’s next bar line', () => {
        const t = fakeTransport();
        t.running = true;
        const e = fakeEngine();
        const a = createAudition({ transport: t, engine: e });
        a.start(beat());
        assert.equal(t.plays, 0, 'the clock was already running');
        for (const col of [5, 6, 7]) t.tick(col);
        assert.equal(e.ons.length, 0, 'waits out the bar');
        t.tick(16);
        assert.deepEqual(e.ons, [[8, 36]], 'downbeat');
    });

    test('a stale tick sounds nothing, but offs still pass', () => {
        const t = fakeTransport();
        const e = fakeEngine();
        const a = createAudition({ transport: t, engine: e });
        a.start(beat());
        t.tick(-1);                       // kick on
        t.tick(-1, true);                 // its off is due here; stale
        assert.equal(e.offs.length, 1);
        t.tick(-1, true); t.tick(-1, true);
        t.tick(-1, true);                 // the second kick is stale: not heard
        assert.equal(e.ons.filter(([ch]) => ch === 8).length, 1);
    });

    test('solo mutes the host on the transport, and is undone at the end', () => {
        const t = fakeTransport();
        const a = createAudition({ transport: t, engine: fakeEngine() });
        a.start(beat());
        a.setSolo(true);
        assert.equal(t.hostMuted, true);
        assert.equal(a.state().solo, true);
        a.stop();
        assert.equal(t.hostMuted, false);
        assert.equal(a.state(), null);
    });

    test('stopping it stops the clock only if it started the clock', () => {
        const t = fakeTransport();
        const a = createAudition({ transport: t, engine: fakeEngine() });
        a.start(beat());
        a.stop();
        assert.equal(t.stops, 1);

        const u = fakeTransport();
        u.running = true;
        const b = createAudition({ transport: u, engine: fakeEngine() });
        b.start(beat());
        b.stop();
        assert.equal(u.stops, 0, 'the user was already playing: keep playing');
        assert.equal(u.guest, null);
    });

    test('a transport stop ends it, and every sounding note is released', () => {
        const t = fakeTransport();
        const e = fakeEngine();
        const a = createAudition({ transport: t, engine: e });
        const states = [];
        a.subscribe(s => states.push(s && s.name));
        a.start(beat());
        t.tick(-1);                       // a kick sounding
        t.stop();
        assert.equal(a.state(), null);
        assert.deepEqual(e.offs, [[8, 36]]);
        assert.deepEqual(states, ['Beat', null]);
    });

    test('a second audition replaces the first', () => {
        const t = fakeTransport();
        const a = createAudition({ transport: t, engine: fakeEngine() });
        const one = beat(); one.id = 'one';
        const two = beat(); two.id = 'two';
        a.start(one);
        a.start(two);
        assert.equal(a.state().id, 'two');
        assert.ok(a.isAuditioning('two'));
        assert.ok(!a.isAuditioning('one'));
    });

    test('a muted track keeps its voice but is silent; an empty project is refused', () => {
        const p = beat();
        p.tracks[1].mute = true;
        const t = fakeTransport();
        const e = fakeEngine();
        const a = createAudition({ transport: t, engine: e });
        a.start(p);
        assert.equal(e.volumes.get(9), 0);
        assert.ok(e.patches.has(9));

        const b = createAudition({ transport: fakeTransport(), engine: fakeEngine() });
        assert.equal(b.start(createProject({ name: 'Empty' })), false);
        assert.equal(b.state(), null);
    });

    test('the body is not touched', () => {
        const p = beat();
        const before = JSON.stringify(p);
        const t = fakeTransport();
        const a = createAudition({ transport: t, engine: fakeEngine() });
        a.start(p);
        for (let i = 0; i < 40; i++) t.tick(-1);
        a.stop();
        assert.equal(JSON.stringify(p), before);
    });
});

test('channel 8 is the first audition channel', () => assert.equal(AUDITION_FIRST_CHANNEL, 8));
