// Note output — the one interface the transport sounds through (Player
// phase 2). The Player speaks note-on and note-off; this turns them into
// the existing playNote chain, held open (`sustained`) and stopped
// explicitly, and keeps the stop functions so an off — or all-off — can
// always find its note.
//
// playNote may resolve its stop function later (the synth can still be
// starting); an off that arrives first marks the entry, and the stop runs
// the moment it lands — the same dance the toolbar does for a held key.
//
// **Between the rows.** An event may be given a time ahead (`at`, on the
// performance.now() clock). It is passed on at once, and whoever makes the
// sound keeps the time: a timer here would be late by whatever the page is
// busy with, and a ratchet would stumble. A stop function takes the same
// `at`; without one it means now, and also calls off what was still to come.

/**
 * @param {function} playNote  (midi, durMs, voiceData, slot, noteOpts) →
 *   stop function, or a promise of one, or nothing. `noteOpts.at`: not now, then
 */
export function createNoteOutput(playNote) {
    const sounding = new Map();   // 'slot:midi' → { stop?, off?, offAt? }

    return {
        /**
         * Sound an event. `durMs` is the nominal length — the chain uses it
         * as the safety net; the real end is the note-off. A second on for
         * the same slot and pitch supersedes the first (the MIDI layer and
         * the synth both retrigger), its entry simply replaced.
         */
        noteOn(ev, durMs, voiceData, at) {
            const key = ev.slot + ':' + ev.midi;
            const entry = {};
            sounding.set(key, entry);
            const opts = { sustained: true };
            if (ev.vel != null) opts.velocity = ev.vel;
            if (at != null) opts.at = at;
            const r = playNote(ev.midi, durMs, voiceData, ev.slot, opts);
            if (r && typeof r.then === 'function') {
                r.then((stop) => {
                    if (typeof stop !== 'function') return;
                    entry.stop = stop;
                    if (entry.off) stop();
                    else if (entry.offAt != null) stop(entry.offAt);
                }).catch(() => {});
            } else if (typeof r === 'function') {
                entry.stop = r;
            }
        },

        noteOff(slot, midi, at) {
            const key = slot + ':' + midi;
            const entry = sounding.get(key);
            if (!entry) return;
            if (at != null) {
                // It stays listed: until then allOff must still find it.
                entry.offAt = at;
                if (entry.stop) entry.stop(at);
                return;
            }
            sounding.delete(key);
            if (entry.stop) entry.stop();
            else entry.off = true;     // the stop lands later and runs itself
        },

        /** Everything this output has sounding, off — the Section transition, and Stop. */
        allOff() {
            for (const key of [...sounding.keys()]) {
                const [slot, midi] = key.split(':').map(Number);
                this.noteOff(slot, midi);
            }
        },
    };
}
