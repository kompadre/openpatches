// DX7 AudioWorkletProcessor — WASM via processorOptions
// Based on MSFA by Google (Apache 2.0), patched for openpatches

const logMidi = () => {};

// The main-thread/worklet message protocol. Sent back in 'ready' so
// audio-manager.js can tell when it is talking to a different build of this
// file (a stale cached copy: an old processor silently ignores messages it
// does not know, e.g. 'meters'). MUST equal ENGINE_PROTOCOL in
// audio-manager.js; bump both whenever either side's messages change.
const ENGINE_PROTOCOL = 4;

// Full scale in the engine's render units: its output stage does `>> 4` and
// clips against 1 << 24, so 1 << 28 is exactly where the master clips.
// read_channel_meters() reports peaks in these units; the UI wants 0..1.
const METER_FULL_SCALE = 268435456;

// How often meter frames are posted. ~30 a second is smooth to the eye and
// a thirtieth of the messages a per-block post would cost.
const METER_HZ = 30;

// The scope. The Mixer's eight slots are channels 0..7 (8..15 bypass the
// effects rack and have no strip, so nothing shows them). Each keeps a ring
// of recent output; a frame is the last SCOPE_WINDOW samples of every
// channel — 1024 is ~23 ms at 44.1 kHz, a cycle and a half of the lowest C
// on the keyboard, which is what it takes to see a low note as a wave
// rather than a slope.
const SCOPE_CHANNELS = 8;
const SCOPE_RING = 2048;
const SCOPE_WINDOW = 1024;

const wasiStub = {
  fd_close: () => 0,
  fd_fdstat_get: () => 0,
  fd_seek: () => 0,
  fd_write: () => 0,
  poll_oneoff: () => 0,
  proc_exit: () => {},
};

// The engine takes its notes at the start of such a block (as in piece-render.js).
const NOTE_GRID = 64;

class DX7Processor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.bufsize = 128;
    this.sr = sampleRate;
    this.ready = false;
    this.hasError = false;

    // Small pre-render lookahead. MIDI is only consumed when the engine
    // renders, so buffered audio IS the note-on latency: 4 blocks ~= 12 ms
    // at 44.1k. A 16-voice block renders in ~43 us, so a deep cushion is
    // unnecessary and the old 300 ms one delayed every note by 300 ms.
    this.ringBlocks = 4;
    this.ringSize = this.ringBlocks * this.bufsize;
    this.ringBuffer = new Float32Array(this.ringSize);
    this.ringWrite = 0;
    this.ringRead = 0;
    this.ringAvailable = 0;

    // --- Notes sent ahead ---
    // A 'midi' message with a `time` (AudioContext seconds) waits here until
    // the render reaches it. It gets the latency a note without one has: the
    // ring's, so the two kinds stay in step. `rendered` counts samples; the
    // ring's last one is `ringAvailable` short of what is heard next.
    this.queue = [];              // { due, data, id, on }, in order; an off ahead of an on
    this.rendered = 0;
    this.nextFrame = null;        // the context's frame the next process() starts at
    this.lastOn = new Map();      // status channel and pitch → id of the note there

    // Preview playback state (fed from main-thread offline render)
    this.previewBuffer = null;
    this.previewPos = 0;
    this.previewRemaining = 0;

    // --- Metering (level, clip) ---
    // Off until something subscribes: no read, no message, nothing allocated.
    // The engine accumulates peaks whether or not anyone is looking, and
    // read_channel_meters() drains that accumulator — so switching metering
    // on throws the first read away rather than reporting a peak from
    // minutes ago as if it were now.
    this.metering = false;
    this.meterFrames = 0;
    this.meterPeriod = Math.max(1, Math.round(this.sr / METER_HZ));
    this.masterPeak = 0;
    this.masterClips = 0;

    // --- The scope ---
    // Off until the Scope pane asks (it is folded by default, and costs
    // eight capture reads per render while on). The rings are allocated on
    // the first request, never in process().
    this.scoping = false;
    this.scopeRings = null;
    this.scopeWrite = 0;
    this.scopeFrames = 0;

    this.port.onmessage = this.handleMessage.bind(this);

    const wasmBytes = options.processorOptions?.wasmBytes;
    if (wasmBytes) {
      this._init(wasmBytes);
    } else {
      this.hasError = true;
      console.error('[DX7] No wasmBytes in processorOptions');
    }
  }

  async _init(wasmBytes) {
    try {
      const { instance } = await WebAssembly.instantiate(wasmBytes, {
        wasi_snapshot_preview1: wasiStub,
      });
      this.exp = instance.exports;
      this.heapI16 = new Int16Array(this.exp.memory.buffer);

      this.exp.init_engine(this.sr);

      this.patchPtr = this.exp.get_patch_buffer();
      this.patchView = new Uint8Array(this.exp.memory.buffer, this.patchPtr, 128);

      this.ready = true;
      this.port.postMessage({ type: 'ready', protocol: ENGINE_PROTOCOL });
      this.fillRingBuffer();

      if (this._pending) {
        for (const msg of this._pending) this.handleMessage(msg);
        this._pending = null;
      }
    } catch (err) {
      this.hasError = true;
      console.error('[DX7] WASM init failed:', err);
      this.port.postMessage({ type: 'error', error: err.message });
    }
  }

  refreshHeap() {
    if (this.heapI16.buffer !== this.exp.memory.buffer) {
      this.heapI16 = new Int16Array(this.exp.memory.buffer);
      this.patchView = new Uint8Array(this.exp.memory.buffer, this.patchPtr, 128);
    }
  }

  // Pre-render blocks into the ring buffer
  fillRingBuffer() {
    if (!this.ready || this.hasError) return;
    // Fill until we have at least ringBlocks worth of audio ahead
    while (this.ringAvailable < this.ringSize) {
      this.sendDue();
      const n = Math.min(this.queue.length ? NOTE_GRID : this.bufsize, this.ringSize - this.ringAvailable);
      const ptr = this.exp.render_audio(n);
      if (!ptr) break;
      this.rendered += n;
      this.refreshHeap();
      const i16base = ptr >> 1;
      for (let i = 0; i < n; i++) {
        this.ringBuffer[this.ringWrite] = this.heapI16[i16base + i] * (1.0 / 32768.0);
        this.ringWrite = (this.ringWrite + 1) % this.ringSize;
      }
      this.ringAvailable += n;
      if (this.scoping) this.captureScope(n);
    }
  }

  /** A note for later: into the queue, at the sample it is due. */
  sendLater({ data, id, time }) {
    const ahead = Math.round(time * this.sr) - this.nextFrame;
    const e = { due: this.rendered - this.ringAvailable + this.ringSize + ahead, data, id, on: (data[0] & 0xf0) === 0x90 };
    let i = this.queue.length;
    while (i > 0 && (this.queue[i - 1].due > e.due || (this.queue[i - 1].due === e.due && this.queue[i - 1].on && !e.on))) i--;
    this.queue.splice(i, 0, e);
  }

  /** Hand the engine what is due by the block about to be rendered. */
  sendDue() {
    while (this.queue.length && this.queue[0].due < this.rendered + NOTE_GRID / 2) {
      const { data, id, on } = this.queue.shift();
      const key = (data[0] & 0x0f) * 128 + data[1];
      if (on) this.lastOn.set(key, id);
      else if (this.lastOn.get(key) !== id) continue;      // that note has been taken over
      this.exp.send_midi(data[0], data[1], data[2]);
    }
  }

  /** A note message for now: it also calls off what was to come on its key. */
  callOff({ data, id }) {
    const status = data[0] & 0xf0;
    if (status !== 0x90 && status !== 0x80) return;
    if (this.queue.length) {
      this.queue = this.queue.filter(e => (e.data[0] & 0x0f) !== (data[0] & 0x0f) || e.data[1] !== data[1]);
    }
    if (status === 0x90) this.lastOn.set((data[0] & 0x0f) * 128 + data[1], id);
  }

  handleMessage(e) {
    if (!this.ready) {
      if (!this._pending) this._pending = [];
      this._pending.push(e);
      return;
    }
    const msg = e.data;
    switch (msg.type) {
      case 'patch':
        this.loadPatch(msg.data, msg.slot || 0);
        break;
      case 'kit':
        // A drum kit onto a channel (perc-params.js), which plays drums
        // until a patch is loaded into it again.
        this.loadKit(msg.data, msg.slot);
        break;
      case 'voice-snapshot':
        // Load all voices from VoiceBank: [{slot, data}]
        // Channel N always maps to slot N — no ProgramChange needed
        if (Array.isArray(msg.voices)) {
          for (const v of msg.voices) {
            this.loadPatch(v.data, v.slot);
          }
        }
        break;
      case 'midi':
      case 'raw-midi':
        if (msg.data[0] >= 0x80 && msg.data[0] <= 0x9f) {
          const status = msg.data[0] & 0xf0;
          const ch = msg.data[0] & 0x0f;
          const note = msg.data[1];
          const vel = msg.data[2];
          const type = status === 0x90 ? 'note-on' : 'note-off';
          logMidi(`[wasm-midi] ${type} ch=${ch} note=${note} vel=${vel}`);
        }
        if (msg.time != null && this.nextFrame != null) { this.sendLater(msg); break; }
        this.callOff(msg);
        this.exp.send_midi(msg.data[0], msg.data[1], msg.data[2]);
        // Pre-render a few blocks so the note starts immediately
        this.fillRingBuffer();
        break;
      case 'play-samples':
        // Overwrite any active preview, reset position
        this.previewBuffer = msg.samples;
        this.previewPos = 0;
        this.previewRemaining = msg.samples.length;
        break;
      case 'channel-volume':
        if (this.exp.set_channel_volume) {
          this.exp.set_channel_volume(msg.channel, msg.volume);
        }
        break;
      case 'fx-enabled':
        if (this.exp.set_fx_enabled) {
          this.exp.set_fx_enabled(msg.channel, msg.mask);
        }
        break;
      case 'fx-param':
        if (this.exp.set_fx_param) {
          this.exp.set_fx_param(msg.channel, msg.param, msg.value);
        }
        break;
      case 'fx-global':
        if (this.exp.set_global_fx_param) {
          this.exp.set_global_fx_param(msg.param, msg.value);
        }
        break;
      case 'fx-snapshot':
        // The whole rack at once: [{channel, mask, params: [[id, value]]}]
        // plus the global pairs. Sent on project load and after a reinit —
        // reset_engine keeps fx parameters, but a fresh worklet has only
        // the engine defaults.
        if (Array.isArray(msg.channels) && this.exp.set_fx_param) {
          for (const c of msg.channels) {
            for (const [param, value] of c.params || []) {
              this.exp.set_fx_param(c.channel, param, value);
            }
            this.exp.set_fx_enabled(c.channel, c.mask | 0);
          }
        }
        if (Array.isArray(msg.global) && this.exp.set_global_fx_param) {
          for (const [param, value] of msg.global) {
            this.exp.set_global_fx_param(param, value);
          }
        }
        break;
      case 'meters':
        this.metering = !!msg.on;
        this.meterFrames = 0;
        this.masterPeak = 0;
        this.masterClips = 0;
        if (this.metering && this.exp.read_channel_meters) {
          this.exp.read_channel_meters();   // discard what piled up unwatched
        }
        break;
      case 'scope':
        this.scoping = !!msg.on;
        this.scopeFrames = 0;
        if (this.scoping && !this.scopeRings) {
          this.scopeRings = [];
          for (let ch = 0; ch < SCOPE_CHANNELS; ch++) this.scopeRings.push(new Float32Array(SCOPE_RING));
        }
        if (this.scoping) {
          for (const ring of this.scopeRings) ring.fill(0);   // not last month's wave
          this.scopeWrite = 0;
        }
        break;
      case 'all-notes-off':
        // Release every voice with the engine's 64-sample fade. Patches and
        // volumes stay loaded; buffered audio (~12 ms) drains naturally.
        this.queue = [];
        if (this.exp && this.exp.all_notes_off) {
          this.exp.all_notes_off();
        }
        break;
      case 'reinit':
        // Emergency stop: fresh SynthUnit, drop queued MIDI. reset_engine
        // keeps LUTs and channel volumes but forgets loaded patches — the
        // main thread re-sends the voice snapshot afterwards.
        this.queue = [];
        if (this.exp && this.exp.reset_engine) {
          this.exp.reset_engine();
          // Discard buffered audio so the stop is immediate
          this.ringWrite = 0;
          this.ringRead = 0;
          this.ringAvailable = 0;
          // Clear preview
          this.previewBuffer = null;
          this.previewPos = 0;
          this.previewRemaining = 0;
        }
        break;
    }
  }

  loadPatch(data, slot) {
    const voice = new Uint8Array(data);
    if (voice.length < 128) return;
    this.refreshHeap();
    this.patchView.set(voice.subarray(0, 128));
    if (slot > 0 && this.exp.load_voice_channel_from_buffer) {
      this.exp.load_voice_channel_from_buffer(slot);
    } else {
      this.exp.load_voice_from_buffer();
    }
  }

  loadKit(data, slot) {
    const kit = new Uint8Array(data);
    if (kit.length < 128 || !this.exp.load_kit_channel_from_buffer) return;
    this.refreshHeap();
    this.patchView.set(kit.subarray(0, 128));
    this.exp.load_kit_channel_from_buffer(slot);
  }

  /**
   * Copy the per-channel output of the render that just happened into the
   * scope rings. Must run right after render_audio(): the engine keeps one
   * capture, which the next render overwrites (see P1 in SESSION.md). The
   * capture is post-effects where the rack ran, in the engine's units.
   */
  captureScope(n) {
    const exp = this.exp;
    if (!exp.get_channel_samples) return;
    const start = this.scopeWrite;
    for (let ch = 0; ch < SCOPE_CHANNELS; ch++) {
      const ptr = exp.get_channel_samples(ch, n);
      if (!ptr) continue;
      // A fresh view per read: the heap can move when memory grows.
      const i32 = new Int32Array(exp.memory.buffer, ptr, n);
      const ring = this.scopeRings[ch];
      let w = start;
      for (let i = 0; i < n; i++) {
        ring[w] = i32[i] / METER_FULL_SCALE;
        w = (w + 1) % SCOPE_RING;
      }
    }
    this.scopeWrite = (start + n) % SCOPE_RING;
  }

  /**
   * One frame to the Scope: the last SCOPE_WINDOW samples of every channel,
   * laid end to end in one Float32Array (channel c at c * SCOPE_WINDOW) and
   * transferred, so the audio thread allocates one buffer a frame and
   * copies it once.
   */
  postScopeFrame() {
    const samples = new Float32Array(SCOPE_CHANNELS * SCOPE_WINDOW);
    // The window ends at scopeWrite; it may wrap the ring once.
    const from = (this.scopeWrite - SCOPE_WINDOW + SCOPE_RING) % SCOPE_RING;
    const first = Math.min(SCOPE_WINDOW, SCOPE_RING - from);
    for (let ch = 0; ch < SCOPE_CHANNELS; ch++) {
      const ring = this.scopeRings[ch];
      const base = ch * SCOPE_WINDOW;
      samples.set(ring.subarray(from, from + first), base);
      if (first < SCOPE_WINDOW) samples.set(ring.subarray(0, SCOPE_WINDOW - first), base + first);
    }
    this.port.postMessage({
      type: 'scope',
      channels: SCOPE_CHANNELS,
      length: SCOPE_WINDOW,
      sampleRate: this.sr,
      samples,
    }, [samples.buffer]);
  }

  /**
   * One block's worth of metering, and a frame out to the main thread every
   * meterPeriod samples.
   *
   * The master is measured here, on what actually leaves the worklet: after
   * the effects, the filter and the preview overlay, it is exactly what is
   * heard. The engine hard-clips to int16, so a sample that reaches 1.0 is
   * one that was clipped.
   *
   * The per-channel numbers come from the engine instead, and so describe
   * audio rendered up to four blocks (~12 ms) before this one — the ring
   * buffer's lookahead. Too small to see on a meter, and correcting it would
   * mean keeping a history of peaks to replay in step with playback.
   */
  meterBlock(out) {
    let peak = this.masterPeak;
    let clips = this.masterClips;
    for (let i = 0; i < out.length; i++) {
      const v = out[i] < 0 ? -out[i] : out[i];
      if (v > peak) peak = v;
      if (v >= 0.9999) clips++;
    }
    this.masterPeak = peak;
    this.masterClips = clips;

    this.meterFrames += out.length;
    if (this.meterFrames < this.meterPeriod) return;
    this.meterFrames = 0;

    const peaks = new Array(16).fill(0);
    const chClips = new Array(16).fill(0);
    const ptr = this.exp.read_channel_meters ? this.exp.read_channel_meters() : 0;
    if (ptr) {
      // A fresh view every frame: the heap moves when memory grows.
      const i32 = new Int32Array(this.exp.memory.buffer, ptr, 32);
      for (let ch = 0; ch < 16; ch++) {
        peaks[ch] = i32[ch] / METER_FULL_SCALE;
        chClips[ch] = i32[16 + ch];
      }
    }
    this.port.postMessage({
      type: 'meters',
      peaks,                    // per channel, 0..1, post-effects
      clips: chClips,           // samples at or over full scale, per channel
      master: peak,             // 0..1, what left this worklet
      masterClips: clips,
    });
    this.masterPeak = 0;
    this.masterClips = 0;
  }

  process(inputs, outputs) {
    if (!this.ready || this.hasError) return true;

    const out = outputs[0][0];
    this.nextFrame = currentFrame + this.bufsize;

    // Read from ring buffer
    if (this.ringAvailable >= this.bufsize) {
      for (let i = 0; i < this.bufsize; i++) {
        let sample = this.ringBuffer[this.ringRead];

        if (this.previewRemaining > 0) {
          sample = sample * 0.5 + this.previewBuffer[this.previewPos++] * 0.5;
          this.previewRemaining--;
        }

        out[i] = sample;
        this.ringRead = (this.ringRead + 1) % this.ringSize;
      }
      this.ringAvailable -= this.bufsize;
    } else {
      // Ring buffer underrun — render directly as fallback
      this.sendDue();
      this.rendered += this.bufsize;
      const ptr = this.exp.render_audio(this.bufsize);
      if (ptr) {
        this.refreshHeap();
        const i16base = ptr >> 1;
        for (let i = 0; i < this.bufsize; i++) {
          let sample = this.heapI16[i16base + i] * (1.0 / 32768.0);
          if (this.previewRemaining > 0) {
            sample = sample * 0.5 + this.previewBuffer[this.previewPos++] * 0.5;
            this.previewRemaining--;
          }
          out[i] = sample;
        }
        if (this.scoping) this.captureScope(this.bufsize);
      } else {
        out.fill(0);
      }
    }

    if (this.metering) this.meterBlock(out);
    if (this.scoping) {
      this.scopeFrames += out.length;
      if (this.scopeFrames >= this.meterPeriod) {
        this.scopeFrames = 0;
        this.postScopeFrame();
      }
    }

    // Pre-render to keep ring buffer topped
    this.fillRingBuffer();

    // Clean up references when the clip finishes
    if (this.previewRemaining === 0 && this.previewBuffer) {
      this.previewBuffer = null;
    }

    return true;
  }
}

try {
  registerProcessor('dx7-synth', DX7Processor);
} catch (e) {
  // Already registered in this scope (browser caches module execution across contexts)
}
