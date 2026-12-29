// MIDI file export/import (the SMF work — P1: export). The device-facing
// Web MIDI tests (fake requestMIDIAccess, latency, banks) live in
// midi.spec.js; this file is about bytes on disk.

import { test, expect, openApp, fileSubmenu } from './fixtures.js';
import { readFileSync } from 'node:fs';
import { REAL, standIn, open } from './share-server.js';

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
    await fileSubmenu(page, 'export');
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
    await fileSubmenu(page, 'export');
    const dl = page.waitForEvent('download', { timeout: 3000 }).catch(() => null);
    await page.locator('#menu-export-midi').click();
    expect(await dl).toBe(null, 'no file leaves without a pattern');
});

const menu = async (page, item) => {
    await fileSubmenu(page, item.split('-')[1]);
    await page.locator(item).click();
};
const pick = async (page, name, buffer) => {
    const chooser = page.waitForEvent('filechooser');
    await menu(page, '#menu-import-midi');
    await (await chooser).setFiles({ name, mimeType: 'audio/midi', buffer });
};
const patterns = (page) => page.evaluate(() => window.__opProject.listPatterns()
    .map(p => ({ name: p.name, measures: p.measures, notes: p.notes.map(n => [n.midi, n.start, n.dur]) })));

const dialogOf = (page) => page.locator('.import-midi-dialog');
const chunk = (...b) => [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, b.length + 4, ...b, 0, 0xff, 0x2f, 0];
const named = (s) => [0, 0xff, 3, s.length, ...Buffer.from(s)];
/** 100 BPM; a bass of one bar four times, a lead of four bars, a drum bar four times. */
const SONG = Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 4, 0, 24,
    ...chunk(0, 0xff, 0x51, 3, 0x09, 0x27, 0xc0),
    ...chunk(...named('Bass'), ...[0, 1, 2, 3].flatMap((bar) => [bar ? 72 : 0, 0x91, 40, 100, 24, 0x81, 40, 0])),
    ...chunk(...named('Lead'), ...[60, 62, 64, 65].flatMap((key, bar) => [bar ? 48 : 0, 0x92, key, 90, 48, 0x82, key, 0])),
    ...chunk(...[0, 1, 2, 3].flatMap((bar) => [bar ? 72 : 0, 0x99, 36, 100, 24, 0x89, 36, 0]))]);

test('Import MIDI: an exported pattern comes back the same, unplaced, under a free name', async ({ page }) => {
    await openApp(page);
    await seed(page);
    await page.locator('.dock-tab-pianoroll').click();
    const dl = page.waitForEvent('download');
    await menu(page, '#menu-export-midi');
    const buffer = readFileSync(await (await dl).path());

    await page.evaluate(() => window.__opProject.update((p) => { p.bpm = 90; }, 'e2e'));
    await pick(page, 'whatever.mid', buffer);
    const dialog = dialogOf(page);
    await expect(dialog.getByLabel('One pattern')).toBeChecked();       // there is but one instrument
    await expect(dialog).toContainText('Riff — 1 bar, 2 notes');
    await expect(dialog.locator('.import-midi-tempo:visible')).toHaveText("Set the tempo to the file's 120 BPM (now 90)");
    await dialog.locator('.import-into-go').click();
    await expect(dialog).toHaveCount(0);

    const [a, b] = await patterns(page);
    expect([a.name, b.name]).toEqual(['Riff', 'Riff (2)']);
    expect(b).toEqual({ ...a, name: 'Riff (2)' });
    const project = await page.evaluate(() => ({ bpm: window.__opProject.get().bpm, clips: window.__opProject.getSection().clips.length }));
    expect(project).toEqual({ bpm: 90, clips: 1 });      // the tempo only when asked for
});

test('Import MIDI: one instrument of several as a pattern; drums land on the kit\'s keys', async ({ page }) => {
    await openApp(page);
    await pick(page, 'song.MID', SONG);
    const dialog = dialogOf(page);
    await dialog.getByLabel('One pattern').check();
    await dialog.locator('.import-midi-one').getByLabel('Drums').check();
    await dialog.locator('.import-midi-tempo:visible').click();
    await dialog.locator('.import-into-go').click();
    expect(await patterns(page)).toEqual([{ name: 'song', measures: 4, notes: [0, 16, 32, 48].map((s) => [36, s, 4]) }]);
    expect(await page.evaluate(() => window.__opProject.getBpm())).toBe(100);
});

test('Import MIDI: the whole file as a section, and one Undo takes it back', async ({ page }) => {
    await openApp(page);
    const before = await page.evaluate(() => window.__opProject.get().sections.length);
    await pick(page, 'my song.mid', SONG);
    const dialog = dialogOf(page);
    await expect(dialog.getByLabel('A new section, with tracks')).toBeChecked();
    await expect(dialog.locator('.import-midi-line')).toHaveCount(3);
    await dialog.getByLabel('Name of Lead').fill('Flute');
    await expect(dialog.locator('.import-into-go')).toHaveText('Import 3 tracks');
    await dialog.locator('.import-into-go').click();

    const got = () => page.evaluate(() => {
        const p = window.__opProject.get(), s = window.__opProject.getSection();
        const track = (id) => p.tracks.find((t) => t.id === id).name;
        return {
            tracks: p.tracks.map((t) => [t.slot, t.name, t.engine || 'dx7']), section: [s.name, s.bpm, p.sections.length], project: p.bpm,
            clips: s.clips.map((c) => [track(c.trackId), p.patterns[c.patternId].name, p.patterns[c.patternId].measures, c.startCol, c.repeats]),
        };
    });
    expect(await got()).toEqual({
        tracks: [[0, 'Bass', 'dx7'], [1, 'Flute', 'dx7'], [2, 'Drums', 'percussion']], section: ['my song', 100, before + 1], project: 120,
        clips: [['Bass', 'MYSONG1_1', 1, 0, 4], ['Flute', 'MYSONG2_1', 4, 0, 1], ['Drums', 'MYSONG3_1', 1, 0, 4]],
    });
    await expect(page.locator('.voicebank-name', { hasText: 'Flute' })).toHaveCount(1);
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await got()).tracks).toEqual([]);
    expect(await page.evaluate(() => [window.__opProject.get().sections.length, window.__opProject.listPatterns().length])).toEqual([before, 0]);
});

test('Import MIDI: parts without a name of their own get the standard one', async ({ page }) => {
    await openApp(page);
    // One track with everything in it, called after the song.
    const buffer = Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 24,
        ...chunk(...named('My Song'), 0, 0xc0, 9, 0, 0xc1, 33, 0, 0x90, 72, 90, 0, 0x91, 40, 90, 0, 0x99, 36, 90, 24, 0x80, 72, 0, 0, 0x81, 40, 0, 0, 0x89, 36, 0)]);
    await pick(page, 'x.mid', buffer);
    const values = (cls) => dialogOf(page).locator(cls).evaluateAll((els) => els.map((e) => e.value));
    expect(await values('.import-midi-name')).toEqual(['Glockenspiel', 'Electric Bass (finger)', 'Drums']);
    expect(await values('.import-midi-look:not([hidden]) .import-midi-term')).toEqual(['Glockenspiel', 'Electric Bass (finger)']);
});

test('Import MIDI: leave out, merge, and what a track cannot take', async ({ page }) => {
    await openApp(page);
    await pick(page, 'song.mid', SONG);
    const dialog = dialogOf(page);
    const slot = (name) => dialog.getByLabel('Track for ' + name);
    await slot('Lead').selectOption('0');               // beside the Bass
    await expect(dialog.getByLabel('Name of Lead')).toBeDisabled();
    await expect(slot('Drums').locator('option[value="0"]')).toBeDisabled();
    await expect(slot('Drums').locator('option[value="1"]')).toBeEnabled();
    await slot('Drums').selectOption('');
    await dialog.locator('.import-into-go').click();
    const notes = await page.evaluate(() => {
        const p = window.__opProject.get();
        return [p.tracks.map((t) => t.name), Object.values(p.patterns).map((x) => x.notes.map((n) => [n.midi, n.start]))];
    });
    expect(notes).toEqual([['Bass'], [[[40, 0], [60, 0], [40, 16], [62, 16], [40, 32], [64, 32], [40, 48], [65, 48]]]]);

    // Again: the Bass has a patch, so the drums cannot go there.
    await pick(page, 'song.mid', SONG);
    await expect(slot('Bass').locator('option[value="0"]')).toHaveText('1 · Bass');
    await expect(slot('Drums').locator('option[value="0"]')).toBeDisabled();
    await expect(slot('Bass')).toHaveValue('1');
});

test('Import MIDI: a patch for an instrument, found in Shared by its name', async ({ page }) => {
    test.skip(REAL, 'the names of the voices are the stand-in’s');
    await open(page, standIn());
    await page.evaluate(async () => {
        const { createShareApi } = await import('/html/components/share-api.js');
        const { patchDocument } = await import('/html/components/share-model.js');
        const { makeInitVoice } = await import('/html/components/syx-builder.js');
        const api = createShareApi();
        await api.createAccount();
        await api.setName({ alias: 'Kompadre', color: '#e94560' });         // the codebook as well
        const voice_data = btoa(String.fromCharCode(...makeInitVoice()));
        await api.publish({ name: 'Bass Drone', author: 'Ann', tags: ['deep'], declare: true, doc: patchDocument({ voice_data }, 'Bass Drone') });
    });
    await pick(page, 'song.mid', SONG);
    const dialog = dialogOf(page);
    const find = (name) => dialog.getByLabel('Find a patch for ' + name);
    await expect(find('Drums')).toBeHidden();
    await find('Bass').click();
    const finder = dialog.locator('.patch-finder');
    const term = (name) => dialog.getByLabel('What to look for in Shared for ' + name);
    await expect(term('Bass')).toHaveValue('Bass');
    await expect(finder.locator('.patch-finder-row')).toHaveCount(36);       // the codebook's and Ann's
    await expect(finder.locator('.patch-finder-row', { hasText: 'Bass Drone' })).toContainText('by Ann · deep');
    await term('Bass').fill('bass 07');
    await expect(finder.locator('.patch-finder-name').first()).toHaveText('BASS 07');
    const play = finder.locator('.project-card-play').first();
    await play.click();
    await expect(play).toBeEnabled();
    await finder.locator('.patch-finder-use').first().click();
    await expect(finder).toHaveCount(0);
    await expect(dialog.locator('.import-midi-patch:visible')).toHaveText('♪ BASS 07 ✕');

    // Nothing like a Lead there; another word, and then not that one either.
    await dialog.getByLabel('Name of Lead').fill('Track 9: Flute');
    await expect(term('Lead')).toHaveValue('Track 9: Flute');                      // it follows the name
    await expect(finder).toHaveCount(0);
    await term('Lead').press('Enter');
    await expect(finder.locator('.patch-finder-status')).toHaveText('Nothing like that in Shared.');
    await term('Lead').fill('deep');
    await finder.locator('.patch-finder-use').click();
    await dialog.locator('.import-midi-patch', { hasText: 'Bass Drone' }).click();
    await expect(dialog.locator('.import-midi-patch:visible')).toHaveCount(1);

    // On the Bass's track the Lead has no patch of its own.
    await dialog.getByLabel('Track for Lead').selectOption('0');
    await expect(find('Lead')).toBeDisabled();
    await expect(term('Lead')).toBeDisabled();
    await dialog.getByLabel('Name of Bass').fill('Low');
    await expect(term('Bass')).toHaveValue('bass 07');                      // the user's words stay
    await dialog.getByLabel('Name of Bass').fill('Bass');
    await dialog.getByLabel('Track for Lead').selectOption('1');
    await dialog.locator('.import-into-go').click();

    const got = () => page.evaluate(() => {
        const p = window.__opProject.get();
        return {
            tracks: p.tracks.map((t) => [t.name, t.voiceData ? atob(t.voiceData).slice(118).trim() : null, t.patchId ? p.patches[t.patchId].name : null]),
            containers: Object.values(p.canvas.containers || {}).map((c) => [c.name, c.patchIds.map((id) => p.patches[id].name)]),
        };
    });
    const { tracks, containers } = await got();
    expect(tracks[0]).toEqual(['Bass', 'BASS 07', 'BASS 07']);
    expect(tracks[1][2]).toBe(null);
    expect(containers).toEqual([['DOWNLOADED', ['BASS 07']]]);
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await got()).tracks).toEqual([]);         // still one step
});

test('Import MIDI: a file that is none says so', async ({ page }) => {
    await openApp(page);
    await pick(page, 'not.mid', Buffer.from('hello there, no music here'));
    await expect(page.locator('#error-message')).toHaveText('That file is not a MIDI file.');
});
