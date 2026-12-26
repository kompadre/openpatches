// Plays a shared project before it is opened: the piece rendered by the
// worker behind Export Piece to .WAV, so it sounds as its author hears it,
// tempo and effects included, and the open project's engine is not touched.
// (The project shelf's audition is something else: one section, on the open
// project's clock, to hear whether the two go together.)

import { pieceJob, wavHeader } from './piece-render.js';
import { firstSection } from './audition.js';
import { createProject } from '../components/project-model.js';

/** Enough to judge a piece by, and a limit on what a stranger's file may cost. */
const MAX_SECONDS = 5 * 60;

const startWorker = () => new Worker(new URL('./piece-worker.js', import.meta.url), { type: 'module' });

/**
 * @param {function} soundOf     audio-manager's
 * @param {function} playFile    audio-manager's: plays an <audio>, stoppable by the emergency stop
 * @param {function} trackSound  audio-manager's
 */
export function createSharedPreview({ soundOf, playFile, trackSound, createWorker = startWorker }) {
    const subscribers = new Set();
    let current = null;      // { id, phase: 'rendering'|'playing', end }

    function set(next) {
        current = next;
        for (const fn of [...subscribers]) fn(api.state());
    }

    function jobFor(body) {
        const job = pieceJob(body, soundOf, { maxSeconds: MAX_SECONDS });
        if (job.notes.some(n => n.type === 'on')) return job;
        // Nothing placed in the piece: its first section instead.
        const section = firstSection(body);
        return section && pieceJob(createProject({ ...body, arrangement: [{ sectionId: section.id }] }), soundOf, { maxSeconds: MAX_SECONDS });
    }

    const api = {
        /** Resolves when it plays, or was stopped before that. Throws when it cannot. */
        play(id, body) {
            api.stop();
            const job = jobFor(body);
            if (!job || !job.notes.some(n => n.type === 'on')) return Promise.reject(new Error('There is nothing to play in it.'));
            return new Promise((resolve, reject) => {
                const worker = createWorker();
                const me = { id, phase: 'rendering', end: null };
                const untrack = trackSound(() => me.end());
                me.end = () => {
                    worker.terminate();
                    untrack();
                    if (current === me) set(null);
                    resolve();
                };
                const fail = (message) => { reject(new Error(message)); me.end(); };
                worker.onerror = (e) => fail(e.message || 'The renderer did not start.');
                worker.onmessage = ({ data }) => {
                    if (data.type === 'progress') return;
                    if (data.type === 'error') { fail(data.error); return; }
                    worker.terminate();
                    untrack();
                    const url = URL.createObjectURL(new Blob([wavHeader(data.length), ...data.chunks], { type: 'audio/wav' }));
                    const audio = new Audio(url);
                    let over = false;
                    const ended = () => {
                        if (over) return;
                        over = true;
                        URL.revokeObjectURL(url);
                        if (current === me) set(null);
                    };
                    audio.addEventListener('ended', ended);
                    audio.addEventListener('error', ended);
                    me.end = () => { audio.pause(); ended(); };
                    me.phase = 'playing';
                    set(me);
                    playFile(audio).then(resolve, (e) => {
                        ended();
                        // Stopped before the first sample: not an error.
                        if (e && e.name === 'AbortError') resolve(); else reject(e);
                    });
                };
                set(me);
                worker.postMessage(job);
            });
        },

        stop() { if (current) current.end(); },

        /** `null`, or `{ id, phase }`. */
        state: () => (current ? { id: current.id, phase: current.phase } : null),

        subscribe(fn) {
            subscribers.add(fn);
            return () => subscribers.delete(fn);
        },
    };
    return api;
}
