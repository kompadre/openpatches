// The Scope — one oscilloscope per Mixer voice, in a pane item of its own.
//
// What it is for: seeing the *shape* of each voice's output. FM timbres are
// hard to tell apart by ear when stacked, and the Mixer's meters only say
// how loud; this says what the wave looks like, after the track's own
// effects (the engine's per-channel capture is post-rack — SESSION.md, P1).
//
// Three things decided here, each with a reason:
//
//   * **Triggered, not free-running.** A free-running trace of a periodic
//     wave is a smear that scrolls at the beat frequency between the note
//     and the frame rate. Each frame is drawn from the first rising zero
//     crossing in its first half, so a held note stands still and a chord
//     wobbles honestly.
//   * **Auto-gain per card.** A DX7 voice at a normal velocity peaks around
//     a fifth of full scale, which as a fixed-gain trace is a ripple along
//     the centre line. The trace is scaled to the card's recent peak (slow
//     to let go, so it does not pump), with a floor under which silence
//     stays flat instead of becoming amplified noise. Level is the meters'
//     job; shape is this one's.
//   * **Only while on screen.** The Scope item is folded by default and the
//     worklet does eight extra capture reads per render while the pane is
//     open, so the subscription follows visibility exactly as the meters'
//     does (meters.js › watchWhileShown).

import { onScope } from '../synth/audio-manager.js';
import { watchWhileShown } from './meters.js';

/** Below this peak the card is treated as silent: a flat line, no gain. */
const GAIN_FLOOR = 0.02;
/** Per frame, how much of the way the display gain lets go toward the current peak. */
const GAIN_RELEASE = 0.08;
/** The trace fills this much of the card's height at the display peak. */
const TRACE_FILL = 0.84;

/**
 * Where to start drawing: the first rising zero crossing of `samples`
 * (channel `offset`, `length` long) within the first `length - span`
 * samples, so a full `span` is always available after it. No crossing —
 * silence, or DC — draws from the start.
 */
export function triggerIndex(samples, offset, length, span) {
    const last = offset + Math.max(0, length - span);
    for (let i = offset + 1; i < last; i++) {
        if (samples[i - 1] < 0 && samples[i] >= 0) return i;
    }
    return offset;
}

/** The largest magnitude in a channel's window. */
export function windowPeak(samples, offset, length) {
    let peak = 0;
    for (let i = offset; i < offset + length; i++) {
        const v = samples[i] < 0 ? -samples[i] : samples[i];
        if (v > peak) peak = v;
    }
    return peak;
}

/**
 * Build the Scope. `setEntries(entries)` takes the voice bank's slots (the
 * same array its onSnapshot hands out) and keeps one card per filled slot.
 *
 * `subscribeScope` is a seam for the tests, as the meters' is; production
 * leaves it out and the component subscribes to the engine itself.
 */
export function createScope({ subscribeScope } = {}) {
    const root = document.createElement('div');
    root.className = 'scope';

    const cards = document.createElement('div');
    cards.className = 'scope-cards';
    root.appendChild(cards);

    const empty = document.createElement('div');
    empty.className = 'scope-empty';
    empty.textContent = 'Put a voice in the Mixer and its waveform shows here.';
    root.appendChild(empty);

    // slot → { el, canvas, ctx, color, gain, width, height }
    let byslot = new Map();
    let signature = '';
    let lastFrame = null;

    function cardFor(slot, entry) {
        const el = document.createElement('div');
        el.className = 'scope-card';
        el.dataset.slot = String(slot);
        el.style.setProperty('--scope-color', entry.color || '#8ad8ff');

        const head = document.createElement('div');
        head.className = 'scope-card-head';
        const num = document.createElement('span');
        num.className = 'scope-card-num';
        num.textContent = String(slot + 1);
        num.style.background = entry.color || '';
        const name = document.createElement('span');
        name.className = 'scope-card-name';
        name.textContent = entry.name || '';
        name.title = entry.name || '';
        head.appendChild(num);
        head.appendChild(name);

        const canvas = document.createElement('canvas');
        canvas.className = 'scope-canvas';
        canvas.setAttribute('aria-label', `Waveform of ${entry.name || 'voice ' + (slot + 1)}`);
        el.appendChild(head);
        el.appendChild(canvas);

        return { el, canvas, ctx: null, color: entry.color || '#8ad8ff', gain: 0, width: 0, height: 0 };
    }

    /**
     * One card per filled slot. Rebuilt only when the set changes — a frame
     * every 33 ms must not fight a re-render, and the cards' canvases hold
     * the last trace between frames.
     */
    function setEntries(entries) {
        const next = (entries || []).map((e, i) => (e ? `${i}:${e.id || ''}:${e.name || ''}:${e.color || ''}` : '')).join('|');
        if (next === signature) return;
        signature = next;

        const fresh = new Map();
        cards.innerHTML = '';
        (entries || []).forEach((entry, slot) => {
            if (!entry) return;
            const card = cardFor(slot, entry);
            cards.appendChild(card.el);
            fresh.set(slot, card);
        });
        byslot = fresh;
        empty.style.display = byslot.size ? 'none' : '';
        if (lastFrame) draw(lastFrame);
        else for (const card of byslot.values()) drawIdle(card);
    }

    /** Size the bitmap to the element, for the screen's pixel density. */
    function fit(card) {
        const dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio > 0) ? devicePixelRatio : 1;
        const w = Math.max(1, Math.round((card.canvas.clientWidth || 160) * dpr));
        const h = Math.max(1, Math.round((card.canvas.clientHeight || 56) * dpr));
        if (w !== card.width || h !== card.height) {
            card.canvas.width = w;
            card.canvas.height = h;
            card.width = w;
            card.height = h;
            card.ctx = card.canvas.getContext('2d');
        }
        if (!card.ctx) card.ctx = card.canvas.getContext('2d');
        return card.ctx;
    }

    function drawIdle(card) {
        const ctx = fit(card);
        if (!ctx) return;
        const { width: w, height: h } = card;
        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();
    }

    function drawCard(card, frame, slot) {
        const ctx = fit(card);
        if (!ctx) return;
        const { width: w, height: h } = card;
        const { samples, length } = frame;
        const offset = slot * length;
        if (offset + length > samples.length) { drawIdle(card); return; }

        const span = Math.floor(length / 2);
        const start = triggerIndex(samples, offset, length, span);
        const peak = windowPeak(samples, offset, length);

        // Display gain: snap up to a louder peak, let go slowly toward a
        // quieter one; under the floor the trace sits flat.
        if (peak >= card.gain) card.gain = peak;
        else card.gain += (peak - card.gain) * GAIN_RELEASE;
        if (card.gain < GAIN_FLOOR) {
            // Silent: the centre line alone. A coloured flat line would say
            // "a signal, at zero", which is not what silence is.
            card.el.classList.remove('live');
            drawIdle(card);
            return;
        }
        const gain = (h / 2) * TRACE_FILL / card.gain;

        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();

        ctx.strokeStyle = card.color;
        ctx.lineWidth = Math.max(1, Math.round(h / 40));
        ctx.lineJoin = 'round';
        ctx.beginPath();
        const mid = h / 2;
        for (let i = 0; i < span; i++) {
            const x = (i / (span - 1)) * w;
            const y = mid - samples[start + i] * gain;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
        card.el.classList.add('live');
    }

    function draw(frame) {
        for (const [slot, card] of byslot) drawCard(card, frame, slot);
    }

    function onFrame(frame) {
        if (!frame || !frame.samples || !frame.length) return;
        lastFrame = frame;
        draw(frame);
    }

    function onIdle() {
        lastFrame = null;
        for (const card of byslot.values()) {
            card.gain = 0;
            card.el.classList.remove('live');
            drawIdle(card);
        }
    }

    const stop = watchWhileShown(root, { onFrame, onIdle }, { subscribe: subscribeScope || onScope });

    return {
        element: root,
        setEntries,
        /** The card for a slot, for tests and tooling. */
        cardFor: (slot) => (byslot.get(slot) ? byslot.get(slot).el : null),
        destroy: stop,
    };
}
