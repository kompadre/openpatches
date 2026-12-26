// Emergency Stop, both Panic buttons and a hidden page have to end every kind
// of sound at once: a running song, an engine note, a WAV file and the tuning
// fork. They live in four different places, and only the engine used to stop.
import { test, expect, openApp } from './fixtures.js';

const AUDIO_MANAGER = '/html/synth/audio-manager.js';

// One operator at full level that never decays, on the preview channel.
function drone() {
    const v = new Uint8Array(128);
    for (let op = 0; op < 6; op++) v.set([99, 99, 99, 99, 0, 0, 0, 0], op * 17);
    v.set([99, 99, 99, 99, 99, 99, 99, 99, 0, 0, 0, 0, 56, 0, 99, 2, 0], 85);
    v.set([99, 99, 99, 99, 50, 50, 50, 50, 31, 0, 35, 0, 0, 0, 0, 24], 102);
    return Buffer.from(v).toString('base64');
}

async function makeNoise(page) {
    await openApp(page);
    await page.locator('.keyboard .key.white').nth(7).click();
    await expect(page.locator('#audio-status')).toHaveClass(/audio-ready/, { timeout: 10_000 });
    await page.evaluate(async ([url, voice]) => {
        const m = await import(url);
        const roll = [...document.querySelectorAll('*')].find((e) => e._pianoroll)._pianoroll;
        const s = window.__stop = { transport: roll.getTransport(), loudest: 0, forkStopped: false };
        s.transport.startRecording();   // runs without any notes on the grid
        m.playNoteRealtime(voice, 60);
        m.onMeters((f) => { s.loudest = Math.max(s.loudest, f.master); });
        const rate = 8000;
        const wav = new DataView(new ArrayBuffer(44 + rate * 60));
        [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']].forEach(([at, t]) => [...t].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0))));
        wav.setUint32(4, 36 + rate * 60, true); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
        wav.setUint32(24, rate, true); wav.setUint32(28, rate, true); wav.setUint16(32, 1, true); wav.setUint16(34, 8, true); wav.setUint32(40, rate * 60, true);
        s.audio = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
        await m.playFile(s.audio);
        m.trackSound(() => { s.forkStopped = true; });
    }, [AUDIO_MANAGER, drone()]);
    await expect.poll(() => sounding(page)).toEqual({ song: true, wav: true, fork: true, engine: true });
}

/** What is sounding right now; the engine is measured over a quarter second. */
async function sounding(page) {
    return page.evaluate(async () => {
        const s = window.__stop;
        s.loudest = 0;
        await new Promise((r) => setTimeout(r, 250));
        return { song: s.transport.isRunning(), wav: !s.audio.paused, fork: !s.forkStopped, engine: s.loudest > 0.01 };
    });
}
const SILENCE = { song: false, wav: false, fork: false, engine: false };

test.describe('stopping everything', () => {
    for (const id of ['menu-emergency-stop', 'menu-midi-panic']) {
        test(`#${id}`, async ({ page }) => {
            await makeNoise(page);
            await page.evaluate((button) => document.getElementById(button).click(), id);
            await expect.poll(() => sounding(page)).toEqual(SILENCE);
        });
    }

    test('a hidden page, after a few seconds; the audio works again when it is back', async ({ page }) => {
        await makeNoise(page);
        const setVisibility = (state) => page.evaluate((value) => {
            Object.defineProperty(document, 'visibilityState', { value, configurable: true });
            document.dispatchEvent(new Event('visibilitychange'));
        }, state);
        await setVisibility('hidden');
        expect((await sounding(page)).engine).toBe(true);
        await expect.poll(() => sounding(page), { timeout: 9000 }).toEqual(SILENCE);
        await setVisibility('visible');
        await expect.poll(() => page.evaluate((url) => import(url).then((m) => m.getState()), AUDIO_MANAGER)).toBe('ready');
        expect((await sounding(page)).engine, 'the old note came back').toBe(false);
    });
});
