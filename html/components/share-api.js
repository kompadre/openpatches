// Talks to the server about shared projects and patches (API.md, "Accounts
// and shared projects") and remembers the account on this browser: a session
// token, never the code, and which of the own projects was shared as what.

const KEY = 'openpatches_account';

/** Carries a message for the user. `status` 0: no answer. */
export class ShareError extends Error {
    constructor(message, status = 0) { super(message); this.status = status; }
}

export function createShareApi({ base = '', fetch = (...a) => globalThis.fetch(...a) } = {}) {
    const load = () => {
        try {
            const a = JSON.parse(localStorage.getItem(KEY));
            return a && typeof a.token === 'string' ? { token: a.token, shared: a.shared || {} } : null;
        } catch { return null; }
    };
    const save = (account) => {
        if (account) localStorage.setItem(KEY, JSON.stringify(account));
        else localStorage.removeItem(KEY);
    };

    async function call(method, path, body) {
        const account = load();
        const headers = {};
        if (account) headers.Authorization = 'Bearer ' + account.token;
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        let resp;
        try {
            resp = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
        } catch { throw new ShareError('The server does not answer.'); }
        let answer = null;
        try { answer = resp.status === 204 ? null : await resp.json(); } catch { /* not ours: below */ }
        if (resp.ok && (answer || resp.status === 204)) return answer;
        if (resp.status === 401 && account && path !== '/api/login') save(null);     // the session has ended
        throw new ShareError((answer && answer.error) || 'This server has no shared projects.', resp.status);
    }

    return {
        loggedIn: () => !!load(),

        /** Whether the account has taken responsibility for what it shares. */
        async declared() { return (await call('GET', '/api/account')).declared === true; },

        /** A new account, logged in. Returns its code: the only time it is seen. */
        async createAccount() {
            const { code, token } = await call('POST', '/api/account');
            save({ token, shared: {} });
            return code;
        },

        async login(code) {
            const { token } = await call('POST', '/api/login', { code });
            save({ token, shared: {} });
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

        document: (id) => call('GET', '/api/shared/' + encodeURIComponent(id)),

        /** Publish; with `replace`, as a new version of that item. */
        publish({ replace = null, ...body }) {
            return replace
                ? call('PUT', '/api/shared/' + encodeURIComponent(replace), body)
                : call('POST', '/api/shared', body);
        },

        remove: (id) => call('DELETE', '/api/shared/' + encodeURIComponent(id)),

        /** What the project here was last shared as, `{ id, name, author, tags }`, or null. */
        sharedAs(projectId) {
            const a = load();
            return (a && Object.hasOwn(a.shared, projectId) && a.shared[projectId]) || null;
        },
        rememberShared(projectId, { id, name, author = '', tags = [] }) {
            const a = load();
            if (!a) return;
            a.shared[projectId] = { id, name, author, tags };
            save(a);
        },
    };
}
