// The kit panel — a drum kit's pads and knobs, opened by the KIT button on a
// drum strip. One popover at a time, shared with the effects (fx-panel.js),
// and the same two write paths: `onLive` while a knob moves, straight to the
// engine; `onCommit` when it is let go, into the project.
//
// The pads sit in the order of the white keys they answer to. Pressing one
// strikes its drum and shows its seven knobs.
//
// In a shared session somebody else may be working on another drum of this
// same kit, so their edit re-reads the panel instead of closing it; a knob
// being dragged is left alone.

import { PercDrum, DEFAULT_KIT, DRUM_NAMES, PERC_MAX } from '../synth/perc-params.js';
import { makePopover, sliderRow } from './fx-panel.js';

/** The knobs in display order. test/kit-panel.test.js holds this to PercParam. */
export const KIT_KNOBS = [
    ['level', 'Level', 'How loud this drum is in the kit'],
    ['tune', 'Tune', 'Pitch of the tone'],
    ['drop', 'Drop', 'How far the pitch falls as the drum is struck'],
    ['toneDecay', 'Tone fade', 'How long the tone rings'],
    ['noiseDecay', 'Noise fade', 'How long the noise rings'],
    ['color', 'Colour', 'Dark noise to bright'],
    ['balance', 'Mix', 'Tone only at 0, noise only at 127'],
];

const KEY_LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/**
 * @param anchor    the strip's KIT button
 * @param slot      the channel
 * @param title     what to call it, e.g. "3 Drums"
 * @param read      () → the kit as the project has it, or null once the strip
 *                  holds something else
 * @param onLive    (kit) → engine, while a knob is dragged
 * @param onCommit  (drum, knob, value) → project, when it is let go
 * @param onStrike  (drum) → sound it
 */
export function openKitPopover({ anchor, slot, title, read, onLive, onCommit, onStrike, onClose }) {
    if (!read()) return null;
    const { pop, body, close, place } = makePopover(`Kit · ${title}`, anchor, onClose);
    pop.classList.add('fx-pop-kit');
    pop.dataset.slot = String(slot);

    let drum = Object.keys(PercDrum)[0];
    let turning = false;

    const pads = document.createElement('div');
    pads.className = 'kit-pads';
    const padOf = {};
    Object.keys(PercDrum).forEach((d, i) => {
        const pad = document.createElement('button');
        pad.className = 'kit-pad';
        pad.dataset.drum = d;
        pad.title = `${DRUM_NAMES[d].name} — any ${KEY_LETTERS[i]} key`;
        const name = document.createElement('span');
        name.className = 'kit-pad-name';
        name.textContent = DRUM_NAMES[d].row;
        const key = document.createElement('span');
        key.className = 'kit-pad-key';
        key.textContent = KEY_LETTERS[i];
        pad.appendChild(name);
        pad.appendChild(key);
        const press = () => {
            if (drum !== d) {
                drum = d;
                draw();
            }
            onStrike(d);
        };
        // On the way down, as a drum is hit. A click no pointer made is the
        // keyboard's.
        pad.addEventListener('pointerdown', press);
        pad.addEventListener('click', (e) => { if (!e.detail) press(); });
        padOf[d] = pad;
        pads.appendChild(pad);
    });
    body.appendChild(pads);

    const knobs = document.createElement('div');
    knobs.className = 'kit-knobs';
    body.appendChild(knobs);

    function draw() {
        for (const [d, pad] of Object.entries(padOf)) {
            pad.classList.toggle('on', d === drum);
            pad.setAttribute('aria-pressed', String(d === drum));
        }
        knobs.innerHTML = '';
        const head = document.createElement('div');
        head.className = 'kit-drum';
        head.textContent = DRUM_NAMES[drum].name;
        knobs.appendChild(head);
        const shown = drum;
        for (const [knob, label, hint] of KIT_KNOBS) {
            const row = sliderRow(
                knob, label, { min: 0, max: PERC_MAX, step: 1, def: DEFAULT_KIT[shown][knob] },
                () => { const k = read(); return (k || DEFAULT_KIT)[shown][knob]; },
                (v) => {
                    turning = true;
                    const kit = read();
                    if (kit && onLive) onLive({ ...kit, [shown]: { ...kit[shown], [knob]: v } });
                },
                (v) => {
                    turning = false;
                    onCommit(shown, knob, v);
                },
            );
            row.title = hint + '. Double-click the name for the default';
            knobs.appendChild(row);
        }
    }
    draw();
    place();

    // `current` in fx-panel is this very function.
    close.refresh = () => {
        if (!read()) return false;
        if (!turning) draw();
        return true;
    };
    return close;
}
