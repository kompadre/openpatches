// The name and colour others see (profile-store.js, `identity`), the same in
// every browser of one account. The account's own wins at a login; one without
// a name gets the one used here. Without an account they stay in this browser.
// The server may refuse a name (409): the account then keeps the one it had.

import { profileStore, normalizeIdentity } from './profile-store.js';

export const NAME_REFUSED = 'You cannot use this nickname, please change';

const same = (a, b) => (a && a.alias) === (b && b.alias) && (a && a.color) === (b && b.color);

/** @param {object} opts.api  share-api.js */
export function createAccountName({ api, profile = profileStore }) {
    const subscribers = new Set();
    let unsent = false;          // changed here, and the server does not know
    let refused = false;         // the one wanted last

    const tell = (id) => { for (const fn of [...subscribers]) fn(id, refused); };

    async function push() {
        const mine = profile.identity();
        if (!mine) return;
        unsent = true;
        let no = false;
        try {
            await api.setName(mine);
        } catch (e) {
            if (e.status !== 409) throw e;
            no = true;
        }
        if (!same(mine, profile.identity())) return;            // changed again: that one is on its way
        unsent = false;
        if (no) {
            const theirs = normalizeIdentity(await api.account());
            if (theirs) profile.setIdentity(theirs);
        }
        if (no || refused) { refused = no; tell(null); }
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
        refused = false;
        tell(theirs);
    });

    return {
        /** Changed here. */
        changed: quietly(push),
        /** See what the account says. */
        refresh,
        /** Logged in: what was changed before was not for this account. */
        loggedIn() { unsent = false; return refresh(); },
        /** (identity | null, refused) → when another one has come from the account, or the name was refused or no longer is. */
        subscribe(fn) {
            subscribers.add(fn);
            return () => subscribers.delete(fn);
        },
    };
}
