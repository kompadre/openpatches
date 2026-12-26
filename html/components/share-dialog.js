// Share…: publish the open project or one of its patches. The first time it
// also makes the account (or logs into one) and asks for the declaration
// that the user is responsible for what they share; the server insists on it.

import { openModal, el } from './modal.js';
import { createTagEditor } from './tag-editor.js';
import { projectDocument, patchDocument, hasMusic } from './share-model.js';

export const DECLARATION = 'I may share this, there is nothing unlawful or offensive in it, '
    + 'and I am responsible for it and for everything I share from now on.';

/**
 * @param {object} opts
 * @param {object} opts.api        share-api.js
 * @param {object} opts.project    the open project's body
 * @param {Array}  opts.patches    `[{ patch, name }]` with the names the user sees
 * @param {string} opts.author     proposed author name
 * @param {function} opts.onShared (item) after it worked
 */
export async function openShareDialog({ api, project, patches = [], author = '', onShared = () => {}, appendLog = () => {} }) {
    // Asked first, so the dialog is complete when it opens.
    let declared = false;
    if (api.loggedIn()) {
        try { declared = await api.declared(); } catch { /* logged out, or the server says so on Share */ }
    }
    const target = { tags: [] };

    return openModal('Share', (body, close, dialog) => {
        dialog.classList.add('share-dialog');
        const field = (label, input) => {
            const row = el('label', 'share-field');
            row.appendChild(el('span', null, label));
            row.appendChild(input);
            body.appendChild(row);
            return input;
        };
        const check = (cls, label) => {
            const row = el('label', 'share-check ' + cls);
            const box = el('input');
            box.type = 'checkbox';
            row.appendChild(box);
            row.appendChild(el('span', null, label));
            return { row, box };
        };

        const what = field('What', el('select', 'share-what'));
        const option = (value, label) => {
            const o = el('option', null, label);
            o.value = value;
            what.appendChild(o);
        };
        if (hasMusic(project)) option('project', `This project: ${project.name}`);
        for (const { patch, name } of patches) option(patch.id, `Patch: ${name}`);
        if (what.children.length === 0) {
            body.innerHTML = '';
            body.appendChild(el('p', null, 'There is nothing to share yet: no track has a sound, and there are no patches.'));
            return;
        }
        what.value = what.children[0].value;
        const name = field('Name', el('input', 'share-name'));
        name.maxLength = 80;
        const by = field('Your name (optional)', el('input', 'share-author'));
        by.maxLength = 24;
        by.value = author;
        by.autocomplete = 'off';
        const tagField = el('div', 'share-field');
        tagField.appendChild(el('span', null, 'Tags'));
        const tagSlot = el('div', 'share-tags');
        tagField.appendChild(tagSlot);
        body.appendChild(tagField);

        const replace = check('share-replace', 'Replace the version I shared before');
        replace.box.checked = true;
        body.appendChild(replace.row);
        const contents = el('p', 'share-contents');
        body.appendChild(contents);

        const picked = () => patches.find(p => p.patch.id === what.value) || null;
        function sync() {
            const p = picked();
            const before = p ? null : api.sharedAs(project.id);
            name.value = p ? p.name : before ? before.name : project.name;
            if (before && before.author) by.value = before.author;
            target.tags = p ? [...(p.patch.tags || [])] : before ? [...before.tags] : [];
            tagSlot.innerHTML = '';
            tagSlot.appendChild(createTagEditor(target, () => {}));
            replace.row.hidden = !before;
            const n = Object.keys(project.patches || {}).length;
            contents.textContent = p
                ? 'Everyone can see, play and copy this patch.'
                : 'Everyone can see, play and copy it: tracks, patterns and sections'
                    + (n ? `, and ${n === 1 ? 'the patch' : `all ${n} patches`} on the Patches tab, names included` : '')
                    + '. Your recordings and their file names stay here.';
        }
        what.addEventListener('change', sync);
        sync();

        // --- The account, only while there is none ---
        const account = el('div', 'share-account');
        let code = null;
        if (!api.loggedIn()) {
            account.appendChild(el('p', null, 'Sharing makes an account for you: a code of six words, no name and no address. '
                + 'You see it once, right after this.'));
            code = el('input', 'share-code');
            code.placeholder = 'six words';
            code.autocomplete = 'off';
            code.spellcheck = false;
            const row = el('label', 'share-field');
            row.appendChild(el('span', null, 'I already have a code'));
            row.appendChild(code);
            account.appendChild(row);
        }
        body.appendChild(account);

        const declare = check('share-declare', DECLARATION);
        if (!declared) body.appendChild(declare.row);

        const error = el('p', 'share-error');
        error.setAttribute('role', 'alert');
        const go = el('button', 'share-go', 'Share');
        go.type = 'button';
        const ready = () => { go.disabled = !(declared || declare.box.checked) || !name.value.trim(); };
        declare.box.addEventListener('change', ready);
        name.addEventListener('input', ready);
        what.addEventListener('change', ready);
        ready();
        body.appendChild(error);
        body.appendChild(go);

        /** The new code stays in the dialog, whatever happens to the upload. */
        function showCode(words) {
            // A click beside the dialog must not take the code away.
            dialog.parentNode.addEventListener('click', (e) => {
                if (e.target === e.currentTarget) e.stopImmediatePropagation();
            }, true);
            account.innerHTML = '';
            account.classList.add('share-new-code');
            account.appendChild(el('p', null, 'This is your code. Write it down: with it you can log in elsewhere and change or '
                + 'remove what you shared. We cannot show or replace it.'));
            account.appendChild(el('output', 'share-code-words', words));
            const copy = el('button', 'share-copy', 'Copy');
            copy.type = 'button';
            copy.addEventListener('click', async () => {
                try { await navigator.clipboard.writeText(words); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy it'; }
            });
            account.appendChild(copy);
        }

        function finish(item) {
            const keep = account.classList.contains('share-new-code') ? account : null;
            body.innerHTML = '';
            body.appendChild(el('p', 'share-done', `“${item.name}” is shared.`));
            if (keep) body.appendChild(keep);
            const done = el('button', 'share-go', keep ? 'I have written it down' : 'Close');
            done.type = 'button';
            done.addEventListener('click', close);
            body.appendChild(done);
        }

        go.addEventListener('click', async () => {
            go.disabled = true;
            error.textContent = '';
            try {
                const p = picked();
                const title = name.value.trim();
                const doc = p ? patchDocument(p.patch, title) : projectDocument(project, title);
                if (!api.loggedIn()) {
                    if (code && code.value.trim()) {
                        await api.login(code.value);
                        account.innerHTML = '';
                    } else {
                        showCode(await api.createAccount());
                    }
                    code = null;
                }
                const send = { name: title, author: by.value, tags: target.tags, doc, declare: declare.box.checked };
                const before = p || !replace.box.checked ? null : api.sharedAs(project.id);
                let item;
                try {
                    item = await api.publish({ ...send, replace: before && before.id });
                } catch (e) {
                    if (!before || e.status !== 404) throw e;
                    item = await api.publish(send);      // removed in the meantime
                }
                if (!p) api.rememberShared(project.id, item);
                appendLog(`Shared ${item.kind} ${item.name}`);
                onShared(item);
                finish(item);
            } catch (e) {
                error.textContent = e.message;
                ready();
            }
        });
    });
}
