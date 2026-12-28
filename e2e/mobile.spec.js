// The phone layout and touch, held sideways; upright at the end. The app has a separate mobile layout —
// fixed full-screen dock, icon tabs, one-octave keyboard — and none of it is
// exercised anywhere else: the rest of the suite runs a desktop viewport, and
// the unit harness has neither layout nor TouchEvent. Both bugs this file
// pins down (inverted keyboard, clip drag crashing on touchend) were invisible
// to every other test.

import { test, expect } from './fixtures.js';

test.use({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
});

/**
 * Boot on mobile. openApp() waits for a visible keyboard, but the mobile
 * default tab (Canvas) keeps it hidden — wait for the icon tab strip instead.
 */
async function openMobile(page) {
    await page.goto('/index.html');
    await expect(page.locator('.dock-tab', { hasText: 'Section' })).toBeVisible();
}

/** One pattern, one track, one clip at the top of the section. */
async function seedSection(page) {
    await page.evaluate(async () => {
        const pm = await import('/html/components/project-model.js');
        const dock = window.__opDock;
        const pattern = dock._session.createPattern({ name: 'Pat', measures: 1 }, 'e2e');
        dock._session.update((project, section) => {
            const track = pm.createTrack({ name: 'T', slot: 0 });
            project.tracks.push(track);
            pm.addClip(project, section, {
                patternId: pattern.id, trackId: track.id, startCol: 0, repeats: 1,
            });
        }, 'e2e');
        dock._sectionEditor.render();
    });
}

/** A finger swipe via CDP — Playwright's tap() cannot express a drag. */
async function touchSwipe(page, from, to, steps = 12) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }],
        });
        await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
}

function clips(page) {
    return page.evaluate(() =>
        window.__opDock._session.getSection().clips.map((c) => ({ start: c.startCol, repeats: c.repeats })));
}

test.describe('mobile', () => {
    test('Section editor fits the screen with a long section', async ({ page }) => {
        await openMobile(page);
        await seedSection(page);
        await page.evaluate(async () => {
            const pm = await import('/html/components/project-model.js');
            const dock = window.__opDock;
            const pattern = dock._session.createPattern({ name: 'Far', measures: 1 }, 'e2e');
            dock._session.update((project, section) => {
                pm.addClip(project, section, {
                    patternId: pattern.id, trackId: project.tracks[0].id,
                    startCol: 200 * 16, repeats: 1,
                });
            }, 'e2e');
            dock._sectionEditor.render();
        });
        await page.locator('.dock-tab', { hasText: 'Section' }).click();
        await expect(page.locator('.section-editor')).toBeVisible();

        // The mobile face of the stranding bug: before the width:100% fix,
        // one small clip was enough to put Play at x=-258 on an upright screen.
        // Time runs down now, so a long section is tall, not wide — the
        // grid must take that height and scroll it.
        const l = await page.evaluate(() => {
            const x = (sel) => Math.round(document.querySelector(sel).getBoundingClientRect().x);
            const grid = document.querySelector('.section-grid');
            return {
                toolbar: x('.section-toolbar button'),
                ruler: x('.section-ruler'),
                editorW: Math.round(document.querySelector('.section-editor').getBoundingClientRect().width),
                gridScrolls: grid.scrollHeight > grid.clientHeight,
            };
        });
        expect(l.toolbar).toBeGreaterThanOrEqual(0);
        expect(l.ruler).toBeGreaterThanOrEqual(0);
        expect(l.editorW).toBeLessThanOrEqual(844);
        expect(l.gridScrolls).toBe(true);
    });

    test('a tap places a clip, a swipe scrolls the grid', async ({ page }) => {
        await openMobile(page);
        await seedSection(page);
        await page.locator('.dock-tab', { hasText: 'Section' }).click();
        await expect(page.locator('.section-clip')).toBeVisible();

        // Selecting the clip selects its pattern; a tap further down the
        // lane places that pattern again (bar 4 — the clip holds bar 1).
        await page.locator('.section-clip').first().tap();
        const lane = await page.locator('.section-lane').first().boundingBox();
        await page.touchscreen.tap(lane.x + lane.width / 2, lane.y + 150);
        await expect.poll(() => clips(page)).toHaveLength(2);

        // The swipe goes down the **ruler** column, and is measured from the
        // grid's own box rather than from a fixed offset below the lane.
        //
        // Both details matter. A drag that starts on a lane is a clip
        // gesture — the editor calls preventDefault so dragging a clip does
        // not scroll the page — so it never scrolls the grid; only the
        // ruler (and bare grid) is free for it. And the offsets this test
        // used to swipe between were outside the grid entirely as soon as
        // anything above the editor grew by a few pixels, which made it look
        // like a scrolling regression twice over when it was arithmetic.
        const grid = page.locator('.section-grid');
        const box = await grid.boundingBox();
        const x = box.x + 8;                       // the bar-number gutter
        const before = await grid.evaluate((el) => el.scrollTop);
        await touchSwipe(page,
            { x, y: box.y + box.height - 30 },
            { x, y: box.y + 60 });
        expect(await grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
    });

    test('a touch-drag moves a clip and does not throw', async ({ page }) => {
        // pointer() used to read e.touches[0] on touchend, where the list is
        // empty — every drag crashed at the commit step and the clip snapped
        // back. The fixture's pageerror guard doubles as the crash assertion.
        await openMobile(page);
        await seedSection(page);
        await page.locator('.dock-tab', { hasText: 'Section' }).click();
        await expect(page.locator('.section-clip')).toBeVisible();

        const clip = await page.locator('.section-clip').first().boundingBox();
        await touchSwipe(page,
            { x: clip.x + clip.width / 2, y: clip.y + clip.height / 2 },
            { x: clip.x + clip.width / 2, y: clip.y + clip.height / 2 + 97 });

        // 97px down at 48px/measure, snapped to the bar: two bars = 32 cols.
        await expect.poll(() => clips(page)).toEqual([{ start: 32, repeats: 1 }]);
    });

    // A phone cannot usefully drag the playhead's header marker, so the
    // mobile row has two buttons that move the step-record cursor instead.
    test('the step nudge buttons fit the row and move the record cursor', async ({ page }) => {
        await openMobile(page);
        await page.locator('.dock-tab-pianoroll').click();

        const back = page.locator('.kb-btn-step-nudge', { hasText: '« Step' });
        const fwd = page.locator('.kb-btn-step-nudge', { hasText: 'Step »' });
        await expect(back).toBeVisible();
        await expect(fwd).toBeVisible();
        for (const b of [back, fwd]) {
            const box = await b.boundingBox();
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(844);
        }
        await expect(fwd).toBeDisabled();

        const cursor = () => page.evaluate(() => window.__opDock._pianoroll.getStepCursor());
        await page.locator('.transport-record').tap();  // clock stopped: a step record
        await expect(fwd).toBeEnabled();
        expect(await cursor()).toBe(0);

        await fwd.tap();
        await fwd.tap();
        expect(await cursor()).toBe(2);                 // default step: a sixteenth
        await back.tap();
        expect(await cursor()).toBe(1);
        await back.tap();
        await back.tap();
        expect(await cursor()).toBe(15);                // wrapped to the pattern end
    });
});

test('the tracker fills the dock and every track can be scrolled to', async ({ page }) => {
    await openMobile(page);
    // Eight tracks, each with a chord so expanded lanes make the grid wide.
    await page.evaluate(async () => {
        const pm = await import('/html/components/project-model.js');
        const dock = window.__opDock;
        const pattern = dock._session.createPattern({ name: 'Wide', notes: [
            { midi: 60, start: 0, dur: 4 }, { midi: 64, start: 0, dur: 4 }, { midi: 67, start: 0, dur: 4 },
        ] }, 'e2e');
        dock._session.update((project, section) => {
            for (let slot = 0; slot < 8; slot++) {
                const track = pm.createTrack({ name: 'T' + slot, slot });
                project.tracks.push(track);
                pm.addClip(project, section, { patternId: pattern.id, trackId: track.id, startCol: 0, repeats: 1 });
            }
        }, 'e2e');
    });
    await page.locator('.dock-tab-tracker').tap();
    await page.locator('.tracker-pane-keys').tap();      // the controls stand beside the grid
    await expect(page.locator('.tracker-container')).toBeVisible();

    const m = await page.evaluate(() => {
        const panel = document.querySelector('.dock-panel-tracker').getBoundingClientRect();
        const container = document.querySelector('.tracker-container').getBoundingClientRect();
        const scroll = document.querySelector('.tracker-scroll');
        const inner = document.querySelector('.tracker-inner');
        scroll.scrollLeft = 1e6;                       // as far right as it goes
        const maxLeft = scroll.scrollLeft;
        return {
            gapLeft: container.left - panel.left,
            containerW: container.width,
            panelW: panel.width,
            scrollW: scroll.scrollWidth,
            innerW: inner.getBoundingClientRect().width,
            reachable: maxLeft + scroll.clientWidth,
        };
    });
    // Not centred with stranded edges: the container sits at the panel's
    // left edge and takes its width; the grid scrolls inside it.
    expect(m.gapLeft).toBeLessThanOrEqual(1);
    expect(Math.abs(m.containerW - m.panelW)).toBeLessThanOrEqual(1);
    expect(m.innerW).toBeGreaterThan(m.panelW, 'the seed really overflows');
    expect(m.scrollW).toBeGreaterThanOrEqual(m.innerW - 1);
    expect(m.reachable).toBeGreaterThanOrEqual(m.innerW - 1, 'track 8 is reachable');
});

const AM = '/html/synth/audio-manager.js';

async function seed(page, n = 2) {
    await page.evaluate(async ([url, n]) => {
        const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
        for (let s = 0; s < n; s++) {
            const v = Array.from(syx.slice(6 + s * 128, 6 + s * 128 + 128));
            window.__opDock._voiceBank._assignToSlot(s, {
                name: 'V' + s, voiceData: btoa(String.fromCharCode(...v)),
            });
        }
        await (await import(url)).acquire();
    }, [AM, n]);
}
const play = (page, ch, note, vel = 127) => page.evaluate(async ([url, ch, note, vel]) =>
    (await import(url)).playNoteOnChannel(ch, note, vel), [AM, ch, note, vel]);
const level = (loc) => loc.evaluate((el) => parseFloat(el.style.getPropertyValue('--lvl')) || 0);

// The metering work, on a phone (P5). The desktop side is e2e/meters.spec.js
// and e2e/scope.spec.js; what is different here is where things go on a
// low screen, and that the Scope is a page.
test.describe('metering on a phone', () => {
    test('a clipped strip clears by tapping its meter, not only the light', async ({ page }) => {
        await openMobile(page);
        await seed(page, 1);
        await page.locator('.dock-tab-mixer').tap();

        const meter = page.locator('.voicebank-item').first().locator('.meter-wrap');
        for (const n of [48, 52, 55, 60, 64, 67, 72, 76, 79, 84]) await play(page, 0, n);
        await expect(meter).toHaveClass(/clipped/, { timeout: 5000 });

        // The light is 7px across; the bar beside it is the finger's target.
        await meter.locator('.meter').tap();
        await expect(meter).not.toHaveClass(/clipped/);
    });

    test('the Scope is a page of cards that fill it', async ({ page }) => {
        await openMobile(page);
        await seed(page, 3);
        await page.locator('.dock-tab-misc').tap();
        await page.locator('.dock-tab-scope').tap();

        const cards = page.locator('.scope-card');
        await expect(cards).toHaveCount(3);
        const box = await cards.first().boundingBox();
        expect(box.height).toBeGreaterThan(150, 'the cards share the page, not a strip at the top');
        const boxes = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().y));
        expect(new Set(boxes).size).toBe(1);             // three side by side

        await play(page, 1, 60);
        await expect(page.locator('.scope-card[data-slot="1"]')).toHaveClass(/live/, { timeout: 5000 });
    });
});

// Upright, for whoever wants portrait: rows instead of strips, one octave.
test.describe('upright', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('the one-octave keyboard is a piano, not an inversion of one', async ({ page }) => {
        await openMobile(page);
        await page.locator('.dock-tab-pianoroll').click();

        // White keys were height:100% against a min-height-only (indefinite)
        // parent, so they collapsed to 20px while the black keys stood 50px —
        // black keys taller than white, floating below the keyboard.
        const kb = await page.evaluate(() => {
            const white = document.querySelector('.key.white').getBoundingClientRect();
            const black = document.querySelector('.key.black').getBoundingClientRect();
            return {
                whiteH: white.height, blackH: black.height,
                blackInsideWhite: black.y >= white.y - 1 && black.y + black.height <= white.y + white.height + 1,
            };
        });
        expect(kb.whiteH).toBeGreaterThan(kb.blackH);
        expect(kb.blackInsideWhite).toBe(true);
    });

    // The keyboard used to live in the Pattern panel alone, so the Tracker had
    // no way to enter a note on a phone. It now moves with the tab.
    test('the keyboard shows under the Tracker and a key enters a note', async ({ page }) => {
        await openMobile(page);
        await seedSection(page);
        await page.locator('.dock-tab-tracker').tap();
        await expect(page.locator('.tracker-container')).toBeVisible();

        // The handheld controls have the place until the switch is tapped.
        const kb = page.locator('.dock-panel-tracker .keyboard-wrapper');
        await expect(kb).toBeHidden();
        await page.locator('.tracker-pane-keys').tap();
        await expect(kb).toBeVisible();
        const m = await page.evaluate(() => {
            const panel = document.querySelector('.dock-panel-tracker').getBoundingClientRect();
            const grid = document.querySelector('.tracker-container').getBoundingClientRect();
            const keys = document.querySelector('.dock-panel-tracker .keyboard').getBoundingClientRect();
            const white = document.querySelector('.dock-panel-tracker .key.white').getBoundingClientRect();
            return {
                gridBottom: grid.bottom, keysTop: keys.top, keysBottom: keys.bottom,
                panelBottom: panel.bottom, keysH: keys.height, whiteH: white.height,
            };
        });
        expect(m.gridBottom).toBeLessThanOrEqual(m.keysTop + 1, 'the grid gives way to the keys');
        expect(m.keysBottom).toBeLessThanOrEqual(m.panelBottom + 1, 'the keys are on screen');
        expect(m.keysH).toBeGreaterThan(40);
        expect(m.whiteH).toBeGreaterThan(40, 'the white keys have their height here too');

        // The cursor starts at the clip's first row: a tapped key is an entry.
        await page.locator('.dock-panel-tracker .key.white').first().tap();
        const notes = await page.evaluate(() =>
            Object.values(window.__opDock._session.get().patterns)[0].notes.map((n) => n.midi));
        expect(notes).toEqual([36]);                                  // C2: the octave row opens on 2

        // Back on the Pattern tab the keyboard is there instead — one set of keys.
        await page.locator('.dock-tab-pianoroll').tap();
        await expect(page.locator('.dock-panel-pianoroll .keyboard-wrapper')).toBeVisible();
        expect(await page.locator('.keyboard').count()).toBe(1);
    });

    test('the master meter is a line across the foot of the transport bar', async ({ page }) => {
        await openMobile(page);
        await seed(page, 1);

        const master = page.locator('.transport-meter');
        const bar = page.locator('.transport-bar');
        await expect(master).toBeVisible();

        const [m, b] = await Promise.all([master.boundingBox(), bar.boundingBox()]);
        expect(m.width).toBeGreaterThan(b.width * 0.9, 'it spans the bar');
        expect(m.height).toBeLessThan(12, 'and costs a line, not a row');
        expect(Math.round(m.y + m.height)).toBeLessThanOrEqual(Math.round(b.y + b.height) + 1);
        // The bar itself stays one row of controls plus that line.
        expect(b.height).toBeLessThan(60);

        await play(page, 0, 60);
        await expect.poll(() => level(master), { timeout: 5000 }).toBeGreaterThan(0.2);
    });

    test('a Mixer row carries its record light and a meter lying down', async ({ page }) => {
        await openMobile(page);
        await seed(page, 2);
        await page.locator('.dock-tab-mixer').tap();

        const row = page.locator('.voicebank-item').first();
        await expect(row.locator('.voicebank-record')).toBeVisible();
        const meter = row.locator('.meter-wrap');
        await expect(meter).toBeVisible();
        await expect(meter).toHaveClass(/meter-h/);

        const box = await meter.boundingBox();
        expect(box.width).toBeGreaterThan(box.height, 'lying down with the fader');

        await play(page, 0, 60);
        await expect.poll(() => level(meter), { timeout: 5000 }).toBeGreaterThan(0.2);
    });

    test('the Mixer is rows filling the panel, and the fader drags sideways', async ({ page }) => {
        await openMobile(page);
        await page.evaluate(() => window.__opDock._voiceBank._assignToSlot(0,
            { name: 'ROW', voiceData: new Uint8Array(155).fill(1), patchId: null }));
        await page.locator('.dock-tab-mixer').click();

        const boxes = await page.locator('.voicebank-item').evaluateAll((els) =>
            els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })));
        expect(boxes).toHaveLength(8);
        // Stacked: one column, each strip the panel's width, top to bottom.
        for (let i = 1; i < 8; i++) expect(boxes[i].y).toBeGreaterThan(boxes[i - 1].y);
        expect(new Set(boxes.map((b) => Math.round(b.x))).size).toBe(1);
        expect(boxes[0].w).toBeGreaterThan(300);
        // ...and they use the height: the last row ends near the panel's bottom.
        const panel = await page.locator('.dock-panel-mixer').boundingBox();
        expect(boxes[7].y + boxes[7].h).toBeGreaterThan(panel.y + panel.height * 0.8);

        // The fader lies down; a quarter of the way along is a quarter volume.
        const f = await page.locator('.voicebank-fader').first().boundingBox();
        expect(f.width).toBeGreaterThan(f.height * 4);
        await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
        await page.mouse.down();
        await page.mouse.move(f.x + f.width / 4, f.y + f.height / 2, { steps: 4 });
        await page.mouse.up();
        await expect(page.locator('.voicebank-vol').first()).toHaveText('32');
    });

    test('fits one row, with Edit / Scope / Device / Log under Misc', async ({ page }) => {
        await openMobile(page);

        // Every tab in the bar on one line — Mute used to wrap onto a second.
        const tops = await page.locator('.dock-tabs > .dock-tab').evaluateAll((els) =>
            els.filter((el) => el.offsetParent).map((el) => Math.round(el.getBoundingClientRect().top)));
        expect(tops.length).toBe(8);
        expect(new Set(tops).size, 'all tabs on one row').toBe(1);
        await expect(page.locator('.dock-tabs > .dock-tab-stop')).toBeVisible();

        // The four live in the menu, closed until Misc is tapped.
        for (const cls of ['edit', 'scope', 'device', 'log']) {
            await expect(page.locator(`.dock-misc-menu .dock-tab-${cls}`)).toBeHidden();
        }
        const misc = page.locator('.dock-tab-misc');
        await misc.tap();
        await expect(page.locator('.dock-misc-menu')).toBeVisible();

        // Picking one shows its panel, closes the menu and lights Misc.
        await page.locator('.dock-misc-menu .dock-tab-log').tap();
        await expect(page.locator('.dock-misc-menu')).toBeHidden();
        await expect(page.locator('.dock-panel-log')).toHaveClass(/active/);
        await expect(misc).toHaveClass(/active/);

        // Leaving for a bar tab unlights it; a tap outside closes an open menu.
        await page.locator('.dock-tab', { hasText: 'Section' }).tap();
        await expect(misc).not.toHaveClass(/active/);
        await misc.tap();
        await expect(page.locator('.dock-misc-menu')).toBeVisible();
        await page.locator('.dock-tab', { hasText: 'Mixer' }).tap();
        await expect(page.locator('.dock-misc-menu')).toBeHidden();
    });
});
