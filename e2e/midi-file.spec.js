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

const menu = async (page, item) => {
    await page.locator('.menu-item[data-menu="file"] .menu-label').click();
    await page.locator(item).click();
};
const pick = async (page, name, buffer) => {
    const chooser = page.waitForEvent('filechooser');
    await menu(page, '#menu-import-midi');
    await (await chooser).setFiles({ name, mimeType: 'audio/midi', buffer });
};
const patterns = (page) => page.evaluate(() => window.__opProject.listPatterns()
    .map(p => ({ name: p.name, measures: p.measures, notes: p.notes.map(n => [n.midi, n.start, n.dur]) })));

test('Import MIDI: an exported pattern comes back the same, unplaced, under a free name', async ({ page }) => {
    await openApp(page);
    await seed(page);
    await page.locator('.dock-tab-pianoroll').click();
    const dl = page.waitForEvent('download');
    await menu(page, '#menu-export-midi');
    const buffer = readFileSync(await (await dl).path());

    await page.evaluate(() => window.__opProject.update((p) => { p.bpm = 90; }, 'e2e'));
    await pick(page, 'whatever.mid', buffer);
    const dialog = page.locator('.import-midi-dialog');
    await expect(dialog).toContainText('Riff: 1 bar, 2 notes.');
    await expect(dialog.locator('.import-midi-tempo')).toHaveText("Set the tempo to the file's 120 BPM (now 90)");
    await dialog.locator('.import-into-go').click();
    await expect(dialog).toHaveCount(0);

    const [a, b] = await patterns(page);
    expect([a.name, b.name]).toEqual(['Riff', 'Riff (2)']);
    expect(b).toEqual({ ...a, name: 'Riff (2)' });
    const project = await page.evaluate(() => ({ bpm: window.__opProject.get().bpm, clips: window.__opProject.getSection().clips.length }));
    expect(project).toEqual({ bpm: 90, clips: 1 });      // the tempo only when asked for
});

test('Import MIDI: a file with several instruments asks which; drums land on the kit', async ({ page }) => {
    await openApp(page);
    const chunk = (...b) => [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, b.length + 4, ...b, 0, 0xff, 0x2f, 0];
    const bytes = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 3, 0, 96,
        ...chunk(0, 0xff, 0x51, 3, 0x09, 0x27, 0xc0, 0, 0xff, 0x58, 4, 3, 2, 24, 8),      // 100 BPM, 3/4
        ...chunk(0, 0xff, 3, 4, 0x42, 0x61, 0x73, 0x73, 0, 0x90, 40, 100, 96, 0x80, 40, 0),
        ...chunk(0, 0x99, 36, 100, 24, 0x89, 36, 0, 0, 0x99, 46, 100, 24, 0x89, 46, 0)];
    await pick(page, 'song.MID', Buffer.from(bytes));
    const dialog = page.locator('.import-midi-dialog');
    await expect(dialog.locator('.import-into-item:has([type=radio])')).toHaveText([' Bass — 1 bar, 1 note', ' Drums — 1 bar, 2 notes']);
    await expect(dialog).toContainText('The file is in 3/4');
    await dialog.getByText('Drums — 1 bar').click();
    await dialog.locator('.import-midi-tempo').click();
    await dialog.locator('.import-into-go').click();
    expect(await patterns(page)).toEqual([{ name: 'song', measures: 1, notes: [[36, 0, 1], [45, 1, 1]] }]);
    expect(await page.evaluate(() => window.__opProject.getBpm())).toBe(100);
});

test('Import MIDI: a file that is none says so', async ({ page }) => {
    await openApp(page);
    await pick(page, 'not.mid', Buffer.from('hello there, no music here'));
    await expect(page.locator('#error-message')).toHaveText('That file is not a MIDI file.');
});
