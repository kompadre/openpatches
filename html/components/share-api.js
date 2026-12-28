// Talks to the server about shared projects and patches (API.md, "Accounts
// and shared projects") and remembers the account on this browser: a session
// token, never the code, and which of the own projects was shared with
// everyone (`shared`) or saved for oneself (`saved`) as what. The latter two
// outlive a logout, so that after the next login the same project is still
// the same item; for another account the server answers 404 and the dialog
// makes a new one.

const KEY = 'openpatches_account';

/** Carries a message for the user. `status` 0: no answer. */
export class ShareError extends Error {
    constructor(message, status = 0) { super(message); this.status = status; }
}

export function createShareApi({ base = '', fetch = (...a) => globalThis.fetch(...a) } = {}) {
    const load = () => {
        try {
            const a = JSON.parse(localStorage.getItem(KEY));
            return { token: typeof a.token === 'string' ? a.token : null, shared: a.shared || {}, saved: a.saved || {} };
        } catch { return { token: null, shared: {}, saved: {} }; }
    };
    const save = (account) => localStorage.setItem(KEY, JSON.stringify(account));
    const forgetToken = () => save({ ...load(), token: null });

    /** `keepalive`: up to so many bytes, let the request outlive the page. */
    async function call(method, path, body, { keepalive = 0 } = {}) {
        const { token } = load();
        const headers = {};
        if (token) headers.Authorization = 'Bearer ' + token;
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        const sent = body === undefined ? undefined : JSON.stringify(body);
        let resp;
        try {
            resp = await fetch(base + path, { method, headers, body: sent, ...(sent && new Blob([sent]).size <= keepalive ? { keepalive: true } : {}) });
        } catch { throw new ShareError('The server does not answer.'); }
        let answer = null;
        try { answer = resp.status === 204 ? null : await resp.json(); } catch { /* not ours: below */ }
        if (resp.ok && (answer || resp.status === 204)) return answer;
        if (resp.status === 401 && token && path !== '/api/login') forgetToken();     // the session has ended
        throw new ShareError((answer && answer.error) || 'This server has no shared projects.', resp.status);
    }

    return {
        loggedIn: () => !!load().token,

        /** `{ declared, alias, color }`; for whoever runs the server also `reports`, how many wait. */
        account: () => call('GET', '/api/account'),
        setName: ({ alias, color }) => call('PUT', '/api/account', { alias, color }),

        /** Whether the account has taken responsibility for what it shares. */
        async declared() { return (await this.account()).declared === true; },

        /** A new account, logged in. Returns its code: the only time it is seen. */
        async createAccount() {
            const { code, token } = await call('POST', '/api/account');
            save({ token, shared: {}, saved: {} });
            return code;
        },

        async login(code) {
            const { token } = await call('POST', '/api/login', { code });
            save({ ...load(), token });
        },

        /** Out on this browser even if the server cannot be told. */
        async logout() {
            if (!load().token) return;
            const told = call('POST', '/api/logout');
            forgetToken();
            try { await told; } catch (e) { console.warn('[share] logout:', e.message); }
        },

        /** The account and everything in it, on the server. */
        async deleteAccount() {
            await call('DELETE', '/api/account');
            this.forget();
        },

        /** `{ items, more }`. */
        list({ q = '', tags = [], kind = '', mine = false, offset = 0 } = {}) {
            const params = new URLSearchParams();
            if (q) params.set('q', q);
            for (const t of tags) params.append('tag', t);
            if (kind) params.set('kind', kind);
            if (mine) params.set('mine', '1');
            if (offset) params.set('offset', String(offset));
            const query = params.toString();
            return call('GET', '/api/shared' + (query ? '?' + query : ''));
        },

        async tags() { return (await call('GET', '/api/shared/tags')).tags; },

        /**
         * The server's own collection of voices, by words in their names and
         * tags → `{ items, more }`, each with its `voice_data`. Open to one
         * account; which, only the server knows (403 for the others).
         */
        codebook({ q = '', limit = 0, offset = 0 } = {}) {
            const params = new URLSearchParams();
            if (q) params.set('q', q);
            if (limit) params.set('limit', String(limit));
            if (offset) params.set('offset', String(offset));
            const query = params.toString();
            return call('GET', '/api/codebook' + (query ? '?' + query : ''));
        },

        document: (id) => call('GET', '/api/shared/' + encodeURIComponent(id)),

        /** Publish; with `replace`, as a new version of that item. */
        publish({ replace = null, ...body }) {
            return replace
                ? call('PUT', '/api/shared/' + encodeURIComponent(replace), body)
                : call('POST', '/api/shared', body);
        },

        remove: (id) => call('DELETE', '/api/shared/' + encodeURIComponent(id)),

        /** A message to whoever runs the server → `{ code }`, which opens the answer. */
        report: ({ item = '', text }) => call('POST', '/api/report', { item, text }),
        /** `{ item, text, answer, created, closed }`. */
        reportAnswer: (code) => call('POST', '/api/report/answer', { code }),

        // --- Synced projects (sync.js) ---

        async listSynced() { return (await call('GET', '/api/synced')).items; },
        getSynced: (id) => call('GET', '/api/synced/' + encodeURIComponent(id)),
        /** `{ name, base, modified, doc }` → the stored item. 409 if `base` is not the current version. */
        putSynced: (id, body, options) => call('PUT', '/api/synced/' + encodeURIComponent(id), body, options),
        removeSynced: (id) => call('DELETE', '/api/synced/' + encodeURIComponent(id)),

        /** Leaves no trace of the account in this browser. */
        forget: () => localStorage.removeItem(KEY),

        /** What the project here was last shared, or saved privately, as: `{ id, name, author, tags }`, or null. */
        sharedAs(projectId, isPrivate = false) {
            const map = load()[isPrivate ? 'saved' : 'shared'];
            return (Object.hasOwn(map, projectId) && map[projectId]) || null;
        },
        rememberShared(projectId, { id, name, author = '', tags = [], private: isPrivate = false }) {
            const a = load();
            a[isPrivate ? 'saved' : 'shared'][projectId] = { id, name, author, tags };
            save(a);
        },
    };
}
