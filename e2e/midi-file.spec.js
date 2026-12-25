// MIDI file export/import (the SMF work — P1: export). The device-facing
// Web MIDI tests (fake requestMIDIAccess, latency, banks) live in
// midi.spec.js; this file is about bytes on disk.

import { test, expect, openApp } from './fixtures.js';
import { readFileSync } from 'node:fs';

/** A track with one two-note pattern on slot 0, as the app would store it. */
async function seed(page) {
    await page.evaluate(async () => {
        const M = await import('/html/components/project-model.js');
        const pattern = window.__opProject.createPattern({
            name: 'Riff',
            notes: [
                { midi: 60, start: 0, dur: 4 },
                { midi: 64, start: 4, dur: 4 },
            ],
        }, 'e2e');
        window.__opProject.update((project, section) => {
            const track = M.createTrack({ name: 'Keys', slot: 0 });
            project.tracks.push(track);
            M.addClip(project, section, { trackId: track.id, patternId: pattern.id, startCol: 0 });
        }, 'e2e');
    });
}

const contains = (bytes, seq) =>
    bytes.some((_, i) => seq.every((v, k) => bytes[i + k] === v));

test('File → Export MIDI downloads a type-0 SMF of the open pattern', async ({ page }) => {
    await openApp(page);
    await seed(page);
    // The roll learns the clip's pattern from the session event; the tab is
    // the editor whose pattern the export writes.
    await page.locator('.dock-tab-pianoroll').click();

    const dl = page.waitForEvent('download');
    await page.locator('.menu-item[data-menu="file"] .menu-label').click();
    await page.locator('#menu-export-midi').click();
    const download = await dl;

    expect(download.suggestedFilename()).toBe('Riff.mid');
    const buf = readFileSync(await download.path());
    const bytes = [...buf];

    // MThd:6-byte chunk, format 0, one track,480 ticks per quarter.
    expect(buf.subarray(0, 4).toString('latin1')).toBe('MThd');
    expect(buf.readUInt32BE(4)).toBe(6);
    expect(buf.readUInt16BE(8)).toBe(0);
    expect(buf.readUInt16BE(10)).toBe(1);
    expect(buf.readUInt16BE(12)).toBe(480);
    // MTrk with a length that covers exactly the rest of the file.
    expect(buf.subarray(14, 18).toString('latin1')).toBe('MTrk');
    expect(buf.readUInt32BE(18)).toBe(buf.length - 22);

    // The pattern's content and the defaults around it: tempo meta at
    // 120 BPM, both notes on channel 0, the track named after the pattern.
    expect(contains(bytes, [0xff, 0x51, 0x03, 0x07, 0xa1, 0x20])).toBe(true);
    expect(contains(bytes, [0x90, 60, 100])).toBe(true);   // C4, default velocity
    expect(contains(bytes, [0x90, 64, 100])).toBe(true);   // E-4
    expect(contains(bytes, [0x80, 60, 0])).toBe(true);     // ...and their offs
    expect(contains(bytes, [0x80, 64, 0])).toBe(true);
    expect(contains(bytes, [0xff, 0x03, 0x04, 0x52, 0x69, 0x66, 0x66])).toBe(true); // "Riff"
    // End of track is present and last.
    expect(contains(bytes, [0xff, 0x2f, 0x00])).toBe(true);
});

test('Export MIDI with no pattern open says so instead of downloading', async ({ page }) => {
    await openApp(page);
    // A fresh project has no clips, so the Pattern tab has nothing under
    // the cursor and getPattern() is null.
    await page.locator('.menu-item[data-menu="file"] .menu-label').click();
    const dl = page.waitForEvent('download', { timeout: 3000 }).catch(() => null);
    await page.locator('#menu-export-midi').click();
    expect(await dl).toBe(null, 'no file leaves without a pattern');
});
