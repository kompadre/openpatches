// Transposing the project from the Piece panel: heard, not written; the keys
// played by hand go along, drums do not.

import { test, expect, openApp } from './fixtures.js';

async function seed(page) {
    await page.evaluate(async () => {
        const M = await import('/html/components/project-model.js');
        window.__opProject.update((project, section) => {
            for (const extra of [{ name: 'Keys', slot: 0, voiceData: btoa('\x01'.repeat(128)) }, { name: 'Kit', slot: 1, engine: 'percussion' }]) {
                const track = M.createTrack(extra);
                project.tracks.push(track);
                const pattern = M.addPattern(project, { name: extra.name, notes: [{ midi: 60, start: 0, dur: 4 }] });
                M.addClip(project, section, { trackId: track.id, patternId: pattern.id, startCol: 0 });
            }
        }, 'e2e');
    });
}

test('set in the Piece panel, heard on the tracks and the keys, undone', async ({ page }) => {
    await page.addInitScript(() => {
        window.__on = [];
        const post = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function (msg, ...rest) {
            if (msg && msg.type === 'midi' && (msg.data[0] & 0xe0) === 0x80) {
                const on = (msg.data[0] & 0x10) && msg.data[2] > 0;
                window.__on.push([on ? 'on' : 'off', msg.data[0] & 15, msg.data[1]]);
            }
            return post.call(this, msg, ...rest);
        };
    });
    await openApp(page);
    await seed(page);
    const sel = page.locator('.section-transpose');
    await expect(sel).toHaveValue('0');
    await expect(sel.locator('option')).toHaveCount(49);
    await sel.selectOption('3');
    expect(await page.evaluate(() => window.__opProject.get().transpose)).toBe(3);

    // The arrow keys go on from one value to the next.
    await sel.focus();
    await page.keyboard.press('ArrowDown');
    await expect(sel).toHaveValue('2');
    await page.keyboard.press('ArrowDown');
    await expect(sel).toHaveValue('1');
    // Quick changes are one step to undo, slower ones several.
    for (let i = 0; i < 3 && await sel.inputValue() !== '0'; i++) await page.keyboard.press('Control+z');
    await expect(sel).toHaveValue('0');
    await sel.selectOption('3');

    const sent = (kind) => page.evaluate((k) => [...new Set(window.__on.filter(e => e[0] === k).map(e => e[1] + ':' + e[2]))].sort(), kind);
    await page.evaluate(() => window.__opDock._pianoroll.getTransport().play({ mode: 'section' }));
    await expect.poll(() => sent('on')).toEqual(['0:63', '1:60']);
    await page.evaluate(() => window.__opDock._pianoroll.getTransport().stop());

    // A key: C4 is written as C4, and heard and let go as D#4.
    await page.locator('.dock-tab-tracker').click();
    await page.locator('.tracker-canvas').click({ position: { x: 40, y: 8 * 16 + 8 } });
    await page.evaluate(() => { window.__on.length = 0; });
    await page.keyboard.press('KeyQ');
    await expect.poll(() => sent('on')).toEqual(['0:75']);
    await expect.poll(() => sent('off')).toEqual(['0:75']);
    await expect.poll(() => page.evaluate(() => Object.values(window.__opProject.get().patterns)[0].notes.map(n => n.midi))).toEqual([60, 72]);
});

test('the key names the transpositions, in its own scale', async ({ page }) => {
    await openApp(page);
    const [root, scale, by] = ['.section-key-root', '.section-key-scale', '.section-transpose'].map(c => page.locator(c));
    const shown = () => by.evaluate((s) => s.selectedOptions[0].textContent);
    await expect(root).toHaveValue('0');
    await expect(scale).toHaveValue('major');
    expect(await shown()).toBe('0 · C maj');
    await by.selectOption('2');
    expect(await shown()).toBe('+2 · D maj');
    await root.selectOption({ label: 'A' });
    await scale.selectOption({ label: 'minor' });
    expect(await shown()).toBe('+2 · B min');
    expect(await by.locator('option').allTextContents()).toEqual(expect.arrayContaining(['+24 · A min', '−1 · G# min', '−24 · A min']));
    expect(await page.evaluate(() => { const p = window.__opProject.get(); return [p.key, p.transpose]; })).toEqual([{ root: 9, scale: 'minor' }, 2]);
    await page.keyboard.press('Control+z');
    await page.locator('[data-menu="history"] .menu-label').click();
    await expect(page.locator('#menu-redo')).toContainText('Redo key');
});

test.describe('on a phone', () => {
    test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

    test('is in the Piece view', async ({ page }) => {
        await page.goto('/index.html');
        await page.locator('.dock-tab-piece').tap();
        const sel = page.locator('.section-transpose');
        await expect(sel).toBeInViewport({ ratio: 1 });
        await sel.selectOption('-24');
        expect(await page.evaluate(() => window.__opProject.get().transpose)).toBe(-24);
        if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/transpose-phone.png' });
    });
});
