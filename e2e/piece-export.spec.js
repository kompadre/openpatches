// File → Export Piece to .WAV: the worker, the dialog and the download. What
// ends up in the file note by note is test/piece-render.test.js.

import { test, expect, openApp } from './fixtures.js';
import { readFileSync } from 'node:fs';

/** One track, one bar with a note on beats 1 and 3, `repeats` times over. */
async function seed(page, { repeats = 1, notes = true, volume = 100 } = {}) {
    await page.evaluate(async ([reps, withNotes, vol]) => {
        const M = await import('/html/components/project-model.js');
        const v = new Uint8Array(128);
        for (let op = 0; op < 6; op++) v.set([99, 99, 99, 99, 0, 0, 0, 0], op * 17);
        v.set([99, 99, 99, 99, 99, 99, 99, 0, 0, 0, 0, 0, 56, 0, 90, 2, 0], 85);
        v.set([99, 99, 99, 99, 50, 50, 50, 50, 31, 0, 35, 0, 0, 0, 0, 24], 102);
        const pattern = window.__opProject.createPattern({
            name: 'Beat', measures: 1,
            notes: withNotes ? [{ midi: 60, start: 0, dur: 4 }, { midi: 67, start: 8, dur: 4 }] : [],
        }, 'e2e');
        window.__opProject.update((project, section) => {
            project.name = 'My song';
            project.bpm = 120;
            const track = M.createTrack({ name: 'Keys', slot: 0, volume: vol, voiceData: btoa(String.fromCharCode(...v)) });
            project.tracks.push(track);
            M.addClip(project, section, { trackId: track.id, patternId: pattern.id, startCol: 0 });
            project.arrangement[0].repeats = reps;
        }, 'e2e');
    }, [repeats, notes, volume]);
}

async function start(page) {
    await page.locator('.menu-item[data-menu="file"] .menu-label').click();
    await page.locator('#menu-export-wav').click();
}

test('the piece comes out as a WAV file, without starting playback', async ({ page }) => {
    await openApp(page);
    await seed(page, { repeats: 2 });
    const dl = page.waitForEvent('download');
    await start(page);
    const download = await dl;
    expect(download.suggestedFilename()).toBe('My song.wav');
    await expect(page.locator('.piece-export')).toHaveCount(0);

    const wav = readFileSync(await download.path());
    expect(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 12)).toBe('RIFFWAVE');
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
    const loud = (from, to) => {
        let top = 0;
        for (let i = Math.round(from * 44100); i < to * 44100; i++) top = Math.max(top, Math.abs(wav.readInt16LE(44 + i * 2)));
        return top;
    };
    // Two passes of two seconds: a note on 0, 1, 2 and 3 s, half a second each.
    const seconds = (wav.length - 44) / 88200;
    expect(seconds).toBeGreaterThan(3.99);
    expect(seconds).toBeLessThan(4.5);
    for (const beat of [0, 1, 2, 3]) {
        expect(loud(beat + 0.01, beat + 0.4)).toBeGreaterThan(1000);
        expect(loud(beat + 0.6, beat + 0.95)).toBeLessThan(5);
    }
    await expect(page.locator('#audio-status')).not.toHaveClass(/audio-ready/);
});

test('Cancel stops a long one and saves nothing', async ({ page }) => {
    await openApp(page);
    // About 19 minutes: long enough to still be rendering when Cancel comes.
    await seed(page, { repeats: 64 });
    await page.evaluate(() => window.__opProject.update((project) => {
        project.bpm = 40;
        const [entry] = project.arrangement;
        project.arrangement.push({ ...entry, id: 'again1' }, { ...entry, id: 'again2' });
    }, 'e2e'));
    let downloads = 0;
    page.on('download', () => { downloads++; });
    await start(page);
    const bar = page.locator('.piece-export progress');
    await expect.poll(() => bar.evaluate((b) => b.value)).toBeGreaterThan(0);
    await page.locator('.piece-export-close').click();
    await expect(page.locator('.piece-export')).toHaveCount(0);
    await page.waitForTimeout(6000);        // longer than the rest would have taken
    expect(downloads).toBe(0);
    await expect(page.locator('#log')).toHaveValue(/WAV export cancelled/);
});

test('an empty piece says so', async ({ page }) => {
    await openApp(page);
    await seed(page, { notes: false });
    await start(page);
    await expect(page.locator('body')).toContainText('The piece has no notes to export');
    await expect(page.locator('.piece-export')).toHaveCount(0);
});
