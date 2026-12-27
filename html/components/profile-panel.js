// The parts of the Profile dialog (File › Profile…) that have to do with the
// server: the account, and which projects are synced. Who you are and live
// sessions are collab-panel.js, which puts it all together. Also here: the
// question when a project has changed in two places, and the chip in the menu
// bar that says when sync is not working.

import { openModal, el } from './modal.js';

const button = (cls, text, onClick) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
};

/** "26 Dec 2026, 22:41" in the user's own way of writing it. */
export const when = (ms) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** A new code, shown this once: a click beside the dialog must not take it away. */
export function codeBlock(words, dialog, text = 'This is your code. Write it down: with it you can log in elsewhere, open what '
    + 'you saved, and change or remove what you shared. We cannot show or replace it.') {
    const wrap = el('div', 'share-new-code');
    dialog.parentNode.addEventListener('click', (e) => {
        if (e.target === e.currentTarget && wrap.parentNode) e.stopImmediatePropagation();
    }, true);
    wrap.appendChild(el('p', null, text));
    wrap.appendChild(el('output', 'share-code-words', words));
    const copy = button('share-copy', 'Copy', async () => {
        try { await navigator.clipboard.writeText(words); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy it'; }
    });
    wrap.appendChild(copy);
    return wrap;
}

/**
 * Account and sync, as one element that keeps itself up to date and what is
 * typed into it.
 * @param {object} opts
 * @param {object} opts.api        share-api.js
 * @param {object} opts.sync       sync.js
 * @param {object} opts.session    project-session.js
 * @param {function} opts.onAccount  ('login' | 'logout' | 'delete') after it worked
 * @param {function} opts.dialog   () → the dialog it is in
 * @returns {{ node: HTMLElement, close: function }}
 */
export function profileBlock({ api, sync, session, onAccount = () => {}, dialog, confirm = (m) => window.confirm(m) }) {
    const node = el('div', 'profile-block');
    const account = el('div', 'profile-account');
    const newCode = el('div');
    const syncing = el('div', 'profile-sync');
    const error = el('p', 'share-error');
    error.setAttribute('role', 'alert');
    for (const n of [account, newCode, syncing, error]) node.appendChild(n);

    /** Runs what a button does; the button waits, and errors are said here. */
    const doing = (fn) => async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        error.textContent = '';
        try { await fn(); } catch (err) { error.textContent = err.message; } finally { b.disabled = false; }
    };

    function changed(what) {
        onAccount(what);
        drawAccount();
        drawSync();
        listOnline();
    }

    function drawAccount() {
        account.innerHTML = '';
        account.appendChild(el('h4', null, 'Account'));
        const row = el('div', 'collab-row');
        if (api.loggedIn()) {
            account.appendChild(el('p', 'collab-hint', 'You are logged in. To get back in after logging out you need your six words.'));
            row.appendChild(button('midi-btn profile-logout', 'Log out', doing(async () => {
                await api.logout();
                newCode.innerHTML = '';
                changed('logout');
            })));
            row.appendChild(button('midi-btn profile-delete', 'Delete account…', doing(async () => {
                if (!confirm('Delete your account and everything you shared, saved or synced online with it? This cannot be undone. '
                    + 'The projects in this browser stay.')) return;
                await api.deleteAccount();
                newCode.innerHTML = '';
                changed('delete');
            })));
        } else {
            account.appendChild(el('p', 'collab-hint', 'Log in to get back what you saved, shared and synced. You get a code the first time you do one of these.'));
            const code = el('input', 'share-code profile-code');
            code.placeholder = 'your six words';
            code.autocomplete = 'off';
            code.spellcheck = false;
            const go = button('midi-btn profile-login', 'Log in', doing(async () => {
                await api.login(code.value);
                changed('login');
            }));
            code.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
            row.appendChild(code);
            row.appendChild(go);
        }
        account.appendChild(row);
    }

    let online = null;       // null: not known (yet)

    function statusLine(s) {
        switch (s.state) {
        case 'syncing': return 'Syncing…';
        case 'conflict': return 'Changed here and online. ' + s.message;
        case 'loggedout': return 'Paused: log in to go on.';
        case 'offline': return 'Not synced: ' + (s.message || 'the server does not answer.') + ' It is tried again.';
        case 'error': return 'Not synced: ' + s.message;
        default: return s.at ? 'Synced ' + when(s.at) + '.' : '';
        }
    }

    function drawSync() {
        syncing.innerHTML = '';
        const project = session.get();
        const s = sync.status();
        syncing.appendChild(el('h4', null, 'Sync'));
        if (s.id) {
            const label = el('label', 'share-check profile-sync-switch');
            const box = el('input');
            box.type = 'checkbox';
            box.checked = s.on;
            label.appendChild(box);
            label.appendChild(el('span', null, `Sync “${project.name}”`));
            syncing.appendChild(label);
            box.addEventListener('change', async () => {
                box.disabled = true;
                error.textContent = '';
                try {
                    if (!box.checked) { sync.turnOff(); return; }
                    if (!api.loggedIn()) {
                        const words = await api.createAccount();
                        newCode.appendChild(codeBlock(words, dialog()));
                        onAccount('login');
                        drawAccount();
                    }
                    await sync.turnOn();
                } catch (e) { error.textContent = e.message; } finally { drawSync(); listOnline(); }
            });
            syncing.appendChild(el('p', 'collab-hint', s.on
                ? statusLine(s)
                : 'Keeps this project the same wherever you are logged in. Nobody else sees it. Your recordings stay on this device.'
                    + (api.loggedIn() ? '' : ' You are not logged in: switching it on makes a new account.')));
            if (s.state === 'conflict') syncing.appendChild(button('midi-btn profile-decide', 'Decide…', () => sync.decide()));
        }
        if (!api.loggedIn() || !online || !online.length) return;
        syncing.appendChild(el('p', 'profile-list-title', 'Your synced projects'));
        const list = el('ul', 'profile-list');
        for (const item of online) {
            const li = el('li', 'profile-item');
            const text = el('span', 'profile-item-name', item.name);
            text.title = item.name;
            li.appendChild(text);
            li.appendChild(el('span', 'profile-item-when', when(item.modified)));
            const here = s.on && s.id === item.id;
            const open = button('midi-btn profile-open', here ? 'This one' : 'Open', doing(async () => { await sync.open(item); drawSync(); }));
            open.disabled = here;
            li.appendChild(open);
            li.appendChild(button('midi-btn profile-remove', 'Remove', doing(async () => {
                if (!confirm(`Remove “${item.name}” from the server? It stays in the browsers that have it, and is no longer synced.`)) return;
                await sync.remove(item.id);
                await listOnline();
            })));
            list.appendChild(li);
        }
        syncing.appendChild(list);
    }

    let asked = 0;
    async function listOnline() {
        const mine = ++asked;
        let got = null;
        if (api.loggedIn()) {
            try { got = await sync.list(); } catch (e) { if (mine === asked) error.textContent = e.message; }
        }
        if (mine !== asked) return;
        online = got;
        drawSync();
    }

    let last = '';
    const off = sync.subscribe((s) => {
        drawSync();
        const now = s.id + s.state;
        if (now !== last && s.on && s.state === 'idle') listOnline();     // it has just gone up, or come
        last = now;
    });
    drawAccount();
    drawSync();
    listOnline();
    sync.check();       // the list may show a version that has not come here yet
    return { node, close: off };
}

/**
 * Changed in two places: which one stays?
 * @returns {Promise<'here'|'online'|'both'|null>} null: closed, not decided
 */
export function askConflict({ name, here, online }) {
    return new Promise((resolve) => {
        let answer = null;
        openModal('Changed in two places', (body, close, dialog) => {
            dialog.classList.add('sync-conflict');
            body.appendChild(el('p', null, `“${name}” has been changed in this browser and somewhere else since they were last the same. Which one do you want to keep?`));
            const row = (cls, title, at, newer, key, label) => {
                const r = el('div', 'sync-version ' + cls);
                const text = el('div');
                text.appendChild(el('strong', null, title));
                text.appendChild(el('div', 'sync-when', 'Last changed ' + when(at) + (newer ? ' (newer)' : '')));
                r.appendChild(text);
                r.appendChild(button('midi-btn sync-keep-' + key, label, () => { answer = key; close(); }));
                body.appendChild(r);
            };
            row('sync-here', 'This browser', here, here > online, 'here', 'Keep this one');
            row('sync-online', 'Online', online, online > here, 'online', 'Keep the online one');
            const both = el('div', 'collab-row');
            both.appendChild(button('midi-btn sync-keep-both', 'Keep both', () => { answer = 'both'; close(); }));
            both.appendChild(el('span', 'collab-hint', 'This one goes on as a project of its own, “… (other version)”.'));
            body.appendChild(both);
            body.appendChild(el('p', 'collab-hint', 'The one you do not keep is gone. If you close this, nothing changes, and sync of this project waits until you decide in File › Profile.'));
        }, { onClose: () => resolve(answer) });
    });
}

const CHIP = {
    conflict: '⚠ Changed in two places',
    loggedout: '☁ Sync paused: logged out',
    offline: '☁ Not synced: no server',
    error: '☁ Not synced',
};

/** Shown only when the open project should be synced and is not. */
export function attachSyncChip({ sync, chip, openDialog }) {
    const render = () => {
        const s = sync.status();
        const text = CHIP[s.state] || '';
        chip.style.display = text ? '' : 'none';
        chip.textContent = text;
        chip.title = text ? (s.message ? s.message + ' — ' : '') + 'click for your profile' : '';
    };
    chip.addEventListener('click', openDialog);
    render();
    return sync.subscribe(render);
}
