// The patches last dealt with, newest first: put on a track, heard, opened in
// the editor, made there or downloaded — the shortcuts behind the patch name on
// a Mixer strip. One at a time: a whole container, played or added, would leave
// nothing else on the list. Each carries its voice, so it works in any
// project, whether or not the patch lives there. Kept in this browser, not in
// the project: it is about what you reach for, not about the song.

import { voiceKey } from './patch-model.js';
import { normalizeVoiceData } from './project-model.js';

const KEY = 'openpatches_recent_patches';
export const RECENT_MAX = 10;

/** A clean record out of anything, or null if there is no voice in it. */
function record(p) {
    const voiceData = p && normalizeVoiceData(p.voiceData);
    return voiceData ? { name: String(p.name || 'Untitled'), patchId: p.patchId || null, voiceData } : null;
}

/** `lists` joined in order: one entry per voice, RECENT_MAX at most. */
export function mergeRecent(...lists) {
    const seen = new Set();
    const out = [];
    for (const p of lists.flat()) {
        const r = record(p);
        const key = r && voiceKey(r.voiceData);
        if (!r || seen.has(key) || out.length >= RECENT_MAX) continue;
        seen.add(key);
        out.push(r);
    }
    return out;
}

export function recentPatches() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY));
        return Array.isArray(saved) ? mergeRecent(saved) : [];
    } catch {
        return [];
    }
}

/** `patch` ({name, voiceData, patchId}) was just used: to the top. */
export function noteRecent(patch) {
    try {
        localStorage.setItem(KEY, JSON.stringify(mergeRecent([patch], recentPatches())));
    } catch { /* a shortcut, not data */ }
}

/** The same for a patch as the project keeps it (patch-model.js). */
export function notePatch({ id, name, voice_data }) {
    if (voice_data) noteRecent({ name, voiceData: voice_data, patchId: id });
}
