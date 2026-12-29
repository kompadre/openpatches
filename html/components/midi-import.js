// File › Import › MIDI…: what is in the file, and what becomes of it. Either a
// section of its own, each instrument on a track, or one instrument as a
// pattern in the library.
//
// Which track an instrument goes to is the one thing to choose: none leaves it
// out, and two on the same track are merged. What cannot go there is not on
// offer: drums need a kit, and the others a patch (song-plan.js `takes`). For
// a new track one can be looked for in Shared, by the instrument's name.

import { openModal, el } from './modal.js';
import { ImportError } from './project-io.js';
import { parseMidiFile } from './midi-parser.js';
import { onGrid, notesToPattern, MAX_MEASURES } from './notes-to-pattern.js';
import { addSong, takes } from './song-plan.js';
import { freeName } from './project-merge.js';
import { createPatchSearch, createPatchFinder, saysSound } from './patch-finder.js';
import { GM_INSTRUMENTS } from './gm-instruments.js';
import { isPhone } from './phone.js';
import { MIN_BPM, MAX_BPM, MAX_SLOTS, COLS_PER_MEASURE, hasSound } from './project-model.js';

const TYPING_MS = 250;

const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** A track's name that is only its number. */
const NUMBERED = /^(track|instrument|inst|midi|channel|chan|part|staff|untitled|[^\p{L}])*$/iu;

/**
 * What a part is called: by its own name, or, where that is none, by the
 * General MIDI instrument the file gives it. `sound` is that instrument too
 * where the name says nothing of the sound ("Left hand").
 */
function nameOf(part) {
    const gm = part.drums || part.program == null ? '' : GM_INSTRUMENTS[part.program];
    // One track with all the instruments in it is named after the song.
    const own = NUMBERED.test(part.name) || (part.shared && (gm || part.drums)) ? '' : part.name;
    const named = own || gm || (part.drums ? '' : part.name);
    return { named, sound: gm && !saysSound(named) ? gm : named };
}

/** The instruments of a parsed file, on the grid, with what a user is told of each. */
export function instruments(midi) {
    return midi.parts.map((part, i) => {
        const opts = { drums: part.drums, step: midi.step };
        const { list, beats, unknown } = onGrid(part.notes, opts);
        const bars = Math.ceil(list.reduce((a, n) => Math.max(a, n.to), 0) / COLS_PER_MEASURE);
        const about = [count(bars, 'bar'), count(list.length, 'note')];
        if (unknown) about.push(`${count(unknown, 'hit')} left out (no such drum here)`);
        const { named, sound } = nameOf(part);
        const name = named || (part.drums ? 'Drums' : `Instrument ${i + 1}`);
        return {
            named, name, sound: sound || name,
            drums: part.drums, channel: part.channel, list, beats, about: about.join(', '),
            asPattern: () => notesToPattern(part.notes, { ...opts, end: part.end }),
        };
    });
}

/**
 * A slot for every instrument, null where there is none left: the drums
 * together on one, the others on a free one each, in the file's order.
 *
 * @param {object[]} list         `instruments()`
 * @param {Array} tracks          by slot; undefined where one is free
 * @param {function} [channelOf]  (slot) → its MIDI channel. Then an instrument
 *   goes to the slot of its channel, if that can take it
 */
export function assignSlots(list, tracks, channelOf = null) {
    const slots = Array.from({ length: MAX_SLOTS }, (_, s) => s);
    const to = list.map((p) => {
        const slot = channelOf && p.list.length ? slots.find(s => channelOf(s) === p.channel && takes(tracks[s], p.drums)) : undefined;
        return slot === undefined ? null : slot;
    });
    const free = slots.filter(s => !tracks[s] && !to.includes(s));
    // One is kept for the drums when it gets tight.
    let drumsWait = list.some((p, i) => p.drums && p.list.length && to[i] == null);
    let kit = null;
    return list.map((p, i) => {
        if (to[i] != null || !p.list.length) return to[i];
        if (p.drums) {
            if (drumsWait && free.length) kit = free.shift();
            drumsWait = false;
            return kit;
        }
        return free.length > (drumsWait ? 1 : 0) ? free.shift() : null;
    });
}

/**
 * @param {File} file
 * @param {object} opts
 * @param {object} opts.session       project-session.js
 * @param {function} opts.showError
 * @param {function} opts.appendLog
 * @param {function} opts.channelOf   (slot) → its channel in the MIDI settings
 * @param {object} opts.api           share-api.js
 * @param {function} opts.playPatch    (patch, midi): hear one note
 * @param {function} opts.downloadPatch (patch, item): keep it in the project
 */
export async function importMidiFile(file, { session, showError, appendLog, channelOf, api, playPatch, downloadPatch }) {
    let midi;
    try {
        midi = parseMidiFile(await file.arrayBuffer());
    } catch (e) {
        showError(e instanceof ImportError ? e.message : 'Could not read that MIDI file: ' + e.message);
        return;
    }
    const list = instruments(midi);
    const title = file.name.replace(/\.[^.]+$/, '');
    const bpm = midi.bpm && Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(midi.bpm)));

    openModal(`Import "${file.name}"`, (body, close) => {
        body.classList.add('import-midi-dialog');
        const go = el('button', 'import-into-go');
        const tracks = [];
        for (const t of session.get().tracks) tracks[t.slot] = t;

        const choice = (type, name, text, checked) => {
            const row = el('label', 'import-into-item');
            const box = el('input');
            box.type = type;
            if (name) box.name = name;
            box.checked = checked;
            row.appendChild(box);
            row.appendChild(document.createTextNode(' ' + text));
            return { row, box };
        };

        // --- A section, or one pattern ---

        const kinds = el('div', 'import-midi-kinds');
        const asSection = choice('radio', 'import-midi-kind', 'A new section, with tracks', list.length > 1);
        const asPattern = choice('radio', 'import-midi-kind', 'One pattern', list.length === 1);
        for (const k of [asSection, asPattern]) {
            k.box.addEventListener('change', () => sync());
            kinds.appendChild(k.row);
        }
        body.appendChild(kinds);

        // --- The section: every instrument and its track ---

        const song = el('div', 'import-midi-song');
        const mapped = choice('checkbox', '', 'Tracks by the channels in the MIDI settings', false);
        const search = createPatchSearch(api);
        const lines = list.map((p) => {
            const line = el('div', 'import-midi-line');
            const slot = el('select', 'import-midi-slot');
            slot.setAttribute('aria-label', `Track for ${p.name}`);
            const name = el('input', 'import-midi-name');
            name.value = p.name;
            name.maxLength = 40;
            name.setAttribute('aria-label', `Name of ${p.name}`);
            slot.addEventListener('change', () => sync());
            line.appendChild(slot);
            line.appendChild(name);
            const find = el('button', 'import-midi-find', '🔍');
            find.type = 'button';
            find.title = 'Find a patch like it in Shared';
            find.setAttribute('aria-label', `Find a patch for ${p.name}`);
            const term = el('input', 'import-midi-term');
            term.type = 'search';
            term.value = p.sound;
            term.placeholder = 'Search Shared';
            term.title = 'What to look for in Shared';
            term.setAttribute('aria-label', `What to look for in Shared for ${p.name}`);
            const look = el('span', 'import-midi-look');
            look.hidden = p.drums;
            look.appendChild(term);
            look.appendChild(find);
            line.appendChild(look);
            line.appendChild(el('span', 'import-midi-what', (p.drums ? 'drums, ' : '') + p.about));
            const drop = el('button', 'import-midi-patch');
            drop.type = 'button';
            drop.title = 'Not this patch';
            line.appendChild(drop);
            song.appendChild(line);
            const l = { p, line, slot, name, term, find, drop, finder: null, picked: null };
            find.addEventListener('click', () => {
                const open = !l.finder;
                closeFinders();
                if (!open) return;
                if (!term.value.trim()) term.focus();
                lookFor(l);
            });
            let timer = null;
            let own = false;        // the user's words, no longer the name's
            term.addEventListener('input', () => {
                own = true;
                clearTimeout(timer);
                timer = setTimeout(() => { if (!term.disabled && line.isConnected) lookFor(l); }, TYPING_MS);
            });
            term.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter') return;
                clearTimeout(timer);
                lookFor(l);
                if (isPhone()) term.blur();         // its keyboard lies over what is found
            });
            name.addEventListener('input', () => { if (!own) term.value = name.value; });
            drop.addEventListener('click', () => { l.picked = null; sync(); find.focus(); });
            return l;
        });

        function closeFinders() {
            for (const l of lines) {
                if (l.finder) l.finder.remove();
                l.finder = null;
                l.find.setAttribute('aria-expanded', 'false');
            }
        }

        /** What is like the line's words, listed under it. */
        function lookFor(l) {
            if (!l.finder) {
                closeFinders();
                openFinder(l);
            }
            l.finder.find(l.term.value);
        }

        function openFinder(l) {
            const keys = l.p.list.map(n => n.midi).sort((a, b) => a - b);
            l.finder = createPatchFinder({
                api, search,
                play: (patch) => playPatch(patch, keys[keys.length >> 1]),      // where the part lies
                onPick(patch, item) {
                    l.picked = { patch, item };
                    closeFinders();
                    sync();
                    l.find.focus();
                },
            });
            l.line.after(l.finder);
            l.find.setAttribute('aria-expanded', 'true');
        }
        const slotOf = (l) => (l.slot.value === '' ? null : Number(l.slot.value));
        const setSlots = () => {
            const to = assignSlots(list, tracks, mapped.box.checked ? channelOf : null);
            lines.forEach((l, i) => { drawSlots(l, to[i]); });
        };
        /** The tracks on offer for a line, `chosen` picked. */
        function drawSlots(l, chosen) {
            l.slot.innerHTML = '';
            const offer = (value, text) => {
                const o = el('option', null, text);
                o.value = value;
                l.slot.appendChild(o);
                return o;
            };
            offer('', 'Leave out');
            for (let s = 0; s < MAX_SLOTS; s++) offer(String(s), `${s + 1} · ${tracks[s] ? tracks[s].name : 'new'}`);
            l.slot.value = chosen == null ? '' : String(chosen);
        }
        const full = el('p', 'import-into-note');
        mapped.box.addEventListener('change', () => { setSlots(); sync(); });
        song.appendChild(full);
        song.appendChild(mapped.row);
        body.appendChild(song);

        // --- The pattern: which instrument ---

        const one = el('div', 'import-midi-one');
        let chosen = list.find(p => p.list.length) || list[0];
        const patterns = new Map();
        const patternOf = (p) => { if (!patterns.has(p)) patterns.set(p, p.asPattern()); return patterns.get(p); };
        for (const p of list) {
            const c = choice('radio', 'import-midi-part', `${p.name}${p.drums && p.named ? ' (drums)' : ''} — ${p.about}`, p === chosen);
            c.box.addEventListener('change', () => { chosen = p; sync(); });
            one.appendChild(c.row);
        }
        const late = el('p', 'import-into-note');
        one.appendChild(late);
        body.appendChild(one);

        // --- Both ---

        const now = session.getBpm();
        const project = session.get().bpm;
        const own = bpm && bpm !== project ? choice('checkbox', '', `The section plays at the file's ${bpm} BPM (the project: ${project})`, true) : null;
        const set = bpm && bpm !== now ? choice('checkbox', '', `Set the tempo to the file's ${bpm} BPM (now ${now})`, false) : null;
        for (const t of [own, set]) {
            if (!t) continue;
            t.row.classList.add('import-midi-tempo');
            body.appendChild(t.row);
        }
        if (midi.metre && midi.metre.beats * COLS_PER_MEASURE / midi.metre.unit % COLS_PER_MEASURE) {
            body.appendChild(el('p', 'import-into-note',
                `The file is in ${midi.metre.beats}/${midi.metre.unit}. Bars here have four beats, so its bar lines fall elsewhere; the notes keep their time.`));
        }
        const what = el('p', 'import-into-note');
        body.appendChild(what);
        body.appendChild(go);

        /** What the lines put on each track: slot → its lines, in order. */
        function bySlot() {
            const out = new Map();
            for (const l of lines) {
                const s = slotOf(l);
                if (s != null && l.p.list.length) out.set(s, [...(out.get(s) || []), l]);
            }
            return out;
        }

        function sync() {
            const section = asSection.box.checked;
            song.hidden = !section;
            one.hidden = section;
            if (own) own.row.hidden = !section;
            if (set) set.row.hidden = section;
            if (!section) {
                const { late: n } = patternOf(chosen);
                late.textContent = n ? `${count(n, 'note')} after bar ${MAX_MEASURES} left out.` : '';
                late.hidden = !n;
                what.textContent = 'It becomes a new, unplaced pattern: find it in the pattern library, under the Section\'s grid.'
                    + (chosen.drums ? ' Drums are for a track with a drum kit.' : '');
                go.textContent = 'Import';
                go.disabled = chosen.list.length === 0;
                return;
            }
            const groups = bySlot();
            for (const l of lines) {
                const s = slotOf(l);
                // A new track is named by the first that goes there.
                const first = s != null && groups.get(s)?.[0] === l;
                l.name.disabled = !first || !!tracks[s];
                // And gets its patch, unless there is a sound already.
                l.find.disabled = l.term.disabled = !first || hasSound(tracks[s]);
                if (l.find.disabled && l.finder) closeFinders();
                l.drop.hidden = !l.picked || l.find.disabled;
                l.drop.textContent = l.picked ? `♪ ${l.picked.patch.name} ✕` : '';
                for (const o of l.slot.children) {
                    if (o.value === '') continue;
                    const there = groups.get(Number(o.value));
                    o.disabled = !l.p.list.length || !takes(tracks[Number(o.value)], l.p.drums)
                        || !!(there && there.some(x => x !== l && x.p.drums !== l.p.drums));
                }
            }
            const out = lines.filter(l => slotOf(l) == null && l.p.list.length).length;
            full.textContent = out && !tracksLeft(groups) ? `No track is free for ${out === 1 ? 'one instrument' : out + ' instruments'}. Two on the same track are merged.`
                : lines.length > 1 ? 'Two on the same track are merged.' : '';
            what.textContent = 'New tracks start with a plain patch, or the one you find with 🔍; drums with the default kit. Bars that come again are the same pattern.';
            go.textContent = groups.size ? `Import ${count(groups.size, 'track')}` : 'Nothing chosen';
            go.disabled = groups.size === 0;
        }
        const tracksLeft = (groups) => Array.from({ length: MAX_SLOTS }, (_, s) => s).some(s => !tracks[s] && !groups.has(s));

        go.addEventListener('click', () => {
            if (asSection.box.checked) importSection(); else importPattern();
            close();
        });

        function importSection() {
            const groups = bySlot();
            const picks = [...groups.values()].map(([l]) => l).filter(l => l.picked && !l.find.disabled);
            for (const { picked } of picks) downloadPatch(picked.patch, picked.item);
            const song = {
                name: title, bpm: own && own.box.checked ? bpm : null,
                tracks: [...groups].sort(([a], [b]) => a - b).map(([slot, group]) => ({
                    slot, name: group[0].name.value.trim() || group[0].p.name, drums: group[0].p.drums,
                    parts: group.map(l => ({ list: l.p.list, beats: l.p.beats })),
                    ...(picks.includes(group[0]) ? { sound: { voiceData: group[0].picked.patch.voice_data, patchId: group[0].picked.patch.id } } : {}),
                })),
            };
            let made;
            session.update((p) => { made = addSong(p, song); }, 'import-midi');
            session.setSection(made.section.id, 'import-midi');
            appendLog(`Imported ${file.name}: ${count(song.tracks.length, 'track')} and ${count(made.patterns, 'pattern')} in the section ${made.section.name}`);
        }

        function importPattern() {
            const name = freeName(chosen.named || title, new Set(session.listPatterns().map(p => p.name)));
            if (set && set.box.checked) {
                // Where the tempo now playing comes from: the section's own, or the project's.
                session.update((p, section) => { (section && section.bpm != null ? section : p).bpm = bpm; }, 'import-midi');
            }
            session.createPattern({ ...patternOf(chosen).pattern, name }, 'import-midi');
            appendLog(`Imported pattern ${name} from ${file.name} (${chosen.about})`);
        }

        setSlots();
        sync();
    });
}
