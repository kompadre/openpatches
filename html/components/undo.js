// Undo and redo for the open project.
//
// No editor knows about it. Undo watches the session as a collab session
// does: it keeps the project's atoms (collab-ops.js) as of the last
// announced change, and what differs after the next one is a step. Undoing
// applies the step backwards and announces it, so the editors, the engine
// and anyone sharing the project follow as with any other edit.
//
// - **What counts:** the music — patterns, tracks and their effects,
//   sections, the piece, tempo, names. Not the bench (patches, containers,
//   import jobs), and not how one listens (mute, solo, loop, a folded track).
// - **One step** is everything one action announced, however many calls it
//   took; repeats of the same change in quick succession (a slider) are one
//   step too, and so is a whole take.
// - **Similar steps in a row** (notes in one pattern, clips in one section)
//   are undone one by one while they are the latest thing done. The first
//   step of another sort packs them into one.
// - The Tracker announces what was typed only after a pause. It marks each
//   keystroke (`session.markEdit`), and the change is cut at the marks.
// - **Shared projects:** only one's own edits are steps. A part that
//   someone has changed since is left alone.
// - Steps live as long as the project stays open, in memory only.

import { readAtoms, readAtom, diffAtoms, groupOps, applyOps, checkInvariants, parseAtom, scopePrefix } from './collab-ops.js';

const MAX_STEPS = 200;
const SAME_CHANGE_MS = 1000;

const LISTENING = /^(track\/[^/]+\/(mute|solo|compact|divider)|section\/[^/]+\/loop)$/;

/** The atoms undo looks after; reading only these keeps the patches' bytes out of it. */
const musicOf = (body) => {
    const atoms = readAtoms({ ...body, patches: null, patchNames: null, jobs: null, canvas: null });
    atoms.delete('tags');
    return atoms;
};

const reverse = (ops) => ops.map(op => ({ atom: op.atom, before: op.after, after: op.before }));

/** What the step is about: steps with the same key are similar. Null: with no other. */
function keyOf(ops, label) {
    const parsed = ops.map(op => ({ op, a: parseAtom(op.atom) })).filter(x => x.a);
    if (!parsed.length || parsed.some(x => ['section', 'track', 'pattern'].includes(x.a.kind))) return null;
    const a = parsed[0].a;
    return label + '|' + (a.sectionId || a.id || '');
}

const titled = (s) => s.label + (s.count > 1 ? ` (${s.count} changes)` : '');

/** Consecutive changes as one, or null when someone else came in between. */
function join(steps) {
    const ops = new Map();
    for (const s of steps) {
        for (const op of s.ops) {
            const was = ops.get(op.atom);
            if (was && was.after !== op.before) return null;
            ops.set(op.atom, was ? { ...was, after: op.after } : op);
        }
    }
    return {
        ...steps[steps.length - 1],
        ops: [...ops.values()].filter(op => op.before !== op.after),
        count: steps.reduce((n, s) => n + s.count, 0),
    };
}

/** What a step changed, in the user's words: "notes in Bassline". */
export function describeOps(ops, body, before) {
    const parsed = ops.map(op => ({ op, a: parseAtom(op.atom) })).filter(x => x.a);
    const of = (...kinds) => parsed.filter(x => kinds.includes(x.a.kind));
    const text = (s) => { try { return s == null ? '' : JSON.parse(s); } catch { return ''; } };
    const nameOf = (path) => text(before && before.get(path + '/name')) || text(readAtom(body, path + '/name'));
    for (const [kind, word] of [['section', 'section'], ['track', 'track'], ['pattern', 'pattern']]) {
        const x = of(kind)[0];
        if (x) return `${word} ${nameOf(kind + '/' + x.a.id)} ${x.op.after == null ? 'removed' : 'added'}`;
    }
    const x = parsed[0];
    if (!x) return 'change';
    switch (x.a.kind) {
    case 'note': case 'patternField': {
        const patterns = new Set(of('note').map(n => n.a.id)).size;
        if (patterns > 1) return `notes in ${patterns} patterns`;
        return `${of('note').length ? 'notes in' : 'pattern'} ${nameOf('pattern/' + x.a.id)}`;
    }
    case 'trackFx': return `effects on ${nameOf('track/' + x.a.id)}`;
    case 'trackField': case 'trackDrum':
        return `${x.a.field === 'volume' ? 'volume of' : x.a.kind === 'trackDrum' || x.a.field === 'voiceData' ? 'sound of' : 'track'} ${nameOf('track/' + x.a.id)}`;
    case 'clip': case 'clipField': return `clips in ${nameOf('section/' + x.a.sectionId)}`;
    case 'sectionField': return `section ${nameOf('section/' + x.a.id)}`;
    case 'fx': return 'shared effects';
    case 'order': return 'section order';
    case 'top': return { bpm: 'tempo', name: 'project name', arrangement: 'piece' }[x.a.field] || 'project';
    default: return 'change';
    }
}

/** The one section the ops are in (and that still exists), or null. */
function onlySection(ops) {
    const ids = new Set();
    for (const { atom, after } of ops) {
        const a = parseAtom(atom);
        if (a.kind === 'section' && after == null) return null;
        if (atom.startsWith('section/')) ids.add(a.sectionId || a.id);
    }
    return ids.size === 1 ? [...ids][0] : null;
}

/**
 * @param session   the project session
 * @param settle    called before anything is undone: editors holding an
 *                  unannounced change (the Tracker, mid-typing) announce it
 * @param onChange  the steps changed (the menu's labels)
 */
export function createUndo({ session, settle = () => {}, onChange = () => {}, now = () => Date.now() }) {
    let body = null;         // the project the steps belong to
    let known = new Map();   // its atoms as of the last change seen
    let done = [];           // steps to undo, oldest first: {ops, source, at, label, key, count}
    let undone = [];         // steps to redo
    let pending = null;      // the source of changes not yet made a step
    let shared = false;      // someone else has edited since
    let marks = [];          // atoms after each marked action of an open edit
    let marked = null;       // patterns marked in this tick

    function reset() {
        body = session.get();
        known = body ? musicOf(body) : new Map();
        done = []; undone = []; pending = null; shared = false; marks = []; marked = null;
        onChange();
    }

    /** Everything as it is now, without what an unfinished edit is holding. */
    function look() {
        const atoms = musicOf(body);
        const held = session.openEdits().map(e => scopePrefix(e.scope)).filter(p => p != null);
        if (!held.length) return atoms;
        const isHeld = (atom) => held.some(p => atom.startsWith(p));
        for (const atom of [...atoms.keys()]) if (isHeld(atom)) atoms.delete(atom);
        for (const [atom, v] of known) if (isHeld(atom)) atoms.set(atom, v);
        return atoms;
    }

    /** What the patterns marked in this tick look like now. */
    function takeMark() {
        if (!marked) return;
        const ids = marked;
        marked = null;
        const patterns = {};
        for (const id of ids) if (body.patterns[id]) patterns[id] = body.patterns[id];
        marks.push({ prefixes: [...ids].map(id => 'pattern/' + id + '/'), atoms: musicOf({ patterns }) });
    }

    /** From `known` to `next`, cut at the marks: a list of ops lists. */
    function cut(next) {
        const parts = [];
        let from = known;
        for (const m of marks) {
            const to = new Map([...from].filter(([atom]) => !m.prefixes.some(p => atom.startsWith(p))));
            for (const [atom, v] of m.atoms) if (m.prefixes.some(p => atom.startsWith(p))) to.set(atom, v);
            const ops = diffAtoms(from, to);
            if (ops.length) { parts.push(ops); from = to; }
        }
        const rest = diffAtoms(from, next);
        // Doubled notes merged at the end belong to the last keystroke.
        const last = parts[parts.length - 1];
        const tidying = last && rest.every(op => marks.some(m => m.prefixes.some(p => op.atom.startsWith(p))));
        if (tidying) parts[parts.length - 1] = join([{ ops: last, count: 1 }, { ops: rest, count: 1 }]).ops;
        else parts.push(rest);
        return parts;
    }

    function push(step) {
        const last = done[done.length - 1];
        if (last && (last.key == null || last.key !== step.key)) {
            let i = done.length - 1;
            while (i > 0 && last.key != null && done[i - 1].key === last.key) i--;
            const packed = i < done.length - 1 ? join(done.slice(i)) : null;
            if (packed) done.splice(i, done.length - i, ...(packed.ops.length ? [packed] : []));
        }
        done.push(step);
        if (done.length > MAX_STEPS) done.shift();
    }

    function capture() {
        takeMark();
        if (pending == null || session.get() !== body || session.isRecordingEdit()) return;
        const source = pending;
        pending = null;
        const next = look();
        const parts = (source === 'record' ? [diffAtoms(known, next)] : cut(next)).filter(ops => ops.some(op => !LISTENING.test(op.atom)));
        const before = known;
        known = next;
        marks = [];
        if (!parts.length) return;
        const ops = parts[0];
        const at = now();
        const last = done[done.length - 1];
        const same = parts.length === 1 && last && !undone.length && last.source === source && at - last.at < SAME_CHANGE_MS
            && last.ops.length === ops.length && last.ops.every((op, i) => op.atom === ops[i].atom)
            && ops.every(op => op.before != null && op.after != null);
        if (same) {
            last.ops = last.ops.map((op, i) => ({ ...op, after: ops[i].after }));
            last.at = at;
        } else {
            for (const part of parts) {
                const label = describeOps(part, body, before);
                push({ ops: part, source, at, label, key: keyOf(part, label), count: 1 });
            }
        }
        undone = [];
        onChange();
    }

    const unsubscribe = session.subscribe((ev) => {
        if (ev.kind === 'saving' || ev.kind === 'begin' || ev.source === 'undo') return;
        if (session.get() !== body || ev.guest) { reset(); return; }
        if (ev.kind === 'mark') {
            // At the end of the tick, when the keystroke has done all it does.
            if (!marked) { marked = new Set(); queueMicrotask(takeMark); }
            marked.add(ev.scope.patternId);
            return;
        }
        if (ev.source === 'collab') {
            // Someone else's: not ours to undo.
            shared = true;
            if (pending == null) known = look();
            return;
        }
        if (ev.kind === 'patches') return;
        const first = pending == null;
        pending = ev.source || '';
        if (ev.kind === 'end') { capture(); return; }
        // At the end of this tick: an action may announce several changes.
        if (first) queueMicrotask(capture);
    }, { begin: true, mark: true });

    function step(backwards) {
        settle();
        capture();       // may start a new redo list: pick the lists after it
        const [from, to] = backwards ? [done, undone] : [undone, done];
        if (session.get() !== body || session.isRecordingEdit() || !from.length) return null;
        const s = from.pop();
        const groups = groupOps(backwards ? reverse(s.ops) : s.ops);
        // Someone may have changed the same thing since: leave theirs.
        let applied = groups.filter(g => g.every(op => readAtom(body, op.atom) === op.before)).flat();
        if (applied.length) {
            const wrong = checkInvariants(body).length;
            let moved = applyOps(body, applied);
            if (shared && checkInvariants(body).length > wrong) {
                // It no longer fits what others have built since: back.
                moved = applyOps(body, reverse(applied));
                applied = [];
            }
            announce(moved);
        }
        known = look();
        if (applied.length) to.push({ ...s, ops: backwards ? reverse(applied) : applied, at: 0 });
        onChange();
        return {
            label: titled(s), applied: applied.length > 0, complete: applied.length === s.ops.length,
            section: onlySection(applied),
        };
    }

    function announce(moved) {
        if (moved.structure) session.update(() => {}, 'undo', 'project');
        else for (const id of moved.patterns) session.notifyPattern(id, 'undo');
    }

    const name = (steps) => {
        const s = steps[steps.length - 1];
        return s ? titled(s) : null;
    };

    reset();
    return {
        undo: () => step(true),
        redo: () => step(false),
        /** What Undo / Redo would act on, or null. */
        next: () => name(done),
        nextRedo: () => name(undone),
        destroy: unsubscribe,
    };
}
