// A phone's whole screen: "Turn your phone" over an upright one, and the
// browser's own bars out of the way of one held sideways.
//
// The bars (the address on top, Android's buttons below) take a good third
// of a sideways phone's height, and a page may only drop them by going full
// screen. Chrome lets it do so after a tap, or while the phone is being
// turned; and only a full screen may hold the screen sideways. An iPhone has
// neither, as far as known: there it is the home screen that loses the bars
// (html/manifest.json), and the rotation lock is the user's to switch.

import { isPhone, isUprightTouch, onTurn } from './phone.js';

const PORTRAIT_KEY = 'openpatches_portrait_ok';

/**
 * @param {object} opts
 * @param {Function} opts.log
 * @param {Element} opts.bar        — the menu bar: gets the ⛶ button
 * @param {Element} opts.fillItem   — menu entry: full screen, or out of it
 * @param {Element} opts.askItem    — menu entry: take "I want portrait" back
 */
export function createPhoneScreen({ log, bar, fillItem, askItem }) {
    const root = document.documentElement;
    const canFill = !!root.requestFullscreen;
    const turning = window.screen && window.screen.orientation;

    let portraitOk = false;
    try { portraitOk = localStorage.getItem(PORTRAIT_KEY) === '1'; } catch { /* private mode */ }
    let left = false;       // out of full screen once: turning the phone no longer asks for it

    const el = (tag, className, text) => {
        const e = document.createElement(tag);
        e.className = className;
        if (text) e.textContent = text;
        return e;
    };

    /** No bars: full screen, or opened from the home screen. */
    const installed = () => window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
    const filled = () => !!document.fullscreenElement || installed();

    /** Hold the screen `way`. Refused outside a full screen, and on a computer. */
    async function hold(way) {
        try { await turning.lock(way); return true; } catch { return false; }
    }

    /** Full screen, and sideways unless portrait is wanted. False when the browser says no. */
    async function fill() {
        if (!canFill) return false;
        try {
            if (!document.fullscreenElement) await root.requestFullscreen({ navigationUI: 'hide' });
        } catch { return false; }
        left = false;
        if (!portraitOk) await hold('landscape');
        return true;
    }

    // --- Turn your phone ---
    const overlay = el('div', 'turn-phone');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Turn your phone');
    overlay.appendChild(el('div', 'turn-phone-picture'));
    overlay.appendChild(el('h2', 'turn-phone-title', 'Turn your phone'));
    overlay.appendChild(el('p', 'turn-phone-text', 'OpenPatches is made to be held sideways.'));
    const hint = el('p', 'turn-phone-text turn-phone-hint');
    const turnBtn = el('button', 'turn-phone-go', '⛶ Turn it for me, full screen');
    turnBtn.addEventListener('click', async () => {
        await fill();
        if (isUprightTouch()) hint.textContent = 'Your browser leaves that to you: turn the phone. If nothing happens, switch its rotation lock off.';
    });
    const portraitBtn = el('button', 'turn-phone-portrait', 'I know, I want portrait');
    portraitBtn.addEventListener('click', () => setPortraitOk(true));
    if (canFill) overlay.appendChild(turnBtn);
    overlay.appendChild(hint);
    overlay.appendChild(portraitBtn);
    if (!canFill) {
        hint.textContent = 'If nothing happens when you do, switch the rotation lock off.'
            + (installed() ? '' : ' To lose the browser’s bars as well, add this page to your home screen and open it from there.');
    }
    document.body.appendChild(overlay);

    function setPortraitOk(ok) {
        portraitOk = ok;
        try {
            if (ok) localStorage.setItem(PORTRAIT_KEY, '1');
            else localStorage.removeItem(PORTRAIT_KEY);
        } catch { /* private mode */ }
        // The installed page is held sideways by its manifest.
        if (filled()) hold(ok ? 'any' : 'landscape');
        render();
    }

    // --- Full screen ---
    const fillBtn = el('button', 'fill-screen', '⛶');
    fillBtn.title = 'Full screen, without the browser’s bars';
    fillBtn.setAttribute('aria-label', 'Full screen');
    fillBtn.addEventListener('click', async () => {
        if (!await fill()) log('The browser refused to go full screen');
    });
    bar.appendChild(fillBtn);

    fillItem.addEventListener('click', async () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (!await fill()) log('The browser refused to go full screen');
    });
    askItem.addEventListener('click', () => setPortraitOk(false));

    function render() {
        const phone = isPhone();
        overlay.classList.toggle('open', isUprightTouch() && !portraitOk);
        document.body.classList.toggle('can-fill', phone && canFill && !filled());
        fillItem.style.display = phone && canFill && !installed() || document.fullscreenElement ? '' : 'none';
        fillItem.textContent = document.fullscreenElement ? 'Leave Full Screen' : 'Full Screen';
        askItem.style.display = phone && portraitOk ? '' : 'none';
    }

    document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement) left = true;
        render();
    });
    onTurn(render);
    // Chrome allows it inside this event only, not in the media query's; the
    // query may not have caught up yet, so the event is asked which way it is.
    if (turning && turning.addEventListener) {
        turning.addEventListener('change', () => {
            if (/^landscape/.test(turning.type) && isPhone() && !left && !filled()) fill();
        });
    }
    if (portraitOk && isPhone() && installed()) hold('any');
    render();
}
