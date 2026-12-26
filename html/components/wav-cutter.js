// The dialog that takes one sound out of a longer .wav before the import.
//
// Two views of the recording: the whole of it on top, with the sounds
// `findSounds` made out, and the selection close up below. Both take the same
// gestures — drag an edge of the selection, or drag anywhere else to mark a
// stretch by hand. Nothing leaves the page until Import; what Play sounds is
// byte for byte what Import sends.

import { openModal, el } from './modal.js';
import { playFile } from '../synth/audio-manager.js';
import { cutWav, soundAt, moveEdge, cutName, COMPARED_S } from './wav-slicer.js';

const BLOCK = 256;              // samples per entry of the precomputed peaks
const GRAB_PX = { mouse: 8, touch: 20 };
const CLICK_PX = 4;             // a press that moved less than this is a click

/** Lowest and highest sample per block, so a long file draws at once. */
function peaksOf(samples) {
    const n = Math.ceil(samples.length / BLOCK);
    const low = new Float32Array(n);
    const high = new Float32Array(n);
    for (let b = 0; b < n; b++) {
        let lo = 0, hi = 0;
        for (let i = b * BLOCK; i < Math.min(samples.length, (b + 1) * BLOCK); i++) {
            if (samples[i] < lo) lo = samples[i];
            if (samples[i] > hi) hi = samples[i];
        }
        low[b] = lo;
        high[b] = hi;
    }
    return { low, high };
}

function range(samples, peaks, from, to) {
    let lo = 0, hi = 0;
    if (to - from > 4 * BLOCK) {
        for (let b = Math.floor(from / BLOCK); b < Math.min(peaks.low.length, Math.ceil(to / BLOCK)); b++) {
            if (peaks.low[b] < lo) lo = peaks.low[b];
            if (peaks.high[b] > hi) hi = peaks.high[b];
        }
        return [lo, hi];
    }
    for (let i = Math.max(0, Math.floor(from)); i < Math.min(samples.length, Math.max(to, from + 1)); i++) {
        if (samples[i] < lo) lo = samples[i];
        if (samples[i] > hi) hi = samples[i];
    }
    return [lo, hi];
}

/**
 * Let the user pick one sound.
 * @returns {Promise<{bytes: ArrayBuffer, name: string}|null>} null if dismissed
 */
export function openWavCutter({ fileName, samples, sampleRate, sounds }) {
    return new Promise((resolve) => {
        const length = samples.length;
        const peaks = peaksOf(samples);
        let index = sounds.length > 0 ? 0 : -1;       // the found sound selected, -1 = marked by hand
        let selection = index >= 0 ? { ...sounds[0] } : { start: 0, end: Math.min(length, COMPARED_S * sampleRate) };
        let view = null;                              // what the lower view shows
        let drag = null;
        let frame = 0;
        let result = null;
        let audio = null;
        let audioFrom = 0;

        const overview = el('canvas', 'wav-cutter-overview');
        const closeup = el('canvas', 'wav-cutter-closeup');
        overview.setAttribute('aria-label', 'The whole recording');
        closeup.setAttribute('aria-label', 'The selected sound');
        const info = el('div', 'wav-cutter-info');
        const prevBtn = el('button', 'wav-cutter-prev', '◀');
        const nextBtn = el('button', 'wav-cutter-next', '▶');
        prevBtn.title = 'Previous sound (←)';
        nextBtn.title = 'Next sound (→)';
        const playBtn = el('button', 'wav-cutter-play', 'Play');
        playBtn.title = 'Space';
        const cancelBtn = el('button', 'wav-cutter-cancel', 'Cancel');
        const importBtn = el('button', 'wav-cutter-import', 'Import this sound');

        const modal = openModal(`Pick one sound from ${fileName}`, (body, close, dialog) => {
            dialog.classList.add('wav-cutter');
            body.appendChild(el('p', 'wav-cutter-hint', sounds.length > 1
                ? `Found ${sounds.length} sounds. Click one to hear it, drag its edges to change it, or drag across the waveform to mark your own.`
                : 'Drag the edges of the selection to change it, or drag across the waveform to mark your own.'));
            body.append(overview, closeup, info);
            const row = el('div', 'wav-cutter-actions');
            const gap = el('span', 'wav-cutter-gap');
            row.append(prevBtn, playBtn, nextBtn, gap, cancelBtn, importBtn);
            body.appendChild(row);
            cancelBtn.addEventListener('click', close);
            importBtn.addEventListener('click', () => {
                result = {
                    bytes: cutWav(samples, sampleRate, selection.start, selection.end),
                    name: cutName(fileName, index, selection.start, sampleRate),
                };
                close();
            });
        }, {
            onClose: () => {
                stop();
                cancelAnimationFrame(frame);
                document.removeEventListener('keydown', onKey, true);
                document.removeEventListener('keyup', onKey, true);
                window.removeEventListener('resize', draw);
                resolve(result);
            },
        });

        // --- Selecting ---

        function fitView() {
            const room = Math.max(0.05 * sampleRate, (selection.end - selection.start) * 0.15);
            view = { from: Math.max(0, selection.start - room), to: Math.min(length, selection.end + room) };
        }

        function select(i) {
            if (i < 0 || i >= sounds.length) return;
            index = i;
            selection = { ...sounds[i] };
            fitView();
            draw();
            play();
        }

        // --- Playing ---

        function stop() {
            if (!audio) return;
            audio.pause();
            URL.revokeObjectURL(audio.src);
            audio = null;
            playBtn.textContent = 'Play';
        }

        function play() {
            stop();
            const bytes = cutWav(samples, sampleRate, selection.start, selection.end);
            const mine = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
            audio = mine;
            audioFrom = selection.start;
            playBtn.textContent = 'Stop';
            const over = () => {
                if (audio !== mine) return;
                stop();
                draw();
            };
            mine.addEventListener('ended', over);
            playFile(mine).then(tick, over);
        }

        function tick() {
            if (!audio) return;
            draw();
            frame = requestAnimationFrame(tick);
        }

        // --- Drawing ---

        function drawView(canvas, from, to) {
            const ratio = window.devicePixelRatio || 1;
            const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
            const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
            }
            const ctx = canvas.getContext('2d');
            const x = (sample) => (sample - from) / (to - from) * w;
            ctx.fillStyle = '#0f0f23';
            ctx.fillRect(0, 0, w, h);

            // The found sounds, alternating so that neighbours stay apart.
            sounds.forEach((s, i) => {
                if (s.end < from || s.start > to) return;
                ctx.fillStyle = i % 2 ? 'rgba(33, 150, 243, 0.16)' : 'rgba(33, 150, 243, 0.28)';
                ctx.fillRect(x(s.start), 0, x(s.end) - x(s.start), h);
            });
            // The selection: what the matcher compares, then what it does not.
            const compared = Math.min(selection.end, selection.start + COMPARED_S * sampleRate);
            ctx.fillStyle = 'rgba(76, 175, 80, 0.35)';
            ctx.fillRect(x(selection.start), 0, x(compared) - x(selection.start), h);
            ctx.fillStyle = 'rgba(160, 160, 160, 0.25)';
            ctx.fillRect(x(compared), 0, x(selection.end) - x(compared), h);

            let top = 0;
            for (let b = Math.floor(from / BLOCK); b < Math.min(peaks.low.length, Math.ceil(to / BLOCK)); b++) {
                top = Math.max(top, peaks.high[b], -peaks.low[b]);
            }
            const scale = (h / 2 - 2 * ratio) / Math.max(top, 0.001);
            const each = (to - from) / w;
            for (let px = 0; px < w; px++) {
                const at = from + px * each;
                const [lo, hi] = range(samples, peaks, at, at + each);
                const inside = at >= selection.start && at < selection.end;
                ctx.fillStyle = !inside ? '#55607a' : at < compared ? '#7ddc81' : '#a0a0a0';
                ctx.fillRect(px, h / 2 - hi * scale, 1, Math.max(1, (hi - lo) * scale));
            }
            for (const edge of [selection.start, selection.end]) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(Math.min(w - 2 * ratio, Math.max(0, x(edge) - ratio)), 0, 2 * ratio, h);
            }
            if (audio) {
                ctx.fillStyle = '#e94560';
                ctx.fillRect(x(audioFrom + audio.currentTime * sampleRate), 0, 2 * ratio, h);
            }
        }

        function draw() {
            drawView(overview, 0, length);
            drawView(closeup, view.from, view.to);
            const s = (sample) => (sample / sampleRate).toFixed(2);
            const long = selection.end - selection.start > COMPARED_S * sampleRate;
            info.textContent = (index >= 0 ? `Sound ${index + 1} of ${sounds.length}` : 'Marked by hand')
                + `: ${s(selection.start)}–${s(selection.end)} s, ${s(selection.end - selection.start)} s long.`
                + (long ? ` Only the first ${COMPARED_S} seconds (green) are compared.` : '');
            prevBtn.disabled = soundBeside(-1) < 0;
            nextBtn.disabled = soundBeside(1) < 0;
        }

        /** The found sound before or after the selection, or -1. */
        function soundBeside(step) {
            if (index >= 0) return index + step < sounds.length ? index + step : -1;
            if (step > 0) return sounds.findIndex((s) => s.start >= selection.start);
            return sounds.findLastIndex((s) => s.start < selection.start);
        }

        // --- Dragging ---

        function bind(canvas, shown) {
            const sampleAt = (clientX) => {
                const box = canvas.getBoundingClientRect();
                const { from, to } = shown();
                return Math.max(0, Math.min(length, from + (clientX - box.left) / box.width * (to - from)));
            };
            const edgeAt = (e) => {
                const box = canvas.getBoundingClientRect();
                const { from, to } = shown();
                const px = (sample) => Math.abs(box.left + (sample - from) / (to - from) * box.width - e.clientX);
                const reach = GRAB_PX[e.pointerType] || GRAB_PX.mouse;
                const start = px(selection.start), end = px(selection.end);
                if (Math.min(start, end) > reach) return null;
                // On a narrow selection both are in reach: go by the side.
                return start < end || (start === end && sampleAt(e.clientX) < selection.start) ? 'start' : 'end';
            };

            const move = () => {
                const at = sampleAt(drag.x);
                if (drag.edge) {
                    selection = moveEdge(selection, drag.edge, at, length, sampleRate);
                } else {
                    index = -1;
                    selection = moveEdge({ start: Math.min(at, drag.from), end: Math.max(at, drag.from) },
                        at < drag.from ? 'start' : 'end', at, length, sampleRate);
                }
                draw();
            };
            // Held at the side of the close-up, the view widens that way, so an
            // edge can go as far as it has to in one drag.
            const widen = () => {
                if (!drag || drag.canvas !== canvas) return;
                const box = canvas.getBoundingClientRect();
                const by = (view.to - view.from) * 0.02;
                if (drag.moved && canvas === closeup && (drag.x >= box.right - 3 || drag.x <= box.left + 3)) {
                    if (drag.x > box.left + 3) view.to = Math.min(length, view.to + by);
                    else view.from = Math.max(0, view.from - by);
                    move();
                }
                requestAnimationFrame(widen);
            };

            canvas.addEventListener('pointerdown', (e) => {
                if (e.button !== 0 || drag) return;
                e.preventDefault();
                canvas.setPointerCapture(e.pointerId);
                drag = { canvas, edge: edgeAt(e), from: sampleAt(e.clientX), x: e.clientX, downX: e.clientX, moved: false };
                requestAnimationFrame(widen);
            });
            canvas.addEventListener('pointermove', (e) => {
                if (!drag || drag.canvas !== canvas) {
                    canvas.style.cursor = edgeAt(e) ? 'ew-resize' : 'pointer';
                    return;
                }
                drag.x = e.clientX;
                if (!drag.moved && Math.abs(drag.x - drag.downX) < CLICK_PX) return;
                if (!drag.moved) stop();
                drag.moved = true;
                move();
            });
            const finish = (e) => {
                if (!drag || drag.canvas !== canvas) return;
                const { moved, from } = drag;
                drag = null;
                if (moved) {
                    fitView();
                    draw();
                } else if (e.type === 'pointerup') {
                    const hit = soundAt(sounds, from);
                    if (hit >= 0 && !(from >= selection.start && from < selection.end)) select(hit);
                    else play();
                }
            };
            canvas.addEventListener('pointerup', finish);
            canvas.addEventListener('pointercancel', finish);
        }

        // --- Keys --- (captured: Space is the transport's outside this dialog)

        function onKey(e) {
            const act = {
                ' ': () => (audio ? (stop(), draw()) : play()),
                ArrowLeft: () => select(soundBeside(-1)),
                ArrowRight: () => select(soundBeside(1)),
                Escape: () => modal.close(),
            }[e.key];
            if (!act) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.type === 'keydown' && !e.repeat) act();
        }

        playBtn.addEventListener('click', () => (audio ? (stop(), draw()) : play()));
        prevBtn.addEventListener('click', () => select(soundBeside(-1)));
        nextBtn.addEventListener('click', () => select(soundBeside(1)));
        bind(overview, () => ({ from: 0, to: length }));
        bind(closeup, () => view);
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('keyup', onKey, true);
        window.addEventListener('resize', draw);
        fitView();
        draw();
        playBtn.focus();
    });
}
