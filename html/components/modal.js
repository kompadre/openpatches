// The modal shell the panels share, and the little element helper that
// goes with it.
//
// Lifted out of midi-panel.js when the Projects dialog needed the same
// thing: one overlay, a header with a close button, a body the caller
// fills, and dismissal on the close button or a click on the backdrop.
// Matches the static modals in index.html.

import { isPhone } from './phone.js';

export function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}

/**
 * A phone's own keyboard lies over the page without resizing it, and in a low
 * dialog over the field being typed in. Keep the overlay to what is left.
 * Returns the unsubscribe.
 */
function keepAboveKeyboard(overlay) {
    const seen = window.visualViewport;
    if (!seen || !isPhone()) return () => {};
    const fit = () => {
        // Zoomed in by hand it is smaller as well: that is not a keyboard.
        const covered = seen.scale < 1.05 && window.innerHeight - seen.height > 80;
        overlay.style.top = covered ? seen.offsetTop + 'px' : '';
        overlay.style.bottom = covered ? 'auto' : '';
        overlay.style.height = covered ? seen.height + 'px' : '';
        const typing = document.activeElement;
        if (covered && overlay.contains(typing)) typing.scrollIntoView({ block: 'center' });
    };
    seen.addEventListener('resize', fit);
    seen.addEventListener('scroll', fit);
    fit();
    return () => {
        seen.removeEventListener('resize', fit);
        seen.removeEventListener('scroll', fit);
    };
}

export function openModal(title, buildBody, { onClose } = {}) {
    let letGo = () => {};
    const overlay = el('div', 'modal-overlay');
    overlay.style.zIndex = '620';

    const dialog = el('div', 'modal-dialog');
    const header = el('div', 'modal-header');
    header.appendChild(el('h3', null, title));
    const closeBtn = el('button', 'modal-close', '×');
    header.appendChild(closeBtn);
    dialog.appendChild(header);

    const body = el('div', 'modal-body');
    dialog.appendChild(body);
    overlay.appendChild(dialog);

    function close() {
        letGo();
        overlay.remove();
        if (onClose) onClose();
    }

    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) close();
    });

    buildBody(body, close, dialog);
    document.body.appendChild(overlay);
    letGo = keepAboveKeyboard(overlay);
    return { overlay, close };
}

