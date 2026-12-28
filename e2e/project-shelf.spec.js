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

    test('Import parts… brings patches and patterns over, under the names their user gave them', async ({ page }) => {
        await openApp(page);
        const firstId = await page.evaluate(async () => {
            const s = window.__opProject;
            const id = s.getId();
            s.createFrom({
                name: 'Beat', patchNames: { p_x: 'My glass' },
                patches: { p_x: { id: 'p_x', name: 'GLASS', voice_data: btoa('x'.repeat(128)) } },
                patterns: {
                    pat_a: { id: 'pat_a', name: 'Riff', measures: 1, notes: [{ midi: 60, start: 0, dur: 1 }] },
                    pat_b: { id: 'pat_b', name: 'Skip me', measures: 1, notes: [] },
                },
            }, 'e2e');
            await s.flush();
            await s.open(id, 'e2e');
            return id;
        });
        await openPatchesTab(page);
        await page.locator('.project-card-parts').click();
        const items = page.locator('.import-into-item');
        await expect(items).toHaveCount(3);
        await expect(items.first()).toContainText('My glass');
        await items.filter({ hasText: 'Skip me' }).locator('input').uncheck();
        await page.locator('.import-into-go').click();

        await expect(page.locator('.sky-container-header', { hasText: 'From Beat' })).toBeVisible();
        const now = await page.evaluate(() => {
            const p = window.__opProject.get();
            return { id: p.id, patterns: Object.values(p.patterns).map(x => x.name), patches: Object.keys(p.patches) };
        });
        expect(now).toEqual({ id: firstId, patterns: ['Riff'], patches: ['p_x'] });
        await expect(page.locator('.project-card-name')).toHaveText('Beat');
    });
});
