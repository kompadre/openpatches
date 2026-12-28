// The list under a strip's patch name: pick one and it is on the strip.
//
// A menu rather than a <select>. A select keeps the focus when it is
// dismissed, and then the letters that play notes from the computer keyboard
// would walk through its options and change the patch. An empty strip's [+] is
// the same menu, over the engines.

let closeCurrent = null;

export function closePatchMenu() {
    if (closeCurrent) closeCurrent();
}

/**
 * @param anchor   the element it hangs from
 * @param patches  [{name, …}], in order
 * @param current  index of the one on the strip, or -1
 * @param title    what it lists
 * @param onPick   (patch) → put it there; not called for the current one
 */
export function openPatchMenu({ anchor, patches, current, onPick, title = 'Recent patches' }) {
    const reopening = closeCurrent && closeCurrent.anchor === anchor;
    closePatchMenu();
    if (reopening) return;          // a second press on the name folds it

    const menu = document.createElement('div');
    menu.className = 'patch-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', title);
    const head = document.createElement('div');
    head.className = 'patch-menu-head';
    head.textContent = title;
    menu.appendChild(head);

    const items = patches.map((p, i) => {
        const item = document.createElement('button');
        item.className = 'patch-menu-item' + (i === current ? ' current' : '');
        item.setAttribute('role', 'menuitemradio');
        item.setAttribute('aria-checked', String(i === current));
        item.textContent = p.name;
        item.title = p.name;
        item.addEventListener('click', () => {
            close();
            if (i !== current) onPick(p);
        });
        menu.appendChild(item);
        return item;
    });

    const inside = (e) => menu.contains(e.target) || (anchor.contains && anchor.contains(e.target));
    const onOutside = (e) => { if (!inside(e)) close(); };
    function close() {
        if (closeCurrent !== close) return;
        closeCurrent = null;
        menu.remove();
        document.removeEventListener('mousedown', onOutside);
        document.removeEventListener('touchstart', onOutside);
    }
    close.anchor = anchor;
    closeCurrent = close;

    menu.addEventListener('keydown', (e) => {
        // The menu's own: no note, no transport shortcut.
        e.stopPropagation();
        const at = items.indexOf(document.activeElement);
        const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
        if (to !== undefined) {
            e.preventDefault();
            items[(to + items.length) % items.length].focus();
        } else if (e.key === 'Escape' || e.key === 'Tab') {
            e.preventDefault();
            close();
            anchor.focus();
        }
    });

    document.body.appendChild(menu);
    placeMenu(menu, anchor);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    const first = items[Math.max(0, current)];
    if (first) first.focus();
}

/**
 * Under the name, or over it where there is no room; inside the window.
 * `rightEdge` lines up the right edges instead of the left ones.
 */
export function placeMenu(menu, anchor, { rightEdge = false } = {}) {
    const a = anchor.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const below = a.bottom + 4;
    const top = below + m.height <= window.innerHeight - 8 ? below : Math.max(8, a.top - m.height - 4);
    menu.style.top = top + 'px';
    menu.style.left = Math.max(8, Math.min(rightEdge ? a.right - m.width : a.left, window.innerWidth - m.width - 8)) + 'px';
}
