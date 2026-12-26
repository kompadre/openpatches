// Renders one piece with an engine of its own, off the page's thread, so the
// page stays usable and playback goes on. One job per worker: the page sends
// it, reads the answers, and terminates the worker — also to cancel.
//
//   IN:  the job of piece-render.js pieceJob()
//   OUT: { type: 'progress', done } | { type: 'done', chunks, length, clipped, peaks } | { type: 'error', error }

import { renderPiece } from './piece-render.js';

self.onmessage = async (e) => {
    try {
        const wasm = await fetch(new URL('./wasm/msfa.wasm', import.meta.url));
        if (!wasm.ok) throw new Error('The synth could not be loaded (' + wasm.status + ')');
        const nothing = () => 0;
        const { instance } = await WebAssembly.instantiate(await wasm.arrayBuffer(), {
            wasi_snapshot_preview1: {
                fd_close: nothing, fd_fdstat_get: nothing, fd_seek: nothing, fd_write: nothing,
                poll_oneoff: nothing, proc_exit: () => {}, clock_time_get: nothing,
            },
            env: { emscripten_notify_memory_growth: () => {} },
        });
        const result = renderPiece(instance.exports, e.data, (done) => self.postMessage({ type: 'progress', done }));
        self.postMessage({ type: 'done', ...result }, result.chunks.map(c => c.buffer));
    } catch (err) {
        self.postMessage({ type: 'error', error: err.message });
    }
};
