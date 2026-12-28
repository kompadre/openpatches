// "Turn your phone", and the browser's bars out of the way. A test browser has
// no bars and will not be turned, so what the page asks of it is written down.

import { test, expect } from './fixtures.js';

const SIDEWAYS = { width: 844, height: 390 };
const UPRIGHT = { width: 390, height: 844 };
test.use({ viewport: UPRIGHT, isMobile: true, hasTouch: true, portraitOk: false });

/** Stand-ins for full screen and the orientation lock; `asked` lists the calls. */
async function open(page, { fullscreen = true, lock = true } = {}) {
    await page.addInitScript(([fullscreen, lock]) => {
        window.asked = [];
        let on = null;
        const change = (to) => { on = to; document.dispatchEvent(new Event('fullscreenchange')); };
        Object.defineProperty(document, 'fullscreenElement', { get: () => on });
        Element.prototype.requestFullscreen = !fullscreen ? undefined : async function (o) {
            window.asked.push('full ' + o.navigationUI);
            if (window.refuse) throw new TypeError('no');
            change(this);
        };
        document.exitFullscreen = async () => { window.asked.push('exit'); change(null); };
        const way = new EventTarget();
        way.type = 'portrait-primary';
        way.lock = async (to) => {
            window.asked.push('lock ' + to);
            if (!lock || !on) throw new DOMException('no', 'NotSupportedError');
        };
        Object.defineProperty(screen, 'orientation', { value: way });
    }, [fullscreen, lock]);
    await page.goto('/index.html');
    await expect(page.locator('.dock-tab-piece')).toBeAttached();
}
const asked = (page) => page.evaluate(() => window.asked.splice(0));
async function turn(page, size) {
    await page.evaluate((type) => { screen.orientation.type = type; screen.orientation.dispatchEvent(new Event('change')); },
        size === SIDEWAYS ? 'landscape-primary' : 'portrait-primary');
    await page.setViewportSize(size);
}
const overlay = (page) => page.locator('.turn-phone');

test('an upright phone is told to turn, above everything; one button does it, full screen and held', async ({ page }) => {
    await open(page);
    await expect(overlay(page)).toBeVisible();
    for (const [x, y] of [[20, 15], [195, 70], [370, 830]]) {
        expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('.turn-phone'), [x, y])).toBe(true);
    }
    await page.locator('.turn-phone-go').tap();
    expect(await asked(page)).toEqual(['full hide', 'lock landscape']);
    await turn(page, SIDEWAYS);
    await expect(overlay(page)).toBeHidden();
    await expect(page.locator('.fill-screen')).toBeHidden();
    expect(await asked(page), 'already full').toEqual([]);
});

test('where the browser will not turn it, it says so', async ({ page }) => {
    await open(page, { lock: false });
    await page.locator('.turn-phone-go').tap();
    await expect(page.locator('.turn-phone-hint')).toContainText('rotation lock');
    await expect(overlay(page)).toBeVisible();
});

test('"I want portrait" is remembered, and the menu takes it back', async ({ page }) => {
    await open(page);
    await page.locator('.turn-phone-portrait').tap();
    await expect(overlay(page)).toBeHidden();
    await page.reload();
    await expect(page.locator('.dock-tab-piece')).toBeVisible();
    await expect(overlay(page)).toBeHidden();
    await page.locator('#hamburger').tap();
    await page.locator('#menu-full-screen').tap();
    expect(await asked(page), 'full, but not held sideways').toEqual(['full hide']);
    await page.locator('#hamburger').tap();
    await expect(page.locator('#menu-full-screen')).toHaveText('Leave Full Screen');
    await page.locator('#menu-ask-turn').tap();
    await expect(overlay(page)).toBeVisible();
});

test('turning the phone goes full screen, until it was left once', async ({ page }) => {
    await open(page);
    await turn(page, SIDEWAYS);
    await expect.poll(() => page.evaluate(() => window.asked.length)).toBe(2);
    expect(await asked(page)).toEqual(['full hide', 'lock landscape']);
    await page.evaluate(() => document.exitFullscreen());
    await expect(page.locator('.fill-screen')).toBeVisible();
    await turn(page, UPRIGHT);
    await expect(overlay(page)).toBeVisible();
    await turn(page, SIDEWAYS);
    await expect(overlay(page)).toBeHidden();
    expect(await asked(page)).toEqual(['exit']);
    await page.locator('.fill-screen').tap();
    expect(await asked(page)).toEqual(['full hide', 'lock landscape']);
    await expect(page.locator('.fill-screen')).toBeHidden();
});

test('refused, the button stays and nothing breaks', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { window.refuse = true; });
    await turn(page, SIDEWAYS);
    await page.locator('.fill-screen').tap();
    await expect(page.locator('.fill-screen')).toBeVisible();
    await expect(overlay(page)).toBeHidden();
});

test('without full screen (iPhone): the way out, the rotation lock and the home screen, no dead buttons', async ({ page }) => {
    await open(page, { fullscreen: false });
    await expect(page.locator('.turn-phone-go')).toHaveCount(0);
    await expect(page.locator('.turn-phone-hint')).toContainText('home screen');
    await turn(page, SIDEWAYS);
    await expect(overlay(page)).toBeHidden();
    await expect(page.locator('.fill-screen')).toBeHidden();
});

for (const size of [SIDEWAYS, { width: 667, height: 331 }, { width: 740, height: 230 }]) {
    test(`at ${size.width} × ${size.height} the ⛶ button is on the top line, clear of the transport`, async ({ page }) => {
        await page.setViewportSize(size);
        await open(page);
        const b = await page.locator('.fill-screen').boundingBox();
        expect(b.x + b.width).toBeLessThanOrEqual(size.width);
        expect(b.y + b.height).toBeLessThanOrEqual(36);
        const bar = await page.locator('.transport-bar').boundingBox();
        expect(bar.x + bar.width).toBeLessThanOrEqual(b.x + 1);
    });
}

test.describe('not a phone in the hand', () => {
    test.use({ viewport: UPRIGHT, isMobile: false, hasTouch: false });
    test('a narrow window is not told to turn', async ({ page }) => {
        await open(page);
        await expect(overlay(page)).toBeHidden();
    });
});
