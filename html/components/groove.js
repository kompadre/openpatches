// The groove: how the piece leans, without a note being moved.
//
// `project.groove` = { feel, amount, accent }, both 0–1, absent when straight.
// The Player asks where a note falls in the bar and shifts it, start and end,
// when it is played; what is stored and drawn stays on the grid. The shift is a
// curve over the bar, straight lines between the rows, so notes between the
// rows go along and none overtakes another. A track with `straight: true`
// keeps out of it.
//
// Places are in rows of the Section's clock, so tracks of different speeds and
// lengths lean together.

const BEAT = 4;

/** Per feel, how far each row moves at full amount, in rows; repeats from its end. */
const SHIFTS = {
    // The offbeat on the last of three: 2 rows in → 2⅔.
    swing8: [0, 1 / 3, 2 / 3, 1 / 3],
    swing16: [0, 1 / 3],
    // Beats 1 and 3 stay; 2, 4 and the offbeats lean, two ticks at most.
    laidback: [0, 1 / 6, 1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 6],
    pushed: [0, -1 / 6, -1 / 3, -1 / 3, -1 / 3, -1 / 3, -1 / 3, -1 / 6],
};

export const FEELS = [
    ['', 'Straight'], ['swing8', 'Swing 8ths'], ['swing16', 'Swing 16ths'], ['laidback', 'Laid back'], ['pushed', 'Pushed'],
];

const MAX_ACCENT = 20;          // of 127, either way

const share = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, Math.round(n * 100) / 100)) : 0; };

/** A project's groove as stored, or null when it changes nothing. */
export function grooveOf(value) {
    if (!value || typeof value !== 'object') return null;
    const feel = Object.prototype.hasOwnProperty.call(SHIFTS, value.feel) ? value.feel : '';
    const amount = feel ? share(value.amount) : 0;
    const accent = share(value.accent);
    return amount || accent ? { ...(amount ? { feel, amount } : {}), ...(accent ? { accent } : {}) } : null;
}

/** Is it a swing? Those leave a beat of triplets alone, which has the feel already. */
export const swings = (g) => !!g && (g.feel === 'swing8' || g.feel === 'swing16');

/** How far what is at `at` moves, in rows; negative is early. */
export function shiftAt(g, at) {
    const table = g && g.amount && SHIFTS[g.feel];
    if (!table) return 0;
    const n = table.length;
    const row = Math.floor(at);
    const part = at - row;
    const i = ((row % n) + n) % n;
    return g.amount * (table[i] * (1 - part) + table[(i + 1) % n] * part);
}

/** Where what is heard at `at` is written: the other way round, for a take played along. */
export function unshift(g, at) {
    let x = at;
    // The curve is never steeper than a third, so this closes in fast.
    for (let i = 0; i < 24; i++) x = at - shiftAt(g, x);
    return x;
}

/** How much louder a note at `at` is, or softer. `triplet`: it is in a beat of those. */
export function accentAt(g, at, triplet = false) {
    if (!g || !g.accent) return 0;
    const row = Math.floor(at + 1e-6);
    const i = ((row % BEAT) + BEAT) % BEAT;
    const weight = i === 0 && at - row < 1 / 12 ? 1 : triplet ? -0.5 : i === 0 || i === 2 ? -0.4 : -1;
    return Math.round(weight * g.accent * MAX_ACCENT);
}
