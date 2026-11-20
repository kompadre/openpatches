// Auditioning a closed project from the shelf (Projects as modules, P2),
// with real audio: the engine's meters report all sixteen channels, so
// "the audition sounds on channel 8, the open project on 0" is measurable.

import { test, expect, openApp, openPatchesTab } from './fixtures.js';

const AUDIO_MANAGER = '/html/synth/audio-manager.js';

/**
 * The open project gets a held note on slot 0 (if `host`), and a closed
 * "Beat" project a held note on its slot 0 — which the audition puts on 8.
 */
async function seed(page, { host = true } = {}) {
    return page.evaluate(async ({ host }) => {
        const s = window.__opProject;
        const M = await import('/html/components/project-model.js');
        const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
        const voiceData = btoa(String.fromCharCode(...syx.slice(6, 6 + 128)));
        const longNote = { midi: 60, start: 0, dur: 16 };   // a whole bar, held
        const fill = (project, section) => {
            const t = M.addTrack(project, { name: 'Pad', slot: 0, voiceData, volume: 110 });
            const p = M.addPattern(project, { notes: [longNote] });
            M.addClip(project, section, { trackId: t.id, patternId: p.id, startCol: 0 });
        };
        const firstId = s.getId();
        const other = M.createProject({ name: 'Beat', bpm: 120 });
        fill(other, other.sections[0]);
        s.createFrom(other, 'e2e');
        await s.flush();
        const otherId = s.getId();
        await s.open(firstId, 'e2e');
        if (host) {
            s.update((project, section) => fill(project, section), 'e2e', 'tracks');
            window.__opDock._voiceBank._assignToSlot(0, { name: 'Pad', voiceData });
        }
        return { firstId, otherId };
    }, { host });
}

/** Start collecting meter frames; `peaks(page)` returns the max per channel since. */
async function watchMeters(page) {
    await page.evaluate(async (url) => {
        const m = await import(url);
        await m.acquire();
        window.__peaks = new Array(16).fill(0);
        m.onMeters((f) => { f.peaks.forEach((p, i) => { if (p > window.__peaks[i]) window.__peaks[i] = p; }); });
    }, AUDIO_MANAGER);
}
const peaks = (page) => page.evaluate(() => window.__peaks.slice());
const resetPeaks = (page) => page.evaluate(() => window.__peaks.fill(0));
const transportRunning = (page) => page.evaluate(() => window.__opDock._pianoroll.getTransport().isRunning());

test.describe('audition', () => {
    test('Play sounds the closed project on channel 8, starting the clock; Stop stops both', async ({ page }) => {
        await openApp(page);
        const { otherId } = await seed(page, { host: false });
        await watchMeters(page);
        await openPatchesTab(page);

        const card = page.locator(`.project-card[data-project-id="${otherId}"]`);
        await card.locator('.project-card-play').click();
        await expect(card).toHaveClass(/auditioning/);
        await expect(card.locator('.project-card-play')).toHaveText('■ Stop');
        expect(await transportRunning(page)).toBe(true);

        await expect.poll(async () => (await peaks(page))[8], { timeout: 5000 }).toBeGreaterThan(0.05);
        expect((await peaks(page))[0]).toBe(0);

        await card.locator('.project-card-play').click();
        await expect(card).not.toHaveClass(/auditioning/);
        expect(await transportRunning(page)).toBe(false, 'the audition started the clock, so it stops it');
        // Nothing of the stored project changed, and it was never opened.
        expect(await page.evaluate(() => window.__opProject.get().name)).not.toBe('Beat');
    });

    test('beside the playing project, Alone mutes the project and stopping leaves it playing', async ({ page }) => {
        await openApp(page);
        const { otherId } = await seed(page, { host: true });
        await watchMeters(page);
        await openPatchesTab(page);

        await page.evaluate(() => window.__opDock._pianoroll.getTransport().play({ mode: 'section' }));
        await expect.poll(async () => (await peaks(page))[0], { timeout: 5000 }).toBeGreaterThan(0.05);

        const card = page.locator(`.project-card[data-project-id="${otherId}"]`);
        await card.locator('.project-card-play').click();
        // In on the next bar line — at most a bar at 120 BPM, two seconds.
        await expect.poll(async () => (await peaks(page))[8], { timeout: 5000 }).toBeGreaterThan(0.05);

        await card.locator('.project-card-alone').click();
        await expect(card.locator('.project-card-alone')).toHaveClass(/active/);
        // The held host note was cut; let the meter fall, then measure.
        await page.waitForTimeout(400);
        await resetPeaks(page);
        await page.waitForTimeout(1200);
        let p = await peaks(page);
        expect(p[0]).toBeLessThan(0.01);
        expect(p[8]).toBeGreaterThan(0.05);

        await card.locator('.project-card-play').click();
        expect(await transportRunning(page)).toBe(true, 'the user was playing: it keeps playing');
        // And the host is heard again on its next note.
        await resetPeaks(page);
        await expect.poll(async () => (await peaks(page))[0], { timeout: 5000 }).toBeGreaterThan(0.05);
        await page.waitForTimeout(300);
        await resetPeaks(page);
        await page.waitForTimeout(600);
        expect((await peaks(page))[8]).toBeLessThan(0.01);
    });

    test('the transport’s Stop ends the audition', async ({ page }) => {
        await openApp(page);
        const { otherId } = await seed(page, { host: false });
        await openPatchesTab(page);
        const card = page.locator(`.project-card[data-project-id="${otherId}"]`);
        await card.locator('.project-card-play').click();
        await expect(card).toHaveClass(/auditioning/);
        await page.evaluate(() => window.__opDock._pianoroll.getTransport().stop());
        await expect(card).not.toHaveClass(/auditioning/);
        expect(await page.evaluate(() => window.__opAudition.state())).toBe(null);
    });
});
