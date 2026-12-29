// A phone held sideways: every view is a full screen of its own, on screen
// from edge to edge, with the tabs down the left and one line at the top.
// By width alone such a phone used to get the desktop page, with no tracker
// and no roll in sight.

import { test, expect } from './fixtures.js';

const SIDEWAYS = { width: 844, height: 390 };
/** With the browser's own bars in the way. */
const BARS = { width: 740, height: 230 };
const UPRIGHT = { width: 390, height: 844 };

test.use({ viewport: SIDEWAYS, isMobile: true, hasTouch: true });

async function openPhone(page) {
    await page.goto('/index.html');
    await expect(page.locator('.dock-tab-piece')).toBeVisible();
}

/** Five voices, a clip each, and a piece of three sections. */
async function seed(page) {
    await page.evaluate(async () => {
        const pm = await import('/html/components/project-model.js');
        const dock = window.__opDock, session = dock._session;
        for (let s = 0; s < 5; s++) dock._voiceBank._assignToSlot(s, { name: 'V' + s, voiceData: btoa('\u0001'.repeat(155)) });
        const pattern = session.createPattern({ name: 'Pat', measures: 1, notes: [{ midi: 60, start: 0, dur: 4 }] }, 'e2e');
        session.update((p, sec) => {
            for (const t of p.tracks) pm.addClip(p, sec, { patternId: pattern.id, trackId: t.id, startCol: 0, repeats: 1 });
        }, 'e2e');
        session.addSection({ name: 'Verse' }, 'e2e');
        session.addSection({ name: 'Chorus' }, 'e2e');
        session.setSection(session.get().sections[0].id, 'e2e');
    });
}

/** A view that is folded in under ⋯. */
async function misc(page, tab) {
    await page.locator('.dock-tab-misc').tap();
    await page.locator('.dock-misc-menu .dock-tab-' + tab).tap();
}

const box = (page, sel) => page.locator(sel).first().boundingBox();

/** `inner` lies within `outer`, give or take a border. */
function expectInside(inner, outer, what) {
    expect(inner.x, what + ': left').toBeGreaterThanOrEqual(outer.x - 1);
    expect(inner.y, what + ': top').toBeGreaterThanOrEqual(outer.y - 1);
    expect(inner.x + inner.width, what + ': right').toBeLessThanOrEqual(outer.x + outer.width + 1);
    expect(inner.y + inner.height, what + ': bottom').toBeLessThanOrEqual(outer.y + outer.height + 1);
}

for (const size of [SIDEWAYS, { width: 667, height: 331 }]) {
    test(`every view fills a ${size.width} × ${size.height} screen beside the tabs`, async ({ page }) => {
        await page.setViewportSize(size);
        await openPhone(page);
        await seed(page);
        for (const [tab, panel] of [['canvas', 'canvas'], ['pianoroll', 'pianoroll'], ['tracker', 'tracker'],
            ['section', 'section'], ['piece', 'piece'], ['mixer', 'mixer']]) {
            await page.locator('.dock-tab-' + tab).tap();
            const p = await box(page, '.dock-panel-' + panel);
            expect(p.x, tab).toBeLessThan(60);
            expect(p.x + p.width, tab).toBeGreaterThan(size.width - 2);
            expect(p.y, tab).toBeLessThan(45);
            expect(p.y + p.height, tab).toBeGreaterThan(size.height - 2);
        }
        // Those under ⋯ as well, and what is in them takes the width
        // (Shared, which needs a server: shared.spec.js).
        for (const [tab, inside] of [['edit', '.edit-panel-inner'], ['scope', '.scope'],
            ['device', '.device-panel'], ['log', '.dock-log']]) {
            await misc(page, tab);
            const p = await box(page, '.dock-panel-' + tab);
            expect(p.x, tab).toBeLessThan(60);
            expect(p.y + p.height, tab).toBeGreaterThan(size.height - 2);
            const c = await box(page, inside);
            expect(c.x + c.width, tab).toBeGreaterThan(size.width - 20);
            expectInside(c, { x: 0, y: 0, ...size }, tab);
        }
        // Nothing to scroll the page itself for, and all eight tabs on it.
        expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]))
            .toEqual([size.width, size.height]);
        const tabs = await page.locator('.dock-tabs > .dock-tab').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().bottom));
        expect(tabs).toHaveLength(8);
        expect(Math.max(...tabs)).toBeLessThanOrEqual(size.height + 1);
        // The transport and the project's name share the top line.
        const bar = await box(page, '.transport-bar'), name = await box(page, '#menu-status');
        expect(bar.y + bar.height).toBeLessThan(45);
        const last = await box(page, '.transport-meter');
        expect(last.width).toBeGreaterThan(40);
        expect(last.x + last.width).toBeLessThanOrEqual(name.x + 1);
    });
}

test('the Pattern editor: tools, grid and keyboard, none over another; folding gives the grid the room', async ({ page }) => {
    await openPhone(page);
    await seed(page);
    await page.locator('.dock-tab-pianoroll').tap();
    const parts = async () => ({
        panel: await box(page, '.dock-panel-pianoroll'), tools: await box(page, '.pianoroll-more-menu'),
        grid: await box(page, '.pianoroll-scroll'), line: await box(page, '.kb-toggle'),
    });
    const open = await parts();
    const keys = await box(page, '.keyboard');
    expectInside(keys, open.panel, 'keys');
    expect(open.tools.y).toBeGreaterThanOrEqual(open.panel.y - 1);
    expect(open.grid.y).toBeGreaterThanOrEqual(open.tools.y + open.tools.height - 1);
    expect(open.line.y).toBeGreaterThanOrEqual(open.grid.y + open.grid.height - 1);
    expect(keys.y).toBeGreaterThanOrEqual(open.line.y + open.line.height - 1);

    // A tool is one tap away, not in a menu, and it is the tool that is hit.
    const erase = page.locator('.pianoroll-more-menu .pianoroll-tool-mode', { hasText: 'Erase' });
    await erase.tap();
    await expect(erase).toHaveClass(/active/);

    await page.locator('.kb-toggle').tap();
    await expect(page.locator('.keyboard')).toBeHidden();
    const folded = await parts();
    expect(folded.grid.height).toBeGreaterThan(open.grid.height + 80);
});

test('the Tracker has the keyboard: two octaves, and a tapped key enters a note', async ({ page }) => {
    await openPhone(page);
    await seed(page);
    await page.locator('.dock-tab-tracker').tap();
    await page.locator('.tracker-pane-keys').tap();
    const panel = await box(page, '.dock-panel-tracker');
    expectInside(await box(page, '.keyboard'), panel, 'keys');
    const grid = await box(page, '.tracker-scroll');
    expect(grid.height).toBeGreaterThan(150);
    expect(grid.y + grid.height).toBeLessThanOrEqual((await box(page, '.keyboard')).y + 1);

    await expect(page.locator('.key.white')).toHaveCount(15);
    expect((await box(page, '.key.white')).width).toBeGreaterThan(40);
    await page.locator('.kb-octave-btn', { hasText: 'C4' }).tap();
    await expect(page.locator('.key.white').first()).toHaveText('C4');
    await expect(page.locator('.key.white').last()).toHaveText('C6');
    await page.locator('.key.white').nth(1).tap();
    const notes = await page.evaluate(() => Object.values(window.__opDock._session.get().patterns)[0].notes.map((n) => n.midi));
    expect(notes).toContain(62);
});

test('the Piece is a view of its own; picking a block there is what the Section shows', async ({ page }) => {
    await openPhone(page);
    await seed(page);
    await page.locator('.dock-tab-section').tap();
    await expect(page.locator('.dock-panel-section .section-piece')).toHaveCount(0);
    const pick = page.locator('.section-toolbar .section-pick');
    await expect(pick.locator('option:checked')).toHaveText(/Section 1/);

    await page.locator('.dock-tab-piece').tap();
    const blocks = page.locator('.dock-panel-piece .section-piece-block');
    const verse = blocks.filter({ hasText: 'Verse' });
    await expect(verse).toBeVisible();
    expect((await verse.boundingBox()).height).toBeGreaterThan(44);
    await verse.tap();
    await expect(verse).toHaveClass(/picked/);
    await page.locator('.dock-tab-section').tap();
    await expect(pick.locator('option:checked')).toHaveText(/Verse/);
});

test('a finger drags a block of the piece to another place', async ({ page }) => {
    await openPhone(page);
    await seed(page);
    await page.locator('.dock-tab-piece').tap();
    const names = () => page.locator('.section-piece-block-name').allTextContents();
    const before = await names();
    const from = await page.locator('.section-piece-block').first().boundingBox();
    const to = await page.locator('.section-piece-block').last().boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const y = from.y + from.height / 2, x0 = from.x + from.width / 2, x1 = to.x + to.width - 4;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(names).toEqual([...before.slice(1), before[0]]);
});

test('the Mixer stands its strips up, buttons inside them', async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 331 });
    await openPhone(page);
    await seed(page);
    await page.locator('.dock-tab-mixer').tap();
    const strip = page.locator('.voicebank-item').first();
    const s = await strip.boundingBox();
    expect(s.height).toBeGreaterThan(s.width);
    for (const b of await strip.locator('.voicebank-strip-controls > *').all()) {
        const r = await b.boundingBox();
        expectInside(r, s, 'button');
        expect(r.height).toBeGreaterThanOrEqual(24);
    }
    await expect(strip.locator('.meter-wrap')).not.toHaveClass(/meter-h/);
    const f = await strip.locator('.voicebank-fader').boundingBox();
    expect(f.height).toBeGreaterThan(f.width * 2);
});

test('turning the phone changes the arrangement, not the page: same view, right keys and meters', async ({ page }) => {
    // Turning it goes full screen, and a full window cannot be given a size.
    await page.addInitScript(() => { Element.prototype.requestFullscreen = async () => { throw new TypeError('not here'); }; });
    await page.setViewportSize(UPRIGHT);
    await openPhone(page);
    await seed(page);
    await page.locator('.dock-tab-mixer').tap();
    const meter = page.locator('.voicebank-item .meter-wrap').first();
    await expect(meter).toHaveClass(/meter-h/);
    await page.setViewportSize(SIDEWAYS);
    await expect(meter).not.toHaveClass(/meter-h/);
    await expect(page.locator('.dock-panel-mixer')).toBeVisible();

    await page.locator('.dock-tab-tracker').tap();
    await page.locator('.tracker-pane-keys').tap();
    await expect(page.locator('.key.white')).toHaveCount(15);
    await page.setViewportSize(UPRIGHT);
    await expect(page.locator('.dock-panel-tracker')).toBeVisible();
    await expect(page.locator('.key.white')).toHaveCount(8);
    // The black keys were placed again for the new widths.
    const last = await page.locator('.key.black').last().boundingBox();
    expect(last.x + last.width).toBeLessThan(UPRIGHT.width);
});

test('with the browser’s bars on, the end of the menu can be scrolled to', async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 230 });
    await openPhone(page);
    await page.locator('#hamburger').tap();
    const head = page.locator('.menu-sub[data-sub="import"] .menu-sub-head');
    await head.tap();
    await expect(page.locator('#menu-load-demo')).toBeVisible();
    await head.tap();
    await expect(page.locator('#menu-load-demo')).toBeHidden();
    await head.tap();
    await page.locator('#menu-about').scrollIntoViewIfNeeded();
    for (const id of ['#menu-load-demo', '#menu-donate']) {
        await page.locator(id).scrollIntoViewIfNeeded();
        const b = await page.locator(id).boundingBox();
        expect(b.y + b.height, id).toBeLessThanOrEqual(231);
    }
});

test('the ♫ picker of the lowest row in sight is on screen, and picks', async ({ page }) => {
    await openPhone(page);
    await page.evaluate(async () => {
        const { patchStore, createPatch } = await import('/html/components/patch-model.js');
        const canvas = await import('/html/components/canvas.js');
        const patchIds = [];
        for (let i = 0; i < 12; i++) {
            const p = createPatch({ name: 'P' + i, voice_data: btoa(String.fromCharCode(i + 1).repeat(128)) });
            patchStore.put(p);
            patchIds.push(p.id);
        }
        canvas.addContainer('DOWNLOADED', { patchIds });
        canvas.refreshCanvas();
    });
    await page.locator('.dock-tab-canvas').tap();
    const rows = page.locator('.sky-container-body .patch-row');
    const lowest = await rows.evaluateAll((all) => all.findLastIndex((r) => r.getBoundingClientRect().bottom <= innerHeight));
    await rows.nth(lowest).locator('.patch-assign').tap();
    expectInside(await box(page, '.patch-assign-pop'), { x: 0, y: 0, ...SIDEWAYS }, 'picker');
    await page.locator('.patch-assign-slot').nth(2).tap();
    await expect(page.locator('.patch-assign-pop')).toHaveCount(0);
    expect(await page.evaluate(() => !!window.__opDock._voiceBank._getEntries()[2])).toBe(true);
});

test('a finger slides along the ♫ picker, and takes the slot it lifts from', async ({ page }) => {
    await openPhone(page);
    await page.evaluate(async () => {
        const { patchStore, createPatch } = await import('/html/components/patch-model.js');
        const canvas = await import('/html/components/canvas.js');
        const p = createPatch({ name: 'P', voice_data: btoa('p'.repeat(128)) });
        patchStore.put(p);
        canvas.addContainer('DOWNLOADED', { patchIds: [p.id] });
        canvas.refreshCanvas();
    });
    await page.locator('.dock-tab-canvas').tap();
    const picker = page.locator('.patch-assign-pop');
    const slots = page.locator('.patch-assign-slot');
    const lit = page.locator('.patch-assign-slot.sliding');
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const filled = () => page.evaluate(() => window.__opDock._voiceBank._getEntries().flatMap((e, i) => (e ? [i + 1] : [])));
    const at = async (n) => { const b = await slots.nth(n - 1).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

    await page.locator('.sky-container-body .patch-assign').tap();
    const [x3, y] = await at(3), [x6] = await at(6);
    await touch('touchStart', x3, y);
    await expect(lit).toHaveText('3');
    await expect(page.locator('.patch-assign-says')).toHaveText('3 · empty');
    await touch('touchMove', x6 + 4, y + 20);           // not on it, but nearest
    await expect(lit).toHaveText('6');
    expectInside(await box(page, '.patch-assign-says'), { x: 0, y: 0, ...SIDEWAYS }, 'what it says');

    // Well off them all: none, and the picker stays.
    await touch('touchMove', x6, y + 90);
    await expect(lit).toHaveCount(0);
    await touch('touchEnd');
    await expect(picker).toBeVisible();
    expect(await filled()).toEqual([]);

    await touch('touchStart', x3, y);
    await touch('touchMove', x6, y);
    await touch('touchEnd');
    await expect(picker).toHaveCount(0);
    await expect.poll(filled).toEqual([6]);
});

test('the menu opens as columns over the view and closes again', async ({ page }) => {
    await openPhone(page);
    await page.locator('#hamburger').tap();
    const tops = await page.locator('.menu-label').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await expect(page.locator('#menu-about')).toBeInViewport();
    await page.locator('#hamburger').tap();
    await expect(page.locator('#menu-about')).toBeHidden();
});

test('Edit: what is edited stays while its parameters scroll beside it', async ({ page }) => {
    await page.setViewportSize(BARS);
    await openPhone(page);
    await page.evaluate(async () => {
        const { createPatch } = await import('/html/components/patch-model.js');
        const { openEdit } = await import('/html/components/edit-panel.js');
        openEdit(createPatch({ name: 'ONE', voice_data: btoa('\u0001'.repeat(128)) }));
    });
    await misc(page, 'edit');
    await page.locator('.edit-mode-btn[data-mode="params"]').tap();
    const play = page.locator('.edit-left button', { hasText: 'Play' });
    const before = await play.boundingBox();
    const right = page.locator('.edit-right');
    await right.evaluate((el) => { el.scrollTop = 1e6; });
    expect(await right.evaluate((el) => el.scrollTop)).toBeGreaterThan(200);
    expect(await play.boundingBox()).toEqual(before);
    expectInside(before, { x: 0, y: 0, ...BARS }, 'play');
    expect(await right.evaluate((el) => el.scrollWidth - el.clientWidth), 'nothing cut off sideways').toBeLessThanOrEqual(0);
    const op = page.locator('.dx7-op-section[open] .dx7-op-body').first();
    expect(await op.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test('eight tracks on the Scope are all on screen', async ({ page }) => {
    await page.setViewportSize(BARS);
    await openPhone(page);
    await page.evaluate(() => {
        for (let s = 0; s < 8; s++) window.__opDock._voiceBank._assignToSlot(s, { name: 'V' + s, voiceData: btoa('\u0001'.repeat(155)) });
    });
    await misc(page, 'scope');
    await expect(page.locator('.scope-card')).toHaveCount(8);
    for (const b of await page.locator('.scope-card').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
        expectInside(b, { x: 48, y: 36, width: BARS.width - 48, height: BARS.height - 36 }, 'card');
    }
});

test('dialogs fit a low screen: closed at the top, the last button within reach', async ({ page }) => {
    await page.setViewportSize(BARS);
    await openPhone(page);
    await seed(page);
    for (const [item, last] of [['projects', '.project-actions button'], ['share', '.share-go'], ['collab', '.collab-join-btn'],
        ['contact', '.modal-body button'], ['storage', '.modal-body > :last-child'], ['help', null]]) {
        await page.evaluate((id) => document.getElementById('menu-' + id).click(), item);
        const dialog = page.locator('.modal-dialog:visible');
        await expect(dialog, item).toHaveCount(1);
        expectInside(await dialog.boundingBox(), { x: 0, y: 0, ...BARS }, item);
        if (last) {
            const end = dialog.locator(last).last();
            await end.scrollIntoViewIfNeeded();
            expectInside(await end.boundingBox(), await dialog.boundingBox(), item + ': last');
        }
        await dialog.locator('.modal-close').tap();
        await expect(dialog, item).toHaveCount(0);
    }
});

test('with the phone’s keyboard open a dialog keeps to what is left, the field in sight', async ({ page }) => {
    await openPhone(page);
    await page.evaluate(() => document.getElementById('menu-collab').click());
    const dialog = page.locator('.modal-dialog:visible'), field = page.locator('.collab-code-input');
    const whole = await dialog.boundingBox();
    await field.focus();
    // No browser here has such a keyboard: what the page hears of one is this.
    const keyboard = (height) => page.evaluate((h) => {
        if (h) Object.defineProperty(window.visualViewport, 'height', { get: () => window.innerHeight - h, configurable: true });
        else delete window.visualViewport.height;
        window.visualViewport.dispatchEvent(new Event('resize'));
    }, height);
    await keyboard(210);
    const low = await dialog.boundingBox();
    expectInside(low, { x: 0, y: 0, width: SIDEWAYS.width, height: SIDEWAYS.height - 210 }, 'dialog');
    expectInside(await field.boundingBox(), low, 'field');
    await field.fill('abc');
    await keyboard(0);
    expect(await dialog.boundingBox()).toEqual(whole);
    await expect(field).toHaveValue('abc');
});

test('the tour fits, lights the tab it is about, and speaks of tapping', async ({ page }) => {
    await page.setViewportSize(BARS);
    await openPhone(page);
    await seed(page);
    await page.evaluate(() => document.getElementById('menu-restart-tutorial').click());
    const lit = [null, '.hamburger', '.hamburger', '.dock-tab-canvas', '.dock-tab-pianoroll', '.dock-tab-section', '.dock-tab-misc'];
    for (const [i, sel] of lit.entries()) {
        await expect(page.locator('#tutorial-step-indicator')).toHaveText(`Step ${i + 1} of ${lit.length}`);
        expectInside(await box(page, '.tutorial-dialog'), { x: 48, y: 0, width: BARS.width - 48, height: BARS.height }, 'step ' + (i + 1));
        await expect(page.locator('#tutorial-description')).not.toContainText(/click/i);
        // Nothing lies over it: neither the tour's shade nor the top line over ×.
        const onTop = (s) => page.evaluate((q) => {
            const el = document.querySelector(q), r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }, s);
        if (sel) expect(await onTop(sel), sel).toBe(true);
        expect(await onTop('#tutorial-close')).toBe(true);
        await page.locator('#tutorial-next').tap();
    }
    await expect(page.locator('#tutorial-modal')).toBeHidden();
});

test.describe('not a phone', () => {
    test.use({ viewport: { width: 1024, height: 768 }, isMobile: true, hasTouch: true });
    test('a tablet keeps the desktop page, also with its keyboard up', async ({ page }) => {
        await page.goto('/index.html');
        await expect(page.locator('.dock-split')).toBeVisible();
        await page.setViewportSize({ width: 1024, height: 420 });
        await expect(page.locator('.hamburger')).toBeHidden();
        await expect(page.locator('.dock-tab-piece')).toHaveCount(0);
    });
});
