// The open project, shared by every editor.
//
// One owner of the record, so no
// editor can overwrite another's saves — but a project is bigger than a
// project, so it also owns **which section is being edited**. The UI
// edits exactly one at a time; the model carries many.
//
// Notifications carry a `source` so an editor can ignore its own echoes
// (the roll must not re-adopt the project in the middle of its own drag),
// and a `kind` saying what moved:
//
//   'project'  — the open project changed, or was replaced wholesale
//   'section'  — a different section is being edited
//   'pattern'  — one pattern's notes changed (the roll, mid-edit)
//   'tracks'   — the band changed: added, removed, renamed, re-patched
//   'saving'   — a write started or finished (for the save indicator)
//   'begin'    — an editor started an edit it has not announced yet (the
//                tracker's first keystroke, the roll's press): see
//                beginEdit. Nothing in the body has changed yet, so only
//                subscribers that ask for it (`subscribe(fn, { begin:
//                true })` — a collab session) hear it; the editors do not
//                redraw for a press.
//
// ## Guest mode
//
// Watching someone else's project in a collab session (collab.js) opens
// their body as **ephemeral**: held in memory, never written, journaled
// or listed in this profile's projects. Edits notify as usual, so every
// editor works unchanged. Leaving goes back to the project that was open
// before (or keeps a copy as a new project of our own); opening any other
// project ends it too.
//
// ## Persistence
//
// The session never writes storage itself. It mutates the in-memory body
// and calls `store.touch()`; project-store decides when that reaches
// IndexedDB (every 30 s, not while the transport is busy, forced at the
// moments that matter). That split is what keeps every mutator here
// synchronous — see project-store.js for why the body has to live in
// memory at all.
//
// The profile index is upserted on every touch, so the switcher's names
// and timestamps cannot drift from the bodies they describe.

import {
    createProject, createPattern, getSection, effectiveBpm,
    addSection as addSectionTo, removeSection as removeSectionFrom,
    duplicateSection as duplicateSectionIn,
    placeSection as placeSectionIn, moveEntry as moveEntryIn, removeEntry as removeEntryIn, setEntryRepeats as setEntryRepeatsIn,
    copyEntry as copyEntryIn, sectionUsage as sectionUsageIn,
    addPattern, removePattern, patternUsage,
} from './project-model.js';
import { profileStore } from './profile-store.js';

export function createProjectSession(store) {
    let sectionId = null;
    // Watching a collab host's project: the id of ours to go back to.
    let guestOf = null;
    const isGuest = () => !!(store.isEphemeral && store.isEphemeral());
    const subscribers = new Set();
    const beginSubscribers = new Set();
    const markSubscribers = new Set();
    // Edits begun and not yet announced, by source + scope (see beginEdit).
    const open = new Map();
    const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

    function notify(kind, detail = {}) {
        for (const fn of [...subscribers]) {
            try { fn({ kind, ...detail }); } catch (e) { console.warn('[project-session] subscriber failed:', e); }
        }
    }

    /**
     * The edited section, always a real one: a stale id (its section was
     * deleted, or a body arrived without it) falls back to the first rather
     * than leaving every caller to handle null.
     */
    function section() {
        const project = store.get();
        if (!project) return null;
        const found = sectionId && getSection(project, sectionId);
        if (found) return found;
        sectionId = project.sections[0].id;   // normalizeProject guarantees one
        return project.sections[0];
    }

    /** Mutate-then-announce. The one path that reaches storage. */
    function changed(kind, source, detail = {}) {
        const project = store.get();
        if (!project) return null;
        closeEdits(source, detail);
        store.touch(kind);
        if (!isGuest()) profileStore.upsert(project);
        notify(kind, { source, projectId: project.id, ...detail });
        return project;
    }

    // Writes started and finished by the store itself (an autosave tick, a
    // forced flush) are passed on, so an indicator can subscribe to the
    // session alone rather than to both.
    store.subscribe((e) => {
        if (e.reason === 'save-start' || e.reason === 'save-end' || e.reason === 'save-failed') {
            notify('saving', { saving: e.saving, failed: e.failed });
        }
    });

    /** An announcement from `source` ends the edits it had begun (on that pattern, or all). */
    function closeEdits(source, detail) {
        for (const [key, e] of open) {
            if (e.source !== source || e.scope.recording) continue;   // a take ends only by endEdit
            if (detail.patternId && e.scope.patternId && e.scope.patternId !== detail.patternId) continue;
            open.delete(key);
        }
    }

    const api = {
        /**
         * An edit has begun that the body will not announce until it is
         * done — the tracker's first keystroke into a pattern (announced
         * when typing stops and the doubles are merged), the roll's press,
         * a fader grabbed. `scope` names what it is on: `{patternId}`,
         * `{trackId}`, `{sectionId}` or `{}`. Until the same source
         * announces a change (`changed` with that source and, for a
         * pattern, that pattern), the edit is **open**: a collab session
         * sends nothing from under its scope and dates the edit from
         * here. A second begin on an open scope is the same edit.
         */
        beginEdit(scope, source) {
            const project = store.get();
            if (!project) return;
            const sc = scope && typeof scope === 'object' ? scope : {};
            const key = source + ':' + JSON.stringify(sc);
            if (open.has(key)) return;
            open.set(key, { source, scope: sc, since: now() });
            const ev = { kind: 'begin', source, scope: sc, projectId: project.id };
            for (const fn of [...beginSubscribers]) {
                try { fn(ev); } catch (e) { console.warn('[project-session] subscriber failed:', e); }
            }
        },

        /**
         * End the edits `source` began, explicitly — how a **take** ends:
         * `beginEdit({ recording: true }, 'record')` holds everything the
         * recorder writes (through any source) until this is called, and
         * then it all travels as one edit. Announces `end` to the same
         * subscribers that hear `begin`.
         */
        endEdit(source) {
            const project = store.get();
            let any = false;
            for (const [key, e] of open) if (e.source === source) { open.delete(key); any = true; }
            if (!any || !project) return any;
            const ev = { kind: 'end', source, projectId: project.id };
            for (const fn of [...beginSubscribers]) {
                try { fn(ev); } catch (e) { console.warn('[project-session] subscriber failed:', e); }
            }
            return true;
        },

        /**
         * One action inside an edit still open is done: a note typed, with
         * more to come before the edit is announced. Only undo listens
         * (`subscribe(fn, { mark: true })`), to take them back one by one.
         */
        markEdit(scope, source) {
            for (const fn of [...markSubscribers]) {
                try { fn({ kind: 'mark', source, scope }); } catch (e) { console.warn('[project-session] subscriber failed:', e); }
            }
        },

        /** The edits begun and not yet announced: `[{ source, scope, since }]`. */
        openEdits() { return [...open.values()]; },

        /** Is a take running here (`beginEdit({ recording: true })`)? */
        isRecordingEdit() { return [...open.values()].some(e => e.scope.recording); },

        /**
         * Open the remembered project, else the most recent, else a new
         * empty one. Idempotent, and always leaves a project open — the app
         * has no state in which there is none.
         */
        async init() {
            if (store.get()) return store.get();
            // A backend that cannot be read at all — IndexedDB blocked in a
            // locked-down profile, a corrupt database — must not take the
            // app with it. Every read is allowed to fail; the last step
            // needs no backend to succeed, so there is always a project.
            const wanted = profileStore.current;
            if (wanted && await tryOpen(wanted)) return adopted('init');
            for (const entry of profileStore.list()) {
                if (await tryOpen(entry.id)) return adopted('init');
            }
            try {
                await store.adopt(createProject({ name: 'Untitled project' }));
            } catch (e) {
                console.warn('[project-session] starting without persistence:', e);
            }
            return adopted('init');
        },

        get() { return store.get(); },
        getId() { return store.get() ? store.get().id : null; },

        /** The section being edited, and the one the transport plays. */
        getSection() { return section(); },
        getSectionId() { return section() ? section().id : null; },

        /**
         * Switch section. Refuses an id this project does not have, so a
         * stale menu cannot blank the editor.
         */
        setSection(id, source) {
            const project = store.get();
            if (!project || !getSection(project, id)) return false;
            if (id === sectionId) return true;
            sectionId = id;
            notify('section', { source, projectId: project.id, sectionId });
            return true;
        },

        /** The tempo the edited section actually plays at. */
        getBpm() { return effectiveBpm(store.get(), section()); },

        // --- Patterns ---
        //
        // The library is the project's, so these replace what used to be a
        // global `patternStore`. Going through the session rather than
        // letting editors reach into `project.patterns` directly is what
        // keeps the notification (and so the other editor's redraw, and the
        // autosave) from being forgotten at a call site.

        /** A pattern by id, from the open project's library. */
        getPattern(id) {
            const project = store.get();
            return project ? project.patterns[id] || null : null;
        },

        /** Every pattern, by name — the order the palette shows them in. */
        listPatterns() {
            const project = store.get();
            if (!project) return [];
            return Object.values(project.patterns)
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
        },

        createPattern(partial, source) {
            const project = store.get();
            if (!project) return null;
            const pattern = addPattern(project, partial);
            changed('pattern', source, { patternId: pattern.id });
            return pattern;
        },

        /**
         * Merge changes into a pattern. Re-runs the factory, so a shortened
         * `measures` drops the notes that fall outside — the same rule the
         * editor's own resize enforces.
         */
        updatePattern(id, changes, source) {
            const project = store.get();
            const existing = project && project.patterns[id];
            if (!existing) return null;
            const next = createPattern({ ...existing, ...changes, id });
            // Written back **into** the existing record rather than
            // replacing it. The pattern editor holds a reference to this
            // object *and* to its notes array (that binding is what lets
            // its drawing code be unaware of patterns at all), so swapping
            // the record would leave the roll editing an orphan that is no
            // longer in the project — the edits would keep showing on
            // screen and never reach the body.
            const notes = existing.notes;
            if (changes && changes.notes !== undefined) {
                notes.length = 0;
                for (const n of next.notes) notes.push(n);
            }
            // ...and when the caller did not touch the notes, the note
            // objects themselves are left exactly as they were. Undo finds
            // a note by identity, so re-making them through the factory
            // would quietly break it from the next save onward.
            Object.assign(existing, next, { notes });
            changed('pattern', source, { patternId: id });
            return existing;
        },

        /**
         * "I mutated this pattern in place; persist and announce it." What
         * the roll's own edits use — it owns the object already, so putting
         * it back through the factory would only risk replacing the very
         * objects it is holding references to.
         */
        touchPattern(id, source) {
            const project = store.get();
            if (!project || !project.patterns[id]) return null;
            changed('pattern', source, { patternId: id });
            return project.patterns[id];
        },

        /** Removes the pattern and every clip placing it, in every section. */
        removePattern(id, source) {
            const project = store.get();
            if (!project || !removePattern(project, id)) return false;
            changed('pattern', source, { patternId: id });
            return true;
        },

        /** Section ids that place this pattern — the delete confirmation. */
        patternUsage(id) {
            const project = store.get();
            return project ? patternUsage(project, id) : [];
        },

        list() { return profileStore.list(); },

        /**
         * Edit the project. The mutator gets the live body and the edited
         * section — most edits want both, and looking the section up in
         * every caller is how a stale one creeps in.
         */
        update(mutator, source, kind = 'project') {
            const project = store.get();
            if (!project) return null;
            mutator(project, section());
            return changed(kind, source);
        },

        /** Announce a pattern edit without claiming the arrangement moved. */
        notifyPattern(patternId, source) {
            changed('pattern', source, { patternId });
        },

        /** Announce a change to the band — tracks added, removed, re-patched. */
        notifyTracks(source) {
            changed('tracks', source);
        },

        async open(id, source) {
            const project = await store.open(id);
            if (!project) return null;
            return adopted(source);
        },

        /**
         * Open a project synchronously, writing it out behind us. The
         * editors read `get()` immediately after being built, so this is
         * what lets a switch (or an import) land without a frame of nothing.
         */
        adoptNow(body, source, opts) {
            store.adoptNow(createProject(body || { name: 'Untitled project' }), opts);
            return adopted(source);
        },

        /**
         * A new, empty project, open immediately. Synchronous on purpose:
         * the switch is a UI action, and making the editors wait on
         * IndexedDB to acknowledge a project that is already in memory
         * would show a frame of the old one. The write follows behind.
         */
        createNew(name, source) {
            store.adoptNow(createProject({
                name: profileStore.uniqueName(name || 'Untitled project'),
            }));
            return adopted(source);
        },

        /**
         * Adopt a body already in hand — a duplicate, or an import. Always a
         * **new** project: a fresh id, and a name no existing project is
         * using. Importing the same file twice therefore gives two
         * independent projects, and the one already on disk is never
         * touched; it is the incoming name that moves out of the way.
         */
        createFrom(body, source) {
            store.adoptNow(createProject({
                ...body,
                id: undefined,
                name: profileStore.uniqueName(body && body.name),
            }));
            const project = store.get();
            profileStore.addTags(project.tags);
            return adopted(source);
        },

        /**
         * Copy a project and open the copy. Works on one that is not open:
         * its body is read straight from the store. The copy gets a fresh
         * id and a free name, like any other arrival.
         */
        /**
         * Another project's body, **without opening it** — a copy, so a
         * reader can do what it likes with it and nothing is ever written
         * back. The Patches tab's project shelf reads its cards this way.
         * Null when the body is missing or the backend throws.
         */
        async read(id) {
            try {
                return (await store.read(id)) || null;
            } catch (e) {
                console.warn('[project-session] could not read project ' + id + ':', e);
                return null;
            }
        },

        /** Store the body of a project that is not open, under its own id. */
        async putClosed(body) {
            const project = await store.put(body);
            profileStore.upsert(project);
            profileStore.addTags(project.tags);
            return project;
        },

        async duplicate(id, source) {
            const body = await store.read(id);
            if (!body) return null;
            return api.createFrom({ ...body, name: `${body.name} copy` }, source);
        },

        // --- Guest mode (see the header) ---

        /**
         * Open a collab host's project, ephemeral. `sectionId` is the one
         * the host is on, when it exists. Remembers our own project the
         * first time, so a re-join (the host switched project) still goes
         * back to ours.
         */
        joinAsGuest(body, { sectionId: wanted } = {}, source) {
            if (!isGuest()) guestOf = store.getId();
            open.clear();
            store.adoptEphemeral(createProject(body || {}));
            const project = store.get();
            sectionId = wanted && getSection(project, wanted) ? wanted : project.sections[0].id;
            notify('project', { source, projectId: project.id, guest: true });
            return project;
        },

        isGuest() { return isGuest(); },

        /**
         * Stop watching. `keepCopy` makes the watched project ours — a
         * new project, fresh id and free name, like an import. Otherwise
         * back to the project open before, else the usual fallbacks.
         */
        async leaveGuest(source, { keepCopy = false } = {}) {
            if (!isGuest()) return store.get();
            const back = guestOf;
            guestOf = null;
            if (keepCopy) return api.createFrom(store.get(), source);
            if (back && await tryOpen(back)) return adopted(source);
            for (const entry of profileStore.list()) {
                if (await tryOpen(entry.id)) return adopted(source);
            }
            return api.createNew('Untitled project', source);
        },

        /** Rename the open project. */
        rename(name, source) {
            const project = store.get();
            if (!project) return null;
            const wanted = String(name == null ? '' : name).trim();
            if (!wanted || wanted === project.name) return project;
            project.name = profileStore.uniqueName(wanted, { ignoreId: project.id });
            return changed('project', source);
        },

        /** A new section at the end of the piece; it becomes the edited one. */
        addSection(partial, source) {
            const project = store.get();
            if (!project) return null;
            const made = addSectionTo(project, partial || {});
            sectionId = made.id;
            changed('section', source, { sectionId: made.id });
            return made;
        },

        /** A copy of a section right after it; the copy becomes the edited one. */
        duplicateSection(id, source) {
            const project = store.get();
            if (!project) return null;
            const made = duplicateSectionIn(project, id);
            if (!made) return null;
            sectionId = made.id;
            changed('section', source, { sectionId: made.id });
            return made;
        },

        /**
         * Remove a section — never the last. Removing the edited one moves
         * the edit to its neighbour (the one before, else the one after).
         */
        removeSection(id, source) {
            const project = store.get();
            if (!project) return false;
            const i = project.sections.findIndex(s => s.id === id);
            if (i < 0 || !removeSectionFrom(project, id)) return false;
            if (sectionId === id) sectionId = project.sections[Math.max(0, i - 1)].id;
            changed('section', source, { sectionId });
            return true;
        },

        /** Entry ids placing a section, in piece order (empty: unused). */
        sectionUsage(id) {
            const project = store.get();
            return project ? sectionUsageIn(project, id) : [];
        },

        /** Place a section in the piece at `at` (default the end). Returns the entry. */
        placeSection(id, at, source) {
            const project = store.get();
            if (!project) return null;
            const entry = placeSectionIn(project, id, at);
            if (entry) changed('section', source, { sectionId });
            return entry;
        },

        /** Move an entry to index `to` in the piece. */
        moveEntry(entryId, to, source) {
            const project = store.get();
            if (!project || !moveEntryIn(project, entryId, to)) return false;
            changed('section', source, { sectionId });
            return true;
        },

        /** How many times an entry plays its section in a row. */
        setEntryRepeats(entryId, n, source) {
            const project = store.get();
            if (!project || !setEntryRepeatsIn(project, entryId, n)) return false;
            changed('section', source, { sectionId });
            return true;
        },

        /** Take an entry out of the piece; its section stays in the library. */
        removeEntry(entryId, source) {
            const project = store.get();
            if (!project || !removeEntryIn(project, entryId)) return false;
            changed('section', source, { sectionId });
            return true;
        },

        /**
         * Put a copy of an entry's section at that place in the piece (the
         * other places keep the original). The copy becomes the edited one.
         */
        copyEntry(entryId, source) {
            const project = store.get();
            if (!project) return null;
            const made = copyEntryIn(project, entryId);
            if (!made) return null;
            sectionId = made.id;
            changed('section', source, { sectionId: made.id });
            return made;
        },

        /**
         * The edited section's tempo: `bpm` its own (null — the project's),
         * `bpmEnd` what it ramps to (null — holds). Either may be omitted.
         */
        setSectionTempo({ bpm, bpmEnd }, source) {
            const target = section();
            if (!target) return null;
            if (bpm !== undefined) target.bpm = bpm == null ? null : bpm;
            if (bpmEnd !== undefined) target.bpmEnd = bpmEnd == null ? null : bpmEnd;
            changed('section', source);
            return target;
        },

        /** Rename the section being edited. */
        renameSection(name, source) {
            const target = section();
            if (!target) return null;
            const wanted = String(name == null ? '' : name).trim();
            if (!wanted || wanted === target.name) return target;
            target.name = wanted;
            changed('section', source);
            return target;
        },

        /**
         * Delete a project. The profile picks what becomes current (the most
         * recent of what is left); if that was the last one, a new empty
         * project is made, because the app is never without one.
         */
        async remove(id, source) {
            await store.remove(id);
            profileStore.remove(id);
            const next = profileStore.current;
            if (next && await store.open(next)) return adopted(source);
            await store.adopt(createProject({ name: 'Untitled project' }));
            return adopted(source);
        },

        /** Write now, whatever the autosave ticker thinks. */
        flush() { return store.flush({ force: true }); },
        isSaving() { return store.isSaving(); },
        isDirty() { return store.isDirty(); },
        /** The last write failed — the stored body is behind the open one. */
        hasFailed() { return store.hasFailed(); },
        /** Resolves when no write is in flight — what Play waits on. */
        whenIdle() { return store.whenIdle(); },

        subscribe(fn, { begin = false, mark = false } = {}) {
            subscribers.add(fn);
            if (begin) beginSubscribers.add(fn);
            if (mark) markSubscribers.add(fn);
            return () => { subscribers.delete(fn); beginSubscribers.delete(fn); markSubscribers.delete(fn); };
        },
    };

    /** open(), but a backend that throws counts as "not there". */
    async function tryOpen(id) {
        try {
            return await store.open(id);
        } catch (e) {
            console.warn('[project-session] could not read project ' + id + ':', e);
            return null;
        }
    }

    /**
     * Shared tail of every "a different project is now open" path. Falls
     * back to a detached in-memory project if even `adopt` failed, so the
     * editors always have something to render.
     */
    function adopted(source) {
        open.clear();
        if (!store.get()) return createProject({ name: 'Untitled project' });
        const project = store.get();
        sectionId = project.sections[0].id;
        if (!isGuest()) {
            guestOf = null;
            profileStore.upsert(project);
            profileStore.setCurrent(project.id);
        }
        notify('project', { source, projectId: project.id });
        return project;
    }

    return api;
}
