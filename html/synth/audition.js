// Audition — a closed project heard beside the open one (Projects as
// modules, P2).
//
// **Same engine, spare channels.** The open project owns channels 0–7 and
// the preview owns 15; an auditioned project's voiced tracks go to
// **channels 8–14**, in slot order, so at most seven of them sound (a
// project may have eight — the rest are reported, not heard). Those
// channels bypass the effects rack, so an audition is heard **dry**, and it
// shares the engine's 32-note polyphony with the open project.
//
// **Same clock.** The audition is the transport's *guest*
// (`transport.setGuest`): it is ticked with the open project's own ticks,
// at the open project's tempo, and stops when the transport stops. Its own
// Player walks the auditioned project's **first section** — the first part
// of its piece, or its first section when the piece is empty (user,
// 2026-11-20: "first one") — looping it as a Section loops. It comes in on
// the next bar line of the open project, so the two line up; with nothing
// of the host's to play it starts at once.
//
// **Read-only.** It plays a body it was handed (the shelf reads a copy via
// `session.read`) and writes nothing back.
//
// **Alone or together.** `setSolo(true)` mutes the host's note-ons on the
// transport (not the Mixer: a Mixer mute is project data); the audition
// keeps the clock either way. If the audition started the clock, stopping
// the audition stops the clock too; if the user was already playing, it
// keeps playing.
//
// Pure of DOM and of audio-manager: the engine and transport are injected,
// so this runs under node:test against the real Player and sequencer.

import { createPlayer } from './player.js';
import { createSectionSequence, audibleTrackIds } from './section-sequencer.js';
import { createNoteOutput } from './note-output.js';
import { pieceLayout } from '../components/project-model.js';

export const AUDITION_FIRST_CHANNEL = 8;
export const AUDITION_CHANNELS = 7;           // 8..14; 15 is the preview
const COLS_PER_BAR = 16;

/**
 * The section an audition plays: the piece's first part that has something
 * in it, else the first section with clips, else the first section. An
 * empty section first in the piece would otherwise make "play" mean
 * "refuse".
 */
export function firstSection(body) {
    if (!body || !Array.isArray(body.sections) || body.sections.length === 0) return null;
    const filled = (sec) => sec && Array.isArray(sec.clips) && sec.clips.some(c => !c.rest);
    const part = pieceLayout(body).parts.find(pt => filled(pt.section));
    if (part) return part.section;
    return body.sections.find(filled) || body.sections[0];
}

/**
 * Which of the body's tracks get a channel: the voiced ones, in slot order,
 * the first seven. `{ channels: Map slot → channel, dropped: tracks }`.
 */
export function assignChannels(body) {
    const voiced = (body && Array.isArray(body.tracks) ? body.tracks : [])
        .filter(t => t && t.voiceData)
        .slice()
        .sort((a, b) => a.slot - b.slot);
    const channels = new Map();
    voiced.slice(0, AUDITION_CHANNELS).forEach((t, i) => channels.set(t.slot, AUDITION_FIRST_CHANNEL + i));
    return { channels, dropped: voiced.slice(AUDITION_CHANNELS) };
}

/**
 * @param {object} opts
 * @param {object} opts.transport   setGuest / clearGuest / setHostMuted / play / stop / isRunning
 * @param {object} opts.engine      loadPatch(channel, voiceData), setVolume(channel, vol),
 *                                  noteOn(channel, midi, vel) → stop function | null
 * @param {function} [opts.log]
 */
export function createAudition({ transport, engine, log = () => {} }) {
    const subscribers = new Set();
    let current = null;     // { id, name, ... } while auditioning

    function notify() {
        const s = api.state();
        for (const fn of [...subscribers]) {
            try { fn(s); } catch (e) { console.warn('[audition] subscriber failed:', e); }
        }
    }

    function end(stopClock) {
        const c = current;
        if (!c) return;
        current = null;
        c.output.allOff();
        transport.clearGuest(c.guest);
        transport.setHostMuted(false);
        if (stopClock && c.startedClock && transport.isRunning()) transport.stop();
        notify();
    }

    const api = {
        /**
         * Audition `body` (a project body — a copy; nothing is written back).
         * Replaces any audition already running. Starts the transport when it
         * is not running. Returns false when there is nothing to play.
         */
        start(body) {
            if (current) end(false);
            const section = firstSection(body);
            const { channels, dropped } = assignChannels(body);
            if (!section || channels.size === 0) {
                log(`[audition] ${body && body.name ? body.name : 'that project'} has nothing to play`);
                return false;
            }
            const sequence = createSectionSequence(body, section);
            if (!sequence.range) {
                log(`[audition] ${body.name}: its first section is empty`);
                return false;
            }

            // Voices and levels onto the spare channels. A muted (or
            // un-soloed) track still gets its voice, so un-muting it in a
            // later phase needs no reload; the sequence leaves it out.
            const audible = audibleTrackIds(body.tracks);
            for (const t of body.tracks) {
                const ch = channels.get(t.slot);
                if (ch == null) continue;
                engine.loadPatch(ch, t.voiceData);
                engine.setVolume(ch, audible.has(t.id) ? (Number.isFinite(t.volume) ? t.volume : 100) : 0);
            }

            const output = createNoteOutput((midi, durMs, voiceData, slot, o) => {
                const ch = channels.get(slot);
                if (ch == null) return null;
                return engine.noteOn(ch, midi, o && o.velocity != null ? o.velocity : 100);
            });
            const player = createPlayer(sequence);
            const c = {
                id: body.id || null,
                name: body.name || 'Untitled project',
                sectionName: section.name || '',
                channels,
                dropped: dropped.length,
                output,
                player,
                started: false,
                startedClock: false,
                solo: false,
                guest: null,
            };

            c.guest = {
                tick({ stale, hostCol, msPerCol }) {
                    if (current !== c) return;
                    if (!c.started) {
                        // In on the open project's bar line; at once when the
                        // host has no playhead of its own.
                        if (hostCol >= 0 && hostCol % COLS_PER_BAR !== 0) return;
                        c.started = true;
                        player.start(sequence.range.startCol);
                    }
                    const step = player.tick();
                    // The guest is heard on the tick: humanize offsets are
                    // not scheduled. A note the Player releases early (due
                    // before the next tick) sounds now — at most a tick
                    // early — rather than not at all; an audition can afford
                    // the approximation.
                    for (const ev of [...step.events, ...(step.early || [])]) {
                        if (ev.type === 'off') { output.noteOff(ev.slot, ev.midi); continue; }
                        if (stale) continue;
                        output.noteOn(ev, ev.dur * msPerCol, null);
                    }
                },
                stopped() {
                    // The clock stopped (Stop, emergency stop, a mode switch,
                    // or another guest took over): the audition is over.
                    if (current === c) end(false);
                },
            };

            current = c;
            transport.setGuest(c.guest);
            if (!transport.isRunning()) {
                c.startedClock = true;
                if (!transport.play()) {
                    log(`[audition] could not start the clock for ${c.name}`);
                    end(false);
                    return false;
                }
            }
            if (c.dropped) {
                log(`[audition] ${c.name}: ${c.dropped} track(s) past the seventh are not heard`);
            }
            log(`[audition] ${c.name} — ${c.sectionName || 'first section'}, with the open project`);
            notify();
            return true;
        },

        /** Stop auditioning. Stops the clock only if the audition started it. */
        stop() { end(true); },

        /** Hear the audition alone (the open project's notes muted) or together. */
        setSolo(on) {
            if (!current) return false;
            current.solo = !!on;
            transport.setHostMuted(current.solo);
            notify();
            return current.solo;
        },

        /** `null`, or what is being auditioned. */
        state() {
            if (!current) return null;
            return {
                id: current.id,
                name: current.name,
                sectionName: current.sectionName,
                solo: current.solo,
                started: current.started,
                dropped: current.dropped,
                channels: [...current.channels.entries()].map(([slot, channel]) => ({ slot, channel })),
            };
        },

        isAuditioning(id) { return !!current && (id == null || current.id === id); },

        subscribe(fn) {
            subscribers.add(fn);
            return () => subscribers.delete(fn);
        },
    };
    return api;
}
