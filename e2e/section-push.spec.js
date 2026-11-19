// Dragging or lengthening a Section clip into another pushes it, with a
// ghost where it will land; lengthening into a rest shrinks the rest.
import { test, expect, openApp, openSectionPane } from './fixtures.js';

test('a clip pushes the next one down; into a rest it eats the rest', async ({ page }) => {
    await openApp(page);
    await openSectionPane(page);
    await page.locator('.section-add-track').click();
    await page.locator('.section-pattern-new').click();       // [0,1)
    await page.locator('.section-pattern-new').click();       // [1,2)
    const bar = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.section-grid')).getPropertyValue('--section-measure-h')));
    const clipsAt = () => page.evaluate(() => window.__opProject.getSection().clips
        .map(c => [c.rest ? 'rest' : 'clip', c.startCol, c.lengthCols ?? null]));

    // Lengthen the first by a bar: the second is pushed, a ghost shows where.
    const h0 = await page.locator('.section-clip').nth(0).locator('.section-clip-handle').boundingBox();
    await page.mouse.move(h0.x + h0.width / 2, h0.y + h0.height / 2);
    await page.mouse.down();
    await page.mouse.move(h0.x + h0.width / 2, h0.y + h0.height / 2 + bar, { steps: 6 });
    await expect(page.locator('.section-push-ghost')).toHaveCount(1);
    await page.mouse.up();
    await expect(page.locator('.section-push-ghost')).toHaveCount(0);
    expect(await clipsAt()).toEqual([['clip', 0, 32], ['clip', 32, null]]);

    // A two-bar rest after the second, then lengthen the second a bar into it.
    await page.locator('.section-lane').first().hover({ position: { x: 5, y: 5 } });
    const k = await page.locator('.section-loop-knob').boundingBox();
    await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
    await page.mouse.down();
    await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2 + 2 * bar, { steps: 6 });
    await page.mouse.up();
    expect(await clipsAt()).toEqual([['clip', 0, 32], ['clip', 32, null], ['rest', 48, 32]]);
    const h1 = await page.locator('.section-clip').nth(1).locator('.section-clip-handle').boundingBox();
    await page.mouse.move(h1.x + h1.width / 2, h1.y + h1.height / 2);
    await page.mouse.down();
    await page.mouse.move(h1.x + h1.width / 2, h1.y + h1.height / 2 + bar, { steps: 6 });
    await page.mouse.up();
    expect(await clipsAt()).toEqual([['clip', 0, 32], ['clip', 32, 32], ['rest', 64, 16]]);
});
