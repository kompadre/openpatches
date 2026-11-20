// The project shelf: the other projects, as cards across the top of the
// Patches tab (Projects as modules, P1).
//
// Read-only by construction. A card is drawn from `session.read(id)` — a
// copy of the stored body, never `open()` — and nothing here writes a body.
// The one action is **Open**, which is the File menu's project switch.
// Auditioning a card beside the open project (P2), re-voicing its audition
// copy (P3) and importing parts of it (P4) build on these cards.
//
// The open project is not on the shelf: it is the canvas below.
//
// Bodies are big and live in IndexedDB, so they are read lazily and cached
// by id + `modified`; a project that has not changed since the last draw is
// not read again. The index (names, dates) is the profile's and synchronous,
// so the cards themselves appear at once and fill in as their bodies arrive.

import { el } from './modal.js';

const FOLD_KEY = 'openpatches_project_shelf_folded';

// The Mixer's slot colours (voicebank.js PATCH_COLORS): a track's dot here
// is the colour that slot has in the Mixer.
const SLOT_COLORS = ['#e94560', '#4caf50', '#2196f3', '#ff9800', '#9c27b0', '#00bcd4', '#ff5722', '#607d8b'];

/**
 * What a card says about a project body. Pure, so it is tested on its own.
 *
 * `tracks` are the voiced ones (a bare track — the roll makes one the moment
 * a note is drawn — has nothing to play), in slot order, each with the
 * patch's display name: the user's rename (`patchNames`) over the stored
 * name over the track's own name.
 *
 * @param {object} body  a project body, as `session.read()` returns it
 * @returns {{id, name, bpm, sections: string[], tracks: Array<{slot, name, patch, volume, mute}>}}
 */
export function projectSummary(body) {
    const b = body && typeof body === 'object' ? body : {};
    const patches = b.patches && typeof b.patches === 'object' ? b.patches : {};
    const names = b.patchNames && typeof b.patchNames === 'object' ? b.patchNames : {};
    const tracks = (Array.isArray(b.tracks) ? b.tracks : [])
        .filter(t => t && t.voiceData)
        .slice()
        .sort((x, y) => x.slot - y.slot)
        .map(t => ({
            slot: t.slot,
            name: t.name || '',
            patch: (t.patchId && (names[t.patchId] || (patches[t.patchId] && patches[t.patchId].name)))
                || t.name || 'Untitled',
            volume: Number.isFinite(t.volume) ? t.volume : null,
            mute: !!t.mute,
        }));
    return {
        id: b.id || null,
        name: b.name || 'Untitled project',
        bpm: Number.isFinite(b.bpm) ? b.bpm : null,
        sections: (Array.isArray(b.sections) ? b.sections : []).map(s => (s && s.name) || ''),
        tracks,
    };
}

function readFolded() {
    try { return localStorage.getItem(FOLD_KEY) === '1'; } catch { return false; }
}

function saveFolded(folded) {
    try { localStorage.setItem(FOLD_KEY, folded ? '1' : '0'); } catch { /* view pref only */ }
}

/**
 * @param {object} opts
 * @param {object} opts.session        the project session (list, getId, read, open, subscribe)
 * @param {function} [opts.onOpened]   after Open switched project (app.js redraws the bench)
 * @param {function} [opts.appendLog]
 * @returns {HTMLElement} the shelf, with `refresh()` and `destroy()` on it
 */
export function createProjectShelf({ session, onOpened = () => {}, appendLog = () => {} } = {}) {
    const root = el('section', 'project-shelf');
    const head = el('div', 'project-shelf-head');
    const fold = el('button', 'project-shelf-fold');
    fold.type = 'button';
    const title = el('span', 'project-shelf-title', 'Projects');
    const count = el('span', 'project-shelf-count', '');
    fold.appendChild(el('span', 'project-shelf-caret', ''));
    fold.appendChild(title);
    fold.appendChild(count);
    head.appendChild(fold);
    const list = el('div', 'project-shelf-list');
    root.appendChild(head);
    root.appendChild(list);

    let folded = readFolded();
    // id → { modified, summary } for bodies already read.
    const cache = new Map();
    // Bumped on every refresh, so a body that arrives after a newer draw
    // started is not painted into a card that no longer exists.
    let generation = 0;

    function syncFold() {
        root.classList.toggle('folded', folded);
        fold.setAttribute('aria-expanded', String(!folded));
        fold.title = folded ? 'Show the other projects' : 'Fold the projects away';
    }

    fold.addEventListener('click', () => {
        folded = !folded;
        saveFolded(folded);
        syncFold();
        if (!folded) refresh();
    });

    function fillCard(card, summary) {
        card.classList.remove('loading');
        const meta = card.querySelector('.project-card-meta');
        const parts = [];
        const n = summary.sections.length;
        parts.push(n === 1 ? '1 section' : `${n} sections`);
        if (summary.bpm) parts.push(`${summary.bpm} BPM`);
        meta.textContent = parts.join(' · ');

        const tracks = card.querySelector('.project-card-tracks');
        tracks.innerHTML = '';
        if (summary.tracks.length === 0) {
            tracks.appendChild(el('li', 'project-card-empty', 'No voices yet'));
            return;
        }
        for (const t of summary.tracks) {
            const li = el('li', 'project-card-track' + (t.mute ? ' muted' : ''));
            li.dataset.slot = String(t.slot);
            const dot = el('span', 'project-card-dot');
            dot.style.background = SLOT_COLORS[t.slot % SLOT_COLORS.length];
            li.appendChild(dot);
            li.appendChild(el('span', 'project-card-slot', String(t.slot + 1)));
            li.appendChild(el('span', 'project-card-patch', t.patch));
            li.title = `Slot ${t.slot + 1}: ${t.patch}`
                + (t.volume != null ? ` · volume ${t.volume}` : '')
                + (t.mute ? ' · muted' : '');
            tracks.appendChild(li);
        }
    }

    function failCard(card) {
        card.classList.remove('loading');
        card.classList.add('missing');
        card.querySelector('.project-card-meta').textContent = 'Its data is missing';
        card.querySelector('.project-card-open').disabled = true;
    }

    function makeCard(entry) {
        const card = el('article', 'project-card loading');
        card.dataset.projectId = entry.id;
        card.appendChild(el('h4', 'project-card-name', entry.name));
        card.appendChild(el('div', 'project-card-meta', 'Reading…'));
        card.appendChild(el('ul', 'project-card-tracks'));

        const actions = el('div', 'project-card-actions');
        const open = el('button', 'project-card-open', 'Open');
        open.type = 'button';
        open.title = `Open “${entry.name}” — the project you have open now is kept, as always`;
        open.addEventListener('click', async () => {
            open.disabled = true;
            const opened = await session.open(entry.id, 'project-shelf');
            if (!opened) {
                appendLog(`Could not open ${entry.name} — its data is missing`);
                failCard(card);
                return;
            }
            appendLog(`Opened project: ${opened.name}`);
            onOpened(opened);
        });
        actions.appendChild(open);
        card.appendChild(actions);
        return card;
    }

    /** Redraw from the index; bodies are read only where they changed. */
    function refresh() {
        const gen = ++generation;
        const currentId = session.getId();
        const others = session.list().filter(e => e.id !== currentId);
        count.textContent = others.length ? String(others.length) : '';
        root.classList.toggle('empty', others.length === 0);
        list.innerHTML = '';
        if (others.length === 0) {
            list.appendChild(el('p', 'project-shelf-none',
                'No other projects. Each one you make or import appears here.'));
            return;
        }
        const live = new Set(others.map(e => e.id));
        for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
        if (folded) return;   // the index is cheap; bodies wait until shown

        for (const entry of others) {
            const card = makeCard(entry);
            list.appendChild(card);
            const hit = cache.get(entry.id);
            if (hit && hit.modified === entry.modified) {
                fillCard(card, hit.summary);
                continue;
            }
            session.read(entry.id).then((body) => {
                if (gen !== generation) return;
                if (!body) { failCard(card); return; }
                const summary = projectSummary(body);
                cache.set(entry.id, { modified: entry.modified, summary });
                fillCard(card, summary);
            }, () => { if (gen === generation) failCard(card); });
        }
    }

    // A switch, a rename, a new or imported project: all arrive as
    // 'project'. Edits inside the open project never change another card.
    const unsubscribe = session.subscribe((e) => {
        if (e && e.kind === 'project') refresh();
    });

    syncFold();
    refresh();

    root.refresh = refresh;
    root.destroy = () => { unsubscribe(); generation++; };
    return root;
}
