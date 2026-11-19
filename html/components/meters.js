// Meters — the bar a level is drawn as, and the rule for when to draw it.
//
// The numbers arrive from audio-manager's `onMeters` frames (P1; the
// contract is written up in SESSION.md): per-channel peaks where 1 is full
// scale — a channel CAN read over 1, being louder than the master's
// headroom — counts of samples that reached full scale, and the same pair
// for the master. Everything about turning that into something readable
// lives here rather than in the Mixer, so the strips and the transport bar
// cannot drift apart.
//
// Three decisions worth knowing:
//
//   * **Decibels, not amplitude.** A linear bar spends most of its length
//     on the loudest 6 dB and leaves everything you actually mix in the
//     bottom tenth. This one runs -60 dBFS at the floor to 0 dBFS full.
//   * **Ballistics.** The bar takes a peak at once and falls back smoothly,
//     so a note reads as a hit rather than a flicker, and the hold marker
//     stays at the loudest point for a moment before following it down.
//     Both rates are per second, applied against the frame's own timestamp,
//     so a dropped frame costs accuracy rather than speed.
//   * **The clip light latches.** A clipped sample is over in a
//     microsecond and nobody is looking at that moment, so the light stays
//     on until it is clicked. The latch belongs to whoever owns the bar —
//     the Mixer rebuilds every strip on any edit, and a light that went out
//     when the volume changed would be a lie — so the bar only shows it.

import { onMeters } from '../synth/audio-manager.js';

/** The bottom of the scale. Quieter than this and the bar is empty. */
export const METER_FLOOR_DB = -60;

/** Bar lengths per second the level falls at once it stops being fed. */
const FALL_PER_SECOND = 1.7;
/** How long the hold marker stays at a peak before it starts to come down. */
const PEAK_HOLD_MS = 1100;
/** And how fast it comes down after that. */
const PEAK_FALL_PER_SECOND = 0.7;

/**
 * A peak (1 = full scale) as a fraction of the bar, on the dB scale above.
 * Over-full reads as full: the bar cannot say "louder than full", which is
 * what the clip light is for.
 */
export function meterFraction(peak) {
    if (!(peak > 0)) return 0;
    if (peak >= 1) return 1;
    const db = 20 * Math.log10(peak);
    if (db <= METER_FLOOR_DB) return 0;
    return 1 - db / METER_FLOOR_DB;
}

/**
 * One meter: a track with a level fill, a peak-hold marker, and a clip light
 * that clears when clicked.
 *
 * `horizontal` lays it out lying down, for the transport bar and for a
 * phone's Mixer rows; the CSS reads it off a class, so the same `--lvl` and
 * `--peak` drive either direction.
 *
 * Returns the wrapper element plus:
 *   push(peak, now) — one frame's worth for this channel
 *   setClipped(on)  — the light, whose state the caller owns
 *   reset()         — back to silence, for when the frames stop coming
 */
export function createMeterBar({ horizontal = false, label = 'Level', onClipClear } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'meter-wrap' + (horizontal ? ' meter-h' : '');

    const clip = document.createElement('button');
    clip.type = 'button';
    clip.className = 'meter-clip';
    clip.setAttribute('aria-label', label + ' clipped. Click to clear.');
    clip.title = 'Clipped — click to clear';
    // The strip under this is a click target of its own (it selects the
    // voice) and the fader next to it starts a drag on pointer-down, so the
    // light keeps its events to itself.
    const swallow = (e) => e.stopPropagation();
    clip.addEventListener('mousedown', swallow);
    clip.addEventListener('touchstart', swallow, { passive: true });
    clip.addEventListener('click', (e) => {
        e.stopPropagation();
        setClipped(false);
        if (onClipClear) onClipClear();
    });

    const track = document.createElement('div');
    track.className = 'meter';
    track.title = label;
    // A 7px light is a poor target for a finger, so the bar itself clears a
    // clip too — but only while one is latched, so an ordinary tap on a
    // strip's meter still reaches the strip and selects the voice.
    track.addEventListener('click', (e) => {
        if (!wrap.classList.contains('clipped')) return;
        e.stopPropagation();
        setClipped(false);
        if (onClipClear) onClipClear();
    });
    const fill = document.createElement('div');
    fill.className = 'meter-fill';
    const hold = document.createElement('div');
    hold.className = 'meter-peak';
    track.appendChild(fill);
    track.appendChild(hold);

    wrap.appendChild(clip);
    wrap.appendChild(track);

    let level = 0;
    let peakHold = 0;
    let peakAt = 0;
    // null, not 0: zero is a perfectly good timestamp, and treating it as
    // "no previous frame" freezes the fall for a bar fed from a clock that
    // starts at zero.
    let lastAt = null;

    function paint() {
        wrap.style.setProperty('--lvl', level.toFixed(3));
        wrap.style.setProperty('--peak', peakHold.toFixed(3));
        wrap.classList.toggle('lit', level > 0.001);
    }

    function push(peak, now) {
        const want = meterFraction(peak);
        const dt = lastAt == null ? 0 : Math.max(0, (now - lastAt) / 1000);
        lastAt = now;

        level = want >= level ? want : Math.max(want, level - FALL_PER_SECOND * dt);
        if (want >= peakHold) {
            peakHold = want;
            peakAt = now;
        } else if (now - peakAt > PEAK_HOLD_MS) {
            peakHold = Math.max(level, peakHold - PEAK_FALL_PER_SECOND * dt);
        }
        paint();
    }

    function setClipped(on) {
        wrap.classList.toggle('clipped', !!on);
    }

    function reset() {
        level = 0;
        peakHold = 0;
        peakAt = 0;
        lastAt = null;
        paint();
    }

    reset();

    return { element: wrap, push, setClipped, reset, isClipped: () => wrap.classList.contains('clipped') };
}

/**
 * Feed `onFrame` meter frames for as long as `element` is on screen, and
 * call `onIdle` whenever they stop — a panel that is folded away, hidden
 * behind another tab or scrolled out of sight costs nothing, because the
 * worklet stops reading and posting once the last subscriber goes (P1).
 *
 * Where there is no IntersectionObserver (the test harness) it simply
 * subscribes: the visibility saving is an optimisation, not a behaviour.
 *
 * Returns a function that stops watching.
 */
export function watchMeters(element, { onFrame, onIdle } = {}, opts = {}) {
    return watchWhileShown(element, { onFrame, onIdle }, { ...opts, subscribe: opts.subscribe || onMeters });
}

/**
 * The general form: `subscribe(cb)` is whatever feed the panel wants —
 * `onMeters`, `onScope` — and it is only subscribed while `element` is on
 * screen. watchMeters is this with the meters as the feed.
 */
export function watchWhileShown(element, { onFrame, onIdle } = {}, opts = {}) {
    const subscribe = opts.subscribe;
    if (typeof subscribe !== 'function') throw new Error('watchWhileShown needs a subscribe(cb) feed');
    const Observer = opts.IntersectionObserver
        || (typeof IntersectionObserver !== 'undefined' ? IntersectionObserver : null);

    let unsub = null;

    function start() {
        if (unsub) return;
        unsub = subscribe((frame) => { if (onFrame) onFrame(frame); });
    }

    function pause() {
        if (!unsub) return;
        unsub();
        unsub = null;
        if (onIdle) onIdle();
    }

    if (!Observer || !element) {
        start();
        return pause;
    }

    const io = new Observer((entries) => {
        if (entries.some((e) => e.isIntersecting)) start();
        else pause();
    });
    io.observe(element);

    return () => {
        io.disconnect();
        pause();
    };
}
