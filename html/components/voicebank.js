// VoiceBank — the Mixer. One vertical channel strip per slot: fader (drag
// vertically, 0-127), Mute, Solo, preview and remove. Each entry has a
// color that maps to pianoroll note colors. On an upright phone the strips are rows
// and the fader lies down (CSS only); the fill is a `--vol` fraction and
// the drag reads its axis off the fader's shape, so both work unchanged.
//
// The bank is a fixed array of MAX_SLOTS positions: the slot index IS the
// synth channel (AGENTS.md), so entries never shift. Removing one leaves a
// hole; colors are a pure function of the index and never move. The one
// write path is assignToSlot — no drag-in, no reordering.
//
// A voice may sit in several slots. It used to be "one voice, one slot":
// assigning a banked voice elsewhere *moved* it, which emptied the old slot
// and silenced every clip on that track; and a project that did hold two
// tracks of one voice (an import, a slot swap in the Section) got only one
// strip on load, so the other track was scheduled into a channel with no
// patch and played nothing. Two Piano tracks — one dry, one through the
// delay — are a thing to want, not a mistake to prevent (user, 2026-11-07).
// The voiceKey stays for the slot badge, which now lists every slot.
//
// Mute/Solo are plain channel-volume overrides, no engine change:
// `entry.volume` stays the fader's value, `entry.effectiveVolume` is what
// the engine hears — 0 when muted, or when another strip is soloed and this
// one is not. Both the live onVolumeChange callback and audio-manager's
// sendVoiceSnapshot speak effectiveVolume, so a snapshot can never un-mute
// a channel behind the user's back.

import { isPhone, isSideways, onTurn } from './phone.js';
import { onPatchDroppedOnSlot, wireDropZone } from './slot-drop.js';
import { voiceKey } from './patch-model.js';
import { createTrack, setTrackSound, hasSound } from './project-model.js';
import { ENGINE_DX7, ENGINE_PERCUSSION, createKit, drumNote } from '../synth/perc-params.js';
import {
    fxOnCount, fxSummaryText, wireFxTooltip, hideFxTooltip,
    openTrackFxPopover, openGlobalFxPopover, closeFxPopover,
} from './fx-panel.js';
import { makeInitVoice } from './syx-builder.js';
import { mergeRecent, noteRecent, recentPatches } from './recent-patches.js';
import { openPatchMenu, closePatchMenu } from './patch-menu.js';
import { presenceOn, markPresence, onPresence } from './presence.js';
import { createMeterBar, watchMeters } from './meters.js';

const MAX_SLOTS = 8;
const DEFAULT_VOLUME = 100;

const PATCH_COLORS = ['#e94560', '#4caf50', '#2196f3', '#ff9800', '#9c27b0', '#00bcd4', '#ff5722', '#607d8b'];

/** The engines a strip can have, as its menu lists them. */
const ENGINES = [{ engine: ENGINE_DX7, name: 'DX7' }, { engine: ENGINE_PERCUSSION, name: 'Drums' }];

// Deep copy of voice data in any of its travelling encodings; null if the
// input is none of them. Strings are immutable, so they pass through.
function copyVoice(voiceData) {
    if (typeof voiceData === 'string') return voiceData;
    if (voiceData instanceof Uint8Array) return new Uint8Array(voiceData);
    if (Array.isArray(voiceData)) return voiceData.slice();
    return null;
}

/**
 * An entry's own copy of a sound: a patch (`voiceData`, and the `voiceKey`
 * that names it on the slot badges) or a drum kit (`engine`, `kit`). Null if
 * `src` has neither.
 */
function copySound(src) {
    if (!hasSound(src)) return null;
    if (src.engine === ENGINE_PERCUSSION) {
        return { voiceData: null, voiceKey: null, engine: src.engine, kit: createKit(src.kit) };
    }
    const voiceData = copyVoice(src.voiceData);
    return voiceData && { voiceData, voiceKey: voiceKey(voiceData) };
}

export function createVoiceBank(opts) {
    const { onSelect, onVolumeChange, onPreview, onSnapshot, session, onFxLive, onFxGlobalLive,
        onKitLive, onKitTurned, onEdit, subscribeMeters } = opts;
    let entries = new Array(MAX_SLOTS).fill(null);
    let activeId = null;

    // Meters. `meterBars` is rebuilt with the strips on every render, so the
    // frame handler reads it fresh rather than holding elements; `clipped`
    // is NOT — a clip light must outlive the re-render that a volume drag or
    // a rename causes, and only a click (or the slot emptying) clears it.
    let meterBars = new Array(MAX_SLOTS).fill(null);
    const clipped = new Array(MAX_SLOTS).fill(false);

    // The record indicator: which strip is receiving what you play, and
    // whether a take or a step record is armed to keep it. Semi-lit means
    // armed and listening; a blink means a note just landed here. Like the
    // clip light, the state is kept out here so a re-render cannot lose it.
    let recordArmed = false;
    let recordTarget = null;        // slot index, or null
    let recordDots = new Array(MAX_SLOTS).fill(null);
    const recordHitTimers = new Array(MAX_SLOTS).fill(null);

    function notifySnapshot() {
        if (onSnapshot) onSnapshot(entries);
    }

    const container = document.createElement('div');
    container.className = 'voicebank';

    const header = document.createElement('div');
    header.className = 'voicebank-header';
    const headerTitle = document.createElement('span');
    headerTitle.className = 'voicebank-header-title';
    headerTitle.textContent = 'Mixer';
    header.appendChild(headerTitle);
    // The mix's own effects — one shared reverb, one ducker — belong to
    // no strip, so they open from the header.
    const globalFxBtn = document.createElement('button');
    globalFxBtn.className = 'voicebank-global-fx';
    globalFxBtn.textContent = 'Reverb · Duck';
    globalFxBtn.title = 'Shared reverb and ducking';
    globalFxBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!session) return;
        openGlobalFxPopover({
            anchor: globalFxBtn, session, entries,
            onLive: onFxGlobalLive || null,
        });
    });
    header.appendChild(globalFxBtn);
    container.appendChild(header);

    /** The strip's track, for its effects. The slot is the track. */
    function trackFx(slot) {
        const project = session && session.get();
        const track = project && project.tracks.find(t => t.slot === slot);
        return track && track.fx ? track.fx : null;
    }

    const list = document.createElement('div');
    list.className = 'voicebank-list';
    wireDropZone(list);      // a patch row dragged by its star onto a slot
    container.appendChild(list);

    // --- Meters ---
    //
    // One subscription for the whole Mixer, alive only while the Mixer is on
    // screen (watchMeters handles that), and the strips it feeds are looked
    // up per frame because render() replaces them. A frame is ~30 a second;
    // writing two custom properties per strip is cheaper than it sounds and
    // keeps the drawing in CSS.
    function meterHorizontal() {
        return isPhone() && !isSideways();
    }

    function onMeterFrame(frame) {
        if (!frame || !frame.peaks) return;
        const now = (typeof performance !== 'undefined' && performance.now)
            ? performance.now() : Date.now();
        for (let i = 0; i < MAX_SLOTS; i++) {
            const bar = meterBars[i];
            if (!bar) continue;
            bar.push(frame.peaks[i] || 0, now);
            // Clipping latches here, not in the bar: the strip is rebuilt
            // for any edit and the light has to survive it.
            if ((frame.clips[i] || 0) > 0 && !clipped[i]) {
                clipped[i] = true;
                bar.setClipped(true);
            }
        }
    }

    function onMetersIdle() {
        // The frames stopped (the Mixer went away). Leaving the bars where
        // they froze would read as sound that is not playing.
        for (const bar of meterBars) if (bar) bar.reset();
    }

    // `subscribeMeters` is a seam for the tests: production leaves it out
    // and watchMeters subscribes to the audio engine itself.
    const stopMeters = watchMeters(container,
        { onFrame: onMeterFrame, onIdle: onMetersIdle }, { subscribe: subscribeMeters });
    container._stopMeters = stopMeters;

    // --- The record indicator ---
    //
    // Two states, both pushed in by the toolbar, which is what knows about
    // recording: **armed** (semi-lit) is "play something and it lands here",
    // and a **blink** is "a note just did". The target is the voice the roll
    // is editing — the one a key sounds on and a take writes into — so the
    // light answers "where does what I play go?" without the user having to
    // read it off three other places.
    const RECORD_HIT_MS = 260;      // the blink; matches the CSS animation

    function paintRecord() {
        for (let i = 0; i < MAX_SLOTS; i++) {
            const dot = recordDots[i];
            if (!dot) continue;
            const on = recordArmed && recordTarget === i;
            dot.classList.toggle('armed', on);
            dot.title = on
                ? 'Armed — what you play is recorded into this voice'
                : 'Lights while this voice is recording what you play';
        }
    }

    /** The toolbar's view of recording: `{armed, slot}`. */
    container._setRecordState = ({ armed = false, slot = null } = {}) => {
        const next = armed ? slot : null;
        if (recordArmed === !!armed && recordTarget === next) return;
        recordArmed = !!armed;
        recordTarget = next;
        paintRecord();
    };

    /** A note has just been recorded on `slot`: blink it. */
    container._pulseRecord = (slot) => {
        const dot = recordDots[slot];
        if (!dot) return;
        if (recordHitTimers[slot]) clearTimeout(recordHitTimers[slot]);
        // Restarting the animation needs the class gone for a frame; reading
        // a layout property is the usual way to force that, and costs
        // nothing in the stub, which has no animations to restart.
        dot.classList.remove('hit');
        void dot.offsetWidth;
        dot.classList.add('hit');
        recordHitTimers[slot] = setTimeout(() => {
            recordHitTimers[slot] = null;
            if (recordDots[slot] === dot) dot.classList.remove('hit');
        }, RECORD_HIT_MS);
    };

    container._recordState = () => ({ armed: recordArmed, slot: recordTarget });

    function fireSelect() {
        const active = entries.find(e => e && e.id === activeId);
        if (onSelect && active) {
            const slot = entries.indexOf(active);
            onSelect(active, slot);
        }
    }

    // Colors are a function of the slot index. Slots no longer shift, but
    // state saved by the old splice-based bank can still carry stale colors.
    function reindexColors() {
        for (let i = 0; i < MAX_SLOTS; i++) {
            if (entries[i]) entries[i].color = PATCH_COLORS[i % PATCH_COLORS.length];
        }
    }

    // --- Mute / Solo ---

    function anySolo() {
        return entries.some(e => e && e.solo);
    }

    function effVol(entry) {
        const vol = entry.volume ?? DEFAULT_VOLUME;
        if (anySolo()) return entry.solo ? vol : 0;
        return entry.muted ? 0 : vol;
    }

    /**
     * Recompute every strip's effectiveVolume. Mute and Solo couple the
     * strips (soloing one silences the others; removing the soloed one
     * un-silences them), so this runs over the whole bank after any change.
     * Slots whose effective volume moved are pushed via onVolumeChange.
     */
    function applyMix(fire = true) {
        for (let i = 0; i < MAX_SLOTS; i++) {
            const e = entries[i];
            if (!e) continue;
            const v = effVol(e);
            if (e.effectiveVolume !== v) {
                e.effectiveVolume = v;
                if (fire && onVolumeChange) onVolumeChange(i, v);
            }
        }
    }

    function toggleMute(idx) {
        const e = entries[idx];
        if (!e) return;
        e.muted = !e.muted;
        applyMix();
        render();
        saveState();
        notifySnapshot();
    }

    function toggleSolo(idx) {
        const e = entries[idx];
        if (!e) return;
        e.solo = !e.solo;
        applyMix();
        render();
        saveState();
        notifySnapshot();
    }

    // --- Render ---

    function render() {
        reindexColors();
        // Every strip is rebuilt below, so the button a tooltip is anchored
        // to is about to stop existing. Left alone it would hang in the
        // corner over nothing until the next mouseleave that never comes.
        hideFxTooltip();
        list.innerHTML = '';
        meterBars = new Array(MAX_SLOTS).fill(null);
        recordDots = new Array(MAX_SLOTS).fill(null);
        for (let i = 0; i < MAX_SLOTS; i++) {
            const entry = entries[i];
            const item = document.createElement('div');
            item.className = 'voicebank-item'
                + (entry && entry.id === activeId ? ' active' : '')
                + (entry && entry.muted ? ' muted' : '')
                + (entry && entry.solo ? ' soloed' : '')
                + (entry && entry.effectiveVolume === 0 && (entry.volume ?? DEFAULT_VOLUME) > 0 ? ' silenced' : '');
            item.dataset.vbIdx = i;
            if (entry) markPresence(item, presenceOn({ trackId: entry.id }));

            // The strip's head: the record indicator and the slot number,
            // which doubles as the colour chip. They share a row so the dot
            // needs no absolute corner of its own — and on a phone the head
            // is the grid cell the number used to be.
            const head = document.createElement('div');
            head.className = 'voicebank-head';

            // Only where there is a voice: an empty slot has nothing to
            // record into, and a row of dark dots down the empty half of the
            // Mixer is noise.
            if (entry) {
                const recordDot = document.createElement('span');
                recordDot.className = 'voicebank-record';
                head.appendChild(recordDot);
                recordDots[i] = recordDot;
            }

            const slotNum = document.createElement('span');
            slotNum.className = 'voicebank-slot-num';
            slotNum.textContent = (i + 1);
            if (entry) slotNum.style.background = entry.color;
            head.appendChild(slotNum);
            item.appendChild(head);

            if (entry) {
                // A patch's name opens the recent ones; a kit has no others.
                const isPatch = entry.engine !== ENGINE_PERCUSSION;
                const nameEl = document.createElement(isPatch ? 'button' : 'span');
                nameEl.className = 'voicebank-name' + (isPatch ? ' voicebank-patch' : '');
                nameEl.textContent = entry.name;
                nameEl.title = isPatch ? entry.name + ' — change patch' : entry.name;
                if (isPatch) {
                    nameEl.setAttribute('aria-haspopup', 'menu');
                    nameEl.addEventListener('click', (e) => {
                        e.stopPropagation();
                        openRecent(i, nameEl);
                    });
                }
                item.appendChild(nameEl);

                // Fader: a track whose fill is the user volume, as `--vol`
                // (0–1) — CSS turns it into a height, or a width when the
                // fader lies down. Dimmed when the strip is effectively silent.
                const fader = document.createElement('div');
                fader.className = 'voicebank-fader';
                const overlay = document.createElement('div');
                overlay.className = 'voicebank-volume-overlay';
                overlay.style.background = entry.color;
                overlay.style.setProperty('--vol', (entry.volume ?? DEFAULT_VOLUME) / 127);
                fader.appendChild(overlay);

                // The fader sets the level; the meter beside it shows what
                // came out. They share a row so the meter is the fader's own
                // height — on a phone the row lies down with them (the grid
                // area the fader used to hold is the row's now).
                const faderRow = document.createElement('div');
                faderRow.className = 'voicebank-fader-row';
                faderRow.appendChild(fader);

                // Slot index IS the engine channel (AGENTS.md), so strip i
                // reads frame.peaks[i] with nothing in between to get wrong.
                const meter = createMeterBar({
                    horizontal: meterHorizontal(),
                    label: (i + 1) + ' ' + entry.name,
                    onClipClear: () => { clipped[i] = false; },
                });
                meter.setClipped(clipped[i]);
                meterBars[i] = meter;
                faderRow.appendChild(meter.element);
                item.appendChild(faderRow);

                // The readout line: the volume number alone under the fader.
                const meta = document.createElement('div');
                meta.className = 'voicebank-meta';

                const volEl = document.createElement('span');
                volEl.className = 'voicebank-vol';
                volEl.textContent = entry.volume ?? DEFAULT_VOLUME;
                meta.appendChild(volEl);

                // The engine under the notes; a press swaps it.
                const drums = entry.engine === ENGINE_PERCUSSION;
                const engineBtn = document.createElement('button');
                engineBtn.className = 'voicebank-engine';
                engineBtn.textContent = drums ? 'Drums' : 'DX7';
                engineBtn.title = drums ? 'Playing drums — switch to the DX7' : 'Playing the DX7 — switch to drums';
                engineBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    swapEngine(i);
                });
                meta.appendChild(engineBtn);

                // FX: one button whose COLOUR is the state — neutral and
                // plainly readable at nothing on, then tinted green and
                // warming to orange as effects stack up. Which effects
                // those are is in the hover tooltip, and the controls open
                // in a popover — a strip has no room for either. No
                // `title`: the native tooltip would race the real one and
                // win, slowly. The state lives in aria-label.
                const onCount = fxOnCount(trackFx(i));
                const fxBtn = document.createElement('button');
                fxBtn.className = 'voicebank-fx' + (onCount ? ' on' : '');
                // CSS picks the tint off this; keeping the ramp in the
                // stylesheet means the palette is tunable without a rebuild.
                fxBtn.dataset.fxCount = String(onCount);
                fxBtn.setAttribute('aria-label',
                    `${fxSummaryText(trackFx(i))}. Click to edit.`);
                const fxLabel = document.createElement('span');
                fxLabel.className = 'voicebank-fx-label';
                fxLabel.textContent = 'FX';
                fxBtn.appendChild(fxLabel);
                // Read at show time: the strip outlives a popover commit.
                wireFxTooltip(fxBtn, () => (i + 1) + ' ' + entry.name, () => trackFx(i));
                fxBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (!session) return;
                    openTrackFxPopover({
                        anchor: fxBtn, slot: i, title: (i + 1) + ' ' + entry.name, session,
                        onLive: onFxLive ? (field, value) => onFxLive(i, field, value) : null,
                    });
                });
                item.appendChild(meta);

                // FX / M / S / preview: the four things done to the sound.
                // Remove is not one of them and lives in the corner.
                const controls = document.createElement('div');
                controls.className = 'voicebank-strip-controls';
                controls.appendChild(fxBtn);

                const muteBtn = document.createElement('button');
                muteBtn.className = 'voicebank-mute' + (entry.muted ? ' on' : '');
                muteBtn.textContent = 'M';
                muteBtn.title = entry.muted ? 'Unmute' : 'Mute';
                muteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    toggleMute(i);
                });
                controls.appendChild(muteBtn);

                const soloBtn = document.createElement('button');
                soloBtn.className = 'voicebank-solo' + (entry.solo ? ' on' : '');
                soloBtn.textContent = 'S';
                soloBtn.title = entry.solo ? 'Unsolo' : 'Solo';
                soloBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    toggleSolo(i);
                });
                controls.appendChild(soloBtn);

                const playBtn = document.createElement('button');
                playBtn.className = 'voicebank-play';
                playBtn.textContent = '▶';
                playBtn.title = 'Preview';
                playBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (onPreview) onPreview(entry, i);
                });
                controls.appendChild(playBtn);
                item.appendChild(controls);

                // Remove: structural, not a mix action, and the only strip
                // button that cannot be undone by clicking it again — so it
                // sits apart, in the top-right corner, and asks first. Last
                // in the DOM so Tab reaches it after the row.
                const removeBtn = document.createElement('button');
                removeBtn.className = 'voicebank-remove';
                removeBtn.textContent = '×';
                removeBtn.title = 'Remove track';
                removeBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (!confirm(`Remove track ${i + 1} "${entry.name}" from the mixer?`)) return;
                    removeEntry(entry.id);
                });
                item.appendChild(removeBtn);

                const editBtn = document.createElement('button');
                editBtn.className = 'voicebank-edit';
                editBtn.textContent = '🔧';
                editBtn.title = drums ? 'Edit the drums' : 'Edit the patch';
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (onEdit) onEdit(entry, i, drums ? kitSource(i) : null);
                });
                item.appendChild(editBtn);

                // Click anywhere else on the strip to select
                item.addEventListener('click', (e) => {
                    if (item._dragging) return;
                    activeId = entry.id;
                    render();
                    fireSelect();
                    saveState();
                });

                // Fader drag (mouse or touch): up, or right when the fader
                // is wider than tall (the phone's rows). A tap without
                // movement falls through to selection.
                function handleVolStart(e) {
                    if (e.type === 'mousedown' && e.button !== 0) return;
                    if (e.type === 'touchstart') e.preventDefault();
                    if (session && session.beginEdit) session.beginEdit({ trackId: entry.id }, 'voicebank');
                    const rect = fader.getBoundingClientRect();
                    const across = rect.width > rect.height;
                    let didDrag = false;

                    function onMove(ev) {
                        const pt = ev.touches ? ev.touches[0] : ev;
                        const pct = Math.max(0, Math.min(1, across
                            ? (pt.clientX - rect.left) / rect.width
                            : (rect.bottom - pt.clientY) / rect.height));
                        overlay.style.setProperty('--vol', pct);
                        const vol = Math.round(pct * 127);
                        entry.volume = vol;
                        volEl.textContent = vol;
                        didDrag = true;
                        // The engine hears the fader through the mix: a
                        // muted or solo-silenced strip stays silent.
                        entry.effectiveVolume = effVol(entry);
                        if (onVolumeChange) onVolumeChange(i, entry.effectiveVolume);
                    }

                    function onUp() {
                        document.removeEventListener('mousemove', onMove);
                        document.removeEventListener('mouseup', onUp);
                        document.removeEventListener('touchmove', onMove);
                        document.removeEventListener('touchend', onUp);
                        if (didDrag) {
                            item._dragging = true;
                            setTimeout(() => { item._dragging = false; }, 50);
                            saveState();
                        } else {
                            // Tap without drag = select
                            activeId = entry.id;
                            saveState();
                            fireSelect();
                            // Defer render to avoid killing DOM during touch event chain
                            requestAnimationFrame(() => render());
                        }
                    }

                    document.addEventListener('mousemove', onMove);
                    document.addEventListener('mouseup', onUp);
                    document.addEventListener('touchmove', onMove, { passive: false });
                    document.addEventListener('touchend', onUp);
                }

                fader.addEventListener('mousedown', handleVolStart);
                fader.addEventListener('touchstart', handleVolStart, { passive: false });
            } else {
                item.classList.add('voicebank-empty');
                const placeholder = document.createElement('span');
                placeholder.className = 'voicebank-placeholder';
                placeholder.textContent = '—';
                item.appendChild(placeholder);
                const addBtn = document.createElement('button');
                addBtn.className = 'voicebank-add';
                addBtn.textContent = '+';
                addBtn.title = `Choose an engine for track ${i + 1}`;
                addBtn.setAttribute('aria-label', addBtn.title);
                addBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openPatchMenu({
                        anchor: addBtn, patches: ENGINES, current: -1, title: 'Engine',
                        onPick: ({ engine }) => addEngine(i, engine),
                    });
                });
                item.appendChild(addBtn);
            }

            list.appendChild(item);
        }
        // The strips are new; the record light's state is not (see below).
        paintRecord();
    }

    function makeEntry(idx, name, sound, patchId, volume) {
        return {
            id: 'vb_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            name: name || 'Untitled',
            ...sound,
            patchId: sound.engine ? null : (patchId || name),
            color: PATCH_COLORS[idx % PATCH_COLORS.length],
            volume: volume == null ? DEFAULT_VOLUME : volume,
            muted: false,
            solo: false,
        };
    }

    function firstEmptySlot() {
        return entries.findIndex(e => !e);
    }

    /**
     * THE write path. Puts a voice — a patch, or a drum kit — into slot `idx`:
     *  - target empty → a new strip;
     *  - target occupied by another voice → silent overwrite;
     *  - target already holds this very voice → just select it, keeping the
     *    strip's id, volume and effects.
     * Other slots are never touched — a voice may be in several at once.
     * Returns true if the bank changed or the voice was already in place.
     */
    function assignToSlot(idx, { name, voiceData, patchId, engine, kit }) {
        if (idx < 0 || idx >= MAX_SLOTS) return false;
        const sound = copySound({ voiceData, engine, kit });
        if (!sound) return false;
        const key = sound.voiceKey;

        if (entries[idx] && key && entries[idx].voiceKey === key) {
            activeId = entries[idx].id;
            render();
            fireSelect();
            saveState();
            return true;
        }
        const newEntry = makeEntry(idx, name, sound, patchId, null);
        const old = entries[idx];
        noteUse(old, newEntry);
        if (old) {
            newEntry.parked = engineOf(old) === engineOf(newEntry) ? old.parked : parkedWith(old);
        }
        entries[idx] = newEntry;
        clipped[idx] = false;   // a new voice in the slot starts clean
        activeId = newEntry.id;
        applyMix();
        render();
        fireSelect();
        saveState();
        notifySnapshot();
        return true;
    }

    /** A patch took over from another: both are recent, the new one more so. */
    function noteUse(old, now) {
        for (const e of [old, now]) if (e && !e.engine) noteRecent(e);
    }

    /** The recent patches under a strip's name; the voices already on strips fill up a short list. */
    function openRecent(idx, anchor) {
        const { id, voiceKey: key } = entries[idx];
        const patches = mergeRecent(recentPatches(), entries.filter(e => e && !e.engine));
        openPatchMenu({
            anchor, patches,
            current: patches.findIndex(p => voiceKey(p.voiceData) === key),
            onPick: (patch) => {
                // The strip may have changed hands while the menu was open.
                if (entries[idx] && entries[idx].id === id && !entries[idx].engine) changePatch(idx, patch);
            },
        });
    }

    /** Another patch on the same strip: its volume, mute, solo and effects stay. */
    function changePatch(idx, { name, voiceData, patchId }) {
        const old = entries[idx];
        entries[idx] = { ...old, ...copySound({ voiceData }), name, patchId };
        noteUse(old, entries[idx]);
        clipped[idx] = false;
        activeId = old.id;
        render();
        fireSelect();
        saveState();
        notifySnapshot();
    }

    // Assign to the first empty slot — even a voice that is already in the
    // bank; a second strip of it is what the caller asked for.
    function addEntry(name, voiceData, patchId) {
        const voiceCopy = copyVoice(voiceData);
        if (!voiceCopy) return;
        const idx = firstEmptySlot();
        if (idx < 0) return;
        assignToSlot(idx, { name, voiceData: voiceCopy, patchId });
    }

    /** An engine with the sound it starts with, on an empty slot. */
    function addEngine(idx, engine) {
        if (entries[idx]) return false;
        return assignToSlot(idx, { ...firstSound(engine), ...(engine === ENGINE_DX7 ? {} : { engine }) });
    }

    /** What an engine that never had a sound starts with: the DX7's INIT VOICE, or the default kit. */
    function firstSound(engine) {
        return engine === ENGINE_DX7
            ? { name: 'INIT VOICE', voiceData: btoa(String.fromCharCode(...makeInitVoice())) }
            : { name: 'Drums' };
    }

    const engineOf = (entry) => entry.engine || ENGINE_DX7;

    /** What `entry` has waiting once the sound it plays now joins it. */
    function parkedWith(entry) {
        const { name, patchId, voiceData, kit } = entry;
        return { ...entry.parked, [engineOf(entry)]: { name, patchId, voiceData, kit } };
    }

    /**
     * The other engine under the same track: its notes, volume and effects
     * stay. Each engine keeps its sound, and its name, for the way back; one
     * that never had any starts with the default kit or the DX7's INIT VOICE.
     */
    function swapEngine(idx) {
        const entry = entries[idx];
        if (!entry) return false;
        const to = engineOf(entry) === ENGINE_DX7 ? ENGINE_PERCUSSION : ENGINE_DX7;
        const { [to]: waiting, ...parked } = parkedWith(entry);
        const next = waiting || firstSound(to);
        const { engine, kit, ...strip } = entry;
        entries[idx] = {
            ...strip,
            ...copySound(to === ENGINE_DX7 ? { voiceData: next.voiceData } : { engine: to, kit: next.kit }),
            name: next.name,
            patchId: next.patchId || null,
            parked,
        };
        activeId = entry.id;
        render();
        fireSelect();
        saveState();
        notifySnapshot();
        return true;
    }

    function removeEntry(id) {
        const idx = entries.findIndex(e => e && e.id === id);
        if (idx < 0) return;
        // A hole, not a splice: the slot is the channel, entries below must
        // keep their index, color and volume.
        entries[idx] = null;
        clipped[idx] = false;
        if (activeId === id) {
            const first = entries.find(e => e) || null;
            activeId = first ? first.id : null;
            if (activeId) fireSelect();
        }
        // Removing the soloed strip un-silences the others.
        applyMix();
        render();
        saveState();
        notifySnapshot();
    }

    function getActive() {
        return entries.find(e => e && e.id === activeId) || null;
    }

    function setActive(id) {
        if (entries.find(e => e && e.id === id)) {
            activeId = id;
            render();
            fireSelect();
            saveState();
        }
    }

    /**
     * Write the strips back onto the project's **tracks**.
     *
     * A track and a mixer strip are one thing: the slot is the channel, and
     * the name, patch, volume, mute and solo all describe the same voice.
     * They used to be two records with two mute flags that could disagree —
     * the arrangement's track gated whether notes were *scheduled* while the bank
     * entry gated the channel's *volume*, and nothing kept them in step.
     *
     * Tracks with no voice are left alone: the roll makes one the moment a
     * note is drawn, before any patch is assigned, and that track's clips
     * must survive the bank not knowing about it yet.
     */
    function saveState() {
        if (!session || !session.get()) return;
        session.update((project) => {
            const bySlot = new Map(project.tracks.map(t => [t.slot, t]));
            for (let slot = 0; slot < MAX_SLOTS; slot++) {
                const entry = entries[slot];
                const track = bySlot.get(slot);
                if (!entry) {
                    // The strip was emptied. The track keeps its place and
                    // its clips; it just has nothing to sound with.
                    if (track) setTrackSound(track, null);
                    continue;
                }
                const fields = {
                    name: entry.name,
                    volume: entry.volume,
                    mute: !!entry.muted,
                    solo: !!entry.solo,
                };
                if (track) setTrackSound(Object.assign(track, fields), entry);
                // The new track takes the strip's id, so the two never have
                // two identities for one voice — and so a strip survives a
                // save/reload cycle as the same object to its subscribers.
                else project.tracks.push(createTrack({ ...entry, ...fields, slot }));
            }
            project.tracks.sort((a, b) => a.slot - b.slot);
        }, 'voicebank', 'tracks');
    }

    /**
     * Read the strips back off the project's tracks. A track with no sound
     * is not a strip — the roll creates bare tracks for notes, and an
     * empty slot is how the mixer shows one.
     *
     * The entry's id **is** the track id, so selecting a strip and
     * selecting a track are the same act.
     */
    function loadState() {
        const project = session && session.get();
        if (!project) return;
        const next = new Array(MAX_SLOTS).fill(null);
        for (const track of project.tracks) {
            if (track.slot < 0 || track.slot >= MAX_SLOTS) continue;
            const sound = copySound(track);
            if (!sound) continue;
            // Every track with a voice is a strip, duplicates included: a
            // track skipped here is scheduled into a channel with no patch.
            next[track.slot] = {
                id: track.id,
                name: track.name,
                patchId: track.patchId || null,
                ...sound,
                parked: track.parked,       // copied when it is written back
                color: PATCH_COLORS[track.slot % PATCH_COLORS.length],
                volume: track.volume == null ? DEFAULT_VOLUME : track.volume,
                muted: !!track.mute,
                solo: !!track.solo,
            };
        }
        entries = next;
        if (activeId && !entries.find(e => e && e.id === activeId)) activeId = null;
        if (!activeId) {
            const first = entries.find(e => e);
            activeId = first ? first.id : null;
        }
    }

    // Init. The mix is computed silently — the engine is not up yet; the
    // first snapshot carries the effective volumes.
    loadState();
    applyMix(false);
    render();

    // Another editor changed the band, or the project was switched: the
    // strips are a view of the tracks, so re-read them. Our own writes are
    // skipped — re-reading mid-edit would fight the user's drag.
    // Someone else grabs a fader or re-patches a strip: their colour on it.
    onPresence(() => render());
    if (session) {
        session.subscribe((ev) => {
            if (ev.kind !== 'project' && ev.kind !== 'tracks') return;
            if (ev.source === 'voicebank') return;
            if (ev.source === 'voicebank-fx') {
                // A popover commit. The strips are not re-read — nothing
                // but track.fx moved — but the FX letters are a view of it.
                render();
                return;
            }
            closeFxPopover();
            closePatchMenu();
            loadState();
            applyMix(false);
            render();
            notifySnapshot();
        });
    }

    /** Strip `idx`'s kit, for the Edit pane (kit-panel.js) to show and turn. */
    function kitSource(idx) {
        const id = entries[idx].id;
        // The strip as it is now: loadState replaces the entries.
        const strip = () => {
            const e = entries[idx];
            return e && e.id === id && e.engine === ENGINE_PERCUSSION ? e : null;
        };
        return {
            title: (idx + 1) + ' ' + entries[idx].name,
            read: () => { const e = strip(); return e && e.kit; },
            onLive: onKitLive ? (kit) => onKitLive(idx, kit) : null,
            onCommit: (drum, param, value) => {
                const e = strip();
                if (!e) return;
                e.kit[drum][param] = value;
                saveState();
                notifySnapshot();
                if (onKitTurned) onKitTurned(e, idx, drumNote(drum));
            },
            onStrike: (drum) => { const e = strip(); if (e && onPreview) onPreview(e, idx, drumNote(drum)); },
        };
    }

    container._addEntry = addEntry;
    container._assignToSlot = assignToSlot;
    container._addEngine = addEngine;
    container._swapEngine = swapEngine;

    /**
     * A canvas patch dropped on a voice — see slot-drop.js. `idx` is a slot,
     * or 'new': a new track on the first free slot.
     */
    function assignPatch(patch, idx) {
        if (!patch || !patch.voice_data) return false;
        if (idx === 'new') {
            idx = entries.findIndex(e => !e);
            if (idx < 0) return false;            // all eight voices taken
        }
        return assignToSlot(idx, { name: patch.name, voiceData: patch.voice_data, patchId: patch.id });
    }
    onPatchDroppedOnSlot(assignPatch);
    container._firstEmptySlot = firstEmptySlot;
    container._removeEntry = removeEntry;
    container._toggleMute = toggleMute;
    container._toggleSolo = toggleSolo;
    container._reload = () => { loadState(); applyMix(false); render(); notifySnapshot(); };
    container._getActive = getActive;
    container._setActive = setActive;
    container._getEntries = () => entries;
    container._setActiveSlot = (idx) => {
        if (entries[idx]) {
            activeId = entries[idx].id;
            render();
            fireSelect();
            saveState();
        }
    };
    container._render = render;
    onTurn(render);     // rows upright, strips sideways: the meters are built for one or the other
    container._notifySnapshot = notifySnapshot;

    return container;
}
