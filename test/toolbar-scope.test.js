// The Scope's place in the dock (P4): a bottom-pane item beside Edit,
// folded by default (user: "it won't be always on"), toggled by its tab,
// fed the voice bank's slots.

import { test, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserEnv, installMidiStub } from './harness.js';

let createToolbar, makeProjectSession;

before(async () => {
    installBrowserEnv();
    installMidiStub();
    ({ createToolbar } = await import('../html/components/toolbar.js'));
    ({ makeProjectSession } = await import('./project-fixture.js'));
});

beforeEach(() => localStorage.clear());

function build() {
    const dock = createToolbar({
        session: makeProjectSession(),
        playNoteFn: () => Promise.resolve(() => {}),
        stopNoteFn: () => {},
        tickWorker: { postMessage() {}, addEventListener() {} },
        startWorker: () => {},
        stopWorker: () => {},
        subscribeScope: () => () => {},
    });
    return {
        dock,
        item: dock.querySelector('.bpane-item-scope'),
        tab: dock.querySelector('.dock-tab-scope'),
        items: Array.from(dock.querySelectorAll('.bpane-item')).map((el) => el.className),
    };
}

describe('the Scope item', () => {
    test('sits in the bottom pane right after Edit', () => {
        const h = build();
        assert.ok(h.item, 'there is a Scope item');
        const names = h.items.map((c) => c.replace('bpane-item ', '').replace('bpane-item-', ''));
        const edit = names.findIndex((n) => n.startsWith('edit'));
        assert.ok(edit >= 0);
        assert.match(names[edit + 1], /^scope/, `Scope follows Edit, got ${names.join(', ')}`);
    });

    test('starts folded, with its tab unlit', () => {
        const h = build();
        assert.ok(h.item.classList.contains('collapsed'), 'not always on');
        assert.equal(h.tab.classList.contains('active'), false);
    });

    test('its tab unfolds it and folds it again', () => {
        const h = build();
        h.tab.dispatch('click');
        assert.equal(h.item.classList.contains('collapsed'), false);
        assert.ok(h.tab.classList.contains('active'));
        h.tab.dispatch('click');
        assert.ok(h.item.classList.contains('collapsed'));
    });

    test('remembers being open across a rebuild', () => {
        const h = build();
        h.tab.dispatch('click');
        const again = build();
        assert.equal(again.item.classList.contains('collapsed'), false);
    });

    test('shows a card for each voice the Mixer has', () => {
        const h = build();
        h.dock._voiceBank._assignToSlot(2, { name: 'Pad', voiceData: 'x' });
        assert.ok(h.dock._scope.cardFor(2), 'a card for slot 3');
        assert.equal(h.dock._scope.cardFor(0), null);
        assert.equal(h.item.querySelector('.scope-card-name').textContent, 'Pad');
    });
});
