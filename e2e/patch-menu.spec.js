// The recent patches under a Mixer strip's name, in the real app.

import { test, expect, openApp, openMixerTab, openPatchesTab } from './fixtures.js';

const strip = (page, n) => page.locator('.voicebank-item').nth(n - 1);
const names = (page) => page.evaluate(() =>
    window.__opProject.get().tracks.filter(t => t.voiceData).map(t => [t.slot, t.name, t.volume]));

test.beforeEach(async ({ page }) => {
    await openApp(page);
    await page.evaluate(async () => {
        const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
        const voice = (n) => btoa(String.fromCharCode(...syx.slice(6 + n * 128, 134 + n * 128)));
        const bank = window.__opDock._voiceBank;
        ['ONE', 'TWO', 'THREE'].forEach((name, n) => bank._assignToSlot(0, { name, voiceData: voice(n) }));
        window.__opProject.update((p) => { p.tracks[0].volume = 60; }, 'e2e', 'tracks');
        await window.__opProject.flush();
    });
    await openMixerTab(page);
});

test('the name opens them, newest first; a pick is on the strip at its volume, and lasts', async ({ page }) => {
    const name = strip(page, 1).locator('.voicebank-name');
    const items = page.locator('.patch-menu-item');
    await name.click();
    await expect(items).toHaveText(['THREE', 'TWO', 'ONE']);
    await expect(items.first()).toHaveClass(/current/);
    await items.nth(2).click();
    await expect(name).toHaveText('ONE');
    await expect(items).toHaveCount(0);
    expect(await names(page)).toEqual([[0, 'ONE', 60]]);

    await page.evaluate(() => window.__opProject.flush());
    await page.reload();
    await expect(page.locator('.keyboard .key').first()).toBeVisible();
    await openMixerTab(page);
    await name.click();
    await expect(items).toHaveText(['ONE', 'THREE', 'TWO']);
});

test('by keyboard; Escape and a press elsewhere leave the patch alone', async ({ page }) => {
    const name = strip(page, 1).locator('.voicebank-name');
    const menu = page.locator('.patch-menu');
    await name.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(name).toBeFocused();
    await name.click();
    await page.locator('.voicebank-header-title, .voicebank-header').first().click({ position: { x: 5, y: 5 } });
    await expect(menu).toHaveCount(0);
    await expect(name).toHaveText('THREE');

    await name.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(name).toHaveText('TWO');
});

test('hearing a patch or opening it in the editor puts it on the list, and leaves the strips alone', async ({ page }) => {
    await page.evaluate(async () => {
        const { patchStore, createPatch } = await import('/html/components/patch-model.js');
        const canvas = await import('/html/components/canvas.js');
        const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
        const patchIds = [4, 5, 6].map((n) => {
            const p = createPatch({ name: 'P' + n, voice_data: btoa(String.fromCharCode(...syx.slice(6 + n * 128, 134 + n * 128))) });
            patchStore.put(p);
            return p.id;
        });
        canvas.addContainer('Box', { patchIds });
        canvas.refreshCanvas();
    });
    const before = await names(page);
    await openPatchesTab(page);
    const row = (n) => page.locator('.sky-container-body .patch-row', { hasText: 'P' + n });
    await row(4).locator('.patch-play').click();
    await row(6).locator('.patch-edit-btn').click();
    await openMixerTab(page);
    await strip(page, 1).locator('.voicebank-name').click();
    await expect(page.locator('.patch-menu-item')).toHaveText(['P6', 'P4', 'THREE', 'TWO', 'ONE']);
    expect(await names(page)).toEqual(before);
});
