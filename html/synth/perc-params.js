// Percussion kit layout — the JS side of the WASM contract.
//
// MIRRORS msfa-engine/src/perc_params.h. The two are kept in step by
// test/perc-params-sync.test.js, which parses the header and compares it to
// the tables here. Append new entries at the END; renumbering silently
// repoints every saved kit.
//
// A **kit** is `{ [drum]: { [knob]: 0..127 } }`, readable names because it is
// JSON a user can export. `kitBytes()` turns it into what the engine loads:
// 128 bytes, the size of a packed DX7 voice, so it travels the same way.

export const PERC_KIT_BYTES = 128;
export const PERC_STRIDE = 8;

/** Drum index in the kit, by field name. */
export const PercDrum = {
    kick: 0,
    snare: 1,
    clap: 2,
    closedHat: 3,
    lowTom: 4,
    openHat: 5,
    highTom: 6,
};

/** The General MIDI percussion key each drum answers to. Others are silent. */
export const PERC_NOTES = {
    kick: 36,
    snare: 38,
    clap: 39,
    closedHat: 42,
    lowTom: 45,
    openHat: 46,
    highTom: 48,
};

/** Knob index within a drum, by field name. */
export const PercParam = {
    tune: 0,         // tone pitch: 31 Hz up in quarter tones, to 1.2 kHz
    drop: 1,         // how far above that the tone starts, 0..5 octaves
    toneDecay: 2,    // 60 dB fall of the tone, 10 ms..2.56 s
    noiseDecay: 3,   // the same for the noise
    color: 4,        // noise filter frequency, 200 Hz..12.8 kHz
    balance: 5,      // 0 = tone only, 127 = noise only
    level: 6,        // the drum's own volume in the kit
};

export const PERC_MAX = 127;

/** What a new drum track sounds like. */
export const DEFAULT_KIT = {
    kick: { tune: 17, drop: 58, toneDecay: 84, noiseDecay: 28, color: 70, balance: 6, level: 115 },
    snare: { tune: 62, drop: 26, toneDecay: 58, noiseDecay: 70, color: 86, balance: 88, level: 108 },
    clap: { tune: 0, drop: 0, toneDecay: 0, noiseDecay: 66, color: 54, balance: 127, level: 112 },
    closedHat: { tune: 0, drop: 0, toneDecay: 0, noiseDecay: 42, color: 102, balance: 127, level: 112 },
    lowTom: { tune: 38, drop: 30, toneDecay: 86, noiseDecay: 40, color: 66, balance: 8, level: 108 },
    openHat: { tune: 0, drop: 0, toneDecay: 0, noiseDecay: 92, color: 98, balance: 127, level: 104 },
    highTom: { tune: 58, drop: 26, toneDecay: 78, noiseDecay: 36, color: 72, balance: 8, level: 106 },
};

/**
 * The bytes the engine loads for `kit`. Total, like the project factories: a
 * missing or senseless knob takes the default kit's value, the rest clamp.
 */
export function kitBytes(kit) {
    const out = new Uint8Array(PERC_KIT_BYTES);
    for (const [drum, d] of Object.entries(PercDrum)) {
        for (const [param, p] of Object.entries(PercParam)) {
            const raw = kit && kit[drum] ? kit[drum][param] : null;
            const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : DEFAULT_KIT[drum][param];
            out[d * PERC_STRIDE + p] = Math.max(0, Math.min(PERC_MAX, Math.round(v)));
        }
    }
    return out;
}
