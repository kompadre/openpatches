// Audio Manager — singleton audio engine.
// AudioContext + AudioWorklet initialized once, live for page lifetime.
// No repeated addModule(), no blob URLs, no re-initialization.
// Offline (non-realtime) rendering lives in dx7-synth.js; re-exported here
// so callers keep a single synth entry point.

export { renderOffline } from './dx7-synth.js';

import { fxSnapshot } from './fx-params.js';
import { ENGINE_PERCUSSION, kitBytes } from './perc-params.js';

const VOICE_BANK_SLOTS = 8;   // Voice bank uses channels 0-7
const MIDI_CHANNELS = 16;     // DX7 has 16 MIDI channels (0-15)
const PREVIEW_SLOT = 15;      // Dedicated WASM patch slot for preview
const PREVIEW_CHANNEL = 15;   // Dedicated MIDI channel for preview
const DEFAULT_VOLUME = 100;   // Must match voicebank.js DEFAULT_VOLUME

// The worklet message protocol; MUST equal ENGINE_PROTOCOL in
// dx7-processor.js, which echoes it in 'ready'. Bump both whenever either
// side's messages change.
//
// It is also in the processor and wasm URLs, so a bump gives them a new HTTP
// cache key. That is the only thing that reaches a browser already holding a
// stale copy: with no Cache-Control the browser decides freshness itself,
// and Chrome's AudioWorklet module fetch ignores both a hard reload and
// DevTools' "Disable cache". The server sends no-cache now (deploy/Caddyfile,
// server.py), but copies cached before that are never revalidated.
const ENGINE_PROTOCOL = 4;

let ctx = null;
let dx7Node = null;
let initialized = false;
let initPromise = null;

// Cached WASM binary (fetched once, shared by main + offline contexts)
let cachedWasmBytes = null;

// Active note tracking: "channel:midi" → stopFn
const activeNotes = new Map();

let onStatusChange = null;

function setState(state) {
    if (onStatusChange) onStatusChange(state);
}

export function setOnStatusChange(fn) {
    onStatusChange = fn;
    fn(getState());
}

export function isReady() {
    return initialized && ctx && ctx.state === 'running';
}

export function getState() {
    if (!ctx) return 'closed';
    if (ctx.state === 'suspended') return 'suspended';
    if (initialized) return 'ready';
    if (initPromise) return 'loading';
    return 'closed';
}

// --- Singleton initialization ---

async function initAudio() {
    if (initialized) return ctx;
    if (initPromise) return initPromise;

    initPromise = (async () => {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        setState('loading');

        // Load processor module ONCE — static file path, browser caches it
        const base = new URL('./wasm/', import.meta.url).pathname;
        const v = `?v=${ENGINE_PROTOCOL}`;
        await ctx.audioWorklet.addModule(new URL('./dx7-processor.js' + v, import.meta.url));

        // Fetch raw WASM binary on main thread (AudioWorklet has no fetch)
        const wasmResp = await fetch(base + 'msfa.wasm' + v);
        cachedWasmBytes = await wasmResp.arrayBuffer();

        // Create ONE persistent worklet node, pass WASM via processorOptions
        dx7Node = new AudioWorkletNode(ctx, 'dx7-synth', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [1],
            processorOptions: { wasmBytes: cachedWasmBytes },
        });
        dx7Node.connect(ctx.destination);

        // Wait for WASM ready (or error)
        await new Promise((resolve, reject) => {
            dx7Node.port.onmessage = (e) => {
                if (e.data.type === 'ready') {
                    // A different build answering — almost always a stale
                    // cached dx7-processor.js. It still plays, but drops
                    // every message it doesn't know (meters, the scope)
                    // without a word, so say so here.
                    if (e.data.protocol !== ENGINE_PROTOCOL) {
                        console.warn(`[DX7] worklet protocol ${e.data.protocol ?? '(none)'}, `
                            + `expected ${ENGINE_PROTOCOL}: stale dx7-processor.js? `
                            + 'Meters and the scope may not work.');
                    }
                    resolve();
                }
                if (e.data.type === 'error') reject(new Error(e.data.error));
            };
            setTimeout(resolve, 2000);
        });

        initialized = true;

        // The handshake above owned the port; from here on the worklet's
        // messages are meter frames, so install the permanent handler and
        // honour anyone who subscribed before there was an engine to ask.
        dx7Node.port.onmessage = (e) => {
            const msg = e && e.data;
            if (!msg) return;
            if (msg.type === 'meters') for (const cb of meterSubs) cb(msg);
            else if (msg.type === 'scope') for (const cb of scopeSubs) cb(msg);
        };
        if (meterSubs.size > 0) sendMetering(true);
        if (scopeSubs.size > 0) sendScope(true);

        setState('ready');
        return ctx;
    })();

    // A failed load must not poison the singleton — drop the half-built state
    // so the next acquire() can retry instead of returning the rejected promise
    // forever. The caller still sees the original rejection.
    initPromise.catch(() => {
        initPromise = null;
        initialized = false;
        if (ctx) { try { ctx.close(); } catch {} }
        ctx = null;
        dx7Node = null;
        lastSentSound.fill(null);
        lastSentVolume.fill(null);
        clearFxCache();
        setState('closed');
    });

    return initPromise;
}

export async function acquire() {
    if (initialized && ctx && ctx.state === 'running') {
        return ctx;
    }
    if (ctx && ctx.state === 'suspended') {
        await ctx.resume();
        return ctx;
    }
    return initAudio();
}

// --- Metering ---
//
// Level and clip data for the Mixer's meters and the master meter in the
// transport bar. The engine accumulates peaks as it renders whether or not
// anyone is watching (a few hundred thousand integer compares a second, far
// cheaper than a flag's worth of complication), but the worklet only reads
// and posts them while something is subscribed — a hidden Mixer costs one
// boolean per block.
//
// A frame is `{ peaks[16], clips[16], master, masterClips }`: per-channel
// levels 0..1 measured after that channel's own effects, counts of samples
// that reached full scale since the last frame, and the master as it left
// the worklet. Frames arrive about thirty times a second.
const meterSubs = new Set();

function sendMetering(on) {
    if (dx7Node) dx7Node.port.postMessage({ type: 'meters', on });
}

/**
 * Subscribe to meter frames. Returns an unsubscribe function; metering stops
 * when the last subscriber goes, and starts again with the next one — so a
 * panel can simply subscribe while it is on screen.
 */
export function onMeters(cb) {
    meterSubs.add(cb);
    if (meterSubs.size === 1) sendMetering(true);
    return () => {
        if (!meterSubs.delete(cb)) return;
        if (meterSubs.size === 0) sendMetering(false);
    };
}

// --- The scope ---
//
// Waveforms for the Scope pane: a frame is `{ channels: 8, length: 1024,
// sampleRate, samples }`, `samples` one Float32Array with channel c's last
// `length` samples at c * length, post-effects, 1 = full scale. ~30 a
// second while subscribed; eight capture reads per render on the audio
// thread meanwhile, so — as with the meters — subscribe while on screen and
// let go when not.
const scopeSubs = new Set();

function sendScope(on) {
    if (dx7Node) dx7Node.port.postMessage({ type: 'scope', on });
}

/** Subscribe to scope frames. Returns an unsubscribe; same contract as onMeters. */
export function onScope(cb) {
    scopeSubs.add(cb);
    if (scopeSubs.size === 1) sendScope(true);
    return () => {
        if (!scopeSubs.delete(cb)) return;
        if (scopeSubs.size === 0) sendScope(false);
    };
}

// --- Voice loading ---

export function base64ToUint8Array(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
}

function normalizeVoiceData(voiceData) {
    if (typeof voiceData === 'string') return base64ToUint8Array(voiceData);
    if (voiceData instanceof Uint8Array) return voiceData;
    if (Array.isArray(voiceData)) return new Uint8Array(voiceData);
    return null;
}

/**
 * What to load for a track or a Mixer entry: `{ type, bytes }`, `type` being
 * the worklet message that carries the bytes. Null when it has no sound.
 */
export function soundOf(track) {
    if (!track) return null;
    if (track.engine === ENGINE_PERCUSSION) return { type: 'kit', bytes: kitBytes(track.kit) };
    const bytes = track.voiceData ? normalizeVoiceData(track.voiceData) : null;
    return bytes && { type: 'patch', bytes };
}

// Last sound sent per slot, as soundOf() gives it. SetVoice resets the slot's LFO phase, so
// re-sending an unchanged patch mid-playback audibly re-phases that channel —
// only slots whose bytes actually changed are sent. Cleared on emergencyStop
// (the fresh engine has forgotten everything).
const lastSentSound = new Array(VOICE_BANK_SLOTS).fill(null);

// Last channel volume sent per slot. Volumes live only in the engine, so a
// fresh page load starts every channel at the WASM default — the persisted
// VoiceBank volumes have to be pushed with the first snapshot.
const lastSentVolume = new Array(VOICE_BANK_SLOTS).fill(null);

function soundsEqual(a, b) {
    if (!a || !b || a.type !== b.type || a.bytes.length !== b.bytes.length) return false;
    for (let i = 0; i < a.bytes.length; i++) if (a.bytes[i] !== b.bytes[i]) return false;
    return true;
}

/**
 * Send the VoiceBank snapshot to the synth.
 * Each entry loads into its slot (array index) and maps channel = slot.
 * Idempotent — only slots whose patch, kit or volume changed are sent.
 */
export function sendVoiceSnapshot(entries) {
    if (!isReady() || !dx7Node) return;
    const voices = [];
    for (let i = 0; i < Math.min(entries.length, VOICE_BANK_SLOTS); i++) {
        const entry = entries[i];
        const sound = soundOf(entry);
        if (!sound) continue;

        // effectiveVolume folds in Mute/Solo; falling back to the fader
        // volume keeps old snapshots (and tests) meaningful.
        const volume = entry.effectiveVolume ?? entry.volume ?? DEFAULT_VOLUME;
        if (lastSentVolume[i] !== volume) {
            lastSentVolume[i] = volume;
            setChannelVolume(i, volume);
        }

        if (soundsEqual(lastSentSound[i], sound)) continue;
        lastSentSound[i] = { type: sound.type, bytes: sound.bytes.slice() };
        if (sound.type === 'patch') voices.push({ slot: i, data: sound.bytes.buffer });
        else dx7Node.port.postMessage({ type: sound.type, slot: i, data: sound.bytes.buffer });
    }
    if (voices.length > 0) {
        dx7Node.port.postMessage({ type: 'voice-snapshot', voices });
    }
}

/**
 * One slot's kit while a knob is dragged. Remembered as sent, so the snapshot
 * that follows the release finds the engine already has it.
 */
export function setKitLive(slot, kit) {
    if (!isReady() || !dx7Node || slot < 0 || slot >= VOICE_BANK_SLOTS) return;
    const bytes = kitBytes(kit);
    lastSentSound[slot] = { type: 'kit', bytes: bytes.slice() };
    dx7Node.port.postMessage({ type: 'kit', slot, data: bytes.buffer });
}

/**
 * Send rendered samples to the live AudioWorklet for playback.
 * Samples are mixed with synth output (pianoroll notes keep playing).
 * Calling again overwrites any active preview (new preview replaces old).
 */
export function playSamplesInWorklet(samples) {
    if (!dx7Node) return;
    dx7Node.port.postMessage({ type: 'play-samples', samples });
}

/**
 * Set channel volume (0-127 MIDI range).
 */
export function setChannelVolume(channel, volume) {
    if (!dx7Node) return;
    if (channel >= 0 && channel < VOICE_BANK_SLOTS) lastSentVolume[channel] = volume;
    dx7Node.port.postMessage({ type: 'channel-volume', channel, volume });
}

// --- Effects ---
//
// Effect state lives in the engine, exactly like channel volumes: nothing
// reads it back, so a fresh worklet starts at the WASM defaults and the
// project's settings have to be pushed to it. These caches are what keep
// the push idempotent — `sendFxSnapshot` runs on every `tracks` update and
// most of them change nothing about the effects.
//
// `reset_engine` KEEPS fx parameters (they are static, like volumes), so a
// reinit does not strictly need a re-push; the cache is cleared anyway so
// that the next snapshot is a full one rather than a diff against a state
// nobody verified.
const lastSentFxMask = new Array(VOICE_BANK_SLOTS).fill(null);
const lastSentFxParams = new Array(VOICE_BANK_SLOTS).fill(null);
const lastSentGlobalFx = new Map();

function clearFxCache() {
    lastSentFxMask.fill(null);
    lastSentFxParams.fill(null);
    lastSentGlobalFx.clear();
}

/** Switch a channel's effects on or off. `mask` is an FxEnable bitmask. */
export function setFxEnabled(channel, mask) {
    if (!dx7Node || channel < 0 || channel >= VOICE_BANK_SLOTS) return;
    lastSentFxMask[channel] = mask;
    dx7Node.port.postMessage({ type: 'fx-enabled', channel, mask });
}

/** One per-channel parameter. `param` is an `FxParam` id. */
export function setFxParam(channel, param, value) {
    if (!dx7Node || channel < 0 || channel >= VOICE_BANK_SLOTS) return;
    if (!lastSentFxParams[channel]) lastSentFxParams[channel] = {};
    lastSentFxParams[channel][param] = value;
    dx7Node.port.postMessage({ type: 'fx-param', channel, param, value });
}

/** One global parameter — the shared reverb or the ducker. */
export function setGlobalFxParam(param, value) {
    if (!dx7Node) return;
    lastSentGlobalFx.set(param, value);
    dx7Node.port.postMessage({ type: 'fx-global', param, value });
}

/**
 * Push the whole rack: the project's tracks (each carrying `slot` and the
 * `fx` record project-model builds) and the project's global `fx`.
 *
 * Idempotent — only what actually changed is sent. A slot with no track on
 * it is explicitly switched OFF rather than skipped: a deleted track whose
 * delay keeps ringing is a tail with no strip to stop it.
 */
export function sendFxSnapshot(tracks, globalFx) {
    if (!isReady() || !dx7Node) return;

    const all = fxSnapshot(tracks, globalFx);
    const channels = [];
    for (const { channel: ch, mask, params: every } of all.channels) {
        const sent = lastSentFxParams[ch] || {};
        const params = every.filter(([param, value]) => sent[param] !== value);
        if (params.length === 0 && lastSentFxMask[ch] === mask) continue;

        channels.push({ channel: ch, mask, params });
        lastSentFxParams[ch] = { ...sent, ...Object.fromEntries(params) };
        lastSentFxMask[ch] = mask;
    }

    const global = all.global.filter(([param, value]) => lastSentGlobalFx.get(param) !== value);
    for (const [param, value] of global) lastSentGlobalFx.set(param, value);

    if (channels.length > 0 || global.length > 0) {
        dx7Node.port.postMessage({ type: 'fx-snapshot', channels, global });
    }
}

// --- Guest channels (an auditioned project, synth/audition.js) ---

/**
 * Load a track's sound onto one of the channels outside the Mixer's eight — 8..14,
 * where an auditioned project plays. Not cached and not part of any
 * snapshot: the Mixer's caches cover 0..7 only, and an audition loads its
 * sounds once when it starts. Lost on an emergency stop (reinit forgets
 * every one), which ends the audition anyway.
 */
export function loadGuestSound(channel, track) {
    if (!isReady() || !dx7Node) return false;
    if (channel < VOICE_BANK_SLOTS || channel >= PREVIEW_SLOT) return false;
    const sound = soundOf(track);
    if (!sound) return false;
    dx7Node.port.postMessage({ type: sound.type, slot: channel, data: sound.bytes.buffer });
    return true;
}

/** Channel volume on a guest channel (8..14), 0–127. */
export function setGuestVolume(channel, volume) {
    if (!dx7Node || channel < VOICE_BANK_SLOTS || channel >= PREVIEW_SLOT) return false;
    dx7Node.port.postMessage({ type: 'channel-volume', channel, volume });
    return true;
}

// --- Channel-based playback ---

let noteId = 0;

// How far the AudioContext's clock is ahead of performance.now(), in seconds.
// currentTime moves in steps as long as the output buffer, so one reading may
// be 10 ms off: this is their running average. One reading serves all notes
// sent together, or they would not be even among each other.
let clockLead = null;
let clockReadAt = 0;
const times = new Map();      // `at` → its time: the same moment has to stay the same

/** `at` on the performance.now() clock as `{ time }` on the AudioContext's; nothing for now. */
function audioTime(at) {
    if (at == null || !ctx) return {};
    let time = times.get(at);
    if (time === undefined) {
        const now = performance.now();
        if (clockLead == null || now - clockReadAt > 20) {
            const lead = ctx.currentTime - now / 1000;
            clockLead = clockLead == null || Math.abs(lead - clockLead) > 0.05 ? lead : clockLead + (lead - clockLead) * 0.1;
            clockReadAt = now;
        }
        time = at / 1000 + clockLead;
        if (times.size > 200) times.clear();
        times.set(at, time);
    }
    return { time };
}

/**
 * Play a note on a specific MIDI channel (no patch load).
 * Tracks active notes per channel:midi — re-triggering same pair sends note-off first.
 * @param {number} [at]  when, on the performance.now() clock (default: now)
 * @returns {function|null} stop function, which takes an `at` too
 */
export function playNoteOnChannel(channel, midi, velocity = 100, at) {
    if (!isReady() || !dx7Node) return null;
    if (channel < 0 || channel >= MIDI_CHANNELS) return null;

    const key = channel + ':' + midi;
    const existing = activeNotes.get(key);
    if (existing) {
        existing(at);
        activeNotes.delete(key);
    }

    // The engine tells by it whose note an off that was sent ahead is for.
    const id = ++noteId;
    dx7Node.port.postMessage({ type: 'midi', data: [0x90 | channel, midi, velocity], id, ...audioTime(at) });
    const stop = (at) => {
        // Only send note-off if this is still the active note
        if (activeNotes.get(key) !== stop) return;
        if (dx7Node) dx7Node.port.postMessage({ type: 'midi', data: [0x80 | channel, midi, 0], id, ...audioTime(at) });
        // Sent ahead, it stays listed: until then a stop must still find it.
        if (at == null) activeNotes.delete(key);
    };
    activeNotes.set(key, stop);
    return stop;
}

/**
 * Release all tracked active notes (for pianoroll stop / shutdown).
 */
export function releaseAllNotes() {
    for (const stop of activeNotes.values()) stop();
    activeNotes.clear();
}

/**
 * Release every voice in the engine (64-sample fade), including notes the
 * main thread lost track of. Patches and volumes stay loaded.
 */
export function allNotesOff() {
    releaseAllNotes();
    if (dx7Node) {
        dx7Node.port.postMessage({ type: 'all-notes-off' });
    }
}

// --- Sounds outside the engine ---
//
// WAV files play through <audio> elements and the tuning fork is an
// oscillator, so no engine reset reaches them. Whoever starts such a sound
// registers it here, or neither the emergency stop nor a hidden page ends it.
const outsideSounds = new Set();

/** Register a playing sound by its stop function. Returns the unregister function. */
export function trackSound(stop) {
    outsideSounds.add(stop);
    return () => outsideSounds.delete(stop);
}

/** Play an <audio> element so that it can be stopped from here. A stopped one reports 'ended', like one that finished. */
export function playFile(audio) {
    const stop = () => {
        audio.pause();
        audio.dispatchEvent(new Event('ended'));
    };
    const untrack = trackSound(stop);
    audio.addEventListener('ended', untrack);
    audio.addEventListener('pause', untrack);
    audio.addEventListener('error', untrack);
    return audio.play();
}

function stopOutsideSounds() {
    const stops = [...outsideSounds];
    outsideSounds.clear();
    for (const stop of stops) {
        try { stop(); } catch (e) { console.warn('[audio] a sound failed to stop:', e); }
    }
}

// --- Hidden page ---

const HIDDEN_STOP_MS = 5000;
const FADE_OUT_MS = 1000;

/**
 * Stop everything a few seconds after the page is hidden, a running song
 * included: nobody should have to find the tab that is making the noise. The
 * context is suspended until the page is back, not closed — the worklet module
 * is loaded once per page. `stopPlayers` stops what this module does not know
 * about, such as the transport.
 */
export function stopWhenHidden(stopPlayers) {
    let timer = null;
    let suspending = null;
    let suspended = false;
    let first = true;
    const check = () => {
        const running = ctx && ctx.state === 'running' && !suspending;
        if (!first && !running && outsideSounds.size === 0) return;
        first = false;
        stopPlayers();
        stopOutsideSounds();
        allNotesOff();
        if (!running) return;
        // Not at once: a suspended worklet reads no messages, and the notes
        // would be heard ending when the page comes back.
        suspending = setTimeout(() => {
            suspending = null;
            suspended = true;
            ctx.suspend().then(() => setState(getState())).catch(() => {});
        }, FADE_OUT_MS);
    };
    document.addEventListener('visibilitychange', () => {
        clearInterval(timer);
        clearTimeout(suspending);
        timer = suspending = null;
        if (document.visibilityState === 'hidden') {
            first = true;
            timer = setInterval(check, HIDDEN_STOP_MS);
        } else if (suspended) {
            suspended = false;
            if (ctx) ctx.resume().then(() => setState(getState())).catch(() => {});
        }
    });
}

/**
 * Emergency stop: silence everything and reset the MSFA engine to a fresh
 * SynthUnit. Channel volumes survive (static in WASM); loaded patches do
 * not — the caller must re-send the voice snapshot.
 */
export function emergencyStop() {
    stopOutsideSounds();
    releaseAllNotes();
    lastSentSound.fill(null);
    clearFxCache();
    if (dx7Node) {
        dx7Node.port.postMessage({ type: 'reinit' });
    }
}

// Stop function of the currently ringing preview note. A note-off matches
// every active note with the same channel+midi, so overlapping previews on
// the shared channel 15 would kill each other — release the old one first.
let previewStop = null;

/**
 * Preview a patch with its own voiceData, on the dedicated preview slot/channel.
 * Never touches slots 0-7 — the VoiceBank's patches stay loaded.
 * Starting a new preview releases the previous one.
 */
export function playNoteRealtime(voiceData, midi, velocity = 100) {
    if (!isReady() || !dx7Node) return null;
    const patch = normalizeVoiceData(voiceData);
    if (!patch) return null;
    if (previewStop) previewStop();
    dx7Node.port.postMessage({ type: 'patch', slot: PREVIEW_SLOT, data: patch.buffer });
    dx7Node.port.postMessage({ type: 'midi', data: [0x90 | PREVIEW_CHANNEL, midi, velocity] });
    const stop = () => {
        if (previewStop === stop) previewStop = null;
        if (dx7Node) dx7Node.port.postMessage({ type: 'midi', data: [0x80 | PREVIEW_CHANNEL, midi, 0] });
    };
    previewStop = stop;
    return stop;
}

// --- Shutdown hooks (disabled for testing) ---

let _pianorollStopFn = null;

export function setPianorollStop(fn) {
    _pianorollStopFn = fn;
}

function stopPianorollAndRelease() {
    if (_pianorollStopFn) _pianorollStopFn();
    releaseAllNotes();
}

export async function shutdownAll() {
    // No-op
}

export function extendIdle() {
    // No-op
}
