// The kit editor — a drum kit's pads and knobs, in the Edit pane. Opened by
// the spanner on a drum strip (edit-panel.js shows it in the patch editor's
// place). Two write paths, as for the effects: `onLive` while a knob moves,
// straight to the engine; `onCommit` when it is let go, into the project.
//
// The pads sit in the order of the white keys they answer to. Pressing one
// strikes its drum and shows its seven knobs.
//
// In a shared session somebody else may be working on another drum of this
// same kit, so their edit shows up here; a knob being dragged is left alone.

import { PercDrum, DEFAULT_KIT, DRUM_NAMES, PERC_MAX } from '../synth/perc-params.js';
import { sliderRow } from './fx-panel.js';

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
 * @param title     what to call it, e.g. "3 Drums"
 * @param read      () → the kit as the project has it, or null once the strip
 *                  holds something else
 * @param onLive    (kit) → engine, while a knob is dragged
 * @param onCommit  (drum, knob, value) → project, when it is let go
 * @param onStrike  (drum) → sound it
 * @param onClose   the × was pressed
 * @returns {{ element, refresh: () => boolean }} `refresh` re-reads the kit;
 *          false once there is none
 */
export function createKitEditor({ title, read, onLive, onCommit, onStrike, onClose }) {
    const element = document.createElement('div');
    element.className = 'kit-editor';

    let drum = Object.keys(PercDrum)[0];
    let turning = false;
    let shown = {};         // the knobs on screen

    const head = document.createElement('div');
    head.className = 'kit-head';
    const titleEl = document.createElement('span');
    titleEl.className = 'kit-title';
    head.appendChild(titleEl);
    const closeBtn = document.createElement('button');
    closeBtn.className = 'fx-pop-close';
    closeBtn.textContent = '×';
    closeBtn.title = 'Back to the patch editor';
    closeBtn.addEventListener('click', onClose);
    head.appendChild(closeBtn);
    element.appendChild(head);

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
    element.appendChild(pads);

    const knobs = document.createElement('div');
    knobs.className = 'kit-knobs';
    element.appendChild(knobs);

    function draw() {
        for (const [d, pad] of Object.entries(padOf)) {
            pad.classList.toggle('on', d === drum);
            pad.setAttribute('aria-pressed', String(d === drum));
        }
        titleEl.textContent = title + ' · ' + DRUM_NAMES[drum].name;
        knobs.innerHTML = '';
        const at = drum;
        shown = { ...(read() || DEFAULT_KIT)[at] };
        for (const [knob, label, hint] of KIT_KNOBS) {
            const row = sliderRow(
                knob, label, { min: 0, max: PERC_MAX, step: 1, def: DEFAULT_KIT[at][knob] },
                () => { const k = read(); return (k || DEFAULT_KIT)[at][knob]; },
                (v) => {
                    turning = true;
                    const kit = read();
                    if (kit && onLive) onLive({ ...kit, [at]: { ...kit[at], [knob]: v } });
                },
                (v) => {
                    turning = false;
                    shown[knob] = v;
                    onCommit(at, knob, v);
                },
            );
            row.title = hint + '. Double-click the name for the default';
            knobs.appendChild(row);
        }
    }
    draw();

    function refresh() {
        const kit = read();
        if (!kit) return false;
        // Only what changed: redrawing takes the keyboard's focus off a knob.
        if (!turning && KIT_KNOBS.some(([k]) => kit[drum][k] !== shown[k])) draw();
        return true;
    }
    return { element, refresh };
}
