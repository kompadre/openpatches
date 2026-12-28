// The key a piece is written in: a root and a scale, C major until said.
//
// `project.key` = { root, scale }, absent for C major. It says what the notes
// are meant as and moves none. Transposing takes the piece to another root and
// keeps the scale, so the key heard is `soundingKey`.

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** id → in the list, and short, after a root ("D min"). */
export const SCALES = {
    major: ['major', 'maj'],
    minor: ['minor', 'min'],
    harmonicMinor: ['harmonic minor', 'harm min'],
    melodicMinor: ['melodic minor', 'mel min'],
    dorian: ['dorian', 'dor'],
    phrygian: ['phrygian', 'phr'],
    lydian: ['lydian', 'lyd'],
    mixolydian: ['mixolydian', 'mix'],
    locrian: ['locrian', 'loc'],
    majorPentatonic: ['major pentatonic', 'maj pent'],
    minorPentatonic: ['minor pentatonic', 'min pent'],
    blues: ['blues', 'blues'],
};

export const ROOTS = NOTE_NAMES;

/** A key as stored, whole: what is missing or unknown is C, or major. */
export function keyOf(value) {
    const v = value && typeof value === 'object' ? value : {};
    return {
        root: Number.isInteger(v.root) && v.root >= 0 && v.root < 12 ? v.root : 0,
        scale: Object.prototype.hasOwnProperty.call(SCALES, v.scale) ? v.scale : 'major',
    };
}

/** The key to store, or null for C major. */
export function storedKey(value) {
    const k = keyOf(value);
    return k.root || k.scale !== 'major' ? k : null;
}

/** "D maj": the key heard when `key` is played `semitones` higher. */
export function soundingKey(key, semitones = 0) {
    const { root, scale } = keyOf(key);
    return NOTE_NAMES[(((root + semitones) % 12) + 12) % 12] + ' ' + SCALES[scale][1];
}
