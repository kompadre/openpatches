// The account behind sharing and saving online: log in with the six words,
// log out, delete it with everything in it. An account is made the first
// time something is shared or saved (share-dialog.js), never here.

import { openModal, el } from './modal.js';

/**
 * @param {object} opts
 * @param {object} opts.api         share-api.js
 * @param {function} opts.onChange  ('login' | 'logout' | 'delete') after it worked
 */
export function openAccountDialog({ api, onChange = () => {}, confirm = (m) => window.confirm(m) }) {
    return openModal('Account', (body, close, dialog) => {
        dialog.classList.add('share-dialog');
        const error = el('p', 'share-error');
        error.setAttribute('role', 'alert');
        const action = (cls, label, what, run) => {
            const b = el('button', cls, label);
            b.type = 'button';
            b.addEventListener('click', async () => {
                b.disabled = true;
                error.textContent = '';
                try {
                    if (await run() === false) return;
                    close();
                    onChange(what);
                } catch (e) {
                    error.textContent = e.message;
                } finally { b.disabled = false; }
            });
            return b;
        };

        if (!api.loggedIn()) {
            body.appendChild(el('p', null, 'Log in with your six words to get back what you saved and shared. '
                + 'No account yet? You get one the first time you share or save something.'));
            const row = el('label', 'share-field');
            row.appendChild(el('span', null, 'Your code'));
            const code = el('input', 'share-code');
            code.placeholder = 'six words';
            code.autocomplete = 'off';
            code.spellcheck = false;
            row.appendChild(code);
            body.appendChild(row);
            body.appendChild(error);
            const go = action('share-go', 'Log in', 'login', () => api.login(code.value));
            code.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
            body.appendChild(go);
            return;
        }
        body.appendChild(el('p', null, 'You are logged in on this browser. To get back in after logging out you need your '
            + 'six words: we cannot show or replace them.'));
        body.appendChild(error);
        const row = el('div', 'share-actions');
        row.appendChild(action('share-go', 'Log out', 'logout', () => api.logout()));
        row.appendChild(action('share-delete-account', 'Delete account…', 'delete', () => {
            if (!confirm('Delete your account and everything you shared or saved online with it? This cannot be undone. '
                + 'The projects in this browser stay.')) return false;
            return api.deleteAccount();
        }));
        body.appendChild(row);
    });
}
