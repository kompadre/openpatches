// Sync, from the switch in the Profile to a second browser and back.
import { test, expect } from './fixtures.js';
import { REAL, unique, standIn, open, seed, otherBrowser } from './share-server.js';

const profile = async (page) => {
    await page.locator('[data-menu="file"] .menu-label').click();
    await page.locator('#menu-collab').click();
};
const close = (page) => page.locator('.modal-dialog:has(.collab-dialog) .modal-close').click();
const setBpm = (page, bpm) => page.evaluate(async (bpm) => {
    window.__opProject.update(p => { p.bpm = bpm; }, 'e2e');
    await window.__opProject.flush();
}, bpm);
const bpm = (page) => page.evaluate(() => window.__opProject.get().bpm);
const check = (page) => page.evaluate(() => window.__opSync.check());

test('switched on here, opened elsewhere, changed in both, decided', async ({ page, browser }) => {
    const server = standIn();
    const song = 'Night Drive' + unique;
    await open(page, server);
    await seed(page, song);
    await profile(page);
    await page.locator('.profile-sync-switch input').check();
    const code = await page.locator('.share-code-words').textContent();
    await expect(page.locator('.profile-item-name')).toHaveText([song]);
    await page.mouse.click(5, 450);                     // beside it: the code stays
    await expect(page.locator('.share-code-words')).toBeVisible();
    await close(page);
    await expect(page.locator('#menu-sync-chip')).toBeHidden();

    // Elsewhere: log in, open it from the list.
    const other = await otherBrowser(page, browser, server);
    await profile(other);
    await other.locator('.profile-code').fill(code);
    await other.locator('.profile-login').click();
    await other.locator('.profile-item', { hasText: song }).locator('.profile-open').click();
    await expect.poll(() => other.evaluate(() => window.__opProject.get().name)).toBe(song);
    await expect(other.locator('.profile-sync-switch input')).toBeChecked();
    await close(other);
    const versions = () => other.evaluate(async () => {
        const { token } = JSON.parse(localStorage.getItem('openpatches_account'));
        return (await (await fetch('/api/synced', { headers: { Authorization: 'Bearer ' + token } })).json()).items.map(i => i.version);
    });
    // Looking at every pane changes nothing, so nothing is sent.
    const before = await versions();
    for (const t of ['canvas', 'pianoroll', 'tracker', 'shared']) await other.locator('.dock-tab-' + t).click();
    await other.evaluate(() => window.__opProject.flush());
    await check(other);
    expect(await versions()).toEqual(before);

    // A change goes there; on both sides, one is asked.
    await setBpm(page, 100);
    await check(page);
    await check(other);
    expect(await bpm(other)).toBe(100);
    await setBpm(page, 110);
    await check(page);
    await setBpm(other, 90);
    await check(other);
    const question = other.locator('.sync-conflict');
    await expect(question.locator('.sync-version')).toHaveCount(2);
    await expect(question.locator('.sync-here .sync-when')).toContainText('newer');
    await question.locator('.modal-close').click();
    expect(await bpm(other)).toBe(90);

    // Put off: the chip leads back to it.
    await other.locator('#menu-sync-chip').click();
    await other.locator('.profile-decide').click();
    await question.locator('.sync-keep-both').click();
    await expect(other.locator('.profile-item-name')).toHaveCount(2);
    expect(await bpm(other)).toBe(90);
    await expect(other.locator('#menu-sync-chip')).toBeHidden();
    await expect(other.locator('.profile-item-name', { hasText: '(other version)' })).toHaveCount(1);
    // Nobody's notes have changed, and the names tell which is which.
    const nameOf = (p) => p.evaluate(() => window.__opProject.get().name);
    expect(await nameOf(other)).toBe(song + ' (other version)');
    await expect(other.locator('.profile-sync-switch')).toContainText('(other version)');
    await expect(other.locator('#menu-status')).toHaveText(song + ' (other version)');
    await check(page);
    expect([await nameOf(page), await bpm(page)]).toEqual([song, 110]);

    // Back in the same project. One in sight all the time learns of a change
    // when it is clicked into.
    await other.locator('.profile-item', { hasText: song }).filter({ hasNotText: '(other version)' }).locator('.profile-open').click();
    await expect.poll(() => bpm(other)).toBe(110);
    await setBpm(other, 90);
    await check(other);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => bpm(page)).toBe(90);

    // After a reload all is still the same, and removed online it stays here.
    await other.reload();
    await expect.poll(() => bpm(other)).toBe(90);
    expect(await other.evaluate(() => window.__opSync.status().on)).toBe(true);
    await profile(other);
    other.once('dialog', d => d.accept());
    await other.locator('.profile-item', { hasText: song }).filter({ hasNotText: '(other version)' }).locator('.profile-remove').click();
    await expect(other.locator('.profile-sync-switch input')).not.toBeChecked();
    await check(page);
    expect(await page.evaluate(() => window.__opSync.status().on)).toBe(false);
    expect(await bpm(page)).toBe(90);
    await other.context().close();
});

test('the name and colour go with the account', async ({ page, browser }) => {
    const server = standIn();
    await open(page, server);
    await seed(page, 'Night Drive' + unique);
    await profile(page);
    const name = (p) => p.locator('.collab-alias-input');
    const color = (p) => p.locator('.collab-swatch.selected');
    await name(page).fill('Ann');
    await page.locator('.collab-swatch').nth(3).click();
    await page.locator('.profile-sync-switch input').check();
    const code = await page.locator('.share-code-words').textContent();

    const other = await otherBrowser(page, browser, server);
    await profile(other);
    await expect(name(other)).toHaveValue('');
    await other.locator('.profile-code').fill(code);
    await other.locator('.profile-login').click();
    await expect(name(other)).toHaveValue('Ann');
    expect(await color(other).getAttribute('data-color')).toBe(await color(page).getAttribute('data-color'));

    // Changed there, it is here the next time one looks.
    await Promise.all([other.waitForResponse(r => r.url().endsWith('/api/account') && r.request().method() === 'PUT'),
        name(other).fill('Bea').then(() => name(other).press('Tab'))]);
    await close(page);
    await profile(page);
    await expect(name(page)).toHaveValue('Bea');
    await other.context().close();
});

test('a nickname the server refuses: said under it, until there is another', async ({ page }) => {
    test.skip(REAL, 'which names are refused there is not known');
    await open(page, standIn({ taken: 'Zed' }));
    await seed(page, 'Night Drive');
    await profile(page);
    const name = page.locator('.collab-alias-input');
    const refused = page.getByText('You cannot use this nickname, please change');
    await name.fill('Zed');
    await page.locator('.profile-sync-switch input').check();           // makes the account
    await expect(refused).toBeVisible();
    await expect(page.locator('.profile-item-name')).toHaveText(['Night Drive']);
    await name.fill('Ann');
    await name.press('Tab');
    await expect(refused).toBeHidden();
    await name.fill('Zed');
    await name.press('Tab');
    await expect(refused).toBeVisible();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('openpatches_profile')).identity.alias)).toBe('Ann');
    page.opErrors.splice(0, page.opErrors.length, ...page.opErrors.filter((e) => !/409/.test(e)));      // the refusals
});
