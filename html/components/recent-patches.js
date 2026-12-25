// The patches last put on a track, newest first — the shortcuts behind the
// patch name on a Mixer strip. Each carries its voice, so it works in any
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
