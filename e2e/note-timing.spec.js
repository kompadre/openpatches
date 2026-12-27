// Ratchets and nudged notes, in both editors: set, seen on the note, undone,
// saved, and struck that often by the engine.

import { test, expect, openApp } from './fixtures.js';

// The Pattern editor's grid, as in pianoroll.spec.js.
const LABEL_W = 36, COL_W = 30, ROW_H = 20, HEADER_H = 14, TOP_MIDI = 84;

async function seed(page, notes) {
    await page.evaluate(async (notes) => {
        const M = await import('/html/components/project-model.js');
        const pattern = window.__opProject.createPattern({ name: 'Riff', notes }, 'e2e');
        window.__opProject.update((project, section) => {
            const track = M.createTrack({ name: 'Keys', slot: 0 });
            project.tracks.push(track);
            M.addClip(project, section, { trackId: track.id, patternId: pattern.id, startCol: 0 });
        }, 'e2e');
        window.__opDock._pianoroll.switchToPattern(pattern.id);
    }, notes);
}
const notesOf = (page) => page.evaluate(() => Object.values(window.__opProject.get().patterns)
    .find(p => p.name === 'Riff').notes.map(({ lane, ...n }) => n));

test('Pattern editor: a click selects the note, the controls and Alt+arrows change it, undo takes it back', async ({ page }) => {
    await openApp(page);
    await seed(page, [{ midi: 76, start: 4, dur: 4 }]);
    await page.locator('.dock-tab-pianoroll').click();
    const timing = page.locator('.pianoroll-controls .note-timing');
    await expect(timing.locator('.note-timing-hits')).toBeDisabled();

    // The note's middle, clear of its edges.
    const box = await page.locator('.pianoroll-canvas').boundingBox();
    await page.mouse.click(box.x + LABEL_W + 6 * COL_W, box.y + HEADER_H + (TOP_MIDI - 76) * ROW_H + ROW_H / 2);
    expect(await page.evaluate(() => window.__opDock._pianoroll.getSelectedNotes().length)).toBe(1);

    await timing.locator('.note-timing-hits').selectOption('4');
    await timing.locator('.note-timing-later').click();
    await expect(timing.locator('.note-timing-tick')).toHaveText('1');
    expect(await notesOf(page)).toEqual([{ midi: 76, start: 4, dur: 4, tick: 1, hits: 4 }]);

    // The end velocity, taken as typed; Enter gives the keys back to the grid.
    const end = timing.locator('.note-timing-end');
    await expect(end).toHaveAttribute('placeholder', '100');
    await end.pressSequentially('40');
    expect(await notesOf(page)).toEqual([{ midi: 76, start: 4, dur: 4, tick: 1, hits: 4, velEnd: 40 }]);
    await end.fill('');
    await end.press('Enter');
    expect(await notesOf(page)).toEqual([{ midi: 76, start: 4, dur: 4, tick: 1, hits: 4 }]);

    await page.locator('.note-timing-later').first().evaluate(b => b.blur());
    await page.keyboard.press('Alt+ArrowRight');
    await page.keyboard.press('Alt+ArrowUp');
    expect(await notesOf(page)).toEqual([{ midi: 76, start: 4, dur: 4, tick: 2, hits: 5 }]);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Alt+ArrowLeft');
    expect(await notesOf(page)).toEqual([{ midi: 76, start: 3, dur: 4, tick: 5, hits: 5 }]);

    for (let i = 0; i < 10 && (await notesOf(page))[0]?.hits; i++) await page.keyboard.press('Control+z');
    expect(await notesOf(page)).toEqual([{ midi: 76, start: 4, dur: 4 }]);
});

test('Tracker: the cell under the cursor, by keys and by controls; the row is the limit', async ({ page }) => {
    await openApp(page);
    await seed(page, [{ midi: 60, start: 0, dur: 4 }, { midi: 67, start: 8, dur: 4 }]);
    await page.locator('.dock-tab-tracker').click();
    await page.locator('.tracker-canvas').click({ position: { x: 50, y: 8 } });
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('Alt+ArrowRight');
    const timing = page.locator('.tracker-controls .note-timing');
    await expect(timing.locator('.note-timing-tick')).toHaveText('2');
    await expect(timing.locator('.note-timing-hits')).toHaveValue('2');
    expect((await notesOf(page))[0]).toEqual({ midi: 60, start: 0, dur: 4, tick: 2, hits: 2 });

    await timing.locator('.note-timing-hits').selectOption('8');
    for (let i = 0; i < 5; i++) await timing.locator('.note-timing-later').click();
    expect((await notesOf(page))[0]).toEqual({ midi: 60, start: 0, dur: 4, tick: 5, hits: 8 });
    await expect(page.locator('.tracker-status')).toContainText('stays within the row');
    expect((await notesOf(page))[1]).toEqual({ midi: 67, start: 8, dur: 4 });
});

test('Tracker: a velocity on the OFF is where the hits end, and is what is played', async ({ page }) => {
    await page.addInitScript(() => {
        window.__vels = [];
        const post = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function (msg, ...rest) {
            if (msg && msg.type === 'midi' && (msg.data[0] & 0xf0) === 0x90) window.__vels.push(msg.data[2]);
            return post.call(this, msg, ...rest);
        };
    });
    await openApp(page);
    await seed(page, [{ midi: 60, start: 0, dur: 2, hits: 4 }]);
    await page.locator('.dock-tab-tracker').click();
    await page.locator('.tracker-canvas').click({ position: { x: 50, y: 2 * 16 + 8 } });
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Digit1');
    await page.keyboard.press('Digit0');
    await expect(page.locator('.tracker-status')).toContainText('End velocity 10');
    expect(await notesOf(page)).toEqual([{ midi: 60, start: 0, dur: 2, hits: 4, velEnd: 10 }]);
    await page.evaluate(() => { window.__vels.length = 0; window.__opDock._pianoroll.getTransport().play(); });
    await expect.poll(() => page.evaluate(() => window.__vels.slice(0, 4))).toEqual([100, 70, 40, 10]);
    await page.evaluate(() => window.__opDock._pianoroll.getTransport().stop());
});

test('playing: the engine is sent every hit ahead, evenly; Stop silences the rest', async ({ page }) => {
    await page.addInitScript(() => {
        window.__midi = [];
        const post = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function (msg, ...rest) {
            if (msg && msg.type === 'midi') window.__midi.push({ status: msg.data[0] & 0xf0, note: msg.data[1], time: msg.time });
            return post.call(this, msg, ...rest);
        };
    });
    await openApp(page);
    await seed(page, [{ midi: 60, start: 0, dur: 2, hits: 8 }]);
    const ons = () => page.evaluate(() => window.__midi.filter(m => m.status === 0x90 && m.note === 60).slice(0, 8).map(m => m.time));
    await page.evaluate(() => window.__opDock._pianoroll.getTransport().play());
    await expect.poll(async () => (await ons()).length).toBe(8);
    const [, a, b, c, , d, e, f] = await ons();             // the first of each row is for now, without a time
    const bpm = await page.evaluate(() => window.__opProject.get().bpm);
    for (const gap of [b - a, c - b, e - d, f - e]) expect(gap).toBeCloseTo(60 / bpm / 16, 4);
    expect(d - a).toBeCloseTo(60 / bpm / 4, 1);
    await page.evaluate(() => window.__opDock._pianoroll.getTransport().stop());
    const last = await page.evaluate(() => window.__midi.filter(m => m.note === 60).at(-1));
    expect(last.status).toBe(0x80);
    expect(last.time).toBeUndefined();
});

test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('both editors: tap a note, then the controls', async ({ page }) => {
        await page.goto('/index.html');
        await expect(page.locator('.dock-tab', { hasText: 'Section' })).toBeVisible();
        await seed(page, [{ midi: 76, start: 1, dur: 4 }]);
        await page.locator('.dock-tab-pianoroll').click();
        const box = await page.locator('.pianoroll-canvas').boundingBox();
        await page.touchscreen.tap(box.x + LABEL_W + 3 * COL_W, box.y + HEADER_H + (TOP_MIDI - 76) * ROW_H + ROW_H / 2);
        await page.locator('.pianoroll-more').click();
        const roll = page.locator('.pianoroll-more-menu .note-timing');
        await roll.locator('.note-timing-hits').selectOption('3');
        await roll.locator('.note-timing-later').tap();
        expect(await notesOf(page)).toEqual([{ midi: 76, start: 1, dur: 4, tick: 1, hits: 3 }]);

        await page.locator('.dock-tab-tracker').click();
        await page.locator('.tracker-canvas').tap({ position: { x: 50, y: 24 } });
        const tracker = page.locator('.tracker-controls .note-timing');
        await tracker.locator('.note-timing-later').tap();
        await tracker.locator('.note-timing-hits').selectOption('1');
        expect(await notesOf(page)).toEqual([{ midi: 76, start: 1, dur: 4, tick: 2 }]);
    });
});
