// The Tracker's handheld controls under real fingers: two at once, held, and
// rolling from one arm of the D-pad to the next.

import { test, expect } from './fixtures.js';

const SIDEWAYS = { width: 844, height: 390 };
const UPRIGHT = { width: 390, height: 844 };
test.use({ viewport: SIDEWAYS, isMobile: true, hasTouch: true });

async function openTracker(page) {
    await page.goto('/index.html');
    await expect(page.locator('.dock-tab-tracker')).toBeVisible();
    await page.evaluate(async () => {
        const pm = await import('/html/components/project-model.js');
        const dock = window.__opDock, session = dock._session;
        dock._voiceBank._assignToSlot(0, { name: 'V', voiceData: btoa('\u0001'.repeat(155)) });
        const p = session.createPattern({ name: 'Pat', measures: 1, notes: [{ midi: 60, start: 0, dur: 2 }] }, 'e2e');
        session.update((pr, sec) => pm.addClip(pr, sec, { patternId: p.id, trackId: pr.tracks[0].id, startCol: 0, repeats: 1 }), 'e2e');
    });
    await page.locator('.dock-tab-tracker').tap();
    await expect(page.locator('.tracker-container')).toBeVisible();
}

const notes = (page) => page.evaluate(() =>
    Object.values(window.__opDock._session.get().patterns)[0].notes.map((n) => [n.midi, n.start]));
const cursor = (page) => page.evaluate(() => window.__opDock._tracker.getCursor().col);

/** Fingers by name: `down('a', '.tpad-a')`, `slide`; `lift` takes them all off. */
async function fingers(page) {
    const cdp = await page.context().newCDPSession(page);
    const on = new Map();
    let ids = 0;
    const centre = async (sel) => {
        const b = await page.locator(sel).boundingBox();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...on.values()] });
    return {
        async down(name, sel) { on.set(name, { ...await centre(sel), id: ids++ }); await send('touchStart'); },
        async slide(name, sel) { Object.assign(on.get(name), await centre(sel)); await send('touchMove'); },
        // All at once: the protocol does not lift one finger of several.
        async lift() { on.clear(); await send('touchEnd'); },
    };
}

test('A held with one thumb, the D-pad under the other: the note changes, the cursor stays', async ({ page }) => {
    await openTracker(page);
    const f = await fingers(page);
    await f.down('d', '.tpad-arm-down'); await f.lift();
    await f.down('d', '.tpad-arm-down'); await f.lift();
    expect(await cursor(page)).toBe(2);
    await f.down('a', '.tpad-a');
    await expect.poll(() => notes(page)).toHaveLength(2);
    const put = (await notes(page))[1][0];
    await f.down('d', '.tpad-arm-right');
    await f.slide('d', '.tpad-arm-up');
    await f.lift();
    expect(await notes(page)).toEqual([[60, 0], [put + 13, 2]]);
    expect(await cursor(page)).toBe(2);

    // B + A deletes; B alone, let go, does nothing to the notes.
    await f.down('b', '.tpad-b');
    await f.down('a', '.tpad-a');
    await f.lift();
    expect(await notes(page)).toEqual([[60, 0]]);
    await f.down('b', '.tpad-b');
    await f.down('d', '.tpad-arm-down');
    await f.lift();
    expect(await cursor(page)).toBe(18);
});

test('held, the D-pad repeats until let go; the thumb may roll to another arm', async ({ page }) => {
    await openTracker(page);
    const f = await fingers(page);
    await f.down('d', '.tpad-arm-down');
    await expect.poll(() => cursor(page)).toBeGreaterThan(5);
    await f.slide('d', '.tpad-arm-up');
    await expect(page.locator('.tpad-arm-up')).toHaveClass(/held/);
    await expect.poll(() => cursor(page)).toBe(0);
    await f.lift();
    await f.down('d', '.tpad-arm-down');
    await f.lift();
    const at = await cursor(page);
    await page.waitForTimeout(500);
    expect(await cursor(page)).toBe(at);
});

test('Start plays and stops; Undo takes the note back', async ({ page }) => {
    await openTracker(page);
    const small = (text) => page.locator('.tpad-small', { hasText: text });
    const stop = page.locator('.transport-stop');
    await small('Start').tap();
    await expect(stop).toBeEnabled();
    await small('Start').tap();
    await expect(stop).toBeDisabled();

    const f = await fingers(page);
    await f.down('d', '.tpad-arm-down'); await f.lift();
    await page.locator('.tpad-a').tap();
    expect(await notes(page)).toHaveLength(2);
    await small('Undo').tap();
    await expect.poll(() => notes(page)).toEqual([[60, 0]]);
    await small('Redo').tap();
    await expect.poll(() => notes(page)).toHaveLength(2);
});

test('the pad and the keyboard take turns, or neither; the choice is remembered', async ({ page }) => {
    await openTracker(page);
    const pad = page.locator('.tpad-cross'), keys = page.locator('.dock-panel-tracker .keyboard');
    const padBtn = page.locator('.tracker-pane-pad'), keysBtn = page.locator('.tracker-pane-keys');
    await expect(pad).toBeVisible();
    await expect(keys).toBeHidden();
    await keysBtn.tap();
    await expect(pad).toBeHidden();
    await expect(keys).toBeVisible();
    await page.locator('.dock-panel-tracker .key.white').first().tap();
    expect((await notes(page))[0]).toEqual([36, 0]);
    // Black keys measured in place: over the keys, not piled up at the left.
    const last = await page.locator('.dock-panel-tracker .key.black').last().boundingBox();
    expect(last.x).toBeGreaterThan(500);
    await keysBtn.tap();
    await expect(keys).toBeHidden();
    await expect(pad).toBeHidden();
    await page.reload();
    await page.locator('.dock-tab-tracker').tap();
    await expect(pad).toBeHidden();
    await padBtn.tap();
    await expect(pad).toBeVisible();

    // The Pattern editor's keyboard is its own matter.
    await page.locator('.dock-tab-pianoroll').tap();
    await expect(page.locator('.dock-panel-pianoroll .keyboard')).toBeVisible();
});

// 230 px: what Android's Chrome leaves with its bars on.
for (const size of [SIDEWAYS, { width: 667, height: 331 }, { width: 740, height: 230 }, UPRIGHT]) {
    test(`at ${size.width} × ${size.height} every button is on screen, none over another, with the grid in view`, async ({ page }) => {
        await page.setViewportSize(size);
        await openTracker(page);
        const boxes = await page.locator('.tpad-small, .tpad-btn, .tpad-cross').evaluateAll((els) =>
            els.map((e) => { const r = e.getBoundingClientRect(); return { what: e.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom, round: e.classList.contains('tpad-btn') }; }));
        expect(boxes).toHaveLength(13);
        for (const b of boxes) {
            expect(b.l, b.what).toBeGreaterThanOrEqual(0);
            expect(b.r, b.what).toBeLessThanOrEqual(size.width);
            expect(b.t, b.what).toBeGreaterThanOrEqual(36);
            expect(b.b, b.what).toBeLessThanOrEqual(size.height);
            expect(b.b - b.t, b.what).toBeGreaterThanOrEqual(size.height < 300 ? 26 : 32);
        }
        // (A and B are round and diagonal: their boxes may touch corners.)
        for (const p of boxes) for (const q of boxes) {
            if (p === q || (p.round && q.round)) continue;
            expect(p.l < q.r - 1 && q.l < p.r - 1 && p.t < q.b - 1 && q.t < p.b - 1, `${p.what} over ${q.what}`).toBe(false);
        }
        const grid = await page.locator('.tracker-scroll').boundingBox();
        expect(grid.width).toBeGreaterThan(300);
        expect(grid.height).toBeGreaterThan(Math.min(200, size.height / 2));
        for (const b of boxes) expect(b.r <= grid.x + 1 || b.l >= grid.x + grid.width - 1 || b.t >= grid.y + grid.height - 1, b.what).toBe(true);
    });
}
