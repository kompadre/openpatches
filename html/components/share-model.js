// What leaves for the server when something is shared, and what is let in
// when it comes back. Pure.
//
// The strict half of project-io.js: a file on disk is the user's own, a
// shared document is a stranger's. The patch side of a project is otherwise
// carried as it is (project-model.js `createProject`), so here it is rebuilt
// field by field, in both directions. Outward this is also the privacy rule:
// **recordings are never shared, and neither are their names.** The jobs go,
// and a container still named after its import gets a neutral name.

import { exportProject, importProject, ImportError } from './project-io.js';
import { createProject, hasSound } from './project-model.js';
import { createPatch } from './patch-model.js';

export const PATCH_KIND = 'openpatches.patch';
const PATCH_VERSION = 1;
const MAX_NAME = 80;

const isId = (id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id) && id !== '__proto__';
const text = (v, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim().slice(0, MAX_NAME) : fallback);
const number = (v, fallback, max = 20000) => (Number.isFinite(v) ? Math.min(max, Math.max(-max, v)) : fallback);
const list = (v) => (Array.isArray(v) ? v : []);
const entries = (v) => Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {}).filter(([id]) => isId(id));
const tagList = (v) => list(v).map(t => text(t).slice(0, 32)).filter(Boolean).slice(0, 12);

/** A DX7 voice as this app stores it: 128 bytes in base64. */
function isVoice(data) {
    try { return typeof data === 'string' && atob(data).length === 128; } catch { return false; }
}

function cleanPatch(id, p) {
    if (!p || !isVoice(p.voice_data)) return null;
    return createPatch({
        id,
        name: text(p.name, 'Untitled'),
        algorithm: number(p.algorithm, 0),
        feedback: number(p.feedback, 0),
        voice_data: p.voice_data,
        source: text(p.source, 'shared'),
        created: number(p.created, 0, 1e14),
        tags: tagList(p.tags),
        midi_note: Number.isInteger(p.midi_note) && p.midi_note >= 0 && p.midi_note < 128 ? p.midi_note : null,
    });
}

/** The names containers got from the files they were imported from. */
function fileNames(jobs) {
    const names = new Set();
    for (const [, job] of entries(jobs)) {
        if (!job || typeof job.fileName !== 'string') continue;
        names.add(job.fileName).add(job.fileName.replace(/\.[^.]+$/, ''));
    }
    return names;
}

function cleanCanvas(canvas, patches, jobs) {
    const known = (ids) => [...new Set(list(ids))].filter(id => Object.hasOwn(patches, id));
    const files = fileNames(jobs);
    const containers = {};
    let imports = 0;
    for (const [id, c] of entries(canvas && canvas.containers)) {
        if (!c || typeof c !== 'object') continue;
        const ctr = {
            id,
            name: files.has(c.name) ? `Import ${++imports}` : text(c.name, 'Container'),
            left: number(c.left, 20), top: number(c.top, 20), width: Math.max(150, number(c.width, 260)),
            jobId: null,
            patchIds: known(c.patchIds),
            tags: tagList(c.tags),
            isNew: false,
        };
        if (Array.isArray(c.groups)) {
            ctr.groups = c.groups.filter(g => g && typeof g === 'object')
                .map(g => ({ label: text(g.label), patchIds: known(g.patchIds) }));
        }
        containers[id] = ctr;
    }
    const placed = {};
    for (const [id, p] of entries(canvas && canvas.patches)) {
        if (!p || typeof p !== 'object' || !Object.hasOwn(patches, id)) continue;
        placed[id] = { left: number(p.left, 20), top: number(p.top, 20), minified: !!p.minified };
        if (Object.hasOwn(containers, p.containerId)) placed[id].containerId = p.containerId;
    }
    return { containers, patches: placed };
}

/** A project body with nothing in it but music, patches and their places. */
export function publicProject(body) {
    const p = createProject(body);
    const patches = {};
    for (const [id, raw] of entries(p.patches)) {
        const patch = cleanPatch(id, raw);
        if (patch) patches[id] = patch;
    }
    const patchNames = {};
    for (const [id, name] of entries(p.patchNames)) {
        if (Object.hasOwn(patches, id) && text(name)) patchNames[id] = text(name);
    }
    for (const t of p.tracks) if (t.voiceData && !isVoice(t.voiceData)) t.voiceData = null;
    return { ...p, patches, patchNames, canvas: cleanCanvas(p.canvas, patches, p.jobs), jobs: {} };
}

/** Whether there is anything to hear in it: the server refuses it otherwise. */
export const hasMusic = (project) => !!project && project.tracks.some(hasSound);

export function projectDocument(project, name) {
    return exportProject({ ...publicProject(project), name });
}

export function patchDocument(patch, name) {
    const { id, created, source, ...rest } = cleanPatch('x', patch) || {};
    if (!rest.voice_data) throw new ImportError('That patch has no sound in it.');
    return { kind: PATCH_KIND, schemaVersion: PATCH_VERSION, patch: { ...rest, name } };
}

/** A shared document as `{ project }` or `{ patch }`. Throws ImportError. */
export function readShared(doc) {
    if (!doc || doc.kind !== PATCH_KIND) {
        try {
            return { project: publicProject(importProject(doc)) };
        } catch (e) {
            if (e instanceof ImportError) throw e;
            throw new ImportError('That project is damaged and cannot be opened.');
        }
    }
    if (!(Number(doc.schemaVersion) <= PATCH_VERSION)) {
        throw new ImportError('That patch was shared by a newer version of OpenPatches. Reload the page and try again.');
    }
    const p = cleanPatch('x', doc.patch);
    if (!p) throw new ImportError('That patch has no sound in it.');
    // The id comes from the bytes and the name, as for any patch.
    return { patch: createPatch({ ...p, id: undefined, created: Date.now(), source: 'shared' }) };
}
