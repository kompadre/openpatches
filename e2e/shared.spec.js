// The Shared tab and Share…, from an empty server to someone else's browser.
//
// Runs against a stand-in for the server. With SHARE_SERVER=1 (and FMGUESSR
// pointing at a real one, started with -db) the same tests use that instead.
import { test, expect, openApp } from './fixtures.js';

const REAL = !!process.env.SHARE_SERVER;
const unique = REAL ? ' ' + Date.now().toString(36) : '';

/** What the server does, as far as the page can tell. */
function standIn() {
    const items = [];
    const docs = {};
    const tokens = {};
    return async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const say = (status, body) => route.fulfill({ status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
        const me = tokens[(req.headers().authorization || '').slice(7)];
        const id = url.pathname.split('/')[3];
        if (url.pathname === '/api/account') {
            if (req.method() === 'GET') return say(200, { declared: me.declared });
            const token = 't' + Object.keys(tokens).length;
            tokens[token] = { declared: false };
            return say(201, { code: 'zoo zebra youth yellow year yard', token });
        }
        if (url.pathname === '/api/login') return say(200, { token: Object.keys(tokens)[0] });
        if (id === 'tags') {
            const n = {};
            for (const t of items.flatMap(i => i.tags)) n[t] = (n[t] || 0) + 1;
            return say(200, { tags: Object.entries(n).map(([tag, count]) => ({ tag, count })) });
        }
        if (req.method() === 'DELETE') { items.splice(items.findIndex(i => i.id === id), 1); return say(204); }
        if (req.method() === 'GET' && id) return say(200, docs[id]);
        if (req.method() === 'GET') {
            const q = (url.searchParams.get('q') || '').toLowerCase().split(' ').filter(Boolean);
            const tags = url.searchParams.getAll('tag');
            return say(200, { more: false, items: items.filter(i => q.every(w => (i.name + i.author + i.tags).toLowerCase().includes(w)) && tags.every(t => i.tags.includes(t)))
                .map(({ owner, ...i }) => ({ ...i, mine: !!me && owner === me })) });
        }
        const b = req.postDataJSON();
        if (!me.declared && !b.declare) return say(403, { error: 'Declare first' });
        me.declared = true;
        const old = req.method() === 'PUT' && items.find(i => i.id === id);
        const p = b.doc.project;
        const item = Object.assign(old || { id: 'id' + items.length }, {
            kind: p ? 'project' : 'patch', name: b.name, author: b.author, tags: b.tags, updated: Date.now(), owner: me,
            summary: p ? { bpm: p.bpm, sections: p.sections.length, tracks: p.tracks.map(t => t.name) } : {},
        });
        if (!old) items.unshift(item);
        docs[item.id] = b.doc;
        return say(old ? 200 : 201, item);
    };
}

async function open(page, server) {
    if (!REAL) await page.route(/\/api\/(account|login|shared)/, server);
    await openApp(page);
}

async function seed(page, name) {
    await page.evaluate(async (name) => {
        const M = await import('/html/components/project-model.js');
        const { patchStore, createPatch } = await import('/html/components/patch-model.js');
        const s = window.__opProject;
        s.rename(name, 'e2e');
        // INIT VOICE with a carrier that sounds.
        const v = new Uint8Array(128);
        for (let op = 0; op < 6; op++) v.set([99, 99, 99, 99, 99, 99, 99, 0, 0, 0, 0, 0, 7 << 3, 0, op === 5 ? 99 : 0, 2, 0], op * 17);
        v.set([99, 99, 99, 99, 50, 50, 50, 50, 0, 0, 0, 0, 0, 0, 0, 24], 102);
        const voiceData = btoa(String.fromCharCode(...v));
        patchStore.put(createPatch({ id: 'p1', name: 'Pling', voice_data: voiceData }));
        const pattern = s.createPattern({ name: 'Riff', notes: [{ midi: 60, start: 0, dur: 4 }, { midi: 64, start: 8, dur: 4 }] }, 'e2e');
        s.update((project, section) => {
            const track = M.createTrack({ name: 'Keys', slot: 0, voiceData, patchId: 'p1' });
            project.tracks.push(track);
            M.addClip(project, section, { trackId: track.id, patternId: pattern.id, startCol: 0 });
        }, 'e2e', 'tracks');
    }, name);
}

const tab = (page) => page.locator('.dock-tab-shared').click();
const card = (page, name) => page.locator('.shared-card', { has: page.locator('.project-card-name', { hasText: name }) });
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
    await expect(card(page, song).locator('.shared-card-mine')).toBeVisible();

    // The second time neither; the same project replaces its old version.
    await page.locator('.shared-share').click();
    await expect(dialog.locator('.share-declare')).toHaveCount(0);
    await expect(dialog.locator('.share-replace input')).toBeChecked();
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
    const other = await (await browser.newContext({ baseURL: page.url() })).newPage();
    await other.addInitScript(() => { localStorage.setItem('openpatches_tutorial', 'completed'); localStorage.setItem('openpatches_demo_offered', '1'); });
    await open(other, server);
    await tab(other);
    await other.locator('.shared-search').fill('drive ann' + unique);
    await expect(card(other, song)).toHaveCount(1);
    await expect(card(other, 'Pling')).toHaveCount(0);
    await expect(card(other, song).locator('.shared-card-mine')).toHaveCount(0);
    await other.locator('.shared-tags .shared-tag', { hasText: 'synthwave' }).click();
    await expect(card(other, song)).toHaveCount(1);

    const play = card(other, song).locator('.project-card-play');
    await play.click();
    await expect(play).toHaveText('■ Stop');
    await expect(play).toHaveText('▶ Play', { timeout: 15000 });     // it ends by itself
    await play.click();
    await expect(play).toHaveText('■ Stop');
    await other.locator('[data-menu="history"] .menu-label').click();
    await other.locator('#menu-emergency-stop').click();
    await expect(play).toHaveText('▶ Play');

    // Parts of it into the open project, then the whole as a copy.
    await card(other, song).getByText('Import parts…').click();
    await other.locator('.import-into-go').click();
    const names = () => other.evaluate(() => { const p = window.__opProject.get(); return [p.name, Object.values(p.patterns).map(x => x.name), Object.values(p.patches).map(x => x.name)]; });
    expect(await names()).toEqual([expect.not.stringContaining('Night'), expect.arrayContaining(['Riff']), ['Pling']]);
    await card(other, song).getByText('Open', { exact: true }).click();
    await expect.poll(names).toEqual([song, ['Riff'], ['Pling']]);
    expect(await other.evaluate(() => window.__opProject.get().sections[0].clips.length)).toBe(1);

    await other.locator('.shared-tags .shared-tag.active').click();
    await other.locator('.shared-search').fill('pling' + unique);
    await card(other, 'Pling' + unique).getByText('Add', { exact: true }).click();
    await expect.poll(async () => (await names())[2].length).toBe(2);
    await other.context().close();

    // Gone again.
    page.once('dialog', d => d.accept());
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

test('on a phone it is under Misc, and fits', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL: test.info().project.use.baseURL });
    const page = await ctx.newPage();
    await page.addInitScript(() => { localStorage.setItem('openpatches_tutorial', 'completed'); localStorage.setItem('openpatches_demo_offered', '1'); });
    if (!REAL) await page.route(/\/api\/shared/, standIn());
    await page.goto('/index.html');
    await page.locator('.dock-tab-misc').tap();
    await page.locator('.dock-misc-menu .dock-tab-shared').tap();
    await expect(page.locator('.shared-share')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await ctx.close();
});
