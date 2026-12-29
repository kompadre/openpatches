// File → Export → Piece to .WAV: the dialog around the offline render.
//
// Resolves to `{name, seconds, remarks}` once the file is handed to the
// browser, or null when it was cancelled. The dialog closes by itself unless
// there is something to say about the result.

import { openModal, el } from './modal.js';
import { downloadBlob, safeFilename } from './download.js';
import { pieceJob, wavHeader, SAMPLE_RATE } from '../synth/piece-render.js';

/** What the person should know about a finished export, as sentences. */
export function exportRemarks(project, job, result) {
    const remarks = [];
    if (job.cut) {
        remarks.push('The piece had not ended after 20 minutes, so the export stops there. '
            + 'A jump in the Tracker probably keeps a section going round.');
    }
    if (result.clipped > 0) {
        const loudest = project.tracks
            .filter(t => result.peaks[t.slot] > 0)
            .sort((a, b) => result.peaks[b.slot] - result.peaks[a.slot])
            .slice(0, 2)
            .map(t => t.name || `Track ${t.slot + 1}`);
        remarks.push(`The mix is too loud in places and distorts, in playback too. Loudest: ${loudest.join(' and ')}.`);
    }
    return remarks;
}

/**
 * @param {object} project
 * @param {function} soundOf  audio-manager's
 * @throws when there is nothing to export or the render fails
 */
export function exportPiece(project, soundOf) {
    const job = pieceJob(project, soundOf);
    if (!job.notes.some(n => n.type === 'on')) {
        return Promise.reject(new Error('The piece has no notes to export'));
    }
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('../synth/piece-worker.js', import.meta.url), { type: 'module' });
        let outcome = null;
        let bar, line, button;
        const modal = openModal('Export Piece to .WAV', (body, close, dialog) => {
            dialog.classList.add('piece-export');
            bar = el('progress');
            bar.max = 1;
            bar.value = 0;
            line = el('p', 'piece-export-line', 'Rendering…');
            button = el('button', 'piece-export-close', 'Cancel');
            button.addEventListener('click', close);
            body.append(bar, line, button);
        }, {
            onClose() {
                worker.terminate();
                resolve(outcome);
            },
        });
        const fail = (message) => {
            reject(new Error(message));     // first: closing would resolve
            modal.close();
        };
        worker.onerror = (e) => fail(e.message || 'the renderer did not start');
        worker.onmessage = ({ data }) => {
            if (data.type === 'progress') { bar.value = data.done; return; }
            if (data.type === 'error') { fail(data.error); return; }
            const name = safeFilename(project.name, { fallback: 'piece', strip: 'wav' }) + '.wav';
            const blob = new Blob([wavHeader(data.length), ...data.chunks], { type: 'audio/wav' });
            if (!downloadBlob(name, blob)) { fail('this browser cannot download files'); return; }
            outcome = { name, seconds: data.length / SAMPLE_RATE, remarks: exportRemarks(project, job, data) };
            if (outcome.remarks.length === 0) { modal.close(); return; }
            bar.remove();
            line.textContent = `Saved as ${name}. ${outcome.remarks.join(' ')}`;
            button.textContent = 'Close';
        };
        worker.postMessage(job);
    });
}
