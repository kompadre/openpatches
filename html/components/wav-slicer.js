// Finds the sounds in a recording and cuts one out as a small WAV for the
// match server. Pure: samples in, samples or bytes out — no DOM, no audio.
// Decoding is patch.js's `decodeWav`.

const FRAME_S = 0.005;          // the loudness curve's step
const LOOK_BACK = 12;           // frames (60 ms): long enough to span one period of a 17 Hz note
const LOOK_AHEAD = 4;           // frames (20 ms): how fast a new attack has to rise
const ATTACK_RISE = 2;          // 6 dB louder than anything just before it
const SILENCE_FRAMES = 10;      // 50 ms: shorter gaps belong to the sound
const MIN_SOUND_S = 0.03;       // anything shorter is a click
const MIN_APART_S = 0.1;        // two attacks closer than this are one (a flam, a pluck's noise)
const MARGIN_S = 0.1;            // kept around a sound: soft attacks and tails go under the floor
const FAINT = 0.0056;           // -45 dB below the loudest frame, as the server trims

/** RMS per frame, and the same of the differences, where a new attack shows through a ringing bass. */
function loudness(samples, sampleRate) {
    const size = Math.max(1, Math.round(sampleRate * FRAME_S));
    const n = Math.ceil(samples.length / size);
    const level = new Float32Array(n);
    const bright = new Float32Array(n);
    for (let f = 0; f < n; f++) {
        const from = f * size;
        const to = Math.min(samples.length, from + size);
        let sum = 0, diff = 0;
        for (let i = from; i < to; i++) {
            const d = samples[i] - (i > 0 ? samples[i - 1] : 0);
            sum += samples[i] * samples[i];
            diff += d * d;
        }
        level[f] = Math.sqrt(sum / (to - from));
        bright[f] = Math.sqrt(diff / (to - from));
    }
    return { size, level, bright };
}

function highest(curve, from, to) {
    let top = 0;
    for (let i = Math.max(0, from); i < Math.min(curve.length, to); i++) top = Math.max(top, curve[i]);
    return top;
}

/** How much louder it gets at a frame than it was just before. */
function riseAt(curve, f, floor) {
    return highest(curve, f, f + LOOK_AHEAD) / Math.max(floor, highest(curve, f - LOOK_BACK, f));
}

/**
 * The sounds in a recording, as `{start, end}` in samples. Silence separates
 * them, and so does an attack while the last one still rings: that one ends
 * where the next begins.
 */
export function findSounds(samples, sampleRate) {
    const { size, level, bright } = loudness(samples, sampleRate);
    const loudest = highest(level, 0, level.length);
    if (loudest < 1e-5) return [];
    // A recording's own noise is not a sound, however loud: its quietest
    // twentieth tells how loud that is — unless there is no pause in it.
    const quiet = Float32Array.from(level).sort()[Math.floor(level.length / 20)];
    const floor = Math.max(FAINT * loudest, quiet < 0.05 * loudest ? 2.5 * quiet : 0);
    const brightFloor = 0.05 * highest(bright, 0, bright.length);

    const stretches = [];
    let start = -1, silent = 0;
    for (let f = 0; f <= level.length; f++) {
        if (f < level.length && level[f] > floor) {
            if (start < 0) start = f;
            silent = 0;
        } else if (start >= 0 && (++silent >= SILENCE_FRAMES || f === level.length)) {
            stretches.push([start, f + 1 - silent]);
            start = -1;
            silent = 0;
        }
    }

    const apart = Math.round(MIN_APART_S / FRAME_S);
    const margin = Math.round(MARGIN_S / FRAME_S);
    const sounds = [];
    for (let s = 0; s < stretches.length; s++) {
        const [from, to] = stretches[s];
        if ((to - from) * FRAME_S < MIN_SOUND_S) continue;
        const cuts = [from];
        // Not at the very end: a hard stop clicks, and a click looks like an attack.
        for (let f = from + apart; f < to - SILENCE_FRAMES; f++) {
            const rise = (g) => Math.max(riseAt(level, g, floor), riseAt(bright, g, brightFloor));
            if (rise(f) < ATTACK_RISE) continue;
            // The window sees the attack coming; the cut goes where it is steepest.
            let at = f;
            for (let g = f + 1; g < Math.min(to - 1, f + LOOK_AHEAD); g++) {
                if (level[g] + bright[g] > 1.4 * (level[at] + bright[at])) at = g;
            }
            if (at - cuts[cuts.length - 1] >= apart) cuts.push(at);
            f = at + apart - 1;
        }
        // Room for a soft start and the last of the tail, half the pause at
        // most. The server trims what turns out to be silence.
        const before = s > 0 ? Math.floor((stretches[s - 1][1] + from) / 2) : 0;
        const after = s + 1 < stretches.length ? Math.floor((to + stretches[s + 1][0]) / 2) : level.length;
        cuts[0] = Math.max(before, from - margin);
        cuts.push(Math.min(after, to + margin));
        for (let i = 0; i + 1 < cuts.length; i++) {
            sounds.push({ start: cuts[i] * size, end: Math.min(samples.length, cuts[i + 1] * size) });
        }
    }
    return sounds;
}

/**
 * One stretch as a 16-bit mono WAV file. No fades: the matcher compares the
 * attack in detail, and takes a hard end for what it is — a cut, after which
 * nothing is compared — where a fade would pass for the sound dying away.
 */
export function cutWav(samples, sampleRate, start, end) {
    const from = Math.max(0, Math.round(start));
    const n = Math.max(0, Math.min(samples.length, Math.round(end)) - from);
    let peak = 1;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(samples[from + i]));
    const buffer = new ArrayBuffer(44 + n * 2);
    const view = new DataView(buffer);
    const text = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
    text(0, 'RIFF');
    view.setUint32(4, 36 + n * 2, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, n * 2, true);
    // Float files may go over full scale; bring those down rather than clip.
    for (let i = 0; i < n; i++) view.setInt16(44 + i * 2, Math.round(samples[from + i] / peak * 32767), true);
    return buffer;
}

// --- What the dialog (wav-cutter.js) decides, kept here so it can be tested ---

export const COMPARED_S = 2;    // the matcher compares this much of a sound…
const ACCEPTED_S = 4;           // …and the server cuts off anything after this

/** Whether there is anything to choose, or the file is one short sound already. */
export function needsCutting(sounds, length, sampleRate) {
    return sounds.length > 1 || length > ACCEPTED_S * sampleRate;
}

/** Index of the found sound at a sample, or -1. */
export function soundAt(sounds, sample) {
    return sounds.findIndex((s) => sample >= s.start && sample < s.end);
}

/**
 * A selection with one edge moved. It may go past any found sound — a tremolo
 * comes apart into several, and the hand knows better — but not past the
 * recording, nor closer to the other edge than the shortest sound.
 */
export function moveEdge(selection, edge, to, length, sampleRate) {
    const shortest = Math.min(length, Math.round(MIN_SOUND_S * sampleRate));
    const moved = { ...selection };
    if (edge === 'start') moved.start = Math.round(Math.max(0, Math.min(to, selection.end - shortest)));
    else moved.end = Math.round(Math.min(length, Math.max(to, selection.start + shortest)));
    return moved;
}

/** `drums #3.wav` for a found sound, `drums 1.24s.wav` for a stretch marked by hand. */
export function cutName(fileName, index, start, sampleRate) {
    const base = fileName.replace(/\.[^.]+$/, '');
    return index >= 0 ? `${base} #${index + 1}.wav` : `${base} ${(start / sampleRate).toFixed(2)}s.wav`;
}
