// Notes off the grid: where a note's hits fall, moving a note by ticks, and
// the controls for both, the same in the Pattern editor and the Tracker.
//
// A row has six ticks. `note.tick` (1–5) is how far into its first row a note
// starts; its end stays where `start` + `dur` puts it. `note.hits` (2–8) is
// how often it is struck, evenly from there to its end. `note.velEnd` is the
// velocity of the last hit; those between go there evenly from `note.vel`.
// All are absent at their defaults (see normalizeNote in project-model.js).

import { TICKS_PER_ROW, MAX_HITS, DEFAULT_VELOCITY } from './project-model.js';

/** A note's hits as `{from, to}`, in rows from `note.start`. */
export function hitSpans(note) {
    const first = (note.tick || 0) / TICKS_PER_ROW;
    const hits = note.hits || 1;
    const at = (i) => first + (note.dur - first) * i / hits;
    return Array.from({ length: hits }, (_, i) => ({ from: at(i), to: at(i + 1) }));
}

/** The velocity of a note's hit `i`, from 0; undefined where the note has none of its own. */
export function hitVelocity(note, i) {
    if (note.velEnd == null || !(note.hits > 1)) return note.vel;
    const first = note.vel ?? DEFAULT_VELOCITY;
    return Math.round(first + (note.velEnd - first) * i / (note.hits - 1));
}

/** How the Tracker writes it beside the note: '↓3×4' is 3 ticks late, 4 hits. */
export function timingMark(note) {
    return (note.tick ? '↓' + note.tick : '') + (note.hits > 1 ? '×' + note.hits : '');
}

/**
 * Move `notes` by `by` ticks, all or none. Past the last tick of a row a note
 * goes on to the next row and keeps its length in rows.
 *
 * @param {object[]} all       every note of the pattern
 * @param {number} cols        the pattern's length
 * @param {boolean} [inRow]    refuse to leave the row
 * @returns {boolean} whether they moved
 */
export function nudgeNotes(notes, by, { all, cols, inRow = false }) {
    const to = notes.map((n) => {
        const pos = n.start * TICKS_PER_ROW + (n.tick || 0) + by;
        const start = Math.floor(pos / TICKS_PER_ROW);
        return { start, tick: pos - start * TICKS_PER_ROW };
    });
    const moving = new Set(notes);
    const blocked = (n, { start }) => start !== n.start && (inRow || start < 0 || start + n.dur > cols
        || all.some(o => !moving.has(o) && o.start === start && o.midi === n.midi));
    if (!notes.length || notes.some((n, i) => blocked(n, to[i]))) return false;
    notes.forEach((n, i) => {
        n.start = to[i].start;
        if (to[i].tick) n.tick = to[i].tick; else delete n.tick;
    });
    return true;
}

/** Strike `notes` `hits` times each; 1 is an ordinary note. */
export function setHits(notes, hits) {
    const h = Math.max(1, Math.min(MAX_HITS, Math.round(hits)));
    let changed = false;
    for (const n of notes) {
        if ((n.hits || 1) === h) continue;
        if (h > 1) n.hits = h; else delete n.hits;
        changed = true;
    }
    return changed;
}

/** Let the hits of the ratchets among `notes` end at velocity `vel`; null makes them all alike again. */
export function setEndVelocity(notes, vel) {
    let changed = false;
    for (const n of notes) {
        if (!(n.hits > 1) || (n.velEnd ?? null) === vel) continue;
        if (vel == null) delete n.velEnd; else n.velEnd = vel;
        changed = true;
    }
    return changed;
}

/**
 * [Hits ▾] [End vel] [◂ 0 ▸], acting on whatever notes the editor hands `sync()`.
 *
 * @param {object} opts
 * @param {string} opts.cls             the editor's button class
 * @param {[string, string]} opts.arrows  earlier and later, as time runs there
 * @param {{hits: string, nudge: string}} opts.keys  for the tooltips
 * @param {function} opts.onHits        (hits)
 * @param {function} opts.onEnd         (velocity | null)
 * @param {function} opts.onNudge       (ticks)
 */
export function timingControls({ cls, arrows, keys, onHits, onEnd, onNudge }) {
    const el = document.createElement('span');
    el.className = 'note-timing';

    const field = document.createElement('label');
    field.className = 'note-timing-field';
    field.textContent = 'Hits ';
    field.title = 'Ratchet: strike the selected notes this many times, evenly over their length (' + keys.hits + ')';
    const hits = document.createElement('select');
    hits.className = 'note-timing-hits';
    for (let i = 0; i <= MAX_HITS; i++) {
        const o = document.createElement('option');
        o.value = String(i);
        o.textContent = i ? String(i) : '–';
        o.hidden = i === 0;                 // shown for notes that differ
        hits.appendChild(o);
    }
    hits.addEventListener('change', () => onHits(Number(hits.value)));
    field.appendChild(hits);
    el.appendChild(field);

    const endField = document.createElement('label');
    endField.className = 'note-timing-field';
    endField.textContent = 'End vel ';
    endField.title = 'Velocity of the last hit, 1–127; the hits before it go there evenly, fading out or building up. Empty: all alike';
    const end = document.createElement('input');
    end.className = 'note-timing-end';
    end.type = 'number';
    end.min = '1';
    end.max = '127';
    // As it is typed: a click on another note would leave the field only
    // after that note is the selected one.
    end.addEventListener('input', () => {
        onEnd(end.value === '' ? null : Math.max(1, Math.min(127, Math.round(Number(end.value)))));
    });
    end.addEventListener('keydown', (e) => { if (e.key === 'Enter') end.blur(); });
    endField.appendChild(end);
    el.appendChild(endField);

    const nudge = (i, by, word) => {
        const b = document.createElement('button');
        b.className = cls + ' note-timing-' + word;
        b.textContent = arrows[i];
        b.title = 'Start the selected notes a tick ' + word + '; a row has ' + TICKS_PER_ROW + ' (' + keys.nudge + ')';
        b.addEventListener('click', () => onNudge(by));
        return b;
    };
    const earlier = nudge(0, -1, 'earlier');
    const later = nudge(1, 1, 'later');
    const tick = document.createElement('span');
    tick.className = 'note-timing-tick';
    for (const part of [earlier, tick, later]) el.appendChild(part);

    return {
        el,
        sync(notes) {
            const same = (f) => (notes.every(n => f(n) === f(notes[0])) ? f(notes[0]) : null);
            for (const b of [hits, earlier, later]) b.disabled = notes.length === 0;
            hits.value = String(notes.length ? same(n => n.hits || 1) ?? 0 : 1);
            const struck = notes.filter(n => n.hits > 1);
            end.disabled = struck.length === 0;
            const alike = (f) => struck.length > 0 && struck.every(n => f(n) === f(struck[0]));
            const to = alike(n => n.velEnd) ? String(struck[0].velEnd ?? '') : '';
            if (end.value !== to) end.value = to;
            // What the hits have without it, or that the notes differ.
            end.placeholder = !struck.length ? '' : alike(n => n.velEnd) && alike(n => n.vel)
                ? String(struck[0].vel ?? DEFAULT_VELOCITY) : '–';
            tick.textContent = notes.length ? same(n => n.tick || 0) ?? '–' : '0';
        },
    };
}
