// Undo as the user drives it: Ctrl+Z in the roll and the Tracker, the menu,
// a removed track, and the places where Ctrl+Z belongs to someone else.
import { test, expect, openApp, openRollTab, openMixerTab } from './fixtures.js';

const project = (page, fn) => page.evaluate(`(${fn})(window.__opProject.get())`);
const notes = (page) => project(page, (p) => Object.values(p.patterns).flatMap(x => x.notes).map(n => n.midi).sort());

async function seed(page) {
    await page.evaluate(async () => {
        const M = await import('/html/components/project-model.js');
        const pattern = window.__opProject.createPattern({ name: 'Riff', notes: [{ midi: 60, start: 0, dur: 4 }] }, 'e2e');
        window.__opProject.update((project, section) => {
            const track = M.createTrack({ name: 'Keys', slot: 0, voiceData: btoa('\x01'.repeat(128)) });
            project.tracks.push(track);
            M.addClip(project, section, { trackId: track.id, patternId: pattern.id, startCol: 0 });
        }, 'e2e', 'tracks');
    });
}

test('a drawn note, by keyboard and by menu', async ({ page }) => {
    await openApp(page);
    await seed(page);
    await openRollTab(page);
    const box = await page.locator('.pianoroll-canvas').boundingBox();
    await page.mouse.click(box.x + 36 + 5.5 * 30, box.y + 14 + 2.5 * 20);     // midi 82
    await expect.poll(() => notes(page)).toEqual([60, 82]);

    await page.keyboard.press('Control+z');
    expect(await notes(page)).toEqual([60]);
    await page.keyboard.press('Control+Shift+z');
    expect(await notes(page)).toEqual([60, 82]);

    await page.locator('[data-menu="history"] .menu-label').click();
    await expect(page.locator('#menu-undo')).toContainText('Undo notes in Riff');
    await expect(page.locator('#menu-redo')).toBeDisabled();
    await page.locator('#menu-undo').click();
    expect(await notes(page)).toEqual([60]);
    expect(await page.evaluate(() => window.__opDock._pianoroll.getNotes().length)).toBe(1);
});

test('typed in the Tracker, undone before the typing pause is over', async ({ page }) => {
    await openApp(page);
    await seed(page);
    await page.locator('.dock-tab-tracker').click();
    await page.locator('.tracker-canvas').click({ position: { x: 40, y: 4 * 16 + 8 } });
    await page.keyboard.press('KeyQ');
    await expect.poll(async () => (await notes(page)).length).toBe(2);
    await page.keyboard.press('Control+z');
    expect(await notes(page)).toEqual([60]);
    // Nothing comes back when the pause would have ended.
    await page.waitForTimeout(1500);
    expect(await notes(page)).toEqual([60]);
});

test('typed notes go one by one; after a change in the Section they go together', async ({ page }) => {
    await openApp(page);
    await seed(page);
    await page.locator('.dock-tab-tracker').click();
    const canvas = page.locator('.tracker-canvas');
    for (const [row, key] of [[4, 'KeyQ'], [6, 'KeyW'], [8, 'KeyE']]) {
        await canvas.click({ position: { x: 40, y: row * 16 + 8 } });
        await page.keyboard.press(key);
    }
    const count = async () => (await notes(page)).length;
    expect(await count()).toBe(4);
    await page.keyboard.press('Control+z');
    expect(await count()).toBe(3);
    await page.keyboard.press('Control+z');
    expect(await count()).toBe(2);
    await page.keyboard.press('Control+y');
    await page.keyboard.press('Control+y');
    expect(await count()).toBe(4);

    const start = () => project(page, (p) => p.sections[0].clips[0].startCol);
    await page.evaluate(() => { window.__opProject.update((p, s) => { s.clips[0].startCol = 16; }, 'section-editor'); });
    await page.keyboard.press('Control+z');
    expect([await start(), await count()]).toEqual([0, 4]);
    await page.keyboard.press('Control+z');
    expect(await count()).toBe(1);
});

test('a sound removed in the Mixer comes back on its strip', async ({ page }) => {
    await openApp(page);
    await seed(page);
    await openMixerTab(page);
    const before = await project(page, (p) => JSON.stringify([p.tracks, p.sections]));
    page.once('dialog', d => d.accept());
    await page.locator('.voicebank-item').first().locator('.voicebank-remove').click();
    expect(await project(page, (p) => !!p.tracks[0].voiceData)).toBe(false);
    await expect(page.locator('.voicebank-remove')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    expect(await project(page, (p) => JSON.stringify([p.tracks, p.sections]))).toBe(before);
    await expect(page.locator('.voicebank-remove')).toHaveCount(1);
});

test('in a text field Ctrl+Z is the field\'s own', async ({ page }) => {
    await openApp(page);
    await seed(page);
    await page.waitForTimeout(50);
    await page.locator('.transport-bpm, .transport-bar input[type="number"]').first().focus();
    await page.keyboard.press('Control+z');
    expect(await notes(page)).toEqual([60]);
});

test('the whole project an octave up and down from the menu; what was just typed is a step of its own', async ({ page }) => {
    await openApp(page);
    await seed(page);
    await page.locator('.dock-tab-tracker').click();
    await page.locator('.tracker-canvas').click({ position: { x: 40, y: 4 * 16 + 8 } });
    await page.keyboard.press('KeyQ');
    await expect.poll(async () => (await notes(page)).length).toBe(2);
    const before = await notes(page);
    const moved = (by) => before.map(m => m + by);
    const file = async (id) => {
        await page.locator('[data-menu="file"] .menu-label').click();
        await page.locator(id).click();
    };
    await file('#menu-octave-up');
    await expect.poll(() => notes(page)).toEqual(moved(12));
    expect(await page.evaluate(() => window.__opDock._pianoroll.getNotes().map(n => n.midi).sort())).toEqual(moved(12));
    await file('#menu-octave-down');
    await file('#menu-octave-down');
    await expect.poll(() => notes(page)).toEqual(moved(-12));
    for (const by of [0, 12, 0]) {
        await page.keyboard.press('Control+z');
        expect(await notes(page)).toEqual(moved(by));
    }
    await page.keyboard.press('Control+z');
    expect(await notes(page)).toEqual([60]);
});
