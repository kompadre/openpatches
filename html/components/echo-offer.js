// The delay the matcher found on an imported sound, offered to the project.
//
// The matcher takes a clear delay off the recording before it matches, so
// the patches come back dry and the settings come back beside them, as
// `echo` in the job's result. Dropping them silently would lose half of
// what was imported; applying them silently would change a delay the whole
// project shares. So the finished import says what was found, and asks.
//
// Time and feedback are the project's (one delay line in the engine); the
// mix belongs to the tracks that play a patch from this import.

import { FX_RANGES, FX_GLOBAL_RANGES } from '../synth/fx-params.js';
import { canvasStore, patchStore, voiceKey } from './patch-model.js';

const inRange = (v, r) => Math.max(r.min, Math.min(r.max, v));

/** The found delay as the project's own fields, or null if there is none. */
export function echoSettings(echo) {
    const { time_ms: time, feedback, mix } = echo || {};
    if (![time, feedback, mix].every(Number.isFinite) || time <= 0 || mix <= 0) return null;
    return {
        delayTime: Math.round(inRange(time, FX_GLOBAL_RANGES.FX_G_DELAY_TIME)),
        delayFeedback: inRange(feedback, FX_GLOBAL_RANGES.FX_G_DELAY_FEEDBACK),
        delayMix: inRange(mix, FX_RANGES.FX_DELAY_MIX),
    };
}

/** The tracks playing a patch from this container, renamed copies included. */
function tracksOf(project, containerId) {
    const ctr = canvasStore.getContainer(containerId);
    const ids = new Set((ctr && ctr.patchIds) || []);
    const keys = new Set([...ids].map(id => patchStore.get(id)).filter(Boolean)
        .map(p => voiceKey(p.voice_data)).filter(Boolean));
    return project.tracks.filter(t => t.voiceData && t.fx
        && (ids.has(t.patchId) || keys.has(voiceKey(t.voiceData))));
}

const names = (tracks) => tracks.map(t => t.name).join(', ');

/**
 * Put the delay on the tracks that play this import. Asks first when
 * another track's delay would change with it.
 *
 * @returns {string|null} what happened, for the user; null if they declined
 */
export function applyEcho({ session, containerId, settings, ask }) {
    const project = session.get();
    if (!project) return null;
    const mine = new Set(tracksOf(project, containerId));
    if (mine.size === 0) return 'Put one of these patches on a track first';
    const changes = project.fx.delayTime !== settings.delayTime
        || project.fx.delayFeedback !== settings.delayFeedback;
    const others = changes ? project.tracks.filter(t => !mine.has(t) && t.fx && t.fx.delay) : [];
    if (others.length && !ask(`All tracks share one delay, so this also changes it on: ${names(others)}. Apply?`)) return null;
    session.update((p) => {
        p.fx.delayTime = settings.delayTime;
        p.fx.delayFeedback = settings.delayFeedback;
        for (const t of mine) {
            t.fx.delay = true;
            t.fx.delayMix = settings.delayMix;
        }
    }, 'voicebank-fx', 'tracks');
    return `On: ${names([...mine])}`;
}

/** The line in the finished import, or null when no delay was found. */
export function renderEchoOffer({ echo, containerId, session, appendLog }) {
    const settings = echoSettings(echo);
    if (!settings || !session) return null;
    const percent = (v) => `${Math.round(v * 100)}%`;

    const row = document.createElement('div');
    row.className = 'echo-offer';
    const text = document.createElement('span');
    text.className = 'echo-offer-text';
    text.textContent = `Delay found: ${settings.delayTime} ms, feedback ${percent(settings.delayFeedback)}, `
        + `mix ${percent(settings.delayMix)}. The patches are without it.`;
    row.appendChild(text);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'echo-offer-apply';
    btn.textContent = 'Apply';
    btn.title = 'Switch this delay on for the tracks that play one of these patches';
    row.appendChild(btn);

    const note = document.createElement('span');
    note.className = 'echo-offer-note';
    note.setAttribute('role', 'status');
    row.appendChild(note);

    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const said = applyEcho({ session, containerId, settings, ask: (q) => window.confirm(q) });
        if (!said) return;
        note.textContent = said;
        if (appendLog) appendLog(`[delay] ${said}`);
    });
    return row;
}
