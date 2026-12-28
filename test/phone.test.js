// phone.js says what a phone is; style.css has to say the same, or the page
// is built for one layout and painted as another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PHONE, SIDEWAYS, UPRIGHT, isPhone, isSideways, onTurn } from '../html/components/phone.js';

test('the stylesheet uses the same queries, and no other width', () => {
    const css = readFileSync(new URL('../html/style.css', import.meta.url), 'utf8');
    for (const q of [PHONE, SIDEWAYS, UPRIGHT]) assert.ok(css.includes(`@media ${q} {`), q);
    const widths = [...css.matchAll(/@media ([^{]*(?:width|height)[^{]*) \{/g)].map((m) => m[1]);
    for (const w of widths) assert.ok([PHONE, SIDEWAYS, UPRIGHT].includes(w), w);
});

test('a turn is heard until unsubscribed, and no matchMedia is no phone', (t) => {
    const before = globalThis.window;
    t.after(() => { globalThis.window = before; });
    const heard = [];
    let listener = null;
    const media = { matches: true, addEventListener: (_, fn) => { listener = fn; }, removeEventListener: (_, fn) => { if (listener === fn) listener = null; } };
    globalThis.window = { matchMedia: () => media };
    assert.equal(isPhone() && isSideways(), true);
    const off = onTurn((sideways) => heard.push(sideways));
    listener();
    media.matches = false;
    listener();
    off();
    assert.deepEqual(heard, [true, false]);
    assert.equal(listener, null);
    globalThis.window = {};
    assert.equal(isPhone(), false);
    onTurn(() => {})();
});
