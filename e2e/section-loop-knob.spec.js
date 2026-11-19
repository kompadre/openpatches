// The loop knob under a lane's last clip: drag it down and the lane gains a
// rest — the lack of a pattern — up to it. Its icon is Font Awesome's — the vendored
// font must actually load, not fall back to a blank square.
import { test, expect, openApp, openSectionPane } from './fixtures.js';

test('dragging the loop knob adds a rest; Delete removes it', async ({ page }) => {
    await openApp(page);
    await openSectionPane(page);
    await page.locator('.section-add-track').click();
    await page.locator('.section-pattern-new').click();        // one bar on lane 1
    const knob = page.locator('.section-loop-knob');
    await expect(knob).toHaveCount(1);
    // Hidden until the pointer is over its lane (desktop has hover).
    await page.mouse.move(0, 0);
    await expect(knob).toBeHidden();
    await page.locator('.section-lane').first().hover({ position: { x: 5, y: 5 } });
    await expect(knob).toBeVisible();
    const font = await knob.locator('i').evaluate(el => {
        const s = getComputedStyle(el, '::before');
        return { family: s.fontFamily, content: s.content };
    });
    expect(font.family).toContain('Font Awesome');
    expect(font.content).not.toBe('none');
    expect(await page.evaluate(() => document.fonts.check('900 10px "Font Awesome 7 Free"'))).toBe(true);

    const bar = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.section-grid')).getPropertyValue('--section-measure-h')));
    const box = await knob.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + bar * 2, { steps: 6 });
    await expect(page.locator('.section-loop-ghost')).toHaveCount(1);
    await page.mouse.up();

    await expect(page.locator('.section-clip')).toHaveCount(1);
    await expect(page.locator('.section-rest:not(.section-loop-ghost)')).toHaveCount(1);
    const made = await page.evaluate(() => {
        const p = window.__opProject.get();
        const c = window.__opProject.getSection().clips[1];
        return { rest: c.rest, startCol: c.startCol, lengthCols: c.lengthCols, patterns: Object.keys(p.patterns).length };
    });
    expect(made).toEqual({ rest: true, startCol: 16, lengthCols: 32, patterns: 1 });
    const rest = page.locator('.section-rest');
    const border = await rest.evaluate(el => getComputedStyle(el).borderTopStyle);
    expect(border).toBe('dashed');
    await expect(page.locator('.section-clip-actions')).toBeHidden();
    await page.keyboard.press('Delete');
    await expect(rest).toHaveCount(0);
});

test.describe('on touch (no hover)', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 1000, height: 800 } });
    test('the knob shows only on the selected lane', async ({ page }) => {
        await openApp(page);
        await openSectionPane(page);
        expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
        for (let i = 0; i < 2; i++) await page.locator('.section-add-track').click();
        for (const i of [0, 1]) {
            await page.locator('.section-track-head').nth(i).click();
            await page.locator('.section-pattern-new').click();
        }
        const k = page.locator('.section-loop-knob');
        await expect(k).toHaveCount(2);
        await expect(k.nth(1)).toBeVisible();
        await expect(k.nth(0)).toBeHidden();
        await page.locator('.section-track-head').nth(0).click();
        await expect(k.nth(0)).toBeVisible();
        await expect(k.nth(1)).toBeHidden();
    });
});
