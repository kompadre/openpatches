// The project shelf: the other projects, as cards across the top of the
// Patches tab (Projects as modules, P1).
//
// Read-only by construction. A card is drawn from `session.read(id)` — a
// copy of the stored body, never `open()` — and nothing here writes a body.
// **Open** is the File menu's project switch. **Play** auditions the card
// beside the open project (P2, synth/audition.js): its first section on the
// engine's spare channels, on the open project's clock; **Alone** mutes the
// open project meanwhile. **Import parts…** picks patches and patterns of it
// for the open project (app.js chooseParts). Re-voicing the audition copy (P3)
// builds on these cards.
//
// The open project is not on the shelf: it is the canvas below.
//
// Bodies are big and live in IndexedDB, so they are read lazily and cached
// by id + `modified`; a project that has not changed since the last draw is
// not read again. The index (names, dates) is the profile's and synchronous,
// so the cards themselves appear at once and fill in as their bodies arrive.

import { el } from './modal.js';
import { hasSound } from './project-model.js';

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
        .filter(hasSound)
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
 * @param {function} [opts.importParts]  (body) lets the user pick parts of it for the open project
 * @param {function} [opts.appendLog]
 * @returns {HTMLElement} the shelf, with `refresh()` and `destroy()` on it
 */
export function createProjectShelf({
    session, onOpened = () => {}, appendLog = () => {},
    audition = null, ensureAudio = async () => {}, importParts = null,
} = {}) {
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

    /** Play/Stop and Alone, from the audition's state. */
    function syncAudition(card) {
        const play = card.querySelector('.project-card-play');
        const alone = card.querySelector('.project-card-alone');
        if (!play) return;
        const st = audition && audition.state();
        const mine = !!st && st.id === card.dataset.projectId;
        card.classList.toggle('auditioning', mine);
        play.classList.toggle('active', mine);
        play.textContent = mine ? '■ Stop' : '▶ Play';
        play.title = mine
            ? 'Stop auditioning'
            : 'Audition its first section with your project — on the open project\'s tempo, dry (no effects)';
        alone.hidden = !mine;
        alone.classList.toggle('active', mine && st.solo);
        alone.setAttribute('aria-pressed', String(mine && st.solo));
        const note = card.querySelector('.project-card-note');
        note.textContent = mine && st.dropped
            ? `${st.channels.length} of ${st.channels.length + st.dropped} voices heard` : '';
    }

    function failCard(card) {
        card.classList.remove('loading');
        card.classList.add('missing');
        card.querySelector('.project-card-meta').textContent = 'Its data is missing';
        for (const b of card.querySelectorAll('.project-card-open, .project-card-play, .project-card-parts')) b.disabled = true;
    }

    function makeCard(entry) {
        const card = el('article', 'project-card loading');
        card.dataset.projectId = entry.id;
        card.appendChild(el('h4', 'project-card-name', entry.name));
        card.appendChild(el('div', 'project-card-meta', 'Reading…'));
        card.appendChild(el('ul', 'project-card-tracks'));

        card.appendChild(el('div', 'project-card-note', ''));
        const actions = el('div', 'project-card-actions');
        if (audition) {
            const play = el('button', 'project-card-play', '▶ Play');
            play.type = 'button';
            play.addEventListener('click', async () => {
                if (audition.isAuditioning(entry.id)) { audition.stop(); return; }
                play.disabled = true;
                try {
                    await ensureAudio();
                    // A fresh copy each time: whatever was stored, never the
                    // card's cached summary, and nothing is written back.
                    const body = await session.read(entry.id);
                    if (!body) { failCard(card); return; }
                    if (!audition.start(body)) appendLog(`${entry.name}: nothing to play`);
                } finally {
                    play.disabled = card.classList.contains('missing');
                }
            });
            actions.appendChild(play);

            const alone = el('button', 'project-card-alone', 'Alone');
            alone.type = 'button';
            alone.hidden = true;
            alone.title = 'Hear only this project — your own is muted until you press it again or stop';
            alone.addEventListener('click', () => {
                const st = audition.state();
                if (st && st.id === entry.id) audition.setSolo(!st.solo);
            });
            actions.appendChild(alone);
        }
        if (importParts) {
            const parts = el('button', 'project-card-parts', 'Import parts…');
            parts.type = 'button';
            parts.title = 'Pick patches and patterns of it for the project you have open';
            parts.addEventListener('click', async () => {
                parts.disabled = true;
                const body = await session.read(entry.id);
                if (!body) { failCard(card); return; }
                parts.disabled = false;
                importParts(body);
            });
            actions.appendChild(parts);
        }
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
        syncAudition(card);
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
    // A *switch* also ends an audition: the project it was heard beside is
    // gone, and the auditioned one may be the one just opened.
    let openId = session.getId();
    const unsubscribe = session.subscribe((e) => {
        if (!e || e.kind !== 'project') return;
        const now = session.getId();
        if (now !== openId) {
            openId = now;
            if (audition && audition.state()) audition.stop();
        }
        refresh();
    });
    const unsubscribeAudition = audition
        ? audition.subscribe(() => { for (const card of list.querySelectorAll('.project-card')) syncAudition(card); })
        : () => {};

    syncFold();
    refresh();

    root.refresh = refresh;
    root.destroy = () => { unsubscribe(); unsubscribeAudition(); generation++; };
    return root;
}
