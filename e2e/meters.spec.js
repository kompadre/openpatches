// The meters, in a real browser with real audio (P2).
//
// The unit suite drives the bars from scripted frames and the engine from
// Node; what only exists here is the whole chain at once — the worklet
// rendering a note, the frames crossing the port at ~30 Hz, the Mixer and
// the transport bar subscribing because they are on screen, and CSS turning
// `--lvl` into something the eye reads.

import { test, expect, openApp, openMixerTab } from './fixtures.js';

const AUDIO_MANAGER = '/html/synth/audio-manager.js';

/** Put the demo's first voice in slot 0 and bring the engine up. */
async function seedVoice(page) {
    await page.evaluate(async (url) => {
        const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
        const voice = Array.from(syx.slice(6, 6 + 128));
        const b64 = btoa(String.fromCharCode(...voice));
        window.__opDock._voiceBank._assignToSlot(0, { name: 'Meter', voiceData: b64 });
        await (await import(url)).acquire();
    }, AUDIO_MANAGER);
    await expect(page.locator('#audio-status')).toHaveClass(/audio-ready/, { timeout: 10_000 });
}

/** The level a meter is showing, 0..1. */
function level(locator) {
    return locator.evaluate((el) => parseFloat(el.style.getPropertyValue('--lvl')) || 0);
}

test.describe('meters', () => {
    test('a strip meters its own channel, and the master follows', async ({ page }) => {
        await openApp(page);
        await openMixerTab(page);
        await seedVoice(page);

        const strip = page.locator('.voicebank-item').first().locator('.meter-wrap');
        const master = page.locator('.transport-meter');
        await expect(strip).toBeVisible();
        await expect(master).toBeVisible();

        // Quiet to begin with.
        expect(await level(strip)).toBe(0);

        // Hold a note down on channel 0 — the slot we filled — and watch.
        await page.evaluate(async (url) => {
            const m = await import(url);
            m.playNoteOnChannel(0, 60, 127);
        }, AUDIO_MANAGER);

        await expect.poll(() => level(strip), { timeout: 5000 }).toBeGreaterThan(0.2);
        await expect.poll(() => level(master), { timeout: 5000 }).toBeGreaterThan(0.2);

        // A strip with nothing in it has no meter to move.
        expect(await page.locator('.voicebank-item').nth(1).locator('.meter-wrap').count()).toBe(0);

        // Let go: the bars fall back rather than sticking where they were.
        await page.evaluate(async (url) => (await import(url)).allNotesOff(), AUDIO_MANAGER);
        await expect.poll(() => level(strip), { timeout: 5000 }).toBeLessThan(0.05);
    });

    test('clipping latches on the master and clears when clicked', async ({ page }) => {
        await openApp(page);
        await openMixerTab(page);
        await seedVoice(page);

        const master = page.locator('.transport-meter');
        await expect(master).not.toHaveClass(/clipped/);

        // Drive with the trim wide open puts the mix on the rails — the same
        // deterministic clip the engine tests use.
        await page.evaluate(async (url) => {
            const m = await import(url);
            m.setFxParam(0, 3, 64);      // FX_DRIVE_AMOUNT
            m.setFxParam(0, 4, 1.0);     // FX_DRIVE_LEVEL
            m.setFxEnabled(0, 1 << 1);   // FX_EN_DRIVE
            for (const note of [48, 55, 60, 64, 67]) m.playNoteOnChannel(0, note, 127);
        }, AUDIO_MANAGER);

        await expect(master).toHaveClass(/clipped/, { timeout: 5000 });

        await page.evaluate(async (url) => (await import(url)).allNotesOff(), AUDIO_MANAGER);
        // It stays lit with the sound gone: a clip nobody saw is still news.
        await page.waitForTimeout(600);
        await expect(master).toHaveClass(/clipped/);

        await master.locator('.meter-clip').click();
        await expect(master).not.toHaveClass(/clipped/);
    });

    // A strip's light is the channel's own clipping, not the mix's: it means
    // this track alone reached the point the output clips at (P1's note on
    // what a per-channel clip means).
    test('a strip\'s clip light catches its own channel', async ({ page }) => {
        await openApp(page);
        await openMixerTab(page);
        await seedVoice(page);

        const strip = page.locator('.voicebank-item').first().locator('.meter-wrap');
        await expect(strip).not.toHaveClass(/clipped/);

        // Ten notes at once on the one channel: their sum runs past full
        // scale all by itself.
        await page.evaluate(async (url) => {
            const m = await import(url);
            for (const n of [48, 52, 55, 60, 64, 67, 72, 76, 79, 84]) m.playNoteOnChannel(0, n, 127);
        }, AUDIO_MANAGER);

        await expect(strip).toHaveClass(/clipped/, { timeout: 5000 });

        await page.evaluate(async (url) => (await import(url)).allNotesOff(), AUDIO_MANAGER);
        await expect.poll(() => level(strip), { timeout: 5000 }).toBeLessThan(0.05);
        await expect(strip).toHaveClass(/clipped/, 'quiet again, but the clip still stands');

        await strip.locator('.meter-clip').click();
        await expect(strip).not.toHaveClass(/clipped/);
    });

    // The Mixer's own gating. The master meter lives in the transport bar,
    // which is always on screen, so the engine never stops metering outright
    // on a desktop — what folding the Mixer away buys is its strips doing
    // nothing, which is exactly what is checked here.
    test('a folded-away Mixer stops moving while the master carries on', async ({ page }) => {
        await openApp(page);
        await openMixerTab(page);
        await seedVoice(page);

        const strip = page.locator('.voicebank-item').first().locator('.meter-wrap');
        const master = page.locator('.transport-meter');

        // Fold the Mixer into its bookmark; the strips are still in the DOM.
        await page.locator('.bpane-bookmark', { hasText: 'Mixer' }).click();
        await expect(page.locator('.voicebank')).not.toBeVisible();
        await page.waitForTimeout(200);   // let the observer report and the bars reset

        await page.evaluate(async (url) => {
            const m = await import(url);
            m.playNoteOnChannel(0, 60, 127);
        }, AUDIO_MANAGER);

        // The master hears it...
        await expect.poll(() => level(master), { timeout: 5000 }).toBeGreaterThan(0.2);
        // ...and the hidden strip has not moved.
        expect(await level(strip)).toBe(0);

        // Bring it back and it picks the level up again.
        await page.locator('.bpane-bookmark', { hasText: 'Mixer' }).click();
        await expect(page.locator('.voicebank')).toBeVisible();
        await expect.poll(() => level(strip), { timeout: 5000 }).toBeGreaterThan(0.2);
    });
});

// The record light (P3): which strip is receiving what you play. The blink
// itself is a 260 ms animation and is pinned in the unit suite, where the
// clock is ours; what is worth checking in a browser is the armed state
// following Rec and the voice, through the real transport.
test.describe('the record light', () => {
    test('arms on the voice being edited, follows it, and goes out', async ({ page }) => {
        await openApp(page);
        await openMixerTab(page);

        // Two voices, so "the right strip" means something.
        await page.evaluate(async () => {
            const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
            for (let s = 0; s < 2; s++) {
                const v = Array.from(syx.slice(6 + s * 128, 6 + s * 128 + 128));
                window.__opDock._voiceBank._assignToSlot(s, {
                    name: 'V' + s, voiceData: btoa(String.fromCharCode(...v)),
                });
            }
            window.__opDock._voiceBank._setActiveSlot(0);
        });

        const dot = (n) => page.locator('.voicebank-item').nth(n).locator('.voicebank-record');
        await expect(dot(0)).toBeVisible();
        await expect(dot(0)).not.toHaveClass(/armed/);

        // Rec with the clock stopped: a step record, armed on the voice on screen.
        await page.locator('.transport-record').click();
        await expect(dot(0)).toHaveClass(/armed/);
        await expect(dot(1)).not.toHaveClass(/armed/);

        // Change voice while armed: the light goes with it.
        await page.evaluate(() => window.__opDock._voiceBank._setActiveSlot(1));
        await expect(dot(1)).toHaveClass(/armed/);
        await expect(dot(0)).not.toHaveClass(/armed/);

        // Disarm.
        await page.locator('.transport-record').click();
        await expect(dot(1)).not.toHaveClass(/armed/);
    });

    test('an empty slot has no light — there is nothing to record into', async ({ page }) => {
        await openApp(page);
        await openMixerTab(page);
        expect(await page.locator('.voicebank-item').nth(7)
            .locator('.voicebank-record').count()).toBe(0);
    });
});
