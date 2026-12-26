// A delay found on an imported WAV: the finished import offers it, and
// Apply switches it on for the track that plays one of its patches.
import { test, expect, openApp, openPatchesTab } from './fixtures.js';

async function finishedImport(page, echo) {
    await page.evaluate(async (echo) => {
        const { Job } = await import('/html/components/job.js');
        const cv = await import('/html/components/canvas.js');
        const voice = (n) => btoa(String.fromCharCode(n).repeat(128));
        const job = Job.create({ fileName: 'pluck.wav' });
        const ctr = cv.addContainer('pluck', { jobId: job.id });
        Object.assign(job, {
            status: 'completed', containerId: ctr.id, probeData: { root_note: 'C3' },
            resultData: { status: 'completed', midi_note: 48, echo, matches: [{ rank: 1, algorithm: 5, feedback: 0, voice_data: voice(1) }] },
        });
        job.save();
        job.complete({ appendLog() {} });
    }, echo);
    await openPatchesTab(page);
}


test('the found delay is offered and applied', async ({ page }) => {
    await openApp(page);
    await finishedImport(page, { time_ms: 300, feedback: 0.36, mix: 0.28 });
    const offer = page.locator('.echo-offer');
    await expect(offer).toContainText('300 ms, feedback 36%, mix 28%');

    await offer.locator('.echo-offer-apply').click();
    await expect(offer.locator('.echo-offer-note')).toContainText('on a track first');

    const row = page.locator('.patch-assign').first().locator('xpath=ancestor::*[.//*[contains(@class,"patch-assign")]][1]');
    await row.locator('.patch-assign').click();
    await page.locator('.patch-assign-pop .patch-assign-slot').nth(1).click();
    await page.locator('.echo-offer-apply').click();
    await expect(page.locator('.echo-offer-note')).toContainText('On:');
    const strip = page.locator('.voicebank-fx.on');
    if (!(await page.locator('.voicebank').isVisible())) await page.locator('.dock-tab-mixer').click();
    await expect(strip).toHaveCount(1);
});

test('no delay found, no offer', async ({ page }) => {
    await openApp(page);
    await finishedImport(page, undefined);
    await expect(page.locator('.patch-assign').first()).toBeVisible();
    await expect(page.locator('.echo-offer')).toHaveCount(0);
});
