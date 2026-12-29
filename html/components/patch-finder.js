// Patches with a name like an instrument's, out of what the Shared tab finds:
// single patches others have shared and, for the account the server lets in,
// its codebook. For the MIDI import, a line per result: hear it, use it.
//
// The server wants every word of a search to occur, and a DX7 name has ten
// letters: "Glockenspiel" is there as "Glockensp", an "Acoustic Bass" as
// "BASS 1". So each word is asked for by itself, by how it begins, and what
// has most of them in its name comes first.

import { el } from './modal.js';
import { readShared, codebookPatch } from './share-model.js';
import { isPhone } from './phone.js';

const TYPING_MS = 250;
const BEGINS = 5;           // letters of a word that are asked for
const MAX_WORDS = 4;
const SHOWN = 40;
const PAGE = 100;           // of the codebook
const PAGES = 3;

/** What says nothing of the sound in an instrument's name. */
const EMPTY = /(?<![\p{L}\p{N}])(tracks?|instruments?|inst|midi|channel|chan|part|staff|untitled|left|right|hand|lh|rh|acoustic)(?![\p{L}\p{N}])/giu;

/** What to look for, for an instrument called `name`: "Track 3: Slap Bass" → "3 Slap Bass"; nothing for "Track 3". */
export function searchFor(name) {
    const text = String(name).replace(EMPTY, ' ').replace(/[^\p{L}\p{N}.#&'-]+/gu, ' ').trim();
    return soundWords(text).length ? text : '';
}

/** The words of a search, without numbers and single letters. */
export function soundWords(text) {
    const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
    return [...new Set(words.filter(w => w.length > 1 && !/^\d+$/.test(w)))].slice(0, MAX_WORDS);
}

const begin = (word) => word.slice(0, BEGINS);
const letters = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** How many letters two names begin with in common, whatever is between them: "E.Piano 1" and "E.PIANO  1", 7. */
function alike(a, b) {
    let n = 0;
    while (n < a.length && a[n] === b[n]) n++;
    return n;
}

/**
 * `items` by how much they are like `text`: how many of its words they have,
 * in the name more than in a tag, a rare one more than a common one.
 */
export function rankPatches(items, text) {
    const wanted = letters(text);
    const scores = new Map(items.map(item => [item, alike(letters(item.name), wanted) / 2]));
    const found = new Set();
    for (const w of soundWords(text)) {
        const hits = new Map();
        for (const item of items) {
            const name = item.name.toLowerCase();
            const at = name.indexOf(begin(w));
            if (at >= 0) hits.set(item, 4 + (name.includes(w) ? 1 : 0) + (at === 0 ? 1 : 0));
            else if (Array.isArray(item.tags) && item.tags.join('\n').toLowerCase().includes(begin(w))) hits.set(item, 1);
        }
        const rare = 8 / (1 + Math.log(hits.size || 1));
        for (const [item, hit] of hits) {
            scores.set(item, scores.get(item) + 10 + hit + rare);
            found.add(item);
        }
    }
    return [...found].sort((a, b) => scores.get(b) - scores.get(a) || a.name.localeCompare(b.name));
}

/** `search(text)` → the items like it, the best first. Throws ShareError if there was no answer at all. */
export function createPatchSearch(api) {
    let closed = false;         // the codebook, to this account

    /** All of one question's items, up to PAGES pages. */
    async function all(ask) {
        const items = [];
        for (let page = 0; page < PAGES; page++) {
            const got = await ask(items.length);
            items.push(...got.items);
            if (!got.more || !got.items.length) break;
        }
        return items;
    }

    return async function search(text) {
        const words = soundWords(text).map(begin);
        if (!words.length) return [];
        // Together as well: one word alone may have more than those pages.
        const asked = [...new Set([words.join(' '), ...words])];
        const shared = Promise.all(asked.map(q => all(offset => api.list({ q, kind: 'patch', offset }))));
        const codebook = (async () => {
            if (closed || !api.loggedIn()) return [];
            const ask = (q) => all(offset => api.codebook({ q, limit: PAGE, offset }));
            try {
                const first = await ask(asked[0]);      // whether it may, once
                return [first, ...await Promise.all(asked.slice(1).map(ask))];
            } catch (e) {
                if (e.status !== 403 && e.status !== 404) throw e;
                closed = true;
                return [];
            }
        })();
        const [others, own] = await Promise.allSettled([shared, codebook]);
        const found = new Map();
        for (const it of (others.value || []).flat()) if (!it.removed) found.set(it.id, it);
        for (const it of (own.value || []).flat()) found.set(it.id, { ...it, codebook: true });
        const failed = others.reason || own.reason;
        if (failed && !found.size) throw failed;
        return rankPatches([...found.values()].filter(it => typeof it.name === 'string'), text).slice(0, SHOWN);
    };
}

/**
 * @param {object} opts
 * @param {object} opts.api           share-api.js
 * @param {function} opts.search      createPatchSearch(api)
 * @param {string} opts.name          the instrument's
 * @param {function} opts.play        (patch): hear one note
 * @param {function} opts.onPick      (patch, item)
 * @returns {HTMLElement} the search field and what it finds, with `start()` on it
 */
export function createPatchFinder({ api, search, name, play, onPick }) {
    const root = el('div', 'patch-finder');
    const field = el('input', 'patch-finder-search');
    field.type = 'search';
    field.value = searchFor(name);
    field.placeholder = 'Name or tag';
    field.setAttribute('aria-label', `Search Shared for a patch for ${name}`);
    const status = el('p', 'patch-finder-status');
    status.setAttribute('role', 'status');
    const list = el('div', 'patch-finder-list');
    for (const n of [field, status, list]) root.appendChild(n);

    let timer = null;
    let generation = 0;         // an answer to an older question is dropped
    field.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(find, TYPING_MS);
    });

    async function find() {
        const mine = ++generation;
        const say = (text) => { status.textContent = text; status.hidden = !text; };
        if (!soundWords(field.value).length) {
            list.innerHTML = '';
            say('Type what it should sound like: a name or a tag.');
            return;
        }
        say('Searching…');
        let items = [];
        let failed = '';
        try { items = await search(field.value); } catch (e) { failed = e.message; }
        if (mine !== generation) return;
        list.innerHTML = '';
        for (const item of items) list.appendChild(makeRow(item, say));
        list.scrollTop = 0;
        say(failed || (items.length ? '' : 'Nothing like that in Shared.'));
    }

    function makeRow(item, say) {
        const row = el('div', 'patch-finder-row');
        let patch = null;
        const read = async () => (patch ||= item.codebook ? codebookPatch(item) : readShared(await api.document(item.id)).patch);
        const button = (cls, label, title, act) => {
            const b = el('button', cls, label);
            b.type = 'button';
            b.title = title;
            b.setAttribute('aria-label', `${title}: ${item.name}`);
            b.addEventListener('click', async () => {
                b.disabled = true;
                try {
                    const p = await read();
                    if (!p) throw new Error('That patch has no sound in it.');
                    await act(p);
                } catch (e) { say(e.message); } finally { b.disabled = false; }
            });
            return b;
        };
        row.appendChild(button('project-card-play', '▶', 'Hear one note', play));
        row.appendChild(el('span', 'patch-finder-name', item.name));
        const tags = Array.isArray(item.tags) ? item.tags.filter(t => typeof t === 'string') : [];
        row.appendChild(el('span', 'patch-finder-info', [item.author && 'by ' + item.author, tags.join(', ')].filter(Boolean).join(' · ')));
        row.appendChild(button('patch-finder-use', 'Use', 'Use this patch', (p) => onPick(p, item)));
        return row;
    }

    root.start = () => {
        if (!field.value || !isPhone()) field.focus();      // its keyboard would lie over what is found
        return find();
    };
    return root;
}
