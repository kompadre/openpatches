// The Tracker's handheld controls (phones): a D-pad for the left thumb, A and
// B for the right, as on the console LSDJ runs on.
//
//   D-pad      the cursor           A + D-pad   the value: left/right by one,
//   A          the last note                    up/down by an octave (velocity: 10)
//   B + D-pad  a bar, or a track    B + A       delete
//   Select     start a selection    Start       play / stop
//
// Never more than two at once (user, 2026-12-28): on a screen there is room
// for a button each for the rest. What they do is `tracker.pad`; this file
// is the buttons and the fingers on them.

const REPEAT_AFTER_MS = 320;
const REPEAT_EVERY_MS = 75;
const DEAD_ZONE = 0.16;     // of the D-pad's size, around its middle: no direction

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** The direction a finger at (x, y) presses on a D-pad with box `r`, or null in its middle. */
export function dirAt(r, x, y) {
    const dx = (x - r.left) / r.width - 0.5, dy = (y - r.top) / r.height - 0.5;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < DEAD_ZONE) return null;
    return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
}

/**
 * @param {object} pad — the tracker's `pad`
 * @param {object} on — { play(), undo(), redo() }
 * @returns {{left: Element, right: Element, release: Function}}
 */
export function createTrackerPad(pad, on) {
    const el = (tag, className, text) => {
        const e = document.createElement(tag);
        e.className = className;
        if (text) e.textContent = text;
        return e;
    };
    const left = el('div', 'tpad tpad-left');
    const right = el('div', 'tpad tpad-right');
    // A long press is a hold here, never the browser's menu.
    for (const half of [left, right]) half.addEventListener('contextmenu', (e) => e.preventDefault());

    let aHeld = false, bHeld = false;
    let bUsed = false;          // B did something with another button: letting go is not a cancel

    /** Wire a press and its release; the finger may slide off, the release still counts. */
    function hold(b, down, up, move) {
        let id = null;
        b.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            if (id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
            id = e.pointerId;
            if (b.setPointerCapture) b.setPointerCapture(id);
            b.classList.add('held');
            down(e);
        });
        if (move) b.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
        const end = (e) => {
            if (id === null || (e && e.pointerId !== id)) return;
            id = null;
            b.classList.remove('held');
            // Taken away by the system is let go, not pressed.
            if (up) up(!!e && e.type === 'pointerup');
        };
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, end);
        return () => end(null);
    }

    // --- The D-pad ---
    const cross = el('div', 'tpad-cross');
    cross.setAttribute('role', 'group');
    cross.setAttribute('aria-label', 'Move the cursor');
    const arms = {};
    for (const [dir, sign] of [['up', '▲'], ['left', '◀'], ['right', '▶'], ['down', '▼']]) {
        arms[dir] = el('span', 'tpad-arm tpad-arm-' + dir, sign);
        cross.appendChild(arms[dir]);
    }
    let dir = null;
    let timer = null;
    function act() {
        const [dx, dy] = DIRS[dir];
        if (aHeld) pad.change(dx, dy);
        else {
            if (bHeld) bUsed = true;
            pad.move(dx, dy, bHeld);
        }
    }
    function point(to) {
        if (to === dir) return;
        if (dir) arms[dir].classList.remove('held');
        clearTimeout(timer);
        dir = to;
        if (!dir) return;
        arms[dir].classList.add('held');
        act();
        const again = () => { act(); timer = setTimeout(again, REPEAT_EVERY_MS); };
        timer = setTimeout(again, REPEAT_AFTER_MS);
    }
    const at = (e) => dirAt(cross.getBoundingClientRect(), e.clientX, e.clientY);
    const dropCross = hold(cross, (e) => point(at(e)), () => point(null), (e) => {
        // A thumb rolls from one arm to the next; over the middle it keeps the last.
        const to = at(e);
        if (to) point(to);
    });

    // --- A and B ---
    const a = el('button', 'tpad-btn tpad-a', 'A');
    a.title = 'The last note; held, the D-pad changes it. With B: delete';
    const dropA = hold(a, () => {
        if (bHeld) { bUsed = true; pad.clear(); return; }
        aHeld = true;
        pad.press();
    }, () => { aHeld = false; });
    const b = el('button', 'tpad-btn tpad-b', 'B');
    b.title = 'Held, the D-pad goes by bars and tracks. Alone: cancel';
    const dropB = hold(b, () => { bHeld = true; bUsed = false; }, (tapped) => {
        bHeld = false;
        if (tapped && !bUsed) { pad.cancel(); sync(); }
    });

    // --- The rest: a button each ---
    function small(label, title, act) {
        const s = el('button', 'tpad-small', label);
        s.title = title;
        hold(s, () => { act(); sync(); });
        return s;
    }
    const row = (className, ...items) => {
        const r = el('div', className);
        for (const i of items) r.appendChild(i);
        return r;
    };
    const select = small('Select', 'Start a selection; the D-pad stretches it', () => pad.select());
    function sync() { select.classList.toggle('active', pad.isSelecting()); }

    left.appendChild(row('tpad-row',
        small('↩ Undo', 'Undo', on.undo), small('↪ Redo', 'Redo', on.redo)));
    left.appendChild(cross);
    left.appendChild(row('tpad-row', select, small('▶ Start', 'Play or stop', on.play)));
    right.appendChild(row('tpad-grid',
        small('Off', 'End the note sounding here', () => pad.off()),
        small('+ Pattern', 'A new pattern here', () => pad.newPattern()),
        small('Copy', 'Copy the selection, or this cell', () => pad.copy()),
        small('Cut', 'Move the selection, or this cell', () => pad.copy(true)),
        small('Paste', 'Put the copy down at the cursor', () => pad.paste()),
        small('Delete', 'Empty the selection, or this cell', () => pad.clear())));
    right.appendChild(row('tpad-ab', b, a));

    return {
        left,
        right,
        /** Let everything go: the pad is leaving the screen. */
        release() { dropCross(); dropA(); dropB(); },
    };
}
