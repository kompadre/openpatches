// What counts as a phone, and which way it is held.
//
// One rule for the scripts and the stylesheet, because the dock is built once
// for a phone and must stay that way when the phone is turned: by width alone
// a phone held sideways (850 × 390) got the desktop page. So a phone is a
// narrow page, or a touch screen whose *short* side is a phone's. The upper
// bound on the width keeps a tablet out when its own keyboard takes half of
// the page's height.
//
// style.css repeats these queries (a media query cannot read a variable);
// test/phone.test.js checks that the two agree.

export const SIDEWAYS = '(max-height: 600px) and (max-width: 1000px) and (pointer: coarse) and (orientation: landscape)';
export const PHONE = '(max-width: 600px), ' + SIDEWAYS;
// A phone that is not sideways: upright, or a desktop window made that narrow.
export const UPRIGHT = '(max-width: 600px) and (orientation: portrait), (max-width: 600px) and (not (pointer: coarse))';

const query = (q) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null);
const matches = (q) => { const m = query(q); return !!m && m.matches; };

export const isPhone = () => matches(PHONE);
export const isSideways = () => matches(SIDEWAYS);
/** A phone in the hand and upright: one that could be turned, not a narrow window. */
export const isUprightTouch = () => isPhone() && !isSideways() && matches('(pointer: coarse)');

/** Call `fn(sideways)` whenever the phone is turned. Returns the unsubscribe. */
export function onTurn(fn) {
    const m = query(SIDEWAYS);
    if (!m || !m.addEventListener) return () => {};
    const heard = () => fn(m.matches);
    m.addEventListener('change', heard);
    return () => m.removeEventListener('change', heard);
}
