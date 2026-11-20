// The project shelf (Projects as modules, P1): the other projects as cards
// across the top of the Patches tab, read out of IndexedDB without being
// opened, and an Open that switches to one.

import { test, expect, openApp, openPatchesTab } from './fixtures.js';

/** Make a second project with one voiced track, flush it, and go back. */
async function seedOtherProject(page) {
    return page.evaluate(async () => {
        const s = window.__opProject;
        const firstId = s.getId();
        const syx = new Uint8Array(await (await fetch('/html/DEMO.syx')).arrayBuffer());
        const voiceData = btoa(String.fromCharCode(...syx.slice(6, 6 + 128)));
        s.createFrom({
            name: 'Beat',
            bpm: 140,
            tracks: [{ slot: 2, name: 'Kick', voiceData }],
        }, 'e2e');
        await s.flush();
        const otherId = s.getId();
        await s.open(firstId, 'e2e');
        return { firstId, otherId };
    });
}

test.describe('project shelf', () => {
    test('another project is a card above the canvas, drawn without opening it', async ({ page }) => {
        await openApp(page);
        const { firstId, otherId } = await seedOtherProject(page);
        await openPatchesTab(page);

        const shelf = page.locator('.project-shelf');
        await expect(shelf).toBeVisible();
        const card = shelf.locator(`.project-card[data-project-id="${otherId}"]`);
        await expect(card).toBeVisible();
        await expect(card.locator('.project-card-name')).toHaveText('Beat');
        await expect(card.locator('.project-card-meta')).toHaveText('1 section · 140 BPM');
        await expect(card.locator('.project-card-track[data-slot="2"] .project-card-patch')).toHaveText('Kick');
        // The open project is the canvas, not a card.
        await expect(shelf.locator(`.project-card[data-project-id="${firstId}"]`)).toHaveCount(0);
        // Still the first project: drawing the card opened nothing.
        expect(await page.evaluate(() => window.__opProject.getId())).toBe(firstId);

        // The canvas sits under the shelf, not behind it.
        const shelfBox = await shelf.boundingBox();
        const skyBox = await page.locator('#night-sky').boundingBox();
        expect(skyBox.y).toBeGreaterThanOrEqual(shelfBox.y + shelfBox.height - 1);
        expect(skyBox.height).toBeGreaterThan(150);
    });

    test('Open switches project, and the shelf turns round', async ({ page }) => {
        await openApp(page);
        const { firstId, otherId } = await seedOtherProject(page);
        await openPatchesTab(page);

        await page.locator(`.project-card[data-project-id="${otherId}"] .project-card-open`).click();
        await expect.poll(() => page.evaluate(() => window.__opProject.getId())).toBe(otherId);
        await expect(page.locator('#menu-status')).toHaveText('Beat');
        await expect(page.locator(`.project-card[data-project-id="${firstId}"]`)).toBeVisible();
        await expect(page.locator(`.project-card[data-project-id="${otherId}"]`)).toHaveCount(0);
    });

    test('it folds, and stays folded across a reload', async ({ page }) => {
        await openApp(page);
        await seedOtherProject(page);
        await openPatchesTab(page);

        await page.locator('.project-shelf-fold').click();
        await expect(page.locator('.project-shelf')).toHaveClass(/folded/);
        await expect(page.locator('.project-card').first()).toBeHidden();

        await page.reload();
        await openPatchesTab(page);
        await expect(page.locator('.project-shelf')).toHaveClass(/folded/);
        await expect(page.locator('.project-shelf-count')).toHaveText('1');
    });
});
