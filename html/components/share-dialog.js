// Share…: put the open project, one of its containers or one of its patches
// online, for everyone or only for oneself. The first time it also makes the
// account (or logs into one). Before anything goes to everyone it asks once
// for the declaration that the user is responsible for what they share; the
// server insists on it.

import { openModal, el } from './modal.js';
import { createTagEditor } from './tag-editor.js';
import { projectDocument, patchDocument, containerDocument, hasMusic } from './share-model.js';

export const DECLARATION = 'I may share this, there is nothing unlawful or offensive in it, '
    + 'and I am responsible for it and for everything I share from now on.';

/**
 * @param {object} opts
 * @param {object} opts.api        share-api.js
 * @param {object} opts.project    the open project's body
 * @param {Array}  opts.patches    `[{ patch, name }]` with the names the user sees
 * @param {Array}  opts.containers share-model.js `shareableContainers()`
 * @param {string} opts.author     proposed author name
 * @param {function} opts.onShared (item) after it worked
 */
export async function openShareDialog({ api, project, patches = [], containers = [], author = '', onShared = () => {}, appendLog = () => {} }) {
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
        const audible = hasMusic(project);
        if (audible || patches.length) option('project', `This project: ${project.name}`);
        // What can be picked, by the option's value; the project is ''.
        const things = new Map();
        for (const c of containers) {
            option('container:' + c.id, `Container: ${c.name} (${c.patches.length === 1 ? '1 patch' : `${c.patches.length} patches`})`);
            things.set('container:' + c.id, { ...c, document: (title) => containerDocument(c.patches, title) });
        }
        for (const { patch, name } of patches) {
            option('patch:' + patch.id, `Patch: ${name}`);
            things.set('patch:' + patch.id, { name, tags: patch.tags || [], document: (title) => patchDocument(patch, title) });
        }
        if (what.children.length === 0) {
            body.innerHTML = '';
            body.appendChild(el('p', null, 'There is nothing to share yet: no track has a sound, and there are no patches.'));
            return;
        }
        what.value = what.children[0].value;
        const who = field('Who can see it', el('select', 'share-who'));
        for (const [value, label] of [['everyone', 'Everyone'], ['me', 'Only me']]) {
            const o = el('option', null, label);
            o.value = value;
            who.appendChild(o);
        }
        // A project saved for oneself only stays that until told otherwise.
        const onlySaved = what.value === 'project' && api.sharedAs(project.id, true) && !api.sharedAs(project.id);
        who.value = onlySaved ? 'me' : 'everyone';
        const isPrivate = () => who.value === 'me';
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

        const replace = check('share-replace', '');
        replace.box.checked = true;
        body.appendChild(replace.row);
        const contents = el('p', 'share-contents');
        body.appendChild(contents);

        const picked = () => things.get(what.value) || null;
        const earlier = () => (picked() ? null : api.sharedAs(project.id, isPrivate()));
        function sync() {
            const p = picked();
            const before = earlier();
            name.value = p ? p.name : before ? before.name : project.name;
            if (before && before.author) by.value = before.author;
            target.tags = p ? [...p.tags] : before ? [...before.tags] : [];
            tagSlot.innerHTML = '';
            tagSlot.appendChild(createTagEditor(target, () => {}));
            syncWho();
        }
        /** What depends on who sees it, and nothing the user may have typed. */
        function syncWho() {
            const before = earlier();
            replace.row.hidden = !before;
            replace.row.querySelector('span').textContent = isPrivate() ? 'Replace the version I saved before' : 'Replace the version I shared before';
            const n = Object.keys(project.patches || {}).length;
            const whole = 'tracks, patterns and sections'
                + (n ? `, and ${n === 1 ? 'the patch' : `all ${n} patches`} on the Patches tab, names included` : '');
            if (!picked() && !audible && !isPrivate()) {
                contents.textContent = 'No track in this project has a sound yet, so there is nothing for others to hear. You can save it for yourself.';
            } else contents.textContent = (isPrivate()
                ? 'Only you can see it, wherever you log in with your code'
                : 'Everyone can see, play and copy it')
                + (picked() ? '.' : `: ${whole}. Your recordings and their file names stay here.`);
            by.parentNode.hidden = isPrivate();
            declare.row.hidden = declared || isPrivate();
            go.textContent = isPrivate() ? 'Save' : 'Share';
        }

        // --- The account, only while there is none ---
        const account = el('div', 'share-account');
        let code = null;
        if (!api.loggedIn()) {
            account.appendChild(el('p', null, 'This makes an account for you: a code of six words, no name and no address. '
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
        body.appendChild(declare.row);

        const error = el('p', 'share-error');
        error.setAttribute('role', 'alert');
        const go = el('button', 'share-go', 'Share');
        go.type = 'button';
        const ready = () => { 
            const allowed = isPrivate() || ((declared || declare.box.checked) && (audible || !!picked()));
            go.disabled = !allowed || !name.value.trim();
        };
        declare.box.addEventListener('change', ready);
        name.addEventListener('input', ready);
        what.addEventListener('change', () => { sync(); ready(); });
        who.addEventListener('change', () => { syncWho(); ready(); });
        sync();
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
            account.appendChild(el('p', null, 'This is your code. Write it down: with it you can log in elsewhere, open what '
                + 'you saved, and change or remove what you shared. We cannot show or replace it.'));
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
            body.appendChild(el('p', 'share-done', item.private ? `“${item.name}” is saved. Only you can see it.` : `“${item.name}” is shared.`));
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
                const doc = p ? p.document(title) : projectDocument(project, title);
                if (!api.loggedIn()) {
                    if (code && code.value.trim()) {
                        await api.login(code.value);
                        account.innerHTML = '';
                    } else {
                        showCode(await api.createAccount());
                    }
                    code = null;
                }
                const send = isPrivate()
                    ? { name: title, tags: target.tags, doc, private: true }
                    : { name: title, author: by.value, tags: target.tags, doc, declare: declare.box.checked };
                const before = replace.box.checked ? earlier() : null;
                let item;
                try {
                    item = await api.publish({ ...send, replace: before && before.id });
                } catch (e) {
                    if (!before || e.status !== 404) throw e;
                    item = await api.publish(send);      // removed in the meantime
                }
                if (!p) api.rememberShared(project.id, item);
                appendLog(`${item.private ? 'Saved online:' : 'Shared'} ${item.kind} ${item.name}`);
                onShared(item);
                finish(item);
            } catch (e) {
                error.textContent = e.message;
                ready();
            }
        });
    });
}
