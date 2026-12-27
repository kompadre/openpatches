// Keeps projects the same in every browser of one account, those the user
// has switched it on for. (Saving "only for me" in share-dialog.js is
// something else: a copy made once.)
//
// The server holds one document per project, under the project's own id, and
// gives it a new version with every upload. Here we remember, per project,
// the version last seen and a fingerprint of the project as it was then, so:
//
//   changed here, same version there      upload
//   not changed here, new version there   load it
//   both                                  the user decides (`ask`)
//
// **Nothing is lost by accident**: an upload names the version it was made
// from and the server refuses it when there is another by now; what we
// remember is written only after the project itself is in storage, so a page
// that dies in between finds a difference, never a false "all the same".
// Each tab goes by what it has itself seen: one left open with an old state
// does not take the other tab's word for it.
//
// Fingerprints rather than the `modified` date tell whether something has
// changed: the date also moves when a project is merely looked at.
//
// Only the open project is synced: after a save, when it is opened, when one
// comes back to the window or leaves it (two may be side by side, both in
// sight), when the Profile is opened, and when it or the page is closed. It is not replaced by
// itself while something plays or records, or in a live session.

import { fingerprint, projectDocument, readShared, mergeSynced } from './share-model.js';

const KEY = 'openpatches_sync';
const MIN_GAP_MS = 60_000;      // between uploads while one works
const SETTLE_MS = 2_000;
const BUSY_MS = 5_000;
const RETRY_MS = 60_000;
const KEEPALIVE_BYTES = 60_000; // what a browser still sends from a closing page

const NONE = { version: '', print: null, at: 0 };

/**
 * @param {object} opts
 * @param {object} opts.session     project-session.js
 * @param {object} opts.api         share-api.js
 * @param {function} opts.hasProject   (id) → whether this browser has it
 * @param {function} opts.busy         something plays or records
 * @param {function} opts.canReplace   false in a live session
 * @param {function} opts.ask          async ({ name, here, online }) → 'here' | 'online' | 'both' | null; dates in ms
 * @param {function} opts.onReplaced   the open project has been replaced
 */
export function createSync({
    session, api, hasProject, busy = () => false, canReplace = () => true, ask = async () => null,
    onReplaced = () => {}, appendLog = () => {}, now = Date.now,
    setTimer = setTimeout, clearTimer = clearTimeout,
}) {
    const subscribers = new Set();
    let base = NONE;             // of the open project, as this tab has seen it
    let baseId = null;
    let state = 'idle';          // 'syncing' | 'offline' | 'loggedout' | 'conflict' | 'error'
    let message = '';
    let conflict = null;         // { id, item, project }
    let timer = null;
    let lastUpload = -Infinity;
    let running = null;
    let again = false;

    // --- What is remembered ---

    function load() {
        try {
            const map = JSON.parse(localStorage.getItem(KEY));
            return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
        } catch { return {}; }
    }
    function store(map) {
        if (Object.keys(map).length) localStorage.setItem(KEY, JSON.stringify(map));
        else localStorage.removeItem(KEY);
    }
    const isOn = (id) => Object.hasOwn(load(), id);
    function remember(id, entry) { store({ ...load(), [id]: entry }); }
    function forget(id) {
        const map = load();
        delete map[id];
        store(map);
        if (id === baseId) base = NONE;
    }

    function set(next, why = '') {
        state = next;
        message = why;
        for (const fn of [...subscribers]) fn(api_.status());
    }

    /** The open project and the server's version are the same, as of now. */
    async function settle(id, version, print) {
        if (id === baseId) base = { version, print, at: now() };
        await session.whenIdle();
        // Not stored, or switched off meanwhile: found again next time.
        if (!session.hasFailed() && isOn(id)) remember(id, { version, print, at: now() });
        if (id === baseId) set('idle');
    }

    // --- The work ---

    const upload = (project, from, options) => api.putSynced(project.id, {
        name: project.name, base: from, modified: project.modified, doc: projectDocument(project, project.name),
    }, options);

    async function push(from) {
        const project = session.get();
        const print = fingerprint(project);
        const sent = upload(project, from);     // takes its copy now
        session.flush();
        lastUpload = now();
        const { version } = await sent;
        await settle(project.id, version, print);
    }

    /** Put the online version in the place of the open project. */
    async function replace(item, online) {
        const section = session.getSectionId();
        session.adoptNow({ ...mergeSynced(session.get(), online), id: item.id, name: item.name, modified: item.modified }, 'sync');
        if (section) session.setSection(section, 'sync');
        onReplaced();
        await settle(item.id, item.version, fingerprint(session.get()));
    }

    async function read(id) {
        const item = await api.getSynced(id);
        return { item, project: readShared(item.doc).project };
    }

    async function once() {
        const id = session.getId();
        if (!id || session.isGuest() || id !== baseId || !isOn(id)) return;
        if (!api.loggedIn()) { set('loggedout'); return; }
        if (busy()) { later(BUSY_MS); return; }
        set('syncing');
        const there = (await api.listSynced()).find(x => x.id === id);
        const still = () => session.getId() === id && isOn(id) && !session.isGuest();
        if (!still()) return;
        if (!there) {
            if (!base.version) { await push(''); return; }
            forget(id);
            set('idle');
            appendLog(`Sync of “${session.get().name}” is off: its online copy has been removed`);
            return;
        }
        if (there.version === base.version) {
            conflict = null;
            if (fingerprint(session.get()) === base.print) set('idle');
            else await push(base.version);
            return;
        }
        if (conflict && conflict.item.version === there.version) { set('conflict'); return; }
        const { item, project } = await read(id);
        if (!still()) return;
        // As it is at this moment: one may have gone on working.
        const print = fingerprint(session.get());
        if (fingerprint({ ...project, name: item.name }) === print) { conflict = null; await settle(id, item.version, print); return; }
        if (print === base.print) {
            if (busy() || !canReplace()) { later(BUSY_MS); set('idle'); return; }
            conflict = null;
            await replace(item, project);
            appendLog(`Loaded the newer online version of “${item.name}”`);
            return;
        }
        conflict = { id, item, project };
        // Another tab may have noted a later version: after a reload this
        // state would then pass for a change made on top of it.
        remember(id, base);
        set('conflict');
        decide();
    }

    function failed(e) {
        if (e.status === 401) set('loggedout');
        else if (e.status === 409) again = true;           // someone was faster: look again
        else if (!e.status || e.status === 429 || e.status >= 500 && e.status !== 507) { set('offline', e.message); later(RETRY_MS); }
        else set('error', e.message);
    }

    /** One at a time; whoever asks meanwhile gets another round after it. */
    function run() {
        if (running) { again = true; return running; }
        clearTimer(timer);
        timer = null;
        running = (async () => {
            do {
                again = false;
                try { await once(); } catch (e) { failed(e); }
            } while (again);
        })().finally(() => { running = null; });
        return running;
    }

    function later(ms) {
        if (timer != null) return;
        timer = setTimer(() => { timer = null; run(); }, ms);
        if (timer && typeof timer.unref === 'function') timer.unref();
    }

    // --- Both have changed ---

    let asking = false;
    async function decide() {
        if (!conflict || asking) return;
        const c = conflict;
        asking = true;
        let choice = null;
        try {
            choice = await ask({ name: session.get().name, here: session.get().modified, online: c.item.modified });
        } finally { asking = false; }
        if (!choice) return;
        while (running) await running;
        if (conflict !== c || session.getId() !== c.id) return;
        running = settleConflict(c, choice).catch(failed).finally(() => {
            running = null;
            if (again) run();
        });
        await running;
    }

    async function settleConflict(c, choice) {
        if (choice === 'online') {
            if (!canReplace()) { set('conflict', 'End the live session first.'); return; }
            conflict = null;
            await replace(c.item, c.project);
            appendLog(`Kept the online version of “${c.item.name}”`);
            return;
        }
        if (choice === 'both') { await keepBoth(c); return; }
        set('syncing');
        conflict = null;
        await push(c.item.version);
    }

    /**
     * What is on screen goes on as a project of its own, and the old one
     * becomes what it is online, so in no window do the notes change.
     */
    async function keepBoth(c) {
        const mine = structuredClone(session.get());
        const section = session.getSectionId();
        const copy = session.createFrom({ ...mine, name: `${c.item.name} (other version)` }, 'sync');
        if (section) session.setSection(section, 'sync');
        remember(copy.id, NONE);
        baseId = copy.id;
        base = NONE;
        conflict = null;
        onReplaced();
        set('syncing');
        appendLog(`Kept both: this version is now “${copy.name}”`);
        await session.whenIdle();
        // Only once ours is safe. Until then, and if we do not get there, the
        // old project is still ours in storage: opened again, it asks again.
        if (session.hasFailed()) return;
        const old = await session.putClosed({ ...mergeSynced(mine, c.project), id: c.id, name: c.item.name, modified: c.item.modified });
        if (isOn(c.id)) remember(c.id, { version: c.item.version, print: fingerprint(old), at: now() });
        if (session.getId() === copy.id) await push('');        // else when it is opened
    }

    // --- When ---

    /** What was changed last in a project that is no longer open. */
    async function pushClosed(id, from) {
        await session.whenIdle();
        // Open again, or watched live under the same id: not from here.
        if (session.getId() === id) return;
        const project = await session.read(id);
        if (!project || !isOn(id) || !api.loggedIn()) return;
        const print = fingerprint(project);
        if (print === from.print) return;
        try {
            const { version } = await upload(project, from.version);
            if (isOn(id)) remember(id, { version, print, at: now() });
        } catch (e) { console.warn('[sync] it goes up when it is opened again:', e.message); }
    }

    /** Another project is open. */
    function opened() {
        if (baseId && base.version) pushClosed(baseId, base);
        baseId = session.isGuest() ? null : session.getId();
        const known = baseId && load()[baseId];
        base = known || NONE;
        conflict = null;
        set('idle');
        if (known) run();
    }

    const unsubscribe = session.subscribe((ev) => {
        if (ev.kind === 'project' && ev.source !== 'sync' && (session.isGuest() ? null : ev.projectId) !== baseId) opened();
        if (ev.kind === 'saving' && !ev.saving && !ev.failed && state !== 'conflict' && isOn(session.getId())) {
            later(Math.max(SETTLE_MS, lastUpload + MIN_GAP_MS - now()));
        }
    });

    const api_ = {
        /** `{ id, on, state, message, at }` of the open project. */
        status() {
            const id = session.isGuest() ? null : session.getId();
            const on = !!id && isOn(id);
            return { id, on, state: on ? state : 'idle', message: on ? message : '', at: on ? base.at : 0 };
        },
        isOn,

        async turnOn() {
            const id = session.getId();
            if (!id || session.isGuest() || isOn(id)) return;
            baseId = id;
            base = NONE;
            conflict = null;
            remember(id, NONE);
            await run();
        },
        turnOff() {
            conflict = null;
            forget(session.getId());
            set('idle');
        },

        /** Look now: back at the tab, logged in, or asked to. */
        check: run,
        /** Back at the window. What the one just left sends may still be on its way: look twice. */
        back() {
            const first = run();
            if (api_.status().on) later(SETTLE_MS);
            return first;
        },
        /** Ask again about a conflict that was put off. */
        decide,

        /** On the way out: what has changed goes up without waiting its turn. */
        leaving() {
            const { on, id } = api_.status();
            if (!on || !api.loggedIn() || running || !base.version || conflict) return;
            const project = session.get();
            const print = fingerprint(project);
            if (print === base.print) return;
            lastUpload = now();
            running = upload(project, base.version, { keepalive: KEEPALIVE_BYTES })
                .then(({ version }) => settle(id, version, print), failed)
                .finally(() => { running = null; if (again) run(); });
        },

        // --- Those on the server ---

        list: () => api.listSynced(),

        /** Open one of them here, whether this browser has it or not. */
        async open(item) {
            if (hasProject(item.id)) {
                if (!isOn(item.id)) remember(item.id, NONE);
                if (session.getId() === item.id) { if (!base.version) baseId = item.id; await run(); } else await session.open(item.id, 'menu');
                return;
            }
            const got = await read(item.id);
            remember(item.id, NONE);
            baseId = item.id;
            base = NONE;
            conflict = null;
            const project = session.adoptNow({ ...got.project, id: item.id, name: got.item.name, modified: got.item.modified }, 'sync');
            await settle(item.id, got.item.version, fingerprint(project));
        },

        /** Off the server. What browsers have stays there. */
        async remove(id) {
            await api.removeSynced(id);
            forget(id);
            if (id === session.getId()) { conflict = null; set('idle'); }
        },

        /** Projects deleted here are no longer ours to sync. */
        projectsChanged() {
            const map = load();
            const kept = Object.fromEntries(Object.entries(map).filter(([id]) => hasProject(id)));
            if (Object.keys(kept).length !== Object.keys(map).length) store(kept);
        },

        /** Everything off, here. */
        clear() {
            store({});
            base = NONE;
            conflict = null;
            set('idle');
        },

        subscribe(fn) {
            subscribers.add(fn);
            return () => subscribers.delete(fn);
        },
        close() { unsubscribe(); clearTimer(timer); },
    };
    if (session.getId()) opened();
    return api_;
}
