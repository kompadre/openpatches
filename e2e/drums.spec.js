// A drum kit on a Mixer strip, in the real app with real audio. The engine's
// meters say which channel sounds and how loud, so "the kit is back after a
// reload" is heard rather than read off the model.
//
// A held key is the tell: a closed hat is over in a blink however long its key
// is down, a patch holds the note.

import { test, expect, openApp, openMixerTab, openPatchesTab } from './fixtures.js';

const KICK = 36;
const HAT = 65;      // F, two octaves up from General MIDI's

const strip = (page, n) => page.locator('.voicebank-item').nth(n - 1);
const track = (page, slot) => page.evaluate((s) => window.__opProject.get().tracks.find(t => t.slot === s), slot);

/** Hold `note` on `channel`; that channel's peak from `after` ms on, for 300. */
function strike(page, channel, note, after = 0) {
    return page.evaluate(async ({ channel, note, after }) => {
        const m = await import('/html/synth/audio-manager.js');
        await m.acquire();
        await new Promise((r) => setTimeout(r, 250));     // a pending snapshot, an earlier tail
        let peak = 0;
        let frames = 0;
        const stop = m.onMeters((f) => { if (frames++ > 0) peak = Math.max(peak, f.peaks[channel]); });
        await new Promise((r) => setTimeout(r, 120));
        const off = m.playNoteOnChannel(channel, note, 110);
        await new Promise((r) => setTimeout(r, after));
        peak = 0;
        await new Promise((r) => setTimeout(r, 300));
        off();
        stop();
        m.allNotesOff();
        return peak;
    }, { channel, note, after });
}

async function expectDrums(page, channel) {
    expect(await strike(page, channel, KICK)).toBeGreaterThan(0.05);
    expect(await strike(page, channel, HAT)).toBeGreaterThan(0.02);
    expect(await strike(page, channel, HAT, 1000)).toBeLessThan(0.001);
}

test.describe('drums on a strip', () => {
    test.beforeEach(async ({ page }) => {
        await openApp(page);
        await openMixerTab(page);
        await strip(page, 3).locator('.voicebank-add').click();
        await page.locator('.patch-menu-item', { hasText: 'Drums' }).click();
    });

    test('[+] offers the DX7 too: its INIT VOICE, which sounds', async ({ page }) => {
        const add = strip(page, 5).locator('.voicebank-add');
        await add.click();
        await expect(page.locator('.patch-menu-item')).toHaveText(['DX7', 'Drums']);
        await page.keyboard.press('Escape');
        await expect(page.locator('.patch-menu')).toHaveCount(0);
        await add.click();
        await page.locator('.patch-menu-item', { hasText: 'DX7' }).click();
        await expect(strip(page, 5).locator('.voicebank-name')).toHaveText('INIT VOICE');
        await expect(strip(page, 5).locator('.voicebank-engine')).toHaveText('DX7');
        expect(await strike(page, 4, 60)).toBeGreaterThan(0.02);
    });

    test('the strip is a kit, on its own channel, with the strip\'s controls', async ({ page }) => {
        await expect(strip(page, 3).locator('.voicebank-name')).toHaveText('Drums');
        await expect(strip(page, 3)).toHaveClass(/active/);
        await expect(strip(page, 3).locator('.voicebank-add')).toHaveCount(0);
        await expectDrums(page, 2);

        await strip(page, 3).locator('.voicebank-mute').click();
        expect(await strike(page, 2, KICK)).toBeLessThan(0.001);
    });

    test('the strip\'s preview is heard', async ({ page }) => {
        await strike(page, 2, KICK);                      // the engine is up
        const peak = await page.evaluate(async () => {
            const m = await import('/html/synth/audio-manager.js');
            let peak = 0;
            const stop = m.onMeters((f) => { peak = Math.max(peak, f.peaks[2]); });
            await new Promise((r) => setTimeout(r, 200));
            peak = 0;
            document.querySelectorAll('.voicebank-item')[2].querySelector('.voicebank-play').click();
            await new Promise((r) => setTimeout(r, 400));
            stop();
            return peak;
        });
        expect(peak).toBeGreaterThan(0.05);
    });

    test('survives a reload and an emergency stop', async ({ page }) => {
        await page.evaluate(() => {
            window.__opProject.update((p) => { p.tracks.find(t => t.slot === 2).kit.clap.color = 9; }, 'e2e', 'tracks');
            return window.__opProject.flush();
        });
        await page.reload();
        await expect(page.locator('.keyboard .key').first()).toBeVisible();
        await openMixerTab(page);
        await expect(strip(page, 3).locator('.voicebank-name')).toHaveText('Drums');
        expect((await track(page, 2)).kit.clap.color).toBe(9);
        await expectDrums(page, 2);

        await page.locator('.menu-item[data-menu="file"] .menu-label').click();
        await page.evaluate(() => document.getElementById('menu-emergency-stop').click());
        await page.waitForTimeout(200);
        await expectDrums(page, 2);
    });

    test('a patch assigned over it holds a note again, and the file has no kit', async ({ page }) => {
        await expectDrums(page, 2);
        await page.evaluate(async () => {
            const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
            window.__opDock._voiceBank._assignToSlot(2, {
                name: 'Pad', voiceData: btoa(String.fromCharCode(...syx.slice(6, 6 + 128))),
            });
        });
        expect(await strike(page, 2, 60, 1000)).toBeGreaterThan(0.02);
        expect(await track(page, 2)).not.toHaveProperty('kit');
    });

    test('the kit panel: a pad is heard, a knob changes the sound and stays', async ({ page }) => {
        const before = await strike(page, 2, KICK);
        await strip(page, 3).locator('.voicebank-edit').click();
        const panel = page.locator('.edit-panel-inner .kit-editor');
        await expect(page.locator('.edit-left')).toBeHidden();
        await expect(panel.locator('.kit-pad')).toHaveCount(7);

        await page.evaluate(async () => {
            const m = await import('/html/synth/audio-manager.js');
            window.__peak = 0;
            m.onMeters((f) => { window.__peak = Math.max(window.__peak, f.peaks[2]); });
            await new Promise((r) => setTimeout(r, 200));
            window.__peak = 0;
        });
        await panel.locator('.kit-pad[data-drum="snare"]').click();
        await expect(panel.locator('.kit-title')).toHaveText('3 Drums · Snare');
        await expect.poll(() => page.evaluate(() => window.__peak)).toBeGreaterThan(0.05);

        await panel.locator('.kit-pad[data-drum="kick"]').click();
        await panel.locator('.fx-range[data-field="level"]').fill('30');
        await expect(panel).toBeVisible();
        expect((await track(page, 2)).kit.kick.level).toBe(30);
        expect(await strike(page, 2, KICK)).toBeLessThan(before * 0.3);
        expect(await strike(page, 2, 38)).toBeGreaterThan(0.05);

        await panel.locator('.fx-pop-close').click();
        await expect(panel).toHaveCount(0);
        await expect(page.locator('.edit-left')).toBeVisible();
    });

    test('the engine swaps while the song plays, and the spanner opens the patch', async ({ page }) => {
        await strike(page, 2, KICK);
        await page.evaluate(async () => {
            const M = await import('/html/components/project-model.js');
            window.__opProject.update((project, section) => {
                const t = project.tracks.find(x => x.slot === 2);
                const p = M.addPattern(project, { notes: [0, 4, 8, 12].map(start => ({ midi: 48, start, dur: 3 })) });
                M.addClip(project, section, { trackId: t.id, patternId: p.id, startCol: 0 });
            }, 'e2e', 'tracks');
            window.__opDock._pianoroll.getTransport().play({ mode: 'section' });
        });
        const engine = strip(page, 3).locator('.voicebank-engine');
        for (const name of ['DX7', 'Drums', 'DX7']) {
            await engine.click();
            await expect(engine).toHaveText(name);
            const heard = await page.evaluate(async () => {
                const m = await import('/html/synth/audio-manager.js');
                await new Promise((r) => setTimeout(r, 300));
                let peak = 0;
                const stop = m.onMeters((f) => { peak = Math.max(peak, f.peaks[2]); });
                await new Promise((r) => setTimeout(r, 900));
                stop();
                return peak;
            });
            expect(heard, name).toBeGreaterThan(0.02);
        }
        expect(await page.evaluate(() => window.__opDock._pianoroll.getTransport().isRunning())).toBe(true);
        await page.evaluate(() => window.__opDock._pianoroll.getTransport().stop());
        expect(await strike(page, 2, HAT, 1000)).toBeGreaterThan(0.02);

        await strip(page, 3).locator('.voicebank-edit').click();
        await expect(page.locator('#edit-slot-area')).toContainText('INIT VOICE');
    });

    test('a pattern of drum notes plays through the transport', async ({ page }) => {
        await strike(page, 2, KICK);
        const peak = await page.evaluate(async () => {
            const M = await import('/html/components/project-model.js');
            const m = await import('/html/synth/audio-manager.js');
            window.__opProject.update((project, section) => {
                const t = project.tracks.find(x => x.slot === 2);
                const p = M.addPattern(project, { notes: [0, 4, 8, 12].map(start => ({ midi: 36, start, dur: 1 })) });
                M.addClip(project, section, { trackId: t.id, patternId: p.id, startCol: 0 });
            }, 'e2e', 'tracks');
            let peak = 0;
            const stop = m.onMeters((f) => { peak = Math.max(peak, f.peaks[2]); });
            await new Promise((r) => setTimeout(r, 200));
            peak = 0;
            const transport = window.__opDock._pianoroll.getTransport();
            transport.play({ mode: 'section' });
            await new Promise((r) => setTimeout(r, 900));
            transport.stop();
            stop();
            return peak;
        });
        expect(peak).toBeGreaterThan(0.05);
    });
});

test('a closed project\'s drums are on its card and heard when it is auditioned', async ({ page }) => {
    await openApp(page);
    const otherId = await page.evaluate(async () => {
        const s = window.__opProject;
        const M = await import('/html/components/project-model.js');
        const firstId = s.getId();
        const other = M.createProject({ name: 'Beat', tracks: [{ id: 'd', name: 'Drums', slot: 5, engine: 'percussion' }] });
        const p = M.addPattern(other, { notes: [0, 4, 8, 12].map(start => ({ midi: 36, start, dur: 1 })) });
        M.addClip(other, other.sections[0], { trackId: 'd', patternId: p.id, startCol: 0 });
        s.createFrom(other, 'e2e');
        await s.flush();
        const id = s.getId();
        await s.open(firstId, 'e2e');
        const m = await import('/html/synth/audio-manager.js');
        await m.acquire();
        window.__peak8 = 0;
        m.onMeters((f) => { window.__peak8 = Math.max(window.__peak8, f.peaks[8]); });
        return id;
    });
    await openPatchesTab(page);
    const card = page.locator(`.project-card[data-project-id="${otherId}"]`);
    await expect(card.locator('.project-card-patch')).toHaveText('Drums');
    await card.locator('.project-card-play').click();
    await expect.poll(() => page.evaluate(() => window.__peak8), { timeout: 5000 }).toBeGreaterThan(0.05);
    await card.locator('.project-card-play').click();
});
