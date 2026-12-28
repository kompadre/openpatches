// The Shared tab and Share…, from an empty server to someone else's browser.
// See share-server.js for the server.
import { test, expect } from './fixtures.js';
import { REAL, unique, standIn, open, seed, otherBrowser } from './share-server.js';

const tab = (page) => page.locator('.dock-tab-shared').click();
const card = (page, name) => page.locator('.shared-card', { has: page.locator('.project-card-name', { hasText: name }) });
const unfold = (row) => row.locator('.shared-toggle').click();
async function addTag(dialog, tag) {
    await dialog.locator('.tag-add-btn').click();
    await dialog.locator('.tag-input').fill(tag);
    await dialog.locator('.tag-input').press('Enter');
}

test('shared here, found, played and opened by someone else', async ({ page, browser }) => {
    const server = standIn();
    const song = 'Night Drive' + unique;
    await open(page, server);
    await seed(page, song);
    await tab(page);
    await expect(page.locator('.shared-mine')).toBeHidden();

    // The first time: a declaration and a new account.
    await page.locator('.shared-share').click();
    const dialog = page.locator('.share-dialog');
    await expect(dialog.locator('.share-name')).toHaveValue(song);
    await dialog.locator('.share-author').fill('Ann');
    await addTag(dialog, 'synthwave');
    await expect(dialog.locator('.share-go')).toBeDisabled();
    await dialog.locator('.share-declare input').check();
    await dialog.locator('.share-go').click();
    await expect(dialog.locator('.share-done')).toContainText(song);
    const code = await dialog.locator('.share-code-words').textContent();
    expect(code.split(' ')).toHaveLength(6);
    await page.mouse.click(5, 450);                 // beside it: the code stays
    await expect(dialog.locator('.share-code-words')).toBeVisible();
    await dialog.locator('.share-go').click();
    await expect(dialog).toHaveCount(0);
    await expect(card(page, song).locator('.shared-card-mine')).toHaveCount(1);

    // The second time neither; the same project replaces its old version.
    await page.locator('.shared-share').click();
    await expect(dialog.locator('.share-replace input')).toBeChecked();
    await expect(dialog.locator('.share-declare')).toBeHidden();
    await expect(dialog.locator('.share-author')).toHaveValue('Ann');
    await expect(dialog.locator('.share-tags')).toContainText('synthwave');
    await dialog.locator('.share-go').click();
    await expect(dialog.locator('.share-code-words')).toHaveCount(0);
    await dialog.locator('.share-go').click();
    await expect(card(page, song)).toHaveCount(1);

    // A patch.
    await page.locator('.shared-share').click();
    await dialog.locator('.share-what').selectOption({ label: 'Patch: Pling' });
    await dialog.locator('.share-name').fill('Pling' + unique);
    await dialog.locator('.share-go').click();
    await dialog.locator('.share-go').click();
    await expect(card(page, 'Pling' + unique)).toHaveCount(1);


    // Someone else.
    const other = await otherBrowser(page, browser, server);
    await tab(other);
    await other.locator('.shared-search').fill('drive ann' + unique);
    await expect(card(other, song)).toHaveCount(1);
    await expect(card(other, 'Pling')).toHaveCount(0);
    await expect(card(other, song).locator('.shared-card-mine')).toHaveCount(0);
    await other.locator('.shared-tags .shared-tag', { hasText: 'synthwave' }).click();
    await expect(card(other, song)).toHaveCount(1);

    const play = card(other, song).locator('.project-card-play');
    await play.click();
    await expect(play).toHaveText('■');
    await expect(play).toHaveText('▶', { timeout: 15000 });     // it ends by itself
    await play.click();
    await expect(play).toHaveText('■');
    await other.locator('[data-menu="history"] .menu-label').click();
    await other.locator('#menu-emergency-stop').click();
    await expect(play).toHaveText('▶');

    // Parts of it into the open project, then the whole as a copy.
    await unfold(card(other, song));
    await card(other, song).getByText('Import parts…').click();
    await other.locator('.import-into-go').click();
    const names = () => other.evaluate(() => { const p = window.__opProject.get(); return [p.name, Object.values(p.patterns).map(x => x.name), Object.values(p.patches).map(x => x.name)]; });
    expect(await names()).toEqual([expect.not.stringContaining('Night'), expect.arrayContaining(['Riff']), ['Pling']]);
    await card(other, song).getByText('Open', { exact: true }).click();
    await expect.poll(names).toEqual([song, ['Riff'], ['Pling']]);
    expect(await other.evaluate(() => window.__opProject.get().sections[0].clips.length)).toBe(1);

    await other.locator('.shared-tags .shared-tag.active').click();
    await other.locator('.shared-search').fill('pling' + unique);
    await card(other, 'Pling' + unique).getByText('Download', { exact: true }).click();
    await expect.poll(async () => (await names())[2].length).toBe(2);
    await other.context().close();

    // Gone again.
    page.once('dialog', d => d.accept());
    await unfold(card(page, song));
    await card(page, song).locator('.shared-remove').click();
    await expect(card(page, song)).toHaveCount(0);
});

test('logging in with a code while sharing', async ({ page }) => {
    const server = standIn();
    await open(page, server);
    await seed(page, 'One' + unique);
    await page.evaluate(async () => { window.__code = (await (await fetch('/api/account', { method: 'POST' })).json()).code; });
    await page.locator('[data-menu="file"] .menu-label').click();
    await page.locator('#menu-share').click();
    const dialog = page.locator('.share-dialog');
    await dialog.locator('.share-code').fill(await page.evaluate(() => window.__code));
    await dialog.locator('.share-declare input').check();
    await dialog.locator('.share-go').click();
    await expect(dialog.locator('.share-done')).toBeVisible();
    await expect(dialog.locator('.share-code-words')).toHaveCount(0);
});

test('saved for oneself, and back after logging in elsewhere', async ({ page, browser }) => {
    const server = standIn();
    const song = 'Diary' + unique;
    await open(page, server);
    await seed(page, song);
    await page.evaluate(async () => {
        const { addContainer } = await import('/html/components/canvas.js');
        addContainer('Plings', { patchIds: ['p1'] });
    });
    await tab(page);
    await page.locator('.shared-share').click();
    const dialog = page.locator('.share-dialog');
    await dialog.locator('.share-who').selectOption('me');
    await expect(dialog.locator('.share-declare')).toBeHidden();
    await dialog.locator('.share-go').click();
    await expect(dialog.locator('.share-done')).toContainText('Only you');
    const code = await dialog.locator('.share-code-words').textContent();
    await dialog.locator('.share-go').click();
    await expect(card(page, song).locator('.shared-card-mine')).toContainText('Only you');

    // A container, for everyone.
    await page.locator('.shared-share').click();
    await expect(dialog.locator('.share-who')).toHaveValue('me');      // the project stays private until told otherwise
    await dialog.locator('.share-what').selectOption({ label: 'Container: Plings (1 patch)' });
    await dialog.locator('.share-who').selectOption('everyone');
    await dialog.locator('.share-name').fill('Plings' + unique);
    await expect(dialog.locator('.share-go')).toBeDisabled();
    await dialog.locator('.share-declare input').check();
    await dialog.locator('.share-go').click();
    await dialog.locator('.share-go').click();
    await expect(card(page, 'Plings' + unique)).toHaveCount(1);

    // Elsewhere: the container is there, the project only after logging in.
    const other = await otherBrowser(page, browser, server);
    await tab(other);
    const plings = card(other, 'Plings' + unique);
    await expect(plings.locator('.shared-patch')).toHaveText(['Pling']);
    await expect(card(other, song)).toHaveCount(0);
    await plings.locator('.project-card-play').click();
    await expect(plings.locator('.shared-patch.active')).toHaveCount(1);
    await expect(plings.locator('.project-card-play')).toHaveText('▶', { timeout: 10000 });
    await plings.getByText('Add', { exact: true }).click();
    expect(await other.evaluate(() => { const p = window.__opProject.get(); return Object.values(p.canvas.containers).map(c => [c.name, c.patchIds.length]); }))
        .toEqual([['Plings' + unique, 1]]);

    await other.locator('.shared-account').click();
    await other.locator('.profile-code').fill(code.toUpperCase());
    await other.locator('.profile-login').click();
    await expect(other.locator('.profile-logout')).toBeVisible();
    await other.locator('.modal-dialog:has(.collab-dialog) .modal-close').click();
    await expect(other.locator('.shared-mine input')).toBeChecked();
    await card(other, song).getByText('Open', { exact: true }).click();
    await expect.poll(() => other.evaluate(() => window.__opProject.get().name)).toBe(song);

    // Saved again from here, it is a new version of the same item.
    await tab(other);
    await other.locator('.shared-share').click();
    await expect(other.locator('.share-who')).toHaveValue('me');
    await expect(other.locator('.share-replace input')).toBeChecked();
    await other.locator('.share-dialog .share-go').click();
    await other.locator('.share-dialog .share-go').click();
    await expect(card(other, song)).toHaveCount(1);

    // Out, and nothing private is left on the screen.
    await other.locator('.shared-account').click();
    await other.locator('.profile-logout').click();
    await expect(other.locator('.shared-account')).toHaveText('Log in…');
    await expect(card(other, 'Plings' + unique)).toHaveCount(1);
    await expect(card(other, song)).toHaveCount(0);

    // The account, deleted from the first browser, takes everything along.
    page.once('dialog', d => d.accept());
    await page.locator('.shared-account').click();
    await page.locator('.profile-delete').click();
    await expect(page.locator('.shared-account')).toHaveText('Log in…');
    await expect(card(page, 'Plings' + unique)).toHaveCount(0);
    expect(await page.evaluate(() => window.__opProject.get().name)).toBe(song);
    await other.context().close();
});

test('something shared is reported by someone without an account, who gets a code for the answer', async ({ page, browser }) => {
    const server = standIn();
    const song = 'Stolen' + unique;
    await open(page, server);
    await seed(page, song);
    await tab(page);
    await page.locator('.shared-share').click();
    await page.locator('.share-declare input').check();
    await page.locator('.share-dialog .share-go').click();
    await page.locator('.share-dialog .share-go').click();
    await expect(card(page, song).locator('.shared-card-mine')).toHaveCount(1);
    await expect(card(page, song).locator('.shared-report')).toHaveCount(0);        // one's own

    const other = await otherBrowser(page, browser, server);
    await tab(other);
    await unfold(card(other, song));
    await card(other, song).locator('.shared-report').click();
    const dialog = other.locator('.report-dialog');
    await expect(dialog).toContainText(song);
    await expect(dialog.locator('.report-send')).toBeDisabled();
    await dialog.locator('.report-text').fill('This is mine.\nReally.');
    await dialog.locator('.report-send').click();
    const code = await dialog.locator('.share-code-words').textContent();
    await other.mouse.click(5, 450);                // beside it: the code stays
    await expect(dialog.locator('.share-code-words')).toBeVisible();
    await dialog.locator('.share-go').click();
    await expect(dialog).toHaveCount(0);

    // Later, from the Legal page.
    await other.locator('[data-menu="help"] .menu-label').click();
    await other.locator('#menu-legal').click();
    await other.locator('#legal-contact').click();
    await expect(other.locator('#legal-modal')).toBeHidden();
    await dialog.locator('.report-code').fill('nonsense');
    await dialog.locator('.report-read').click();
    await expect(dialog.locator('.share-error')).toContainText('no message');
    await dialog.locator('.report-code').fill(code);
    await dialog.locator('.report-code').press('Enter');
    await expect(dialog.locator('.report-answer')).toContainText(song);
    await expect(dialog.locator('.report-quote')).toHaveText('This is mine.\nReally.');
    await expect(dialog.locator('.report-reply')).toHaveText('There is no answer yet.');
    await other.context().close();
});

test('Delete All Data logs out, says so, and leaves what is online', async ({ page }) => {
    await open(page, standIn());
    await seed(page, 'Kept' + unique);
    await tab(page);
    await page.locator('.shared-share').click();
    const dialog = page.locator('.share-dialog');
    await dialog.locator('.share-declare input').check();
    await dialog.locator('.share-go').click();
    await dialog.locator('.share-go').click();
    await expect(card(page, 'Kept' + unique).locator('.shared-card-mine')).toHaveCount(1);
    let asked = '';
    page.once('dialog', d => { asked = d.message(); d.accept(); });
    await page.locator('[data-menu="history"] .menu-label').click();
    await page.locator('#menu-clear-delete-all').click();
    await expect(page.locator('.shared-account')).toHaveText('Log in…');
    expect(asked).toContain('six words');
    await expect(card(page, 'Kept' + unique)).toHaveCount(1);
    await expect(card(page, 'Kept' + unique).locator('.shared-card-mine')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('openpatches_account'))).toBeNull();
});

test('on a phone it is under Misc, and fits', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL: test.info().project.use.baseURL });
    const page = await ctx.newPage();
    await page.addInitScript(() => { localStorage.setItem('openpatches_tutorial', 'completed'); localStorage.setItem('openpatches_demo_offered', '1'); localStorage.setItem('openpatches_portrait_ok', '1'); });
    if (!REAL) await page.route(/\/api\/shared/, standIn());
    await page.goto('/index.html');
    await page.locator('.dock-tab-misc').tap();
    await page.locator('.dock-misc-menu .dock-tab-shared').tap();
    await expect(page.locator('.shared-share')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await ctx.close();
});
