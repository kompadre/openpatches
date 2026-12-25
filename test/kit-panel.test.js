// The kit editor in the Edit pane, opened by a drum strip's spanner in a real
// Mixer: what a pad and a knob do, and what happens when the project changes.

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv } from './harness.js';
import { DEFAULT_KIT, ENGINE_PERCUSSION, PercDrum, PercParam } from '../html/synth/perc-params.js';

let createVoiceBank, KIT_KNOBS, makeProjectSession, editPanel;

before(async () => {
    installBrowserEnv();
    ({ createVoiceBank } = await import('../html/components/voicebank.js'));
    ({ KIT_KNOBS } = await import('../html/components/kit-panel.js'));
    editPanel = await import('../html/components/edit-panel.js');
    ({ makeProjectSession } = await import('./project-fixture.js'));
});
beforeEach(() => { document.body.children.length = 0; });

const VOICE = Buffer.alloc(128, 7).toString('base64');

function open() {
    const session = makeProjectSession({ tracks: [
        { id: 'f', name: 'Bass', slot: 0, voiceData: VOICE },
        { id: 'd', name: 'Drums', slot: 2, engine: ENGINE_PERCUSSION },
    ] });
    const log = [];
    const pane = editPanel.createEditPanel({});
    document.body.appendChild(pane);
    const bank = createVoiceBank({
        session,
        onSnapshot: () => {},
        onKitLive: (slot, kit) => log.push(['live', slot, kit.kick.tune, kit.snare.tune]),
        onKitTurned: (e, slot, note) => log.push(['turned', slot, note]),
        onEdit: (e, slot, kit) => (kit ? editPanel.openKitEdit(kit) : log.push(['patch', slot])),
        onPreview: (e, slot, note) => log.push(['strike', slot, note]),
    });
    session.subscribe(() => editPanel.refreshKitEdit());      // as the toolbar does
    const spanner = (i) => bank.querySelectorAll('.voicebank-item')[i].querySelector('.voicebank-edit').click();
    spanner(2);
    const pop = () => pane.querySelector('.kit-editor');
    const knob = (name) => pop().querySelectorAll('.fx-range').find(i => i.dataset.field === name);
    const pad = (drum) => pop().querySelectorAll('.kit-pad').find(p => p.dataset.drum === drum);
    const kit = () => session.get().tracks.find(t => t.id === 'd').kit;
    const turn = (name, v, type) => { const k = knob(name); k.value = String(v); k.dispatch(type, { target: k }); };
    return { session, bank, spanner, pane, log, pop, knob, pad, kit, turn };
}

describe('the kit editor', () => {
    test('has every drum and every knob, once', () => {
        const { pop } = open();
        assert.deepEqual(pop().querySelectorAll('.kit-pad').map(p => p.dataset.drum), Object.keys(PercDrum));
        assert.deepEqual(KIT_KNOBS.map(k => k[0]).sort(), Object.keys(PercParam).sort());
    });

    test('stands in for the patch editor, until its × or a patch', () => {
        const { pane, pop, spanner, log } = open();
        assert.ok(pane.classList.contains('editing-kit'));
        pop().querySelector('.fx-pop-close').click();
        assert.equal(pop(), null);
        assert.ok(!pane.classList.contains('editing-kit'));
        spanner(2);
        assert.ok(pop());
        editPanel.openTrackEdit({ name: 'Bass', voiceData: VOICE });
        assert.equal(pop(), null);
        spanner(0);
        assert.deepEqual(log, [['patch', 0]], 'a DX7 strip hands over no kit');
    });

    test('a pad strikes its drum and shows its knobs', () => {
        const { pad, knob, log } = open();
        assert.equal(knob('tune').value, String(DEFAULT_KIT.kick.tune));
        pad('snare').dispatch('pointerdown', {});
        assert.equal(knob('tune').value, String(DEFAULT_KIT.snare.tune));
        assert.deepEqual(log, [['strike', 2, 38]]);
        pad('snare').dispatch('click', { detail: 1 });
        assert.equal(log.length, 1, 'the click that ends the press is not a second hit');
        pad('highTom').dispatch('click', { detail: 0 });
        assert.deepEqual(log.at(-1), ['strike', 2, 47], 'the keyboard presses too');
    });

    test('a knob is heard while it moves and saved when it is let go', () => {
        const { turn, kit, log, knob } = open();
        const knobBefore = knob('tune');
        turn('tune', 90, 'input');
        assert.deepEqual(log, [['live', 2, 90, DEFAULT_KIT.snare.tune]]);
        assert.equal(kit().kick.tune, DEFAULT_KIT.kick.tune, 'not yet in the project');
        turn('tune', 91, 'change');
        assert.equal(kit().kick.tune, 91);
        assert.equal(knob('tune'), knobBefore, 'the knob keeps its element, and the focus');
        assert.deepEqual(log.at(-1), ['turned', 2, 36]);
    });

    test('somebody else\'s edit to the kit shows, and does not close it', () => {
        const { session, pop, knob, turn, kit } = open();
        const theirs = (drum, v) => session.update((p) => { p.tracks.find(t => t.id === 'd').kit[drum].tune = v; }, 'collab', 'tracks');
        theirs('kick', 5);
        assert.ok(pop());
        assert.equal(knob('tune').value, '5');
        const dragged = knob('drop');
        turn('drop', 44, 'input');
        theirs('snare', 6);
        assert.equal(knob('drop'), dragged, 'a knob being dragged is left alone');
        turn('drop', 45, 'change');
        assert.deepEqual([kit().kick.drop, kit().kick.tune, kit().snare.tune], [45, 5, 6]);
    });

    test('closes when its strip swaps engine', () => {
        const { bank, pop } = open();
        bank._swapEngine(2);
        assert.equal(pop(), null);
    });

    test('closes when the strip stops being this kit', () => {
        const { session, pop } = open();
        session.update((p) => {
            const t = p.tracks.find(x => x.id === 'd');
            delete t.engine;
            delete t.kit;
            t.voiceData = VOICE;
        }, 'collab', 'tracks');
        assert.equal(pop(), null);
    });
});
