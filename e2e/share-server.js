// For the specs of sharing and sync: a stand-in for the server. With
// SHARE_SERVER=1 (and FMGUESSR pointing at a real one, started with -db) the
// same tests use that instead.
import { openApp } from './fixtures.js';

export const REAL = !!process.env.SHARE_SERVER;
export const unique = REAL ? ' ' + Date.now().toString(36) : '';

/** Another browser, past the welcome. */
export async function otherBrowser(page, browser, server) {
    const other = await (await browser.newContext({ baseURL: page.url() })).newPage();
    await other.addInitScript(() => { localStorage.setItem('openpatches_tutorial', 'completed'); localStorage.setItem('openpatches_demo_offered', '1'); });
    await open(other, server);
    return other;
}

/** 70 voices: E.PIANO 00, BASS 01, E.PIANO 02… */
const CODEBOOK = Array.from({ length: 70 }, (_, i) => {
    const v = Buffer.alloc(128);
    for (let op = 0; op < 6; op++) v.set([99, 99, 99, 99, 99, 99, 99, 0, 0, 0, 0, 0, 7 << 3, 0, op === 5 ? 99 : 0, 2, 0], op * 17);
    v.set([99, 99, 99, 99, 50, 50, 50, 50, i & 31, 5, 0, 0, 0, 0, 0, 24], 102);
    const name = (i % 2 ? 'BASS ' : 'E.PIANO ') + String(i).padStart(2, '0');
    v.write(name.padEnd(10), 118, 'latin1');
    return { id: 'c' + i, kind: 'patch', name, tags: i % 2 ? ['bass'] : ['piano', 'bell'], voice_data: v.toString('base64') };
});

/** What the server does, as far as the page can tell. */
export function standIn({ taken = '' } = {}) {
    const items = [];
    const docs = {};
    const tokens = {};
    let versions = 0;
    const reports = [];
    return async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const say = (status, body) => route.fulfill({ status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
        const me = tokens[(req.headers().authorization || '').slice(7)];
        const id = url.pathname.split('/')[3];
        if (url.pathname === '/api/account') {
            if (req.method() === 'GET') return say(200, { declared: me.declared, alias: me.alias || '', color: me.color || '' });
            if (req.method() === 'PUT') {
                const named = req.postDataJSON();
                if (taken && named.alias === taken) return say(409, { error: 'That name is taken' });
                Object.assign(me, named);
                return say(204);
            }
            if (req.method() === 'DELETE') {
                for (let i = items.length; i--;) if (items[i].owner === me) items.splice(i, 1);
                for (const t of Object.keys(tokens)) if (tokens[t] === me) delete tokens[t];
                return say(204);
            }
            const token = 't' + Object.keys(tokens).length;
            tokens[token] = { declared: false, synced: {} };
            return say(201, { code: 'zoo zebra youth yellow year yard', token });
        }
        if (url.pathname === '/api/codebook') {
            if (!me) return say(401, { error: 'Log in first' });
            if (!/^kompadre/i.test(me.alias || '')) return say(403, { error: 'This is not open to your account' });
            const q = (url.searchParams.get('q') || '').toLowerCase().split(' ').filter(Boolean);
            const from = Number(url.searchParams.get('offset') || 0), limit = Number(url.searchParams.get('limit') || 24);
            const found = CODEBOOK.filter(v => q.every(w => `${v.name} ${v.tags}`.toLowerCase().includes(w)));
            return say(200, { items: found.slice(from, from + limit), more: found.length > from + limit });
        }
        if (url.pathname === '/api/login') return say(200, { token: Object.keys(tokens)[0] });
        if (url.pathname === '/api/report') {
            const { item, text } = req.postDataJSON();
            reports.push({ item: item && items.find(i => i.id === item).name, text, created: Date.now(), closed: false });
            return say(201, { code: 'CODE-' + reports.length });
        }
        if (url.pathname === '/api/report/answer') {
            const r = reports[req.postDataJSON().code.slice(5) - 1];
            return r ? say(200, r) : say(404, { error: 'There is no message with that code' });
        }
        if (url.pathname === '/api/logout') return say(204);         // its account stays
        if (url.pathname.startsWith('/api/synced')) {
            const mine = me.synced;
            const { doc, ...rest } = mine[id] || {};
            if (req.method() === 'GET' && !id) return say(200, { items: Object.values(mine).map(({ doc, ...i }) => i) });
            if (req.method() === 'GET') return doc ? say(200, mine[id]) : say(404, { error: 'There is no such item' });
            if (req.method() === 'DELETE') { delete mine[id]; return say(204); }
            const b = req.postDataJSON();
            if (!doc && b.base) return say(404, { error: 'There is no such item' });
            if (doc && rest.version !== b.base) return say(409, { error: 'changed', item: rest });
            const item = { id, name: b.name, modified: b.modified, version: 'v' + ++versions };
            mine[id] = { ...item, doc: b.doc };
            return say(200, item);
        }
        const visible = items.filter(i => !i.private || i.owner === me);
        if (id === 'tags') {
            const n = {};
            for (const t of visible.flatMap(i => i.tags)) n[t] = (n[t] || 0) + 1;
            return say(200, { tags: Object.entries(n).map(([tag, count]) => ({ tag, count })) });
        }
        if (req.method() === 'DELETE') { items.splice(items.findIndex(i => i.id === id), 1); return say(204); }
        if (req.method() === 'GET' && id) return visible.some(i => i.id === id) ? say(200, docs[id]) : say(404, { error: 'There is no such item' });
        if (req.method() === 'GET') {
            const q = (url.searchParams.get('q') || '').toLowerCase().split(' ').filter(Boolean);
            const tags = url.searchParams.getAll('tag');
            return say(200, { more: false, items: visible.filter(i => (!url.searchParams.has('mine') || i.owner === me) && q.every(w => (i.name + i.author + i.tags).toLowerCase().includes(w)) && tags.every(t => i.tags.includes(t)))
                .map(({ owner, ...i }) => ({ ...i, mine: !!me && owner === me })) });
        }
        const b = req.postDataJSON();
        if (!me.declared && !b.declare && !b.private) return say(403, { error: 'Declare first' });
        me.declared ||= !!b.declare;
        const old = req.method() === 'PUT' && items.find(i => i.id === id);
        const p = b.doc.project;
        const c = b.doc.container;
        const item = Object.assign(old || { id: 'id' + items.length }, {
            kind: p ? 'project' : c ? 'container' : 'patch', private: !!b.private, name: b.name, author: b.author, tags: b.tags, updated: Date.now(), owner: me,
            summary: p ? { bpm: p.bpm, sections: p.sections.length, tracks: p.tracks.map(t => t.name) } : c ? { count: c.patches.length, patches: c.patches.map(x => x.name) } : {},
        });
        if (!old) items.unshift(item);
        docs[item.id] = b.doc;
        return say(old ? 200 : 201, item);
    };
}

export async function open(page, server) {
    if (!REAL) await page.route(/\/api\/(account|login|logout|shared|synced|report|codebook)/, server);
    await openApp(page);
}

export async function seed(page, name) {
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
