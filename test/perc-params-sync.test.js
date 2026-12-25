// A drum kit's layout is a contract between msfa-engine/src/perc_params.h and
// html/synth/perc-params.js. Nothing at runtime notices when they drift — a
// saved kit's "tune" would quietly turn into its "drop".

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    PERC_KIT_BYTES, PERC_STRIDE, PercDrum, PERC_NOTES, PercParam, DEFAULT_KIT, kitBytes,
} from '../html/synth/perc-params.js';

const HEADER = readFileSync(
    new URL('../../msfa-engine/src/perc_params.h', import.meta.url), 'utf8');

/** One enum of the header as `[[name, value]]`, `prefix` and any count dropped. */
function parseEnum(name, prefix) {
    const m = HEADER.match(new RegExp(`enum\\s+${name}\\s*\\{([^}]*)\\}`));
    assert.ok(m, `enum ${name} not found in perc_params.h`);
    const out = [];
    let next = 0;
    for (const raw of m[1].replace(/\/\/[^\n]*/g, '').split(',')) {
        const [key, expr] = raw.split('=').map(s => s.trim());
        if (!key) continue;
        if (expr !== undefined) next = Number(expr);
        assert.ok(key.startsWith(prefix), key);
        if (!key.endsWith('_COUNT')) {
            const camel = key.slice(prefix.length).toLowerCase().replace(/_(\w)/g, (_, c) => c.toUpperCase());
            out.push([camel, next]);
        }
        next++;
    }
    return out;
}

const define = (name) => Number(HEADER.match(new RegExp(`#define ${name} (\\d+)`))[1]);

describe('perc_params.h and perc-params.js agree', () => {
    test('on the drums', () => {
        assert.deepEqual(Object.entries(PercDrum), parseEnum('PercDrum', 'PERC_'));
    });
    test('on the notes they answer to', () => {
        assert.deepEqual(Object.entries(PERC_NOTES), parseEnum('PercNote', 'PERC_NOTE_'));
    });
    test('on the knobs', () => {
        assert.deepEqual(Object.entries(PercParam), parseEnum('PercParam', 'PERC_'));
    });
    test('on the size and the stride', () => {
        assert.equal(PERC_KIT_BYTES, define('PERC_KIT_BYTES'));
        assert.equal(PERC_STRIDE, define('PERC_STRIDE'));
        assert.ok(Object.keys(PercParam).length <= PERC_STRIDE);
        assert.ok(Object.keys(PercDrum).length * PERC_STRIDE <= PERC_KIT_BYTES);
    });
});

describe('kitBytes', () => {
    test('puts each knob at drum * stride + param', () => {
        const kit = structuredClone(DEFAULT_KIT);
        kit.openHat.color = 77;
        const bytes = kitBytes(kit);
        assert.equal(bytes.length, 128);
        assert.equal(bytes[5 * 8 + 4], 77);
        assert.equal(bytes[0], DEFAULT_KIT.kick.tune);
    });
    test('the default kit sets every knob in range', () => {
        assert.deepEqual(Object.keys(DEFAULT_KIT), Object.keys(PercDrum));
        for (const knobs of Object.values(DEFAULT_KIT)) {
            assert.deepEqual(Object.keys(knobs), Object.keys(PercParam));
            for (const v of Object.values(knobs)) assert.ok(Number.isInteger(v) && v >= 0 && v <= 127);
        }
    });
    test('clamps, rounds, and falls back to the default kit', () => {
        const bytes = kitBytes({ kick: { tune: 500, drop: -3, level: 64.4, color: null, balance: 'x' } });
        assert.equal(bytes[0], 127);
        assert.equal(bytes[1], 0);
        assert.equal(bytes[6], 64);
        assert.equal(bytes[4], DEFAULT_KIT.kick.color);
        assert.equal(bytes[5], DEFAULT_KIT.kick.balance);
        assert.deepEqual(kitBytes(null), kitBytes(DEFAULT_KIT));
    });
});
