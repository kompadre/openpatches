// The Scope in a real browser (P4): a pane item beside Edit, folded by
// default, drawing each voice's waveform only while it is open.

import { test, expect, openApp } from './fixtures.js';

const AUDIO_MANAGER = '/html/synth/audio-manager.js';

async function seedVoices(page, n = 2) {
    await page.evaluate(async ([url, n]) => {
        const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
        for (let s = 0; s < n; s++) {
            const v = Array.from(syx.slice(6 + s * 128, 6 + s * 128 + 128));
            window.__opDock._voiceBank._assignToSlot(s, { name: 'V' + s, voiceData: btoa(String.fromCharCode(...v)) });
        }
        await (await import(url)).acquire();
    }, [AUDIO_MANAGER, n]);
    await expect(page.locator('#audio-status')).toHaveClass(/audio-ready/, { timeout: 10_000 });
}

const play = (page, ch, note) => page.evaluate(async ([url, ch, note]) =>
    (await import(url)).playNoteOnChannel(ch, note, 127), [AUDIO_MANAGER, ch, note]);
const hush = (page) => page.evaluate(async (url) => (await import(url)).allNotesOff(), AUDIO_MANAGER);

test.describe('the Scope', () => {
    test('starts folded, and its tab opens it', async ({ page }) => {
        await openApp(page);
        const item = page.locator('.bpane-item-scope');
        await expect(item).toHaveClass(/collapsed/);
        await expect(page.locator('.dock-tab-scope')).not.toHaveClass(/active/);

        await page.locator('.dock-tab-scope').click();
        await expect(item).not.toHaveClass(/collapsed/);
        await expect(page.locator('.scope')).toBeVisible();
    });

    test('draws the voice that sounds, and only that one', async ({ page }) => {
        await openApp(page);
        await seedVoices(page);
        await page.locator('.dock-tab-scope').click();

        const card = (slot) => page.locator(`.scope-card[data-slot="${slot}"]`);
        await expect(card(0)).toBeVisible();
        await expect(card(1)).toBeVisible();
        await expect(card(0)).not.toHaveClass(/live/);

        await play(page, 1, 60);
        await expect(card(1)).toHaveClass(/live/, { timeout: 5000 });
        await expect(card(0)).not.toHaveClass(/live/);

        // The canvas really has a trace on it, in the voice's colour family.
        const drawn = await card(1).locator('canvas').evaluate((c) => {
            const ctx = c.getContext('2d');
            const d = ctx.getImageData(0, 0, c.width, c.height).data;
            let lit = 0;
            for (let i = 3; i < d.length; i += 4) if (d[i] > 200) lit++;
            return lit;
        });
        expect(drawn).toBeGreaterThan(50);

        await hush(page);
        await expect(card(1)).not.toHaveClass(/live/, { timeout: 8000 });
    });

    test('folded away, it stops; opened again, it resumes', async ({ page }) => {
        await openApp(page);
        await seedVoices(page, 1);
        await page.locator('.dock-tab-scope').click();
        const card = page.locator('.scope-card[data-slot="0"]');

        await play(page, 0, 60);
        await expect(card).toHaveClass(/live/, { timeout: 5000 });

        // Fold it: the trace clears at once and nothing is drawn meanwhile,
        // because the subscription — and the worklet's capture — are gone.
        await page.locator('.bpane-item-scope .bpane-bookmark').click();
        await expect(page.locator('.bpane-item-scope')).toHaveClass(/collapsed/);
        await expect(card).not.toHaveClass(/live/, { timeout: 2000 });
        await page.waitForTimeout(400);
        await expect(card).not.toHaveClass(/live/);

        await page.locator('.bpane-item-scope .bpane-bookmark').click();
        await expect(card).toHaveClass(/live/, { timeout: 5000 });
        await hush(page);
    });
});
