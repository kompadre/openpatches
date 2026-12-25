// Import .WAV with a recording of several sounds: pick one, change its edges,
// and only that piece is uploaded. A single short sound skips the dialog.
import { test, expect, openApp } from './fixtures.js';
import { decodeWav } from '../html/components/patch.js';

const RATE = 22050;

/** Plucks `[at, hz]`, half a second each, as a 16-bit mono .wav. */
function wav(seconds, notes) {
    const n = Math.round(seconds * RATE);
    const buf = Buffer.alloc(44 + n * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
    buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
    buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
    for (const [at, hz] of notes) {
        for (let i = 0; i < RATE / 2; i++) {
            const t = i / RATE;
            const s = Math.min(1, t / 0.002) * Math.exp(-6 * t) * Math.sin(2 * Math.PI * hz * t);
            buf.writeInt16LE(Math.round(20000 * s), 44 + (Math.round(at * RATE) + i) * 2);
        }
    }
    return buf;
}

const THREE = wav(6, [[0.5, 220], [2, 330], [3.5, 440]]);

/** Answers /api/probe and keeps what was uploaded: `{name, seconds}` each. */
async function fakeServer(page) {
    const uploads = [];
    await page.route('**/api/probe', async (route) => {
        const body = route.request().postDataBuffer();
        const head = body.toString('latin1');
        const from = head.indexOf('RIFF');
        const bytes = body.subarray(from, from + 8 + body.readUInt32LE(from + 4));
        const { samples, sampleRate } = decodeWav(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
        uploads.push({ name: /filename="([^"]+)"/.exec(head)[1], seconds: samples.length / sampleRate, sampleRate });
        await route.fulfill({ json: { midi_note: 57, root_note: 'A3' } });
    });
    return uploads;
}

const pick = (page, name, buffer) => page.setInputFiles('#wav-input', { name, mimeType: 'audio/wav', buffer });

/** Drags across a canvas; positions are fractions of its width. */
async function drag(page, canvas, from, to) {
    const box = await canvas.boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + from * box.width, y);
    await page.mouse.down();
    await page.mouse.move(box.x + (from + to) / 2 * box.width, y, { steps: 4 });
    await page.mouse.move(box.x + to * box.width, y, { steps: 4 });
    await page.mouse.up();
}

test('one short sound goes straight through', async ({ page }) => {
    const uploads = await fakeServer(page);
    await openApp(page);
    await pick(page, 'pluck.wav', wav(1, [[0.1, 220]]));
    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0]).toEqual({ name: 'pluck.wav', seconds: 1, sampleRate: RATE });
    await expect(page.locator('.wav-cutter')).toHaveCount(0);
});

test('pick a found sound; only that piece is uploaded', async ({ page }) => {
    const uploads = await fakeServer(page);
    await openApp(page);
    await pick(page, 'three.wav', THREE);
    const info = page.locator('.wav-cutter-info');
    await expect(info).toContainText('Sound 1 of 3');

    const box = await page.locator('.wav-cutter-overview').boundingBox();
    await page.mouse.click(box.x + 2.2 / 6 * box.width, box.y + 20);
    await expect(info).toContainText('Sound 2 of 3');
    await page.keyboard.press('ArrowRight');
    await expect(info).toContainText('Sound 3 of 3');
    expect(uploads, 'nothing is sent before Import').toEqual([]);

    await page.locator('.wav-cutter-import').click();
    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0].name).toBe('three #3.wav');
    expect(uploads[0].seconds).toBeGreaterThan(0.4);
    expect(uploads[0].seconds).toBeLessThan(0.8);
    await expect(page.locator('.wav-cutter')).toHaveCount(0);
});

test('the end can be dragged past the next sounds', async ({ page }) => {
    const uploads = await fakeServer(page);
    await openApp(page);
    await pick(page, 'three.wav', THREE);
    const info = page.locator('.wav-cutter-info');
    const [, end] = /–([\d.]+) s/.exec(await info.textContent());
    await drag(page, page.locator('.wav-cutter-overview'), Number(end) / 6, 4.5 / 6);
    await expect(info).toContainText(/–4\.\d+ s/);
    await expect(info).toContainText('Only the first 2 seconds');
    await page.locator('.wav-cutter-import').click();
    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0].name).toBe('three #1.wav');
    expect(uploads[0].seconds).toBeGreaterThan(3.8);
});

test('held at the side of the close-up, an edge keeps going', async ({ page }) => {
    await openApp(page);
    await pick(page, 'three.wav', THREE);
    const info = page.locator('.wav-cutter-info');
    const endOf = async () => Number(/–([\d.]+) s/.exec(await info.textContent())[1]);
    const before = await endOf();
    const box = await page.locator('.wav-cutter-closeup').boundingBox();
    const [, from] = /: ([\d.]+)–/.exec(await info.textContent());
    const room = Math.max(0.05, (before - from) * 0.15);
    const left = Math.max(0, from - room);
    await page.mouse.move(box.x + (before - left) / (before + room - left) * box.width, box.y + 50);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 20, box.y + 50, { steps: 5 });
    await expect.poll(endOf).toBeGreaterThan(before + 1);
    await page.mouse.up();
});

test('mark a stretch by hand', async ({ page }) => {
    const uploads = await fakeServer(page);
    await openApp(page);
    await pick(page, 'three.wav', THREE);
    await drag(page, page.locator('.wav-cutter-overview'), 4.4 / 6, 5.4 / 6);
    await expect(page.locator('.wav-cutter-info')).toContainText('Marked by hand: 4.4');
    await page.locator('.wav-cutter-import').click();
    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0].name).toMatch(/^three 4\.4\ds\.wav$/);
    expect(uploads[0].seconds).toBeCloseTo(1, 1);
});

test('Space plays the selection and not the song; Escape sends nothing', async ({ page }) => {
    const uploads = await fakeServer(page);
    await openApp(page);
    await pick(page, 'three.wav', THREE);
    const play = page.locator('.wav-cutter-play');
    await expect(play).toHaveText('Play');
    await page.keyboard.press('Space');
    await expect(play).toHaveText('Stop');
    await expect(page.locator('.transport-stop'), 'the song does not start').toBeDisabled();
    await expect(play, 'stops by itself at the end').toHaveText('Play');
    await page.keyboard.press('Escape');
    await expect(page.locator('.wav-cutter')).toHaveCount(0);
    expect(uploads).toEqual([]);
    // Picking the same file again works.
    await pick(page, 'three.wav', THREE);
    await expect(page.locator('.wav-cutter')).toBeVisible();
});
