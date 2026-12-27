// The name and colour others see (profile-store.js, `identity`), the same in
// every browser of one account. The account's own wins at a login; one without
// a name gets the one used here. Without an account they stay in this browser.

import { profileStore, normalizeIdentity } from './profile-store.js';

const same = (a, b) => (a && a.alias) === (b && b.alias) && (a && a.color) === (b && b.color);

/** @param {object} opts.api  share-api.js */
export function createAccountName({ api, profile = profileStore }) {
    const subscribers = new Set();
    let unsent = false;          // changed here, and the server does not know

    async function push() {
        const mine = profile.identity();
        if (!mine) return;
        unsent = true;
        await api.setName(mine);
        if (same(mine, profile.identity())) unsent = false;
    }

    const quietly = (fn) => async () => {
        if (!api.loggedIn()) return;
        try { await fn(); } catch (e) { console.warn('[profile] the name is not synced:', e.message); }
    };

    const refresh = quietly(async () => {
        if (unsent) { await push(); return; }
        const theirs = normalizeIdentity(await api.account());
        if (unsent) return;                                 // changed meanwhile: on its way
        if (!theirs) { await push(); return; }
        if (same(theirs, profile.identity())) return;
        profile.setIdentity(theirs);
        for (const fn of [...subscribers]) fn(theirs);
    });

    return {
        /** Changed here. */
        changed: quietly(push),
        /** See what the account says. */
        refresh,
        /** Logged in: what was changed before was not for this account. */
        loggedIn() { unsent = false; return refresh(); },
        /** (identity) → when another one has come from the account. */
        subscribe(fn) {
            subscribers.add(fn);
            return () => subscribers.delete(fn);
        },
    };
}
