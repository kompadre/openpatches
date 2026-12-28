// The groove: chosen beside the tempo, heard in the times and velocities the
// engine is sent, a track kept out of it; nothing is moved.

import { test, expect, openApp } from './fixtures.js';

async function seed(page) {
    await page.evaluate(async () => {
        const M = await import('/html/components/project-model.js');
        const notes = Array.from({ length: 8 }, (_, i) => ({ midi: 60, start: i * 2, dur: 2 }));
        const ids = [0, 1].map(slot => window.__opProject.createPattern({ name: 'Riff ' + slot, notes: notes.map(n => ({ ...n, midi: 60 + slot })) }, 'e2e').id);
        window.__opProject.update((project, section) => {
            ids.forEach((patternId, slot) => {
                const track = M.createTrack({ name: 'Keys ' + slot, slot });
                project.tracks.push(track);
                M.addClip(project, section, { trackId: track.id, patternId, startCol: 0 });
            });
        }, 'e2e');
    });
}

test('swing and accents from the bar, live; a track opts out; undo makes it straight', async ({ page }) => {
    await page.addInitScript(() => {
        window.__on = [];
        const post = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function (msg, ...rest) {
            if (msg && msg.type === 'midi' && (msg.data[0] & 0xf0) === 0x90) window.__on.push({ note: msg.data[1], vel: msg.data[2], time: msg.time });
            return post.call(this, msg, ...rest);
        };
    });
    await openApp(page);
    await seed(page);
    await page.locator('.dock-tab-tracker').click();
    const btn = page.locator('.transport-groove-btn');
    await btn.click();
    await page.locator('.transport-feel', { hasText: 'Swing 8ths' }).click();
    await expect(page.locator('.transport-groove-value').first()).toHaveText('50%');
    await page.locator('.transport-groove-amount').fill('100');
    await page.locator('.transport-groove-accent').fill('50');
    // The second track stays straight.
    const tracks = page.locator('.transport-groove-track');
    await expect(tracks).toHaveCount(2);
    await tracks.nth(1).click();
    await expect(tracks.nth(1)).not.toHaveClass(/active/);
    await expect(tracks.nth(0)).toHaveClass(/active/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.transport-groove-panel')).toBeHidden();
    await expect(btn).toHaveText('♪ Swing 8ths ▾');
    expect(await page.evaluate(() => window.__opProject.get().groove)).toEqual({ feel: 'swing8', amount: 1, accent: 0.5 });

    await page.evaluate(() => { window.__on.length = 0; window.__opDock._pianoroll.getTransport().play({ mode: 'section' }); });
    const of = (note) => page.evaluate((n) => window.__on.filter(m => m.note === n).slice(0, 4), note);
    await expect.poll(async () => (await of(60)).length + (await of(61)).length).toBe(8);
    await page.evaluate(() => window.__opDock._pianoroll.getTransport().stop());
    const [a, b] = [await of(60), await of(61)];
    const beat = 60 / await page.evaluate(() => window.__opProject.get().bpm);
    // The offbeats are sent ahead with their time, the straight ones on their row without.
    expect(a[3].time - a[1].time).toBeCloseTo(beat, 2);
    expect(a[1].time).toBeGreaterThan(0);
    expect(b.map(m => m.time)).toEqual([undefined, undefined, undefined, undefined]);
    expect(a.map(m => m.vel)).toEqual([110, 96, 110, 96]);
    expect(b.map(m => m.vel)).toEqual([100, 100, 100, 100]);

    // Undone step by step until it is straight; the notes never moved.
    for (let i = 0; i < 8 && await page.evaluate(() => !!window.__opProject.get().groove); i++) await page.keyboard.press('Control+z');
    await expect(btn).toHaveText('♪ Groove ▾');
    expect(await page.evaluate(() => Object.values(window.__opProject.get().patterns)[0].notes.map(n => n.start))).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
});

test.describe('on a phone', () => {
    test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

    test('the panel fits the screen', async ({ page }) => {
        await page.goto('/index.html');
        await expect(page.locator('.dock-tab', { hasText: 'Section' })).toBeVisible();
        await seed(page);
        await page.locator('.transport-groove-btn').tap();
        await page.locator('.transport-feel', { hasText: 'Laid back' }).tap();
        const box = await page.locator('.transport-groove-panel').boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(844);
        expect(box.y + box.height).toBeLessThanOrEqual(390);
        expect(await page.evaluate(() => window.__opProject.get().groove)).toEqual({ feel: 'laidback', amount: 0.5 });
        if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/groove-phone.png' });
    });
});
