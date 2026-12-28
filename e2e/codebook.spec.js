// The server's own voices in the Shared tab: for the one account the server
// lets in, and not so much as mentioned to anybody else.
import { test, expect } from './fixtures.js';
import { REAL, standIn, open } from './share-server.js';

test.skip(REAL, 'the names of the voices are the stand-in’s');

const cards = (page) => page.locator('.shared-card');
const options = (page) => page.locator('.shared-kind option').allTextContents();

/** Logged in, under a name, in the Shared tab. */
async function enter(page, alias) {
    const asked = [];
    page.on('request', (r) => { if (r.url().includes('/api/codebook')) asked.push(r.url()); });
    await open(page, standIn());
    await page.evaluate(async (alias) => {
        const { createShareApi } = await import('/html/components/share-api.js');
        const api = createShareApi();
        await api.createAccount();
        if (alias) await api.setName({ alias, color: '#e94560' });
    }, alias);
    const told = page.waitForResponse(/\/api\/account/);
    await page.locator('.dock-tab-shared').click();
    await told;
    return asked;
}

test('found by name and tag, heard, and added to the project', async ({ page }) => {
    const asked = await enter(page, 'Kompadre');
    await expect.poll(() => options(page)).toContain('Codebook');
    await page.locator('.shared-kind').selectOption('codebook');
    // Nothing before something is searched for.
    await expect(page.locator('.shared-status')).toContainText('Type a name or a tag');
    await expect(page.locator('.shared-search')).toBeFocused();
    await expect(cards(page)).toHaveCount(0);
    expect(asked, 'only whether it may').toHaveLength(1);
    await page.locator('.shared-search').fill('0');
    await expect(cards(page)).toHaveCount(12);
    await page.locator('.shared-search').fill('p');
    await expect(cards(page)).toHaveCount(15);
    await page.locator('.shared-search').fill('b');
    await expect(cards(page)).toHaveCount(24);
    await expect(page.locator('.shared-mine')).toBeHidden();
    await expect(page.locator('.shared-report')).toHaveCount(0);
    await page.locator('.shared-more').click();
    await expect(cards(page)).toHaveCount(30);
    await expect(page.locator('.shared-more')).toBeHidden();

    // Its tags are words of the search.
    await cards(page).first().locator('.shared-tag', { hasText: 'bell' }).click();
    await expect(page.locator('.shared-search')).toHaveValue('b bell');
    await expect(cards(page)).toHaveCount(15);
    await expect(cards(page).first().locator('.shared-tag.active')).toHaveText('bell');
    await cards(page).first().locator('.shared-tag.active').click();
    await expect(page.locator('.shared-search')).toHaveValue('b');
    await expect(cards(page)).toHaveCount(24);
    await page.locator('.shared-search').fill('piano 04');
    await expect(cards(page)).toHaveCount(1);

    const play = cards(page).locator('.project-card-play');
    await play.click();
    await expect(play).toBeEnabled();
    const add = cards(page).getByText('Add', { exact: true });
    await add.click();
    await expect(add).toBeEnabled();
    await add.click();          // twice is once
    const patches = await page.evaluate(() => Object.values(window.__opProject.get().patches).map((p) => [p.name, p.algorithm, p.feedback, atob(p.voice_data).length, p.tags]));
    expect(patches).toEqual([['E.PIANO 04', 4, 5, 128, ['piano', 'bell']]]);

    // And back to what others have shared.
    await page.locator('.shared-search').fill('');
    await page.locator('.shared-kind').selectOption('');
    await expect(page.locator('.shared-status')).toHaveText('Nobody has shared anything yet.');
    await expect(cards(page)).toHaveCount(0);
});

test('logged out, it is gone', async ({ page }) => {
    await enter(page, 'Kompadre');
    await expect.poll(() => options(page)).toContain('Codebook');
    await page.locator('.shared-kind').selectOption('codebook');
    await page.locator('.shared-search').fill('bass');
    await expect(cards(page)).toHaveCount(15);
    await page.evaluate(async () => {
        const { createShareApi } = await import('/html/components/share-api.js');
        await createShareApi().logout();
        await document.querySelector('.shared-tab').accountChanged();
    });
    await expect(cards(page)).toHaveCount(0);
    expect(await options(page)).not.toContain('Codebook');
    await expect(page.locator('.shared-kind')).toHaveValue('');
});

test('another account is asked about once and sees nothing of it; one without a name is not asked', async ({ page }) => {
    const asked = await enter(page, 'Ann');
    await expect.poll(() => asked.length).toBe(1);
    await page.locator('.dock-tab-mixer').click();
    const again = page.waitForResponse(/\/api\/account/);
    await page.locator('.dock-tab-shared').click();
    if (!(await page.locator('.shared-tab').isVisible())) await page.locator('.dock-tab-shared').click();
    await again;
    expect(await options(page)).not.toContain('Codebook');
    expect(asked).toHaveLength(1);
    // The browser itself reports the refusal.
    page.opErrors.splice(0, page.opErrors.length, ...page.opErrors.filter((e) => !/403/.test(e)));
});
