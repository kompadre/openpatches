// The Shared tab: what others have published, found by name and tag, played
// before anything is opened, then opened as a copy, taken apart, or added.
//
// It never writes: opening, importing and adding are app.js's (`actions`),
// the same as for files. Everything drawn here was written by strangers, so
// it goes in as text only, and a document passes `readShared()` before
// anything else sees it.
//
// One account also finds the server's own collection of voices here, as one
// more thing to show: the codebook. Who that is, the server says.

import { el } from './modal.js';
import { readShared, codebookPatch } from './share-model.js';

const TYPING_MS = 250;
const SHOWN_TAGS = 24;
const CODEBOOK = 'codebook';
const CODEBOOK_PAGE = 60;

const strings = (v) => (Array.isArray(v) ? v.filter(s => typeof s === 'string') : []);

/** "120 BPM · 3 sections" — whatever of it the server knows. */
export function describeItem(item) {
    const s = item.summary || {};
    const parts = [{ patch: 'Patch', container: 'Container' }[item.kind] || 'Project'];
    if (Number.isFinite(s.count)) parts.push(s.count === 1 ? '1 patch' : `${s.count} patches`);
    if (Number.isFinite(s.bpm)) parts.push(`${s.bpm} BPM`);
    if (Number.isFinite(s.sections)) parts.push(s.sections === 1 ? '1 section' : `${s.sections} sections`);
    if (Number.isFinite(item.updated)) parts.push(new Date(item.updated).toLocaleDateString());
    return parts.join(' · ');
}

/**
 * @param {object} opts
 * @param {object} opts.api        share-api.js
 * @param {object} opts.preview    shared-preview.js
 * @param {object} opts.actions    openCopy(project, item), importParts(project), addPatches(patches, item),
 *                                 downloadPatch(patch, item),
 *                                 playPatch(patch), beforePreview(), share(), account(), report(item)
 * @param {function} opts.showError
 * @returns {HTMLElement} the tab's content, with `refresh()` on it
 */
export function createSharedTab({ api, preview, actions, showError, confirm = (m) => window.confirm(m) }) {
    const root = el('section', 'shared-tab');
    const query = { q: '', tags: [], kind: '', mine: false };
    let items = [];
    let generation = 0;          // an answer to an older question is dropped
    const documents = new Map(); // id + version → what readShared() made of it

    const bar = el('div', 'shared-bar');
    const search = el('input', 'shared-search');
    search.type = 'search';
    search.placeholder = 'Name, author or tag';
    search.setAttribute('aria-label', 'Search what others have shared');
    const kind = el('select', 'shared-kind');
    kind.setAttribute('aria-label', 'What to show');
    const kindOption = (value, label) => {
        const o = el('option', null, label);
        o.value = value;
        return o;
    };
    for (const [value, label] of [['', 'Everything'], ['project', 'Projects'], ['container', 'Containers'], ['patch', 'Patches']]) {
        kind.appendChild(kindOption(value, label));
    }
    const codebookOption = kindOption(CODEBOOK, 'Codebook');     // in the list once the server has said yes
    const mineLabel = el('label', 'shared-mine');
    const mine = el('input');
    mine.type = 'checkbox';
    mineLabel.appendChild(mine);
    mineLabel.appendChild(el('span', null, 'Only mine'));
    const share = el('button', 'shared-share', 'Share…');
    share.type = 'button';
    share.title = 'Share this project, a container or a patch, or save it only for yourself';
    share.addEventListener('click', () => actions.share());
    const account = el('button', 'shared-account', 'Log in…');
    account.type = 'button';
    account.addEventListener('click', () => actions.account());
    for (const n of [search, kind, mineLabel, share, account]) bar.appendChild(n);

    const tagRow = el('div', 'shared-tags');
    const status = el('p', 'shared-status');
    status.setAttribute('role', 'status');
    const cards = el('div', 'shared-cards');
    const more = el('button', 'shared-more', 'Show more');
    more.type = 'button';
    more.hidden = true;
    for (const n of [bar, tagRow, status, cards, more]) root.appendChild(n);

    let timer = null;
    search.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => { query.q = search.value.trim(); load(); }, TYPING_MS);
    });
    kind.addEventListener('change', () => {
        query.kind = kind.value;
        items = [];         // nothing of the one belongs among the other
        cards.innerHTML = '';
        more.hidden = true;
        load();
        if (inCodebook()) search.focus();
    });
    mine.addEventListener('change', () => { query.mine = mine.checked; load(); });
    more.addEventListener('click', () => load(items.length));

    const inCodebook = () => query.kind === CODEBOOK;
    const words = () => query.q.split(/\s+/).filter(Boolean);

    function toggleTag(tag) {
        const same = (t) => t.toLowerCase() === tag.toLowerCase();
        if (inCodebook()) {     // its tags are found by the same words as its names
            query.q = search.value = (words().some(same) ? words().filter(t => !same(t)) : [...words(), tag]).join(' ');
            load();
            return;
        }
        query.tags = query.tags.some(same) ? query.tags.filter(t => !same(t)) : [...query.tags, tag];
        load();
    }

    function tagButton(tag, count) {
        const b = el('button', 'tag-chip shared-tag', tag);
        b.type = 'button';
        const on = (inCodebook() ? words() : query.tags).some(t => t.toLowerCase() === tag.toLowerCase());
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
        if (count) b.appendChild(el('span', 'shared-tag-count', String(count)));
        b.addEventListener('click', () => toggleTag(tag));
        return b;
    }

    let tags = [];
    function drawTags() {
        tagRow.innerHTML = '';
        if (inCodebook()) return;
        // What is being filtered by stays in reach, however rare.
        const rare = query.tags.filter(t => !tags.slice(0, SHOWN_TAGS).some(x => x.tag.toLowerCase() === t.toLowerCase()));
        for (const t of rare) tagRow.appendChild(tagButton(t));
        for (const { tag, count } of tags.slice(0, SHOWN_TAGS)) tagRow.appendChild(tagButton(tag, count));
    }

    async function read(item) {
        if (item.codebook) return { patch: codebookPatch(item) };
        const key = item.id + '@' + item.updated;
        if (!documents.has(key)) {
            if (documents.size > 20) documents.clear();
            documents.set(key, readShared(await api.document(item.id)));
        }
        return structuredClone(documents.get(key));
    }

    function button(cls, label, title, onClick) {
        const b = el('button', cls, label);
        b.type = 'button';
        b.title = title;
        b.addEventListener('click', async () => {
            b.disabled = true;
            try { await onClick(); } catch (e) { showError(e.message); } finally { b.disabled = false; }
        });
        return b;
    }

    /** The patches of a container, each to be heard by itself. */
    function patchRow(item, names) {
        const row = el('div', 'shared-patches');
        names.forEach((name, i) => row.appendChild(button('shared-patch', name || 'Untitled', 'Hear one note', async () => {
            preview.stop();
            await actions.playPatch((await read(item)).patches[i]);
        })));
        const rest = (item.summary.count || 0) - names.length;
        if (rest > 0) row.appendChild(el('span', 'shared-patches-rest', `and ${rest} more`));
        return row;
    }

    /** What the closed row says after the name. */
    function rowInfo(item) {
        const kindName = { container: 'Container', project: 'Project' }[item.kind];
        return [
            item.removed ? 'Taken down' : item.mine && (item.private ? '🔒 Yours' : 'Yours'),
            item.author && 'by ' + item.author,
            kindName,
            strings(item.tags).join(', '),
        ].filter(Boolean).join(' · ');
    }

    /** One line: hear it, its name, get it. The name unfolds the rest. */
    function makeRow(item) {
        const card = el('article', 'shared-card');
        card.dataset.id = item.id;
        const row = el('div', 'shared-row');
        const details = el('div', 'shared-details');
        details.hidden = true;

        const toggle = el('button', 'shared-toggle');
        toggle.type = 'button';
        toggle.title = item.name;
        toggle.setAttribute('aria-expanded', 'false');
        toggle.appendChild(el('span', 'project-card-name', item.name));
        toggle.appendChild(el('span', 'shared-info', rowInfo(item)));
        toggle.addEventListener('click', () => {
            details.hidden = !details.hidden;
            toggle.setAttribute('aria-expanded', String(!details.hidden));
        });

        let play, get;
        if (item.kind === 'patch') {
            play = button('project-card-play', '▶', 'Hear one note', async () => {
                preview.stop();
                await actions.playPatch((await read(item)).patch);
            });
            get = button('project-card-open shared-get', 'Download', 'Into the container DOWNLOADED of your project', async () => {
                actions.downloadPatch((await read(item)).patch, item);
                get.textContent = '✓ Downloaded';
            });
        } else if (item.kind === 'container') {
            play = button('project-card-play', '▶', 'Hear a note of each patch', async () => {
                const st = preview.state();
                preview.stop();
                if (st && st.id === item.id) return;
                const { patches } = await read(item);
                actions.beforePreview();
                await preview.playPatches(item.id, patches);
            });
            get = button('project-card-open shared-get', 'Add', 'Add this container to your project', async () => {
                actions.addPatches((await read(item)).patches, item);
            });
        } else {
            play = button('project-card-play', '▶', 'Hear the piece', async () => {
                const st = preview.state();
                if (st && st.id === item.id) { preview.stop(); return; }
                preview.stop();
                const { project } = await read(item);
                actions.beforePreview();
                await preview.play(item.id, project);
            });
            get = button('project-card-open shared-get', 'Open', 'Open a copy — the project you have open now is kept', async () => {
                const { project } = await read(item);
                preview.stop();
                actions.openCopy({ ...project, name: item.name }, item);
            });
        }
        for (const n of [play, toggle, get]) row.appendChild(n);
        card.appendChild(row);

        if (!item.codebook) details.appendChild(el('div', 'project-card-meta', describeItem(item)));
        const names = strings(item.summary && item.summary.tracks);
        if (names.length) details.appendChild(el('div', 'shared-tracks', names.join(', ')));
        const sounds = strings(item.summary && item.summary.patches);
        if (sounds.length) details.appendChild(patchRow(item, sounds));
        const own = el('div', 'shared-card-tags');
        for (const tag of strings(item.tags)) own.appendChild(tagButton(tag));
        if (own.children.length) details.appendChild(own);
        if (item.kind === 'project') {
            details.appendChild(button('project-card-open shared-parts', 'Import parts…', 'Pick patches and patterns for your project', async () => {
                actions.importParts((await read(item)).project);
            }));
        }
        if (item.mine) {
            const line = el('div', 'shared-card-mine');
            line.appendChild(el('span', null, item.removed ? `Taken down, only you see it: ${item.removed}` : item.private ? '🔒 Only you can see it' : 'Shared by you'));
            const hidden = item.private || !!item.removed;
            line.appendChild(button('shared-remove', 'Remove', hidden ? 'Delete it from the server' : 'Stop sharing it', async () => {
                if (!confirm(hidden
                    ? `Delete “${item.name}” from the server? What you have in this browser stays.`
                    : `Stop sharing “${item.name}”? Copies others have made stay with them.`)) return;
                await api.remove(item.id);
                await refresh();
            }));
            details.appendChild(line);
        } else if (!item.codebook) {
            const line = el('div', 'shared-card-report');
            line.appendChild(button('shared-report', 'Report…', 'Tell whoever runs this site that something is wrong with it', () => actions.report(item)));
            details.appendChild(line);
        }
        if (details.children.length) card.appendChild(details);
        else toggle.disabled = true;        // the row says it all
        syncPreview(card);
        return card;
    }

    function syncPreview(card) {
        const play = card.querySelector('.project-card-play');
        const st = preview.state();
        const here = !!st && st.id === card.dataset.id;
        card.classList.toggle('auditioning', here);
        play.classList.toggle('active', here);
        play.textContent = here ? '■' : '▶';
        play.setAttribute('aria-label', here ? 'Stop' : 'Play');
        if (here) play.disabled = false;     // it stops what it has started
        card.querySelectorAll('.shared-patch').forEach((b, i) => b.classList.toggle('active', here && st.index === i));
    }
    preview.subscribe(() => { for (const c of cards.querySelectorAll('.shared-card')) syncPreview(c); });

    async function load(offset = 0) {
        const mineNow = ++generation;
        const loggedIn = api.loggedIn();
        if (!loggedIn) allowCodebook(false);
        mineLabel.hidden = !loggedIn || inCodebook();
        account.textContent = loggedIn ? 'Profile…' : 'Log in…';
        if (!loggedIn) { query.mine = false; mine.checked = false; }
        drawTags();
        if (inCodebook() && !query.q) {     // thousands: only what is searched for
            items = [];
            cards.innerHTML = '';
            more.hidden = true;
            status.textContent = 'Type a name or a tag to search the codebook.';
            return;
        }
        if (!offset && !items.length) status.textContent = 'Loading…';
        try {
            const codebook = inCodebook();
            const got = codebook ? await api.codebook({ q: query.q, limit: CODEBOOK_PAGE, offset }) : await api.list({ ...query, offset });
            if (mineNow !== generation) return;
            if (codebook) for (const it of got.items) it.codebook = true;
            if (!offset) { items = []; cards.innerHTML = ''; }
            // A page may repeat what moved down since the last one.
            const fresh = got.items.filter(it => !items.some(x => x.id === it.id));
            items.push(...fresh);
            for (const it of fresh) cards.appendChild(makeRow(it));
            more.hidden = !got.more;
            const asked = query.q || query.tags.length || query.kind || query.mine;
            status.textContent = items.length ? '' : asked ? 'Nothing found.' : 'Nobody has shared anything yet.';
        } catch (e) {
            if (mineNow !== generation) return;
            items = [];
            cards.innerHTML = '';
            more.hidden = true;
            status.textContent = e.message;
        }
    }

    function allowCodebook(yes) {
        if (yes === codebookOption.isConnected) return;
        if (yes) { kind.appendChild(codebookOption); return; }
        codebookOption.remove();
        if (inCodebook()) { query.kind = kind.value = ''; items = []; cards.innerHTML = ''; }
    }

    // The name decides who may see the codebook, so an account is asked for
    // again only under another one, and without one not at all.
    let askedAs = '';
    async function askForCodebook(alias) {
        if (alias === askedAs) return;
        let yes = false;
        try { await api.codebook({ limit: 1 }); yes = true; } catch (e) {
            if (e.status !== 403 && e.status !== 404) return;       // no answer: next time
        }
        askedAs = alias;
        if (!yes && inCodebook()) { allowCodebook(false); load(); } else allowCodebook(yes && api.loggedIn());
    }

    /** Whoever runs the server sees here that somebody has written. */
    async function askAccount() {
        if (!api.loggedIn()) return;
        let n = 0;
        let alias = '';
        try {
            const a = await api.account();
            n = a.reports || 0;
            alias = a.alias || '';
        } catch { return; /* the list says what is wrong */ }
        await askForCodebook(alias);
        if (n && api.loggedIn()) account.textContent = `Profile… (${n === 1 ? '1 message' : `${n} messages`})`;
    }

    async function refresh() {
        const listed = load();
        try { tags = await api.tags(); } catch { tags = []; }     // the list says what is wrong
        drawTags();
        await listed;
        await askAccount();
    }

    /** Another account, or none: nothing read with the old one is kept. */
    root.accountChanged = () => {
        preview.stop();
        documents.clear();
        askedAs = '';
        allowCodebook(false);
        items = [];
        cards.innerHTML = '';
        query.mine = mine.checked = api.loggedIn();     // what one logs in for
        return refresh();
    };
    root.refresh = refresh;
    return root;
}
