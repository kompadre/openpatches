// Report… on a shared card and Help › Contact: a message to whoever runs the
// server, without an account and without asking for an address. The server
// gives a code for it, shown once, which opens the answer in the same dialog.

import { openModal, el } from './modal.js';
import { codeBlock, when } from './profile-panel.js';

const MAX_TEXT = 2000;

/**
 * @param {object} opts
 * @param {object} opts.api     share-api.js
 * @param {object} [opts.item]  the shared item it is about
 */
export function openReportDialog({ api, item = null }) {
    return openModal(item ? 'Report' : 'Contact', (body, close, dialog) => {
        dialog.classList.add('share-dialog', 'report-dialog');

        const write = el('div', 'report-write');
        write.appendChild(el('p', null, item
            ? `What is wrong with “${item.name}”? If it is yours, say what makes it so. We hide what somebody has a claim to.`
            : 'Write to whoever runs this site. If it is about something shared here, use Report on its card instead, so we know which one.'));
        const text = el('textarea', 'report-text');
        text.maxLength = MAX_TEXT;
        text.rows = 6;
        text.setAttribute('aria-label', 'Your message');
        write.appendChild(text);
        write.appendChild(el('p', 'share-contents', 'You need no account, and nothing about you is kept with the message except what you write in it. You get a code to read our answer with.'));
        const send = button('share-go report-send', 'Send');
        send.disabled = true;
        text.addEventListener('input', () => { send.disabled = !text.value.trim(); });
        write.appendChild(send);
        body.appendChild(write);

        const error = el('p', 'share-error');
        error.setAttribute('role', 'alert');
        body.appendChild(error);

        const look = el('div', 'report-look');
        const row = el('label', 'share-field');
        row.appendChild(el('span', null, 'I already have a code'));
        const code = el('input', 'report-code');
        code.placeholder = 'XXXX-XXXX-XXXX-XXXX';
        code.autocomplete = 'off';
        code.spellcheck = false;
        row.appendChild(code);
        look.appendChild(row);
        const read = button('midi-btn report-read', 'Read the answer');
        code.addEventListener('keydown', (e) => { if (e.key === 'Enter') read.click(); });
        look.appendChild(read);
        const answer = el('div', 'report-answer');
        answer.setAttribute('role', 'status');
        look.appendChild(answer);
        body.appendChild(look);

        /** Runs what a button does; the button waits, and errors are said here. */
        const doing = (b, fn) => b.addEventListener('click', async () => {
            b.disabled = true;
            error.textContent = '';
            try { await fn(); } catch (e) { error.textContent = e.message; } finally { b.disabled = false; }
        });

        doing(send, async () => {
            const got = await api.report({ item: item ? item.id : '', text: text.value.trim() });
            write.remove();
            look.remove();
            body.appendChild(el('p', 'share-done', 'Your message has been sent.'));
            body.appendChild(codeBlock(got.code, dialog, 'This is the code for the answer. Write it down and look here again in a few days, '
                + 'in Help › Contact. We cannot show or replace it.'));
            const done = button('share-go', 'I have written it down');
            done.addEventListener('click', close);
            body.appendChild(done);
        });

        doing(read, async () => {
            answer.innerHTML = '';
            const r = await api.reportAnswer(code.value);
            answer.appendChild(el('p', 'share-contents', `Sent ${when(r.created)}` + (r.item ? ` about “${r.item}”` : '')));
            answer.appendChild(el('blockquote', 'report-quote', r.text));
            answer.appendChild(el('p', 'report-reply', r.answer || (r.closed ? 'It was closed without an answer.' : 'There is no answer yet.')));
        });
    });
}

function button(cls, label) {
    const b = el('button', cls, label);
    b.type = 'button';
    return b;
}
