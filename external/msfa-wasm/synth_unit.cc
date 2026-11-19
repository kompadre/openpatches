/*
 * Copyright 2012 Google Inc.
 * 
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 * 
 *      http://www.apache.org/licenses/LICENSE-2.0
 * 
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

#ifdef VERBOSE
#include <iostream>
#endif

#ifdef __ANDROID__
#include <android/log.h>
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, "synth", __VA_ARGS__)
#endif

#include <string.h>
#include <stdint.h>   // INT32_MIN/MAX, for the meter's |sample|

#include "synth.h"
#include "freqlut.h"
#include "sin.h"
#include "exp2.h"
#include "pitchenv.h"
#include "patch.h"
#include "synth_unit.h"
#include "aligned_buf.h"

// Modified from original: L3 raised from 0 to 70 for better sustain behavior
// Silent INIT patch — all operator output levels at 0
char init_patch[] = {
  99, 99, 99, 99, 99, 99,  0, 0,  0, 0,  0, 0,  0, 0,  0, 0, 0,
  99, 99, 99, 99, 99, 99,  0, 0,  0, 0,  0, 0,  0, 0,  0, 0, 0,
  99, 99, 99, 99, 99, 99,  0, 0,  0, 0,  0, 0,  0, 0,  0, 0, 0,
  99, 99, 99, 99, 99, 99,  0, 0,  0, 0,  0, 0,  0, 0,  0, 0, 0,
  99, 99, 99, 99, 99, 99,  0, 0,  0, 0,  0, 0,  0, 0,  0, 0, 0,
  99, 99, 99, 99, 99, 99,  0, 0,  0, 0,  0, 0,  0, 0,  0, 0, 0,

  94, 67, 95, 60, 50, 50, 50, 50, 4, 6, 34, 33, 0, 0, 56, 24,
  69, 46, 80, 73, 65, 78, 79, 32, 49, 32
};

// Initialize all 16 channels to max volume (256) by default
int32_t SynthUnit::channel_volumes_[16] = {
    256, 256, 256, 256, 256, 256, 256, 256,
    256, 256, 256, 256, 256, 256, 256, 256
};

void SynthUnit::Init(double sample_rate) {
  Freqlut::init(sample_rate);
  Exp2::init();
  Tanh::init();
  Sin::init();
  Lfo::init(sample_rate);
  PitchEnv::init(sample_rate);
}

SynthUnit::SynthUnit(RingBuffer *ring_buffer) {
  ring_buffer_ = ring_buffer;
  for (int note = 0; note < max_active_notes; ++note) {
    active_note_[note].dx7_note = new Dx7Note;
    active_note_[note].keydown = false;
    active_note_[note].sustained = false;
    active_note_[note].live = false;
    active_note_[note].fadeSamplesRemaining = 0;
  }
  input_buffer_index_ = 0;
  for (int s = 0; s < 32; s++) {
    memcpy(patch_data_ + s * 128, init_patch, 128);
  }
  for (int ch=0;ch<16;ch++) {
    ProgramChange(ch, ch);
  }
  current_note_ = 0;
  filter_control_[0] = 258847126;
  filter_control_[1] = 0;
  filter_control_[2] = 0;
  controllers_.values_[kControllerPitch] = 0x2000;
  sustain_ = false;
  extra_buf_size_ = 0;
  channel_samples_written_ = 0;
  for (int ch = 0; ch < 16; ++ch) {
    channel_peak_[ch] = 0;
    channel_clips_[ch] = 0;
  }
}

SynthUnit::~SynthUnit() {
  for (int note = 0; note < max_active_notes; ++note) {
    delete active_note_[note].dx7_note;
    active_note_[note].dx7_note = nullptr;
  }
}

// Transfer as many bytes as possible from ring buffer to input buffer.
// Note that this implementation has a fair amount of copying - we'd probably
// do it a bit differently if it were bulk data, but in this case we're
// optimizing for simplicity of implementation.
void SynthUnit::TransferInput() {
  size_t bytes_available = ring_buffer_->BytesAvailable();
  int bytes_to_read = min(bytes_available,
      sizeof(input_buffer_) - input_buffer_index_);
  if (bytes_to_read > 0) {
    ring_buffer_->Read(bytes_to_read, input_buffer_ + input_buffer_index_);
    input_buffer_index_ += bytes_to_read;
  }
}

void SynthUnit::ConsumeInput(int n_input_bytes) {
  if (n_input_bytes < input_buffer_index_) {
    memmove(input_buffer_, input_buffer_ + n_input_bytes,
        input_buffer_index_ - n_input_bytes);
  }
  input_buffer_index_ -= n_input_bytes;
}

int SynthUnit::AllocateNote() {
  int note = current_note_;
  for (int i = 0; i < max_active_notes; i++) {
    if (!active_note_[note].keydown && !active_note_[note].live) {
      current_note_ = (note + 1) % max_active_notes;
      return note;
    }
    note = (note + 1) % max_active_notes;
  }
  // All 16 busy — steal round-robin slot, fade out old voice
  int steal = current_note_;
  if (active_note_[steal].live) {
    active_note_[steal].dx7_note->keyup();
    active_note_[steal].keydown = false;
    active_note_[steal].fadeSamplesRemaining = N;  // 64 samples
  }
  current_note_ = (steal + 1) % max_active_notes;
  return steal;
}

void SynthUnit::AllNotesOff() {
  for (int note = 0; note < max_active_notes; ++note) {
    if (active_note_[note].live) {
      active_note_[note].dx7_note->keyup();
      active_note_[note].keydown = false;
      active_note_[note].sustained = false;
      if (active_note_[note].fadeSamplesRemaining == 0) {
        // Fade + !keydown makes GetSamples mark the voice dead after one block.
        active_note_[note].fadeSamplesRemaining = N;
      }
    }
  }
}

void SynthUnit::ProgramChange(int p, int ch) {
  current_patch_[ch] = p;
  const uint8_t *patch = patch_data_ + 128 * current_patch_[ch];
  UnpackPatch((const char *)patch, unpacked_patch_[ch]);
  lfo_[ch].reset(unpacked_patch_[ch] + 137);
}

void SynthUnit::SetController(int controller, int value) {
  controllers_.values_[controller] = value;
}

int SynthUnit::ProcessMidiMessage(const uint8_t *buf, int buf_size) {
  uint8_t cmd = buf[0];
  uint8_t cmd_type = cmd & 0xf0;
  uint8_t cmd_ch = cmd & 0x0f;
  //LOGI("got %d midi: %02x %02x %02x", buf_size, buf[0], buf[1], buf[2]);
  if (cmd_type == 0x80 || (cmd_type == 0x90 && buf[2] == 0)) {
    if (buf_size >= 3) {
      // note off
      for (int note = 0; note < max_active_notes; ++note) {
        if (active_note_[note].midi_note == buf[1] &&
            active_note_[note].channel == cmd_ch &&
            active_note_[note].keydown) {
          if (sustain_) {
            active_note_[note].sustained = true;
          } else {
            active_note_[note].dx7_note->keyup();
          }
          active_note_[note].keydown = false;
          if (active_note_[note].fadeSamplesRemaining == 0) {
            active_note_[note].fadeSamplesRemaining = N;
          }
        }
      }
      return 3;
    }
    return 0;
  } else if (cmd_type == 0x90) {
    if (buf_size >= 3) {
      // note on
      int note_ix = AllocateNote();
      if (note_ix >= 0) {
        lfo_[cmd_ch].keydown();  // TODO: should only do this if # keys down was 0
        active_note_[note_ix].midi_note = buf[1];
        active_note_[note_ix].keydown = true;
        active_note_[note_ix].sustained = sustain_;
        active_note_[note_ix].live = true;
        active_note_[note_ix].channel = cmd_ch;
        active_note_[note_ix].fadeSamplesRemaining = 0;
        active_note_[note_ix].dx7_note->init(unpacked_patch_[cmd_ch], buf[1], buf[2]);
      }
      return 3;
    }
    return 0;
  } else if (cmd_type == 0xb0) {
    if (buf_size >= 3) {
      // controller
      // TODO: move more logic into SetController
      int controller = buf[1];
      int value = buf[2];
      if (controller == 1) {
        filter_control_[0] = 142365917 + value * 917175;
      } else if (controller == 2) {
        filter_control_[1] = value * 528416;
      } else if (controller == 3) {
        filter_control_[2] = value * 528416;
      } else if (controller == 120 || controller == 123) {
        // CC 120 All Sound Off / CC 123 All Notes Off
        AllNotesOff();
      } else if (controller == 64) {
        sustain_ = value != 0;
        if (!sustain_) {
          for (int note = 0; note < max_active_notes; note++) {
            if (active_note_[note].sustained && !active_note_[note].keydown) {
              active_note_[note].dx7_note->keyup();
              active_note_[note].sustained = false;
            }
          }
        }
      }
      return 3;
    } return 0;
  } else if (cmd_type == 0xc0) {
    if (buf_size >= 2) {
      // program change
      int program_number = buf[1];
      ProgramChange(min(program_number, 31), cmd_ch);
      char name[11];
      memcpy(name, unpacked_patch_[cmd_ch] + 145, 10);
      name[10] = 0;
#ifdef VERBOSE
      std::cout << "Loaded patch " << current_patch_[ch] << ": " << name << "\r";
      std::cout.flush();
#endif
      return 2;
    }
    return 0;
  } else if (cmd == 0xe0) {
    // pitch bend
    SetController(kControllerPitch, buf[1] | (buf[2] << 7));
    return 3;
  } else if (cmd == 0xf0) {
    // sysex
    if (buf_size >= 6 && buf[1] == 0x43 && buf[2] == 0x00 && buf[3] == 0x09 &&
        buf[4] == 0x20 && buf[5] == 0x00) {
      if (buf_size >= 4104) {
        // TODO: check checksum?
        memcpy(patch_data_, buf + 6, 4096);
        for(int ch=0;ch<16;ch++) {
          ProgramChange(current_patch_[0], ch);
        }
        return 4104;
      }
      return 0;
    }
  }

  // TODO: more robust handling
#ifdef VERBOSE
  std::cout << "Unknown message " << std::hex << (int)cmd <<
    ", skipping " << std::dec << buf_size << " bytes" << std::endl;
#endif
  return buf_size;
}

void SynthUnit::GetBank(uint8_t *patch_data) {
  memcpy(patch_data, patch_data_, 4096);
}

void SynthUnit::SetBank(const uint8_t *patch_data) {
  memcpy(patch_data_, patch_data, 4096);
  for (int ch = 0; ch < 16; ch++) {
    ProgramChange(current_patch_[ch], ch);
  }
}

void SynthUnit::SetVoice(int slot, const uint8_t *voice_data) {
  if (slot < 0 || slot >= 32) return;
  memcpy(patch_data_ + (slot * 128), voice_data, 128);
  if (slot < 16) {
    UnpackPatch((const char *)(patch_data_ + slot * 128), unpacked_patch_[slot]);
    lfo_[slot].reset(unpacked_patch_[slot] + 137);
  }
}

void SynthUnit::GetSamples(int n_samples, int16_t *buffer) {
  TransferInput();
  size_t input_offset;
  for (input_offset = 0; input_offset < input_buffer_index_; ) {
    int bytes_available = input_buffer_index_ - input_offset;
    int bytes_consumed = ProcessMidiMessage(input_buffer_ + input_offset,
        bytes_available);
    if (bytes_consumed == 0) {
      break;
    }
    input_offset += bytes_consumed;
  }
  ConsumeInput(input_offset);

  // Reset per-channel accumulator at start of each GetSamples call.
  // CLAMP: the capture buffer is shorter than a long offline render, so
  // n_samples must never be used as its length. (It was, and the only
  // reason it never overran was that the buffer used to be 4.5 s wide.)
  channel_samples_written_ = 0;
  int capture = n_samples < max_channel_samples ? n_samples
                                                : max_channel_samples;
  for (int ch = 0; ch < 16; ch++) {
    memset(channel_outputs_[ch], 0, capture * sizeof(int32_t));
  }

  // The effects stage is skipped entirely unless something is switched on,
  // and then the signal path below is bit-identical to a build without it.
  FxRack &fx = fx_rack();
  const bool fx_active = fx.Active();

  int i;
  for (i = 0; i < n_samples && i < extra_buf_size_; i++) {
    buffer[i] = extra_buf_[i];
  }
  if (extra_buf_size_ > n_samples) {
    for (int j = 0; j < extra_buf_size_ - n_samples; j++) {
      extra_buf_[j] = extra_buf_[j + n_samples];
    }
    extra_buf_size_ -= n_samples;
    return;
  }

  for (; i < n_samples; i += N) {
    AlignedBuf<int32_t, N> audiobuf;
    AlignedBuf<int32_t, N> audiobuf2;
    for (int j = 0; j < N; ++j) {
      audiobuf.get()[j] = 0;
    }
    // Which effect channels a note actually touched this block. Silent
    // channels with no time-based effect can be skipped outright, which is
    // what keeps the stage cheap on a project using two tracks out of eight.
    unsigned fx_touched = 0;
    if (fx_active) {
      memset(fx_blk_, 0, sizeof(fx_blk_));
      memset(fx_rest_, 0, sizeof(fx_rest_));
    }

    int32_t lfovalues[16];
    int32_t lfodelays[16];
    for (int ch=0;ch<16;ch++) {
      lfovalues[ch] = lfo_[ch].getsample();
      lfodelays[ch] = lfo_[ch].getdelay();
    }

    // Capture per-channel contribution for this block
    int blockOffset = channel_samples_written_;

    // Render each note, capturing per-channel contribution via save/diff
    for (int note = 0; note < max_active_notes; ++note) {
      if (active_note_[note].live) {
        int ch = active_note_[note].channel;
        // Save mix state before this note
        int32_t saved[N];
        for (int j = 0; j < N; ++j)
          saved[j] = audiobuf.get()[j];
        // Compute note (adds into audiobuf)
        active_note_[note].dx7_note->compute(audiobuf.get(),
          lfovalues[active_note_[note].channel],
          lfodelays[active_note_[note].channel],
          &controllers_, SynthUnit::GetChannelVolume(active_note_[note].channel));
        // Diff = this note's contribution, apply fade, accumulate into channel buffer
        int fadeRemaining = active_note_[note].fadeSamplesRemaining;
        // Hoist the effects routing out of the per-sample loop.
        float *fx_dst = nullptr;
        int32_t *rest_dst = nullptr;
        if (fx_active) {
          if (ch < FX_CHANNELS) {
            fx_dst = fx_blk_[ch];
            fx_touched |= 1u << ch;
          } else {
            rest_dst = fx_rest_;
          }
        }
        for (int j = 0; j < N; ++j) {
          int32_t diff = audiobuf.get()[j] - saved[j];
          // Apply per-voice fade envelope (linear ramp to zero)
          if (fadeRemaining > 0) {
            int sampleInBlock = N - fadeRemaining + j;
            if (sampleInBlock < 0) sampleInBlock = 0;
            if (sampleInBlock >= N) sampleInBlock = N - 1;
            int32_t fadeGain = ((int32_t)(N - 1 - sampleInBlock) << 16) / (N - 1);
            diff = (int32_t)(((int64_t)diff * fadeGain) >> 16);
          }
          // Re-mix with faded contribution so subsequent voices see correct mix
          audiobuf.get()[j] = saved[j] + diff;
          if (blockOffset + j < max_channel_samples) {
            channel_outputs_[ch][blockOffset + j] += diff;
          }
          if (fx_dst) fx_dst[j] += diff * FX_IN_SCALE;
          else if (rest_dst) rest_dst[j] += diff;
        }
        // Decrement fade counter, kill voice when fade completes
        if (fadeRemaining > 0) {
          active_note_[note].fadeSamplesRemaining = fadeRemaining - N;
          if (fadeRemaining - N <= 0 && !active_note_[note].keydown) {
            active_note_[note].live = false;
          }
        }
      }
    }
    if (fx_active) {
      fx.ProcessBlock(fx_blk_, fx_mix_, fx_touched);
      // Rebuild the block as effected-mix + whatever channels 8..15 (the
      // preview) contributed, which never goes through the effects.
      for (int j = 0; j < N; ++j) {
        float v = fx_mix_[j];
        if (v > 7.99f) v = 7.99f;
        if (v < -7.99f) v = -7.99f;
        audiobuf.get()[j] = (int32_t)(v * FX_OUT_SCALE) + fx_rest_[j];
      }
    }

    // --- The per-channel capture, finished, and the meters ---
    //
    // Where the rack ran, a channel's capture is replaced by what the rack
    // put into the mix for it: its inserts and the ducker's gain, not the
    // shared reverb (see FxRack::ChannelOut). Where it did not run, the
    // save/diff contribution the note loop summed above already is the
    // channel's output. Either way the capture is now what the channel
    // contributes just before the global filter, which is what a mixer
    // strip means by "this track".
    if (fx_active) {
      for (int ch = 0; ch < FX_CHANNELS; ++ch) {
        const float *post = fx.ChannelOut(ch);
        for (int j = 0; j < N && blockOffset + j < max_channel_samples; ++j) {
          channel_outputs_[ch][blockOffset + j] = (int32_t)(post[j] * FX_OUT_SCALE);
        }
      }
    }
    // Full scale: the output stage does `>> 4` and clips against 1 << 24, so
    // a sample of 1 << 28 here is exactly the point where the master clips.
    // A channel at or over it is one that would clip the master on its own.
    const int32_t kFullScale = 1 << 28;
    for (int ch = 0; ch < 16; ++ch) {
      int32_t peak = channel_peak_[ch];
      int32_t clips = channel_clips_[ch];
      for (int j = 0; j < N && blockOffset + j < max_channel_samples; ++j) {
        int32_t v = channel_outputs_[ch][blockOffset + j];
        if (v < 0) v = (v == INT32_MIN) ? INT32_MAX : -v;
        if (v > peak) peak = v;
        if (v >= kFullScale) ++clips;
      }
      channel_peak_[ch] = peak;
      channel_clips_[ch] = clips;
    }

    const int32_t *bufs[] = { audiobuf.get() };
    int32_t *bufs2[] = { audiobuf2.get() };
    filter_.process(bufs, filter_control_, filter_control_, bufs2);
    int jmax = n_samples - i;
    for (int j = 0; j < N; ++j) {
      int32_t val = audiobuf2.get()[j] >> 4;
      int clip_val = val < -(1 << 24) ? 0x8000 : val >= (1 << 24) ? 0x7fff :
        val >> 9;
      // TODO: maybe some dithering?
      if (j < jmax) {
        buffer[i + j] = clip_val;
      } else {
        extra_buf_[j - jmax] = clip_val;
      }
    }
    channel_samples_written_ += N;
  }
  extra_buf_size_ = i - n_samples;
}

void SynthUnit::ReadChannelMeters(int32_t *out) {
  for (int ch = 0; ch < 16; ++ch) {
    out[ch] = channel_peak_[ch];
    out[16 + ch] = channel_clips_[ch];
    channel_peak_[ch] = 0;
    channel_clips_[ch] = 0;
  }
}

void SynthUnit::GetChannelSamples(int channel, int n_samples, int32_t *buffer) {
  if (channel < 0 || channel >= 16) return;
  // channel_samples_written_ counts the whole render; the capture only
  // covers its first max_channel_samples.
  int avail = channel_samples_written_ < max_channel_samples
      ? channel_samples_written_ : max_channel_samples;
  if (avail > n_samples) avail = n_samples;
  for (int j = 0; j < avail; ++j) {
    buffer[j] = channel_outputs_[channel][j];
  }
  // Past the capture window the caller would otherwise read whatever the
  // previous call left behind.
  for (int j = avail; j < n_samples; ++j) {
    buffer[j] = 0;
  }
}


