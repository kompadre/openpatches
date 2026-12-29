# CHANGELOG.md

Append-only record of completed work and structural changes, newest first.

## 2026-12-29: msfa.wasm without debug info

1.38 MB down to 50 KB; the rest was debug info, with folder paths of the machine it was built on. The program is byte for byte the same.

Tests: 1971 unit; full e2e 291 of 293. The two others are live-session specs in `collab` ("each kind of conflict", known; "a dropped socket", new to the list) that fail at times when the whole suite runs in parallel; alone they pass 6 of 6, with the old file too.

## 2026-12-29: The engine is a submodule

`msfa-engine` is public now (Apache-2.0) and pinned here as `external/msfa-engine`, as in fmguessr, instead of being read from the folder next door. A fresh clone can build the WASM and run all unit tests after `git submodule update --init`. The shipped `msfa.wasm` is unchanged: building from the pin gives the same program.

Tests: 1971 unit.

## 2026-12-29: File menu, Import and Export as submenus

Everything that is imported, loaded or exported is behind two entries. Commits 24f1c08, b04a497.

- A mouse opens them by pointing; on phones the list unfolds under the entry.
- "Import into This Project…" is "Parts of Another Project…" now.
- The tour opens the Import list and its dialog stands beside it.

Tests for this and the entry below: 1971 unit; full e2e 293, all green.

## 2026-12-29: MIDI import, a patch for each instrument

Commits cb0daab, 1e8b63c, 531181a.

- Each instrument in the import dialog has a search field, filled in with its name, and a 🔍: patches like it from Shared, and from the codebook for the account let in, to hear and to use on the new track. What is used also goes into DOWNLOADED.
- `patch-finder.js` asks for each word by its first five letters, since DX7 names have only ten, and sorts what comes by how alike it is.
- Instruments without a name of their own get the General MIDI name of their program (`gm-instruments.js`).

## 2026-12-29: MIDI import, whole files

File › Import MIDI… makes a new section of a .mid file, with a track per instrument, or one pattern as before. Third and last phase of MIDI import/export. Commit 4a73cd7.

- The dialog lists the instruments: choose each one's track, leave it out, merge two on one track, rename. All drums share one kit track.
- Bars that come again are one pattern, and bars that always follow one another a phrase of up to four; nothing is cut where a note rings. The section takes the file's tempo.
- `midi-import.js` is the dialog; `song-plan.js` makes tracks, patterns and clips, and knows nothing of MIDI.
- **Fixed:** in .WAV exports a key struck again between the rows could be silenced by its own earlier note.

Tests: 1961 unit; full e2e 289, all green.

## 2026-12-29: Track chooser by finger, recent patches, refused nicknames

Commit cc19804.

- A finger slides along the ♫ track chooser from number to number and takes the one it lifts from.
- The list of recent patches holds 20.
- A nickname the server refuses is answered with "You cannot use this nickname, please change", in the Profile and in Share….

## 2026-12-29: Import parts… on the projects' cards

The Import into This Project dialog, from a project's card in Patches: pick patches and patterns of it without opening it. The dialog now lists patches by the names their user gave them, from a file too. Commit 848428b.

## 2026-12-29: MIDI import, one instrument as a pattern

File › Import MIDI… makes a new, unplaced pattern of one instrument of a .mid file, and offers the file's tempo. Second phase of MIDI import/export; whole files are next (SESSION.md). Commit 6948e0a.

- **Written** notes keep their places, triplets, nudges and rolls (as hits) included, so an exported pattern comes back the same. **Played** ones go to the nearest sixteenth or triplet.
- General MIDI drums land on the nearest of the kit's seven; those with nothing like them are left out and counted.
- `midi-parser.js` reads the file; `notes-to-pattern.js`, which knows nothing of MIDI, is there for transcription too.
- Not read: the sustain pedal, tempo changes, film-frame time. Bars stay 4/4.

Tests for both: 1947 unit; full e2e 285, all green.

## 2026-12-28: The page behind Caddy stayed old

The containers mounted `index.html` as a single file, which stays the old one when the file is replaced; new scripts then failed on the old page. Caddy takes it from the mounted project folder now, by one fixed route, and serves nothing else from there. Commit cf9b49a.

## 2026-12-28: Phones sideways, the rest

Completes the phone layout of the entry below. Commit 9da358a; played on a real phone by the user.

- **Edit** is two halves that scroll by themselves: the patch, and its parameters. **Scope**, **Device** and **Log** fill the view.
- **Dialogs** take nearly the whole low height and stay above the phone's own keyboard, with the field being typed in kept in view (`keepAboveKeyboard`, `modal.js`).
- **Tutorial:** texts for phones where a phone does it differently, and the tab a step is about stays lit. Fixed: started again right after loading, it fell back to step 1.
- The phone tests run sideways; what only exists upright has a block of its own.

Tests: 1928 unit; full e2e 281, all green.

## 2026-12-28: Cut one sound out of a longer .wav

Built 2026-12-25, in use by the user since. Commits 7726dfb, 14f2fbc.

- A .wav with many sounds opens a dialog before the upload: pick a sound it found, drag its edges, or mark one by hand, and hear it. Only that piece is uploaded, as 16-bit mono. One short sound skips the dialog.
- `wav-slicer.js` finds and cuts, `wav-cutter.js` is the dialog. 8, 24 and 32-bit files can be read; 24-bit ones used to draw no waveform.
- In fmguessr, 32-bit float files no longer come out as noise (3f68b9f).

## 2026-12-28: Phones sideways, Tracker controls, "Turn your phone"

A phone is used sideways now; upright still works for those who want it. Shared, Edit, Scope, Device, Log, the dialogs and the tutorial follow (SESSION.md). Commits 88e7c0e, 2397371, 7aa3e6b.

- **Sideways:** tabs down the left, menu and transport in one line, and Piece, Section, Tracker, Pattern, Patches and Mixer each a full screen. What a phone is gets decided in `phone.js`, by touch and the short side.
- **Tracker controls** (`tracker-pad.js`), after LSDJ: A enters or changes a note, B and the D-pad go by bars and tracks, B + A deletes, and rarer actions have buttons of their own instead of three-button holds. [Pad | Keys] switches to the keyboard, a tap on the lit one folds it. With this the Tracker's phases (TODO.md, 2026-11-07) are complete.
- **Turn your phone** (`phone-screen.js`): an overlay over an upright phone, with "I know, I want portrait". Turning the phone, or ⛶, goes full screen without the browser's bars (tried by the user). `manifest.json` and icons for the home screen.

## 2026-12-28: Key and transposition

Both are settings of the project, in the Piece panel's first line. Commits 4538887, ae53423, 1177db2, b9acaa6.

- **Transpose:** up to two octaves either way by semitones. Heard, not written (`soundedMidi`): playing, MIDI out, the WAV export, previews, and notes played by hand. Drums stay. Not in the MIDI export of a pattern.
- **Key:** root and scale, C major by default (`key.js`). It moves no notes; the Transpose list names the key each step makes, in the same scale.
- Folded, the Piece panel hides both. First built as File-menu commands that rewrote the notes by an octave; replaced the same day.
- Project format 7, live-session protocol 7: older pages refuse, and need a reload.

## 2026-12-28: Tracker: the active pattern

The clip under the cursor is the active one: drawn in more of its colour, shown in the Pattern editor, and what Play Pattern plays. A running pattern loop moves along; a take does not. On its fill OFF and default velocities are near black. Commits 9e3e90d, 48535ce, 0a3f96c.

## 2026-12-28: The server's codebook, and rows in the Shared tab

- **Codebook:** the account the server lets in can search its 2,000 voices by name and tag, hear and download them. Nothing is listed before a search. Needs fmguessr 71cb72e or later with `-db`. Commit 2ed755d.
- **Rows** that unfold instead of cards; **Download** puts single patches into one container, DOWNLOADED. Commit 7f691d3.
- **The ♫ track picker** floats over the page, so a container's scrolling list no longer cuts it off. Commit a339d94.
- **Recent patches** also takes patches heard, edited, made or downloaded, not whole containers. Commit b7d43a0.

Tests for the day: 1928 unit; e2e 276, all green after one test was re-aimed (a taller Piece panel had moved the lane it drops on) and two reference pictures were renewed for the new line.

## 2026-12-27: Hits, triplets and groove

A row is now six ticks. Quintuplets and a syncopation tool were dropped by the user: too rare, and moving notes does the latter.

- **Between the rows:** a note can start on any tick, be struck 2–8 times ([Hits]) and fade or grow to an end velocity. The engine keeps the time of what falls off the row (engine protocol 4), not the page.
- **Triplets:** a beat has 4, 3 or 6 steps, by the strip above the Pattern editor's grid or [Beat] in both editors. Dividing it moves its notes onto the new steps. Step record and takes follow the steps.
- **Groove:** one for the project, beside the tempo: swing 8ths or 16ths, laid back, pushed, with an amount and accents; tracks can be kept straight. Applied when played (`groove.js`); the notes stay as written. In the WAV export, not in the MIDI export.
- Project format 6, live-session protocol 6: older pages refuse, and need a reload.
- Fixed on the way: a pattern placed nowhere lost its velocities; an edit while playing could strike an early note twice; a long Tracker message moved the grid under the pointer; an edit's carried block jumped back to a resting mouse.

Tests: 1897 unit; e2e 235, all green but the known flaky phone meter test, and one layout check that the Groove button broke and that was fixed and rerun.

## 2026-12-27: [+] on an empty track

An empty Mixer strip has one [+] with a menu of the engines, instead of a Drums button: DX7 (starts with INIT VOICE) or Drums (the default kit). It is the patch menu with other entries; a new engine is one more line in `ENGINES` (`voicebank.js`).

## 2026-12-27: Projects online: sharing, accounts, sync

Was "Projects online" in TODO.md. Needs fmguessr's server with `-db`; endpoints and limits in API.md.

- **Shared tab:** find what others published by name and tag, play it, open a copy, import parts. File › Share… publishes a project, a container or a patch, or saves it for oneself only. Recordings and their names never leave.
- **Account:** a code of six words, no address, no real name. Before the first public share the user declares to be responsible for it; there is no moderation.
- **File › Profile…** (was Collaborate…): name and colour, which go with the account; login; sync; live sessions.
- **Sync,** switched on per project (`sync.js`): keeps it the same in every browser one is logged in with. Changed in two places, the user decides with both dates; "Keep both" carries on in a copy. The server refuses an upload that would overwrite something unseen.
- Limits: patch 4 kB, container 64 kB, project 512 kB, 20 MB per account.
- Privacy text (legal/PRIVACY.md, Legal window); the access log is capped at 3 × 10 MB.

Tests: 1826 unit, e2e 224; `shared` and `sync` also against a real server. The full run found one mistake in a `shared` test, corrected since.

## 2026-12-26: Undo and redo

Ctrl/Cmd+Z takes back the last change to the project, Shift+Z or Ctrl+Y brings it back; both are in the History menu, which names what comes next. `undo.js` watches the session like a shared session does, so no editor knows about it.

- **Covered:** patterns and their notes, tracks with their sounds and effects, sections, the piece, tempo, names. Not the bench, and not mute, solo, loop or folding.
- **Steps:** one action, one slider move or one recorded take. Similar steps in a row go back one by one while they are the latest thing done; a step of another sort packs them into one ("notes in Bassline (4 changes)").
- **Tracker:** it announces typing only after a pause, so it marks each keystroke (`session.markEdit`) and undo cuts the change there.
- **Shared sessions:** only one's own edits, and nothing someone else has changed since.
- In memory, 200 steps, dropped when another project opens.

Tests: 1776 unit; e2e `undo`, `collab` and `tracker` (39), all green. The full e2e run is put off until the shared projects are in.

## 2026-12-26: The delay on an imported sound comes along

The matcher now takes a clear delay off a recording before it matches, so the patches are dry. The finished import says what was found, "Delay found: 300 ms, feedback 36%, mix 28%", with an **Apply** button (`echo-offer.js`).

- **Apply** sets the project's delay time and feedback, and switches the delay on, with its mix, for the tracks playing a patch from that import (by patch id or `voiceKey`). With no such track it says so.
- **One delay for all tracks:** if that changes the delay under another track, it asks first and names the track.
- The settings are `echo` (`time_ms`, `feedback`, `mix`) in the finished job; fmguessr 6ff5a9e. Rooms, tape wobble and multi-tap delays are not looked for.

Tests: 1758 unit, full e2e 212, all green.

## 2026-12-26: Export Piece to .WAV

File → **Export Piece to .WAV…** saves the whole piece as Piece mode plays it, without playing it: about two minutes of music in under half a second.

- **The file:** 44.1 kHz, 16-bit, mono. The piece once through, then up to 10 s of releases and echoes. Not in it: external MIDI gear and other people's tracks in a shared session.
- **How:** `piece-render.js` walks the sequence, Player and tempo that playback uses without a clock, and a worker (`piece-worker.js`) renders the notes with its own engine. The page and playback carry on meanwhile.
- **The dialog** (`piece-export.js`) shows progress and can cancel. It stays open only to say that the mix distorts, naming the loudest tracks, or that a jump in the Tracker keeps the piece from ending (it stops at 20 minutes).
- **Effects:** `fxSnapshot()` in `fx-params.js` is now the one description of the rack, for playback and the export.
- **Known:** notes start on the engine's 64-sample grid, at most 0.7 ms off. DX7 envelopes ignore the sample rate, so at the browser's usual 48 kHz patches fade about 9 % faster live than in the file.
- **Later that day** (`msfa-engine` e73843a): they no longer do. An envelope takes the same time at every sample rate, so playback matches the file, and notes ring slightly longer live than before.

Tests: 1753 unit, full e2e 210, all green.

## 2026-12-26: Real releases and tremolo; stopping stops everything

Every note was cut 1.5 ms after its key went up, a safeguard against stuck sounds, and patches with tremolo played without it. Matches from fmguessr therefore sounded different here. `msfa-engine` 9ed896a.

- **Releases** play as the patch describes. The safeguard is now a limit in the wasm target: 5 s after the key goes up a note is faded out, after 6 s it is silent. When all 32 voices are busy, the note released longest ago gives way first.
- **Tremolo** (LFO amplitude modulation) works. Saved projects sound a little different: notes ring on, and patches with tremolo have it.
- **Patch transpose** is still ignored, on purpose: saved projects contain transposed patches and would shift by octaves.
- **Emergency Stop, Mute and both Panic buttons** end every sound: the transport, the engine, WAV files, the tuning fork and the MIDI output. Before, WAV files and the fork played on, and the Panic buttons only reached the MIDI device. Whoever starts a sound outside the engine registers it (`playFile()`, `trackSound()` in `audio-manager.js`).
- **A hidden page** stops everything after 5 s, a running song or recording included, and suspends the audio until the page is back (`stopWhenHidden()`).

- **Later that day** (`msfa-engine` 0fd23aa): a released note with tremolo is no longer cut off in the pause between two beeps, and `external/msfa-wasm`, the engine copy nothing used any more, is gone.

Tests: 1742 unit; engine 15; full e2e 207, all green. `wav-cutter` › "pick a found sound" fails about 1 run in 36 on a revoked blob URL, with and without this change.

## 2026-12-25: Percussion engine — a drum kit on one track, engine swap, recent patches

A track can play a synthesised drum kit instead of a DX7 patch. Three phases agreed up front, then two requests from the user's review. Commits 2dce0df, b763098, 292b856, 2f3f2cf, 51017ba; `msfa-engine` a63b37d, b0171e3, 9cc8c84.

- **The sound** (`msfa-engine/src/percussion.*`): seven drums from one recipe, a decaying tone with a pitch drop plus filtered noise, seven knobs each. Drums join the mix before the effects, so volume, mute, effects, meters and the Scope treat them like FM. A channel plays whatever was last loaded into it. FM output is bit-identical (golden `2447db6f`).
- **The keys:** the seven white keys in any octave (kick, snare, clap, closed hat, low tom, open hat, high tom); a black key plays the drum below it. Notes placed before this rule on D#2, A2 and C3 changed drum.
- **The track:** **Drums** on an empty Mixer strip. The kit is saved, exported, shared and auditioned with its track; `SCHEMA_VERSION` 3. One check, `hasSound()`, replaced the scattered `voiceData` tests.
- **DX7 / Drums** on every strip swaps the engine, also while playing. The other engine's sound and name wait in `track.parked`.
- **The spanner** opens the strip's sound in the Edit pane: the kit's pads and knobs (`kit-panel.js`), or the patch.
- **Drum names** on the piano roll's rows, two letters (BD, SD, CH) in the Tracker.
- **Recent patches:** a DX7 strip's name opens the last 10 used (`patch-menu.js`, `recent-patches.js`); a pick keeps the strip's mix.
- **Shared sessions:** each drum is saved on its own; an engine swap lands whole or not at all. `PROTOCOL` 5: everyone needs this version.

Tests: 1736 unit; engine 7; full e2e 204, all green (`collab` and `scope` run with one worker, see SESSION.md).

## 2026-11-23: One selection across three editors — the Tracker joins the bus

Selecting a clip in the Section and pressing Delete did nothing: the "active pane" was never a real system. What existed was `selection-bus.js` (roll ↔ Section mutual deselection) plus the Tracker's canvas DOM focus — and the Tracker was **off the bus**. Worse, a Section clip's mousedown `preventDefault`s (drag/marquee), so clicking a clip never blurred the tracker canvas; it went on eating Delete/Escape/Ctrl+C through `stopPropagation` while a clip looked selected. The predecessor of the bus, `key-owner.js` ("the editor pressed last owns the keys"), was removed in 2026-11 without replacing this case.

- **The Tracker subscribes**: when roll or Section claims the keys it drops its selection and armed stamp, and **blur its canvas** — focus alone would never leave it.
- **The Tracker publishes** on any press in its grid, on `extendFromCursor` (Shift/arrow selection) and on `armStamp` (Ctrl+C/X) — so a clip pick or note selection elsewhere drops the tracker's block and cursor highlight.
- The bus header now documents three editors. With exactly one selection alive, Delete is never ambiguous: it goes to whoever holds it.

Files: `html/components/selection-bus.js`, `html/components/tracker.js`. Tests: e2e `tracker` +1 (focus starts in the tracker → clip pick steals the keys and Delete takes the clip, notes untouched; the reverse direction drops the pick) — navigates the Section's 400 ms double-tap-to-delete window. 1626 unit; e2e `tracker` (26), `section-select` / `pianoroll` / `section-loop-knob` / `section-push` (20) green.

## 2026-11-20: Mobile — Edit, Scope, Device and Log under one Misc tab

Ten icons overflowed a phone's width and wrapped Mute onto a second line (the user's Android). The bar is now Patches, Pattern, Tracker, Section, Mixer, **⋯ Misc**, Mute; Misc drops a menu under the bar with Edit, Scope, Device and Log, labelled. They are **the same buttons**, moved into `.dock-misc-menu` — classes, handlers, the tutorial's programmatic clicks and `showBottom()` are untouched — and `activateTab` lights Misc while one of their panels shows. Picking an item or tapping elsewhere closes the menu. Desktop is unchanged.

Files: `html/components/toolbar.js`, `html/style.css`. Tests: e2e `mobile` +1 (one row of seven tabs, the menu's open/close, the panel and the lit Misc) and the Scope test now goes through Misc. 1594 unit; e2e `mobile` / `layout` / `scope` (27) green. Commit 8bc1cf6.

## 2026-11-20: Meters dead for returning users — a stale cached worklet

After the metering release some users — and the user's own profile, through every cache, storage and IndexedDB clear — saw no meter or scope activity, with sound and no console errors; a private window or a fresh profile worked. Reproduced in a persistent Chromium profile: **`dx7-processor.js` was requested once, on the first visit, and never again** — not on a hard reload, not with DevTools' "Disable cache". With no `Cache-Control` the browser guessed freshness from `Last-Modified` (days, for a file unchanged for weeks; Caddy serves the checkout's mtimes), and Chrome's AudioWorklet module fetch ignores the reload's bypass flags. The new page drove the old processor, which ignores `meters` and `scope` without a word.

- **`Cache-Control: no-cache`** from Caddy (`?Cache-Control`, so the API keeps its own) and `server.py`: revalidate every load, a 304 when unchanged. Measured: the worklet then revalidates on every load.
- **`ENGINE_PROTOCOL`** in `audio-manager.js` and `dx7-processor.js`: in the worklet and wasm URLs (`?v=2`) as a new cache key — the only thing that reaches a browser already holding a stale copy — and echoed in `ready`, with a console warning on a mismatch so this cannot be silent again. Bump both when either side's messages change.
- `msfa.wasm` rebuilt cleanly; the stray `_msfa.wasm` removed.
- **Limit:** a browser that cached the old modules may still serve them on a plain reload until its guess expires; one hard reload fixes it now (before, none did).

Tests: `engine-protocol` (3: the constants agree, a protocol-less `ready` warns, both URLs carry the version); e2e `audio` / `meters` / `scope` / `fx` (31) green. Commit 968b97d.

## 2026-11-19: Mixer metering — level and clip per strip, the master, the record light, the Scope

Five phases, agreed with the user up front; c0519b3, 65bcf57, 0f13e0c, 909356b, f26bb88.

**P1, the data path.** A new export, `read_channel_meters()`: 16 peaks and 16 clip counts since the last call, which clears them. The per-channel capture became **post-effects** (`FxRack::ChannelOut`), so `get_channel_samples()` and everything built on it see what each channel puts into the mix (not the shared reverb return or the global filter). The audio is unchanged — 51 200 samples through the old and new builds, FX off and on, zero differing. The worklet posts `meters` frames ~30 times a second while subscribed, the master measured on exactly what leaves it; `audio-manager.onMeters(cb)` switches the feed on with the first subscriber and off with the last.

**P2, the meters.** `components/meters.js` owns the scale (dB, −60 dBFS floor), the ballistics (instant attack, a falling bar, a held peak) and the clip light, so the Mixer and the transport bar cannot drift; a meter beside every fader and the master in the transport bar. Meters listen only while on screen. The clip latch lives with the owner because the Mixer re-renders every strip on any edit.

**P3, the record light.** Semi-lit on the strip a take or step record will write into (the roll's active voice), a blink when a note actually lands there — Tracker entry included. "Where does what I play go?"

**P4, the Scope.** A bottom-pane item beside Edit, folded by default and off unless shown (the user: "it won't be always on"): one triggered, auto-gained trace per filled slot in the voice's colour, from eight 2048-sample rings filled right after each render and posted ~30 times a second as one transferred array.

**P5, phones.** The master meter became a line across the foot of the transport bar (beside the tempo it cost the editor 37 px), a Mixer row's meter grew to 104 px, the whole meter clears a clip under a finger, and the Scope is a page of cards that fill it. Found on the way: the mobile swipe test's offsets fell outside the grid as soon as anything above it grew — it now swipes the ruler.

Tests: `wasm-meters` (9), `processor-meters` (6), `audio-manager-meters` (6), `meters` (18), `voicebank-meters` (9), `voicebank-record-light` (10), `toolbar-record-light` (8), `processor-scope` (6), `audio-manager-scope` (4), `scope` (14), `toolbar-scope` (5), `transport-bar` +4; e2e `meters`, `scope`, `audio` +1, `mobile` +4; `test/harness.js` models bubbling and `stopPropagation`. 1591 unit + 178 e2e green at P5.

## 2026-11-19: Mobile — the on-screen keyboard follows the tab

On a phone the keyboard was built inside the Pattern panel alone, so the Tracker tab had no keys: a phone could not enter a note there at all, though `enterIntoTracker` has taken on-screen keys since 2026-11-07. Desktop was never affected — it has the `dock-keyboard` strip under every main panel.

Now the mobile layout **moves** the strip. `placeKeyboard(panel)` (toolbar.js, defined only when there is no `kbDock`) is called from `activateTab` and appends `kbToggle` + `kbWrapper` to the Pattern or Tracker panel as that tab shows, then re-measures the black keys on the next frame — their left offsets come from measured widths, which are zero while hidden. It is **one set of key elements**, not a copy: two would need two sets to light up under `updateHighlights`, and a panel of its own would cost every tab the height. Any other tab leaves the keyboard where it was, hidden with its panel. The octave row and the collapsed state travel with the wrapper, so folding the keyboard away holds across tabs.

CSS: the mobile `.dock-panel-pianoroll` rules for `.kb-toggle` / `.keyboard-wrapper` / `.keyboard` now also match `.dock-panel-tracker`, with `flex-shrink: 0` on the strip so the grid (`.tracker-container`, `height: 100%`, `min-height: 0`) gives way above it rather than the keys being squeezed.

Files: `html/components/toolbar.js`, `html/style.css`. Tests: e2e `mobile` +1 ("the keyboard shows under the Tracker and a key enters a note": the strip is visible under the grid with full-height white keys, a tapped C2 lands in the pattern, and the Pattern tab takes the same single `.keyboard` back). 1492 unit green; e2e `mobile` (8) and `tracker` / `pianoroll` / `layout` / `visual` (58) green. The full e2e suite was not run — the user accepted the task and asked to skip the acceptance run.

## 2026-11-19: Tracker — the final rest, shown and edited; the lone knob

**Shown.** `expandTrack` returns `rests: [{clip, startCol, endCol, final}]` (final = the track's last clip, where it loops). Each rest is a dashed outline over its track and margin; the final one carries the loop handle — Font Awesome's arrows-rotate drawn on the canvas (`\uf021`, the font loaded once via `document.fonts.load`, `↻` until then) — on its last row, with a tooltip.

**Edited.** Dragging the handle resizes the rest a row at a time, written on release (the grid grows a bar past a lengthening rest); up to its first row or past removes it.

**The lone knob** (user). With no final rest, while the cursor is inside the track's last pattern, the knob shows in the margin on the row just under it (under the +), belonging to that pattern; pressing it inserts a one-row rest there and starts dragging it. A click leaves the one-row rest, a drag back up removes it.

**Growing into a rest.** A final rest abuts the last clip, so the + (and a note dragged past its pattern's end) had become "No room". Now, as in the Section pane, the pattern grows into the rest: `growBlocker` ignores rests, `giveWay(project, patternId, measures, {dryRun})` shrinks each rest in the way from its top (its end, the loop point, kept) or removes it once passed. A pattern clip past the rest still blocks.

Files: `html/components/tracker.js`, `tracker-model.js`. Tests: `tracker-view` +8 (the rest drawn, the handle, no handle on a middle rest, + and a note drag into a rest, the lone knob ×3), `tracker-model` +3; e2e `tracker` +2. 1492 unit, 163 e2e — the whole suite, after acceptance, green.

## 2026-11-19: Section — the loop knob, rest clips, pushing clips; Font Awesome

**The loop knob.** Under the last clip of a lane, a round knob with Font Awesome's `fa-arrows-rotate` (the loop point). Shown on the hovered lane on a desktop (`@media (hover: hover)`), on the selected lane on touch (`hover: none`); hidden mid-push. Dragging it down adds a **rest** from the lane's end to the knob, at the snap resolution; under a rest it resizes that rest, and dragged up to or past the rest's start removes it.

**Rest clips** — the lack of a pattern (user: not a new empty pattern). Model `{id, trackId, patternId: null, rest: true, startCol, lengthCols}`: `createClip` builds it, `clipCols` resolves it without a pattern (so overlap, section length and a lane's end count it), `addClip`/`updateClip`/`normalizeProject`/collab-ops' invariant check accept it. The sequencer keeps rests out of the note placements but counts them in `length` and `tracks()` ends, so **the Player loops that track at the rest's end**. Everything reading `getPattern(clip.patternId)` skips it. In the Section a rest is a dashed outline with no name: selectable (no action bar), removed by Delete or a double-tap, not movable, skipped by Copy.

**Pushing clips.** A clip dragged or lengthened into another **pushes** it instead of being refused, with a ghost where each pushed clip lands. `planPush` (pure) plans, `applyPush` commits in an order where no step overlaps. Down: only what is hit moves, gaps absorb, a rest shrinks from its top (the loop point stays) and disappears once passed. Up (a move): only the room above — gaps and rests — is used; the start clamps where everything above is packed from column 0. On another lane, clips from the drop point on are pushed down. A lane click onto a clip, a Copy stamp and the knob growing a rest into a clip are still refused.

**Font Awesome Free 7.3.1**, vendored (solid set only: `html/vendor/fontawesome/`), linked in `index.html`, credited in CREDITS.md.

Files: `html/components/section-editor.js`, `project-model.js`, `collab-ops.js`, `tracker-model.js`; `html/synth/section-sequencer.js`; `html/style.css`; `index.html`; `CREDITS.md`; `html/vendor/fontawesome/`. Tests: `section-editor` +13 (knob, rests, pushing; 4 refusal tests became push tests), `section-sequencer` +1, `project-model` +1; e2e `section-loop-knob` ×2 (the font loads; hover; touch; rest + Delete), `section-push` (push + ghost, eating a rest). 1481 unit, 161 e2e — the whole suite, after acceptance, green.

## 2026-11-19: MIDI input enters the Tracker

A controller's note-on goes into the Tracker as an on-screen key does — toolbar `enterIntoTracker(midi, how)`, shared by the key's `handleStart` and `handleMidiMessage`, calls `trackerRef.enterKey(midi, how)` while the Tracker tab is active and no take or step record runs; the pitch entered is the folded one (`foldIntoRange`), what is heard. From a **controller only** (user: the on-screen keys stay one plain note a row): **velocity** is stored on the note (`playedVelocity`: 1–127, 100/none → no `vel`), at the cursor and in a selection fill; **chords** — a note-on while other entered controller keys are still down (`trackerHeld`) takes the next free lane on the first note's row (or across the selection's Step rows), the cursor stepped once; past `MAX_LANES` (4) heard, not entered, with a status message. The commit re-derives sub-lanes by pitch.

Files: `html/components/toolbar.js`, `tracker.js`, `tracker-model.js`. Tests: `toolbar-record-keyboard` +6, `tracker-view` +1, e2e `midi` +1. Full suite run after acceptance: 1470 unit, 159 e2e green.

## 2026-11-18: Track speed replaces the clock divider; Tracker reload fix and + to grow a pattern; goldens no longer rewritten by the test run

**Track speed** (user: "nobody gets the clock divider"). The Tracker head's button reads **1× ½× ⅓× ¼× ⅙× ⅛× ¹⁄₁₆×** (click slower, Shift+click back) and the **Player** applies it: a head holds each row for that many ticks (`phase`) before it steps, so the track's own line moves that much slower, the **whole clip plays** (the divider only ever reached the start of its pattern inside the clip span), its notes last that much longer, a command on its row acts once the row is done, and the vote counts a slow head as on its last row only on that row's last tick — **a Section waits for its slowest track** (confirmed with the user on the "Poison" piece, whose sections stretch to 24–32 s; the piece's bar count is nominal). Sequences now speak rows only — `eventsAt` and `locate` unscaled — and expose a live `ticksPerRow(trackId)`. The Player's outer `col()` **wraps at the scope's range**, so a stretched Section goes round under the slow head instead of running into the next piece part. A take on a slow track is sized in its rows (`mapRecordColumn` returns `ticksPerRow`). Stored as before in `track.divider` (now 1–16, `MAX_DIVIDER`), so saved projects and the collab atom are unchanged; collab names it "speed".

**Tracker blank after a reload.** The project is ready before the dock is in the document, so the Tracker's first render ran detached: the canvas was sized from `inner.offsetWidth` (0) and showed only the ruler, and the Section pane's outline came out one row tall, until anything (Play) redrew it. `draw()` now uses the layout's own width, and a `ResizeObserver` on the scroller re-reports the viewport.

**+ where a clip ends.** On the clip's last row in the margin (the ✎ is on its first), a **+** adds a bar to the pattern — the popover's "+ Bar to pattern", shared as `growPattern`, refused with "No room" when the grown clip would collide; hovering says "Add a bar to Riff (1 → 2)". Only on clips spelled in repeats (a cut clip does not end where its pattern does).

**Goldens.** `node --test test/` ran `test/golden/update.js` as a test file, rewriting every golden from the current code on every run — racing `golden-playback`'s reads (one flaky failure) and leaving the goldens unable to catch a regression in a full run. The script is gone; `npm run golden:update` is the golden test with `UPDATE_GOLDENS=1`, writing instead of comparing. `section-divider.json` regenerated on purpose (its reference walk models speed; `today` unscaled); the other eleven byte-identical.

Files: `html/synth/player.js`, `section-sequencer.js`, `transport.js`; `html/components/tracker.js`, `toolbar.js`, `project-model.js`, `collab-panel.js`; `html/style.css`; `package.json`; `test/golden-capture.js`, `golden-playback.test.js`, `test/golden/section-divider.json`; `test/golden/update.js` (removed).

Tests: `player` +8 (speed: stepping and durations, whole clip and the vote, last-row-last-tick, live change, seek, commands, hand-over, the piece), `section-sequencer` −6 +3 (rows unscaled, live `ticksPerRow`, the piece), `transport` +1 (a slow take's mapping), `tracker-view` +2 (the +, refused and absent on a cut clip) and the speed button's labels, `project-model` (1–16); e2e `tracker` +2 (after a reload — fails without the fix, canvas 37 px vs 304 — and the + click). 1459 unit, 157 e2e — the whole suite, run in the foreground after acceptance, green.

## 2026-11-17: The Player — one Playhead per track

The transport used to map every tick onto a stateless sequence and fire what was there. Now a **Player** (`html/synth/player.js`) owns *where every track is* and *what fires*; the transport keeps the clock, the modes, external sync and MIDI clock out, and hands firing and locating over. Position state lives in the Player, in memory, never in the project or the sync. Five phases, each committed on its own (SESSION.md kept the decisions; this is the sum).

**Heads, loops and the Section's end** (phase 1). Every track with a clip in the scope has a **head**; heads walk together one row per tick, gather the notes under them, and over a gap between clips keep stepping silently. At the **exact end of its track's last clip** — never rounded to the bar — a head wraps to the scope's first row and is **looped**; a short track therefore loops against the longer ones (a 12-column cut against a bar is 3 over 4, which is the point). A track with no clip in the scope has no head. The Section ends on the tick a head sits on its last row *not yet looped* while every other head has looped, is stopped, or sits on its own last row (so equal tracks leave together); then every head is sent to row −1 of the next scope — the next pass or part of the piece, or the Section again — lands on row 0 with the looped status cleared, and that tick carries the recorder's `seam`. The heads run **one row ahead of the clock**: a head at row N has armed N's notes for the next tick. `seek` (`player.start(col)`) replays the walk from the top; the transport seeks whenever a tick's worker count is not the one it expected (first tick, external `continue`, a skipped tick). **Behaviour changes, accepted:** a short track no longer falls silent after its last clip but loops; a section whose longest track ends mid-bar ends there; the piece's total length is nominal.

**Explicit notes** (phase 2). The Player emits typed `on`/`off` events and keeps a sounding registry counting **real ticks**, so a seek or jump never cuts a note; the one synthetic off is the Section transition's all-notes-off, ordered ahead of row 0's ons. One output interface (`html/synth/note-output.js`) replaces the bare `playNote`: ons held open (`sustained`), offs via the stop the chain returns (promise-aware), `allOff()` on Stop. A stale tick passes only the offs. Tails that rang across a loop restart are now cut at the transition.

**Recording through the Playhead** (phase 3). A take writes into **the track on screen** and at the column **its head** was on at that tick — the transport keeps a take log of head rows per tick, so a looped short track records into its own bar. `activeRecordSlot` is gone: the recorder's slot is the roll's active slot (`pianoroll.getActiveSlot()`), for audition, note-off and the take alike — and with it the long-standing "a live take can land on the wrong track" bug. The keyboard's voice select now moves the roll and the tracker directly (the bank skips voiceless slots).

**Per-track moves from the effects column** (phase 4). One registry (`html/synth/tracker-commands.js`) with **two names per command**: the stored letter is FastTracker II's where FT2 has the effect, the human-readable name is what the status line speaks (`commandByName` takes either). `B` **jump** (FT2 Bxx) to row N · `D` **break** (FT2 Dxx): the Section ends after this row · `R` **back** N rows · `K` **skip** N rows · `S` **stop**: the track rests until the next Section. Arguments count rows. A command is read when the head arrives at its row and takes effect on its next step; a backward or past-the-end move is a loop; a stopped head counts as satisfied; `break` decides the vote. Unknown letters stay stored, draw dim, and are ignored. Mid-play edits no longer re-seek by a nominal column: the rebuilt Player **restores** the old one's state (heads, clock, sounding). The position broadcast carries `heads`; the **Tracker** draws a line per track and the **Section pane** a marker per lane where a head differs from the global playhead (orange; grey when stopped). The roll already followed the edited track's head.

**Humanize** (phase 5). `track.humanize = {timing, velocity}`, from the Tracker head's **≈** button (off → ¼ → ½ → 1, Shift back). Velocity moves up to ±32·velocity, timing up to ±½ row·timing, converted at the live tempo when scheduled. Early notes ride the one-row lookahead — handed out a tick ahead and scheduled before their tick — late ones after it, both from the tick's due time; un-nudged notes still fire on the tick; the transition's offs precede an early row-0 note; Stop cancels pending nudges. Seeded as a hybrid: (track, row, **pass since Play**, seed) — every pass breathes differently, every Play repeats the performance; one `seed` knob away from varying every time.

**Golden capture** (phase 0, `test/golden-capture.js`, `test/golden/*.json`, `node test/golden/update.js`): today's sequencers pinned per column over twelve fixtures; the four mixed-length fixtures carry the expected delta under the loop rule, which phase 1 met.

Files: `html/synth/player.js`, `note-output.js`, `tracker-commands.js` (new); `transport.js`, `section-sequencer.js`; `html/components/tracker.js`, `section-editor.js`, `pianoroll.js`, `toolbar.js`, `project-model.js`; `html/style.css`.

Tests: new `golden-playback` (13), `player` (52), `note-output` (5), `tracker-commands` (4); `transport` +9, `tracker-view` +3, `section-editor` +1, `toolbar-record-keyboard` +1, `velocity-and-fx` +1; one `transport` expectation updated to the accepted short-track loop. 1452 unit, 155 e2e — the whole suite, run in the foreground after acceptance, green.

## 2026-11-17: Tracker velocity and effects columns; playback honours velocity

The Player's testing playground (TODO.md › Player), ahead of it. Reverses the 2026-11-07 "note-ons and note-offs only".

**Velocity column, per lane.** Every expanded sub-lane is now a note cell (46px) plus a velocity cell (26px). The velocity lives on the note (`note.vel`, 1–127, omitted at the default 100 — a pattern of plain notes stores exactly what it did), so every placement of the pattern shares it. On the velocity cell, digits roll the value (`8`,`0` → 80, clamped at 127), Delete returns the default; the default draws dim, a set value plain. Copy/cut/paste and block moves carry it; `mergeDuplicates` keeps the kept note's. Over collab the note atom's value grows from bare `dur` to `{dur, vel}` only when a velocity is set, and a malformed one is dropped on apply.

**Effects column, one per track**, at the track's right edge (34px), compact or expanded. A letter A–Z is the command, digits roll the argument (0–999), Delete clears the row. Commands are stored on the **section**, per track (`section.fx[trackId] = [{row, cmd, arg}]`, sorted, one per row) — not in patterns: a command marks the track's timeline (it works in the gap between clips) and a shared pattern must not drag commands to every placement. `createSection` always carries `fx` (collab's refill deletes what the factory omits); it travels as the section's `fx` field atom, whole, last write wins. The command set is open — the Player gives commands their meaning (the first will be "move this track's position").

**Playback honours velocity end to end.** The sequencer's events carry `vel`; the transport passes `{velocity}` through `playNote`; the MIDI out already took it, and the internal synth path (`playNoteOnChannel`, `playNoteRealtime`) now receives it instead of silently playing 100. A MIDI-in take records its velocity onto the note too (`activePresses` keeps it; 100 is not stored); mouse and keyboard presses stay at the default.

The cursor knows its sub-cell (`cursor.sub`) and the FX column (`lane === viewLanes`); arrows walk note → velocity → next lane → FX → next track. Selections, stamps and moves stay on whole lanes (note + velocity together) and never include the FX column.

Files: `html/components/project-model.js`, `tracker-model.js`, `tracker.js`, `collab-ops.js`, `pianoroll.js`, `toolbar.js`, `html/synth/section-sequencer.js`, `transport.js`, `html/app.js`.

Tests: new `velocity-and-fx` (9: normalize/set/clamp/clear, copy-paste, collab note atom and section fx round-trips, sequencer `vel`); `tracker-view` +9 (both columns' editing, drawing, navigation, FX in a clip gap, no selection on FX); `transport` +1 (velocity in `noteOpts`); `toolbar-record-keyboard` +1 (a take records MIDI velocity); e2e `tracker` +1 (both columns in the browser). Stale lane-width baselines updated (a lane is 72px now, a track ends in the FX column). 1375 unit; the whole e2e suite run, green.

## 2026-11-16: A block plays its section n times; desktop opens on the Tracker; new patterns take the least-used colour

**Repeats per block** (Piece panel follow-up). A piece entry may carry `repeats` (1–64, stored only above 1), so one block stands for a chorus played twice in a row. `pieceLayout` gives the part every pass (`passCols`, `repeats`) and what follows moves along; the piece sequence folds each column into one pass, so the section and its tempo ramp start again from the top each time. On a block: **+ / −** (and `=`), with no modifier, play it more or fewer times. The block menu has *+ Play once more* and *− Play once less*, and the row under the strip has a **×** field for the picked block. The block reads `2 ×3` (bars of one pass, then the count) and is as wide as every pass; while playing, its line crosses all the passes and the header says `▶ 2 of 3 · pass 2 of 2`. It travels in the `arrangement` atom and the export as it is.

**Desktop opens on the Tracker** (was Pattern). Phones keep Patches until the Tracker's mobile phase. The toolbar tells the tracker it is shown, which before only a tab click did.

**Flaky `pattern colours` test fixed at the source.** Twelve colours hashed from random ids gave two new patterns the same colour one time in twelve, failing "two patterns, two hues" and painting two fresh patterns alike. `addPattern` now gives a pattern without a colour the least-used one in the project (`leastUsedPatternColor`, searching from the id's hash); a passed colour (a copy) is kept, and a stored pattern without one still derives it from its id.

Housekeeping: TODO.md keeps only open work (the finished Bugs list, the 2026-11-06 plan and the done Tracker/collab milestones are gone; each is in this log). SESSION.md loses the long-shipped sub-measure and step-record entries and the resolved default-tab question; the stale Mixer notes (FX on the volume line, one slot per voice) are corrected, and the open live-take/record-slot bug is kept as an open item. A debug screenshot to `/tmp/probe-oak` is gone from `e2e/piece.spec.js`.

Files: `html/components/project-model.js`, `project-session.js`, `section-editor.js`, `toolbar.js`, `html/synth/section-sequencer.js`, `html/app.js`, `html/style.css`, `HEARME.tts`.

Tests: `piece` +5 (stored/clamped, set, layout, every pass from the top with `localize`, export and collab); `section-editor` +4 (+/− keys and the badge, the field and the menu, the playhead across passes, twelve patterns twelve colours); e2e `piece` +1 (+ on a block, both passes heard in the header, the field, a reload), `boot` (opens on the Tracker, drawn), `layout` (the folded left pane's room goes to the Tracker). 1355 unit, 154 e2e — the whole suite, green.

## 2026-11-16: Mixer strip — FX leads the action row

The strip's action row reads **FX M S ▶**: FX moves from last to first. The `mixer-tab` visual baseline is regenerated; it had been stale since FX joined the row (73d8697) and still showed FX on the readout line.

Files: `html/components/voicebank.js`, `html/style.css` (comment), `e2e/visual.spec.js-snapshots/mixer-tab-chromium-linux.png`.

Tests: `fx-panel` row test now pins the button order. 1346 unit; e2e `fx`, `visual`, `voicebank`, `layout`, `mobile` pass.

## 2026-11-15: The Piece panel is complete — playback on the blocks, play from a block, presence

Phase 4 of the Piece panel (phases 1–3 below), closing the feature. **The playing block is lit** — green edge and a line crossing it at the playhead's fraction of its length — and the header gains `▶ 4 of 7`, which counts the blocks along folded or not; the name beside it is the playing section's already, since piece playback edits as it goes. The position comes off the transport's broadcast every tick and is applied to the existing blocks in place (a render per sixteenth would be far too much); a render re-applies it. It uses `localize().entryId`, so of three choruses the right one lights. **Double-click a block** plays the piece from its first bar: `transport.play()` gains `fromCol`, clamped into the range, the worker started at the offset into it (ignored when following a device clock, which starts where it starts). **Presence:** every block of a section someone else is editing takes their colour and alias (`presenceOn({ sectionId })`); the playhead line is `::before` because `::after` is the alias tag.

Closing the feature as a whole: `project.arrangement` is the piece and `project.sections` the library (schema 2, migration from 1); the Piece panel folds from the top of the Section pane with the edited section always in its header; blocks drag, Alt-drag to reuse, take Alt+←/→ and Delete, have a right-click menu; the select lists the library with its use. Desktop only: phones hide the strip, their layout is a later task. Ideas kept for later (not in TODO, per the rules — proposed in chat): per-entry repeat counts, looping a run of blocks, a bar or time ruler above the strip.

Files: `html/components/section-editor.js`, `html/synth/transport.js`, `html/style.css`, `HEARME.tts` (sections and the arrangement, the Piece panel, piece playback, the collab atoms; preamble).

Tests: `transport-piece` +1 (`fromCol`: worker offset, playhead, the pane following, clamping both ways); `section-editor` +4 (the lit block and its fraction, the header count, a tick not rebuilding and a render keeping it, double-click, presence on every block of a section); e2e `piece` +1 (double-click starts at the second block, the loop brings the first round, the folded header counts, Stop hides it); `visual` +1 (a Piece panel baseline: reused, picked, empty blocks and an unused section in the select). 1346 unit, 153 e2e.

## 2026-11-15: Piece blocks drag, take keys, and have a menu

**Drag a block** to move it in the piece: past 4 px the block dims and a white marker shows where it lands. The drop position is decided by `dropIndex(rects, x, y)`, a pure export, because the strip wraps: it looks in the pointer's row (or the nearest one) and drops before the first block whose middle is right of the pointer, otherwise after the row's last block. **Alt-drag places the section again** at the drop point (reuse), and the marker turns green. Escape cancels. A click after a drag does not also pick a block. **Keys on a focused block:** Alt+←/→ move it. Delete or Backspace take it out of the piece with no confirm, since the section stays; the next block is then picked, so repeated Deletes walk the piece. The block handles these keys itself, so the grid never deletes a selected clip from them, and focus comes back after the re-render. **Right-click a block** for its menu: ⎘ Make a copy, − Remove from piece, ✕ Remove section… (confirms, and is disabled for the last section). Escape or a click outside closes it.

The ◀ ▶ buttons, − From piece, ⎘ and ✕ now share the same functions as the keys and the menu. Taking a block out with the button or the menu keeps its section on screen; only Delete moves on to the next block. **`moveSection` is retired** from the model and the session; `moveEntry` is the only reorder.

Files: `html/components/section-editor.js`, `project-model.js`, `project-session.js`, `html/style.css`.

Tests: section-editor +3 (Alt+arrows, Delete on a block leaves a selected clip alone, `dropIndex` across wrapped rows); e2e `piece` +5 (drag reorders, Alt-drag reuses, Escape cancels, the menu's three items and closing, keyboard with focus kept). The `moveSection` tests are gone with it. 1341 unit, 151 e2e.

## 2026-11-15: The Piece panel — the piece as blocks, folding from the top of the Section pane

The two crowded toolbar rows become a **Piece panel** above the grid, folding as the pattern library folds below it (remembered, `openpatches_section_piece`). **Its header is always there**: `▾ Piece · 48 bars`, then the edited section's colour, name, length, tempo, and where it is — "2nd of 3" when reused, "not in the piece" when unused. **The strip** is one block per entry, in play order, width by bars with a floor, wrapping so the whole piece is in view; every block of the edited section is lit and the picked one outlined, and a click edits that section at that placement. **The row under it**: the section select, which now lists the whole library with its use (`Chorus · ×3`, `Outro idea · unused`) rather than numbering the piece; `+ Add to piece` (reuse); `◀ ▶` and `− From piece` on the picked block (no confirm — the section stays); `+ Section`; `⎘` *makes a copy* for the picked block only, or copies an unplaced section to the end; `✕` removes the section from the project and always confirms, naming its clips and placements and that it cannot be undone. The toolbar keeps the editing tools only.

◀ ▶ and − From piece were planned for phase 3 and came forward so the panel is usable before drag. `moveSection` is no longer called by the UI. Hover backgrounds on the toggle and blocks are restated: the global `button:hover` (0,1,1) outranks a bare class and painted them the app's red. Phones hide the strip for now so the grid keeps its height; their layout is a later session's.

Files: `html/components/section-editor.js`, `html/style.css`.

Tests: section-editor's section list rewritten as "the Piece panel" (10: the select's labels, removal always asking, reuse lighting every block, picking a placement, ◀ ▶ and − From piece, both ⎘ cases, the empty piece, the fold remembered); e2e `piece` updated and +2 (a section placed twice plays twice; folded survives a reload). 1340 unit, 146 e2e.

## 2026-11-15: The piece has its own play order — sections can be reused

**`project.arrangement`** is the order the piece plays in, as entries `{ id, sectionId }`; **`project.sections`** becomes the library, where a section may sit unused. A section can be placed any number of times (a chorus three times is three entries, one section; editing it changes all three). Entries have their own ids because each placement is moved, removed or copied on its own, and the piece playhead needs to say *which* chorus is playing.

**Schema 2.** A project without an arrangement — every schema-1 body and file — gets every section once in its current order, so it plays exactly as before. An explicit empty arrangement is kept (nothing placed yet). Entries naming a missing section, or repeating an id, are dropped by `normalizeProject`. A schema-1 reader refuses a schema-2 file instead of silently losing the repeats.

**Model:** `placeSection(id, at)` (reuse), `moveEntry(entryId, to)`, `removeEntry(entryId)` (out of the piece; the section stays), `copyEntry(entryId)` ("this chorus is different": the entry plays a fresh copy, the others keep the original), `sectionUsage(id)`. `addSection` places at the end unless `{ place: false }`; `duplicateSection` places its copy after the original's first entry; `removeSection` takes every entry with it. `moveSection` is transitional: it moves the section in the library and its first entry in the piece, which is exactly the old behaviour while every section is placed once. Sections gain a `color` (stable per id, from a muted `SECTION_COLORS` set apart from the patterns'), for the Piece panel.

**Everything that reads the order follows it:** `pieceLayout` walks the arrangement (a section placed twice is two parts, each carrying its `entry`); the piece sequence's `locate`/`localize` return `entryId`; the transport's "anything to play?" for the piece reads placed sections only; export writes `arrangement`. Collab: part sync carries the new top-level key unchanged. The op layer gets an `arrangement` atom, carried whole with last write wins. A section created or deleted groups with it. A new invariant flags an entry whose section is gone. Session: `placeSection`, `moveEntry`, `removeEntry`, `copyEntry` (the copy becomes the edited section), `sectionUsage`, each a `section` event.

No visible change: the Piece panel is the next phase (TODO, "The Piece panel").

Files: `html/components/project-model.js`, `project-session.js`, `project-io.js`, `collab-ops.js`, `html/synth/section-sequencer.js`, `transport.js`.

Tests: new `piece.test.js` (24: migration, empty and dangling arrangements, reuse plays twice, which placement `localize` names, copyEntry leaving the others alone, export/import both schemas, collab atom, grouping and invariant); `project-session` +1. 1333 unit, 144 e2e.

## 2026-11-15: Mixer strip — FX joins the action row; remove moves to the corner and asks first

**The strip's action row is now M · S · ▶ · FX**, the four things done to the sound. FX left the volume line (`.voicebank-meta` now holds only the number) and is reshaped to the row's 18 px height (28 px on a phone). **Remove (×) left the row** for the strip's top-right corner. It is structural rather than a mix action, the only strip button that clicking again cannot undo, and it sat 3 px from preview. It stays dim but always visible, since touch has no hover, and is last in the DOM so Tab reaches it after the row. **Remove now asks first** with `confirm()`, naming the slot and track. The collab presence badge (`.peer-editing::after`) moves to the strip's top *left* so the corner stays the ×'s. On the phone rows, the controls leave 32 px on the right for it.

Files: `html/components/voicebank.js`, `html/style.css`.

Tests: `fx-panel` layout test rewritten (FX in the action row, remove on the strip but outside it); e2e `voicebank` +1 (cancelling the confirm keeps the track, and the prompt names it), with the existing remove test accepting the dialog. 1308 unit, 144 e2e.

## 2026-11-14: Ducking follows the transient; the Mixer's FX control is one button

**Ducking let go far too slowly, and held flat for a whole note.** Two causes, both measured against the real `msfa.wasm`. `BlockCoef` returned `exp(-block/ms)` — a one-pole *time constant*, so a dialled 180 ms release took ~2.5x that to become inaudible: an 81 ms kick produced 540 ms of ducking. And `DuckGain`'s target was a gate (`db > threshold ? amount : 0`), so the full depth was held for as long as the source stayed over a −30 dBFS threshold, which for a patch that sustains is the note's whole gate length — the duck read as following note duration rather than the hit. Fixed by scaling the coefficient to a ~95 % recovery (`-3.0f * block_period / ms`) and by making the target track how far over the threshold the source actually is. Measured end to end, same dialled 180 ms: audible duck 540 → 241 ms, >3 dB 341 → 176 ms. `BlockCoef` is shared, so the per-channel compressor's attack and release now mean what they say too; its envelope is still block-rate (~1.45 ms), so it remains glue and not a limiter.

**The Mixer strip's four FX letters (D O C R) became one `FX` button.** Four 0.55 rem glyphs on an 86 px strip was a legend nobody read and a tap target split into unclickable quarters. The button's **colour** is now the state — neutral `#9aa0b8` at nothing on, then green warming to orange as the rack fills, with a glow from one effect up — driven by `data-fx-count` and a ramp that lives entirely in `style.css`. A count badge was tried first and dropped: the mixer is scanned for *which tracks are processed*, which hue answers across eight strips at once where a number has to be read one at a time. The roster moved into a hover tooltip (`.fx-tip`) listing every effect and its state, desktop-only (suppressed on `(hover: none), (pointer: coarse)`, where it could never be summoned and a tap would strand it), with a 350 ms dwell so a mouse crossing the Mixer does not strobe eight of them; keyboard focus shows it at once. No `title` — the native tooltip would race the real one and win, slowly — so the state rides in `aria-label` for screen readers. The button no longer owns a row: it shares the volume line (`.voicebank-meta`), and the docked grid lost its `fx` column.

**A Bit crusher placeholder** shows in the popover, greyed with a "Soon" badge and a disabled toggle. Deliberately inert: no params, no persisted flag, no change listener, and nothing in `fx-params.js`, `fx_params.h` or `project-model` — so no half-written field reaches a saved project and there is nothing to migrate when the effect is real. `fxSummary` skips it, so it cannot tint the button.

Files: `external/msfa-wasm/fx.cc` (`BlockCoef`, `DuckGain`), `html/synth/wasm/msfa.wasm` (rebuilt), `html/components/fx-panel.js` (tooltip, `fxOnCount`, `fxSummaryText`, placeholder rendering), `html/components/voicebank.js`, `html/style.css`.

Tests: `wasm-fx` +1 (a duck set to release in 180 ms is done inside twice that — verified to fail against the pre-change wasm at 1.1 dB still on the mix at 360 ms), `fx-panel` 20 → 31 (one button not four letters, the `data-fx-count` tint including a placeholder flag that must not count, FX on the volume line, aria-label with no `title`, the tooltip's rows and its read-at-show-time, teardown on popover-open and on re-render, the placeholder writing nothing); e2e `fx` 14 → 17 (a real hover, the tint ramp read off `getComputedStyle`, the disabled crusher). Mixer visual baseline regenerated. 1308 unit, 143 e2e.

## 2026-11-12: Collaborate — milestones 3 (relay) and 4 (comforts)

**Other machines (M3-1, M3-2).** `server.py` grew a stub of the room relay the Go service will host: a standard-library WebSocket at `/api/room/<CODE>?peer=<id>` that forwards every text message, unread, to the room's other connections (never echoing), answers pings, caps messages at 32 MB and tells the others `{"relay":"left","peer"}` when a connection drops; the server is now threaded. `relayChannel` is collab.js's default transport: it queues until the socket opens, falls back to the BroadcastChannel when there is no relay at all (so tabs of one browser keep working in production, where the Go service has no `/api/room` yet — **M3-3, parked**), and reconnects a dropped socket with backoff (0.5 s doubling to 5 s). **Heartbeats** every 5 s from everyone; a host named by the relay's `left`, or silent for 20 s, puts the guest in "Waiting for the host…" for a 15 s grace, then "The host has gone" (the project stays on screen); a host back in time → "The host is back". A reconnected guest resyncs with its pending edits rebased; a reconnected host re-snapshots everyone; the host counts a dropped or silent guest out and back in (with a snapshot) on its next beat. The chip shows "Reconnecting…". Transport stays local throughout.

**Comforts (M4).** *Presence in the editors* (M4-1): the clip, tracker head and Mixer strip someone else is editing carry their colour (an outline) and alias (a tag); `presence.js` is the registry collab.js feeds, empty outside a session; `begin`/`presence` carry the colour. *Remote cursors and selections* (M4-2): the tracker cell, the roll's selected notes and the Section pane's picked clips travel at most ten times a second, latest wins, never refereed, and are drawn as coloured ghosts **only inside what is already on screen here** — same section, same pattern; **the local view never follows** a peer (user's rule; a "follow" mode would be a separate opt-in). `cursors.js` is the registry. *Soft locks and takes* (M4-3): recording is **one edit** — `session.beginEdit({ recording: true }, 'record')` at the first recorded tick holds everything the recorder writes until `endEdit('record')` at the stop, then it all travels at once and the referee judges it (its long duration is bounded by the 2-minute cap). Meanwhile everyone else is **warned on every write**, each time, never refused — "⚠ Bob is recording — your change may conflict when the take lands" — and the chip says "● Bob recording"; a write under something another peer has open warns "Bob is editing this too — one of you may lose it". The warning's scope while recording is everything (user: scoping it opens fractal cases).

**Fixed on the way:** a guest's section edits (add, rename, tempo, remove) never travelled — the guest skipped every `section` session event because a plain switch of section is local. Only save notices and collab's own echoes are skipped now.

Files: `server.py`; `collab.js` (`relayChannel`, `relayUrl`, beats, grace, cursors, nags, takes), `collab-model.js` (`beat`, `cursor`, `end`, `presence`), `collab-panel.js`, `presence.js`, `cursors.js`, `project-session.js` (`endEdit`, `isRecordingEdit`, recording scopes), hooks in section-editor, tracker, voicebank, pianoroll.

Tests: `collab` 25 → 41 (relay channel: queue, fallback, reconnect with backoff; dropped links, heartbeats, host gone and back, guest counted out and in; section edits travel; presence colour; cursors; a take held and sent whole; nags each time; a warning under an open scope), `presence` +3, `cursors` +2, `collab-panel` +5, `project-session` +2; e2e `collab` 3 → 8 (another browser context through the relay; a cut socket reconnects and catches up, a vanished host is noticed; presence in the editors; remote cursors with the view staying put; a take). 1297 unit, 141 e2e.

## 2026-11-12: Collaborate — milestone 2: guests edit, conflicts refereed per atom

**Guests edit the shared project**, and so does the host, with a referee between them. A guest's change shows at once and reaches the host after a quiet moment as an **edit**: groups of compare-and-set ops on **atoms** — a note (`pattern/<id>/note/<start>:<midi>` → duration; no note ids, the lane is never an atom), a pattern field, a track field or effect parameter, a clip field, a section field, the order of sections, a patch, a canvas item. Compatible changes to one pattern merge; a note moved, an entity created or deleted with everything under it, a new pattern with the clip that places it (and a deleted pattern with the clips that played it) stand or fall **as a group**. The host's **referee** judges each op against the body: matching `before` → applied; matching `after` → agreement; otherwise a conflict **only if** the atom's last writer landed after the edit's base version. Conflicts are decided by **earliest start** (then end, then peer id) with **a value beating a deletion** regardless of time, and a start older than two minutes counting as two minutes before its end. Deleted entities keep a **tomb**, so an edit that beats a delete brings the pattern back with its clips. Surviving groups are tried on a scratch copy and the **invariants** checked (slot clash, orphan or overlapping clips, a note outside its pattern); an implicated group is rejected with the reason. Acceptance is per group.

**No clock synchronisation, transport local** (user's call): a guest sends only how long its edit was open; the host stamps start and end on arrival. Play, stop and record never travel; a recording session will be one long edit sent when consolidated, and hearing a collaborator will be streamed audio (TODO › Listen in). "Follow the host's transport" was dropped from M4.

**Only committed state is atomised**: `session.beginEdit(scope, source)` opens an edit (tracker's first keystroke into a pattern, roll's press, section clip grab, mixer fader grab); nothing under its scope is sent until that editor announces the commit, so a tracker pattern travels once its doubles are merged, never mid-typing. `'begin'` events reach only subscribers that ask (`subscribe(fn, { begin: true })`). Guests merge host parts **per atom**, keeping what they have changed and not yet had acked; a rejected group snaps back to the host's value. The host's own edits go through the same referee, so a guest who started first wins against the host.

**People see**: the chip counts conflicts (`⇄ With Jam · ⚠ 1`), the Log gets a line, and the Collaborate dialog has a **Conflicts** table — What (in the project's names: "Riff › C-4 at 2.5", "Keys › volume") · You · Them (who, value, editor, how long) · Kept (who, why) · **Reapply mine** (your value again as a fresh edit on the current base) · Clear. Who is editing what ("Bob is editing Riff") shows on the host and every guest. A **name and colour** are asked before the first Share or Join and stored in the profile.

Files: `collab-ops.js` (atoms, diff, groups, apply, invariants), `collab-referee.js` (`createReferee`, `rank`, `stampEdit`), `collab.js` (edits, acks, overridden, presence, reapply; M1's view-only revert removed), `collab-model.js` (PROTOCOL 2: `begin`, `edit`, `ack`, `overridden`, `presence`), `collab-panel.js` (identity, presence, table), `project-session.js` (`beginEdit`, `openEdits`), `profile-store.js` (`identity`), hooks in tracker, pianoroll, section-editor, voicebank.

Tests: `collab-ops` +24, `collab-referee` +25 (every worked example of the design, host-stamped times, the 2-minute cap on a long take), `collab` 14 → 25 (guest edits land and are acked; nothing from under an open edit; per-atom merge mid-edit; conflicts both ways; overridden rows travel; invariant rejection; presence; resync rebases an edit in flight; Reapply mine for guest and host), `collab-panel` +3, `profile-store` +3, `project-session` unchanged; e2e `collab` 2 → 3 (identity prompt; guest edit reaches the host; a two-tab test making each kind of conflict on purpose — lost, overridden, invariant — the table, Reapply mine, presence). 1273 unit, 135 e2e.

## 2026-11-12: Section — "Save a copy" of a pattern for this section

**⎘ Save a copy in the selected clip's action bar** gives the section its own pattern: a copy (same notes, kind, colour, measures) joins the library under the default name for that section and slot (`DROP1_2`), and **every clip of the pattern in this section** now places the copy; other sections keep the original. It is the companion of Duplicate section — that shares the patterns, this is how one section then drifts apart in content, not just placement. (The older ⧉ Duplicate stays: it copies the pattern and places the copy at the end of the track.) `forkPattern(project, section, patternId, name?)` in project-model; the button's tooltip says how many other sections keep the original.

Tests: `project-model` +2, `section-editor` +1. 1205 unit.

## 2026-11-12: Section — Duplicate button

**⎘ in the Section pane's section row** (between `+ Section` and ✕) makes a copy of the section on screen, named `<name> copy`, placed right after it in the piece, and switches to it. The copy has the same tempo, end tempo and loop, and the same clips — each a new clip record placing the **same pattern** (patterns are the library; editing one changes it in both sections, as in two clips of one). `duplicateSection(project, id)` in project-model, `session.duplicateSection(id, source)` announces a `section` event with the copy as the edited one.

Tests: `project-model` +1, `project-session` +1, `section-editor` +1. 1202 unit.

## 2026-11-12: Default pattern names — SECTION, slot, index

**A new pattern is named after where it is born**: the section's name (all caps, whitespace dropped), the track's slot number as the heads show it, `_`, and the next index for that pair — `INTRO1_1`, `INTRO1_2`, `DROP3_10`. The index is one past the highest already in the library under that prefix (case-insensitive), so it never repeats while a later one exists. One rule, `defaultPatternName(project, section, slot)` in project-model, used by all three places a pattern is born: Section `+ Pattern`, the Tracker's double-click, and the roll's first note on an empty voice (which used to name it after the voice). Copies (`… copy`) and imports keep their names.

Tests: `project-model` +3 (the format, per-prefix index past gaps and junk, a nameless section); existing section-editor, tracker-view, pattern-editor and e2e `patterns` expectations moved to the new names. 1199 unit.

## 2026-11-12: Per-track clock divider

**A track can run on a divided clock.** The ÷ button in the Tracker head cycles ÷1 → ÷2 → ÷3 → ÷4 → ÷6 → ÷8 (Shift+click steps back); at ÷n the track's pattern advances one column every n ticks of the section, counted from each clip's start, so it plays n times slower and its notes last n times longer — inside the same clip span (a one-bar clip at ÷2 reaches only the pattern's first half; repeat the clip to hear the rest). Stored as `track.divider` (omitted at 1, clamped 1–8, `dividerOf()`), read **live** by the sequencer like mute/solo, so clicking it mid-playback lands on the next column. No separate playhead in the Section or Tracker views (user's call); the roll's playhead follows the divided column, where the pattern really is.

Tests: `section-sequencer` +6 (÷2 events and durations, ÷3 from the clip start, a stretched note cut at the clip end, live and junk dividers, the divided `locate`, the piece sequence); `project-model` +1; `tracker-view` +1 (the button cycles, Shift steps back, ÷1 not stored). 1196 unit.

## 2026-11-10: Collaborate — milestone 2 designed (no code)

The guest-edits milestone was worked out with the user and recorded in TODO.md › Collaborative editing › M2, every recommendation accepted: edits split into **atomic ops** (a note keyed by start+pitch, a track field, a clip field, an fx parameter…) with compare-and-set before/after values, so compatible changes to one pattern merge; moves grouped so they cannot half-apply. Conflicts are detected by **versions** (the atom's last writer landed after the edit's base) and decided by **earliest start** in host-clock time (then end, then peer), with **edit beating delete**, per-group acceptance, invariants checked after merging, and a 2-minute cap on an open edit's priority. Whoever loses (or is overridden) gets a row in a conflicts table — alias, module, start–end, value — with **Reapply mine**; "X is editing Y" presence comes with it. Five phases; parked to resume at M2-1.

## 2026-11-10: Collaborate — milestone 1: share a project live with other tabs

**File › Collaborate…** shares the open project under a six-character code (no look-alike characters); another tab joins with the code, or by the host's **Open a watching tab** (`?join=CODE`, joined on load and stripped from the URL). The guest gets a live copy it can **play** — playback keeps running while the host edits — and **watches**: an edit on the guest's side is put back to the host's version, part by part, and the chip says so. A chip in the menu bar shows the session (`Sharing CODE · n watching`, `Watching Jam · view only`, `Session ended`) and opens the dialog. When the host stops, the guest keeps the project on screen and chooses **Keep a copy** (a new project of their own) or **Back to my project**. Opening any other project also ends watching.

How (see TODO.md › Collaborative editing for the plan): `collab-model.js` (pure) cuts the project into **parts** — `patterns/<id>`, `patches/<id>`, and each other top-level key — carried as JSON text; the host diffs only what the session event names (a pattern, the patch side, or everything), gathers 100 ms, and sends numbered changes; a guest that sees a gap asks for a full snapshot. Guests apply patterns **in place** (the editors hold those objects), the rest through the model factories and `normalizeProject`; incoming messages are validated. `collab.js` is transport-agnostic (`openChannel(room, onMessage)`); M1 ships a BroadcastChannel transport. The store gained an **ephemeral** mode (`adoptEphemeral`: never written, journaled or listed) and the session a guest mode (`joinAsGuest`, `leaveGuest`, `isGuest`). `collab-panel.js` is the chip and the dialog.

Tests: `collab-model` +13 (parts, hinted and full diffs, in-place apply, factories on arrival, untrusted input skipped, divergence, messages, codes); `collab` +14 (two real sessions through an in-memory hub: join, ephemeral and unlisted, timeout, host's section; pattern in place, bursts as one message, band/sections/patches, missed message → resync, host switches project; view-only revert; host stops → keep a copy, leave → back, opening another project, close); `collab-panel` +3; `project-store` +3 (ephemeral: nothing written or journaled, outgoing body flushed first, adoptNow ends it); e2e `collab` +2 (two tabs: share, join by link, follow a pattern and a track rename, play through host edits, guest edit undone, stop and keep a copy; a wrong code). 1188 unit, 134 e2e.

## 2026-11-10: Tracker — doubled notes merge at the idle commit, visibly

**Two or more note-ons of one pitch on one row become one note** when the debounced commit runs (3 s quiet, or leaving the tab): the left-most stays, in its lane, holding until the furthest of their note-offs — unless another note-on lands in the kept lane before that, in which case their note-offs are dropped and the kept note runs legato into it (`findDuplicates` plans it pure, `mergeDuplicates` applies it in place; `commit()` calls it before the lane repack). A note the evicted double had cut short keeps its own end — it still stops there, now with an OFF where the double was. **The merge is visible**: while typing, the doubles turn amber — the one that will go gets a tinted cell and a notch pointing at the one that stays, which shows an amber bar down to where the merged note will end — and the status names them ("G-4 twice on row 8 — merged into one when you stop typing"). On commit the evicted notes slide into the kept one and fade (~0.4 s), and the status reports the merge. Compact tracks tint the cell's label.

Tests: `tracker-model` +6 (the basic merge, three doubles, the shown lane kept, legato past a dropped OFF, a double that is itself evicted does not cut, non-doubles untouched); `tracker-view` +3 (both shown while typing then one at commit; the marks, the ghost and the statuses; the cut note keeps its end, OFF drawn); e2e `tracker` +1 (real keys: marked while typing, merged at the commit). 1155 unit, 132 e2e.

## 2026-11-10: Tracker — Ctrl+C with no selection copies the cursor cell

**Ctrl+C (and Ctrl+X) with no selection takes the cell under the cursor** as a 1×1 stamp: the same shadow, steered by arrows/PageUp/Down or the pointer, placed with Enter, Ctrl+V or a click, kept on the clipboard for repeated Ctrl+V pastes — exactly as a selection copy (new `cursorTarget()` feeds `armStamp`). The Copy button enables whenever the cursor sits on a clip cell. With the cursor off any clip and nothing selected, Ctrl+C is not claimed and passes to the Section pane. Copying an empty cell pastes emptiness (clears the destination), per the block rules.

Tests: `tracker-view` +3 and two assertions updated (keyboard copy then repeated Ctrl+V; pointer copy; off-clip Ctrl+C unclaimed); e2e `tracker` +1 (keys and mouse) and one assertion updated.

## 2026-11-10: Tracker — a hairline between rows

Every row now draws a 1px top line at `rgba(255,255,255,0.04)`, so the three rows after each beat can be told apart; beat shading (`0.025`/`0.055`) and the bar line (`0.14`) still read above it.

## 2026-11-09: Tracker — paste again at the cursor; Escape empties the clipboard

**After the first placement the block stays on a clipboard** (user). Placing a copy or cut (Enter, Ctrl+V or a click) works as before — the placed block is the selection — but the shadow goes and the block is kept: **move the cursor (arrows, or a click) and Ctrl+V pastes it again with its top-left exactly at the cursor**, as many times as wanted; each paste becomes the selection. Rows that would fall past the end of the repeat under the cursor are dropped (not shifted up — the cursor is the corner). **No pattern under the cursor, no paste** (the status says so). **Escape empties the clipboard** — and cancels a move in flight and the selection, as before; Ctrl+V after it does nothing at all. After a cut, only the first placement removes the original; later pastes are copies. Switching tabs cancels a shadow in flight but keeps the clipboard.

Tests: `tracker-view` +5 (shadow gone after placing, arrows move the cursor, Ctrl+V repeatedly via arrows and a click; exact corner with rows past the repeat dropped; no pattern under the cursor; Escape empties it — after placing and in flight — and Ctrl+V isn't even claimed; cut then repeats are copies), the cut status assertion updated; e2e `tracker` +1 (real keys: place, two more Ctrl+V at the cursor, Escape, Ctrl+V does nothing). 1143 unit, 130 e2e.

## 2026-11-09: Tracker — Ctrl+X (cut)

**Ctrl/Cmd+X cuts the selection**: the same keyboard-driven stamp as Ctrl+C — shadow over the selection, arrows / PageUp/Down / the pointer to steer, Enter / Ctrl+V / a click to place — and placing it also removes the original block, so a block can be moved anywhere, into another track or pattern too. **Nothing is removed until it's placed**: while the cut is in flight the source block is dimmed and outlined in red, and Escape cancels with everything as it was (and drops the selection, as with a copy). The original goes before the paste, so placing onto a spot overlapping the source keeps what was pasted. Ctrl+C and Ctrl+X on an armed stamp switch it between copy and cut. The cut keeps the source's own note objects (`blockNotes`) and removes exactly those (`removeNotes`, in place — the roll holds the same array). Keyboard only; the Copy button's tooltip mentions it.

Tests: `tracker-model` +2 (`blockNotes` returns the pattern's own objects by lane and start; `removeNotes` in place, skipping ones already gone); `tracker-view` +4 (cut steered with arrows and placed, original gone, status; overlapping destination; into another track and pattern via a click; Escape removes nothing, Ctrl+C/X switch); e2e `tracker` +1 (real keys, source untouched until Enter). 1138 unit, 129 e2e.

## 2026-11-09: Tracker — the copy stamp is keyboard-driven

**Ctrl+C now starts moving the block from the keyboard** (user): the stamp's shadow no longer waits for the pointer — it appears **over the selection itself**, and the **arrows steer it** (PageUp/Down a bar at a time; pinned against a repeat's edge a row step hops into the next repeat or clip; against the track's lanes a lane step crosses into the neighbouring track; the view scrolls to keep it on screen). **Enter or Ctrl+V places it** — a click and the pointer still work exactly as before — the copy becomes the selection, so Ctrl+C, arrows, Enter repeats. **Escape cancels the movement and the selection** in one press (Copy again cancels just the movement). While a stamp is armed it owns the arrow/Page/Enter keys; the cursor stays put.

Tests: `tracker-view` +3 (whole flow with keys only incl. Shift-arrow selection; Ctrl+V and the cursor staying put; the repeat hop, PageUp, and Escape dropping both) and the status-message assertion updated; e2e `tracker` +1 (real keys: select, Ctrl+C, 12×ArrowDown, Enter, then Ctrl+C + Escape). 1132 unit, 128 e2e.

## 2026-11-09: Tracker — Copy, the stamp way

**Copy in the Tracker works like the Pattern and Section editors.** `⎘ Copy` in the Tracker's controls (or Ctrl/Cmd+C on the grid) takes the selected block as a **stamp**: a shadow of it — its outline and note names, over a covered background — follows the pointer over the grid, and **a click puts the copy down**. It can land in any track and any pattern; it is pulled back to stay inside the repeat it lands in and the track's lanes, and it overwrites what's there the way a moved block does (notes starting there go, one sounding into its top is cut, copies stop at the next note). The copy becomes the selection and the stamp is spent — Copy, click, Copy, click repeats. Copy is disabled without a selection and lit while armed; Escape, Copy again, or leaving the tab cancel; a click off any clip places nothing and says so. No Paste button, as in the other editors. Ctrl+C is kept from reaching the Section's and the roll's own copy. The block-move preview got the same covered background, so ghost notes no longer print over the cells beneath.

New model functions `copyBlock` (a snapshot of a block's notes, relative to its corner) and `pasteBlock` (`tracker-model.js`).

Tests: `tracker-model` +4 (copy relative + snapshot, paste keeps the original, overwrite/cut/stop at next note, other pattern and lane with copies past the end dropped); `tracker-view` +5 (button disabled/lit/cancel, click places → selection → spent, held inside the repeat, into another track and pattern, Ctrl+C stops propagation, click off a clip keeps it armed, Escape); e2e `tracker` +1 (real selection, Copy, shadow, click, Ctrl+C, Escape). 1129 unit, 127 e2e.

## 2026-11-09: Tracker — drag selects, hold moves (and the selection can be moved)

**Course correction (user):** the hold belongs to *moving*, so the immediate drag is free for selecting — the previous change had it the wrong way round (a hold before selecting).

- **Press and drag straight away → select**, from any cell, a note's first row included.
- **Hold a second on a note's first row, then drag → move the note** (as before, past the pattern's end it grows it).
- **Hold a second inside the selection, then drag → move the whole block** (new): the notes starting in it travel with their lengths, rows held inside the clip's repeat and lanes inside the track; the destination is overwritten (notes starting there go, one sounding into its top is cut there) and moved notes stop at the next note in their lane. A dashed outline and ghost note names show where it lands; the selection follows it. New model function `moveBlock` (`tracker-model.js`).
- A press inside the selection keeps it until it becomes a gesture; released as a click, it drops the selection. Held on an empty cell nothing arms, and moving after still selects. The armed cell gets a blue ring and the status says "Drag G-4 up or down" / "Move the selection".

Tests: `tracker-model` +5 (`moveBlock`: travel with lengths, overwrite + cut, stop at the next note / pattern end, across lanes, no-op); `tracker-view` reworked for the corrected gestures (+5: immediate drag from a note selects; hold on a note moves, sooner selects; hold on empty arms nothing; hold inside the selection moves the block and the selection; block move clamped to repeat and track); e2e `tracker` +1 (real hold-and-drag of a selected block), the others adjusted. 1120 unit, 126 e2e.

Noticed, not changed: `section-editor.test.js` › "every pattern has one…" is flaky (~1 in 12): it asserts two random pattern ids hash to different colours out of 12.

## 2026-11-09: Tracker — drags start with a one-second hold

**A press in the Tracker grid only places the cursor now.** Held still on its cell for **one second**, it arms a drag: on a note's first row the note moves (up/down, growing the pattern past its end as before), anywhere else a selection is dragged out. The pressed cell gets a blue ring, the pointer changes, and the status says which ("Drag G-4 up or down" / "Drag to select"). Leaving the cell or releasing before the second is up is a plain click, so clicking around never nudges a note or starts a block by accident; jitter inside the cell is fine. A held release without moving leaves no selection. Shift-click and Shift-arrows still extend a selection from the cursor at once; a Shift-hold on a note selects from it instead of moving it.

**Test infrastructure:** `tracker-view.test.js` mocks the clock per test with `t.mock.timers` — the global `mock.timers` with enable/reset hooks stopped mocking partway through the file under Node 20, so holds silently never armed.

Tests: `tracker-view` +3 (an unheld drag is a click from an empty cell and from a note; release before the second / held release without moving; the armed note says so), existing drag tests now hold first; e2e `tracker` +1 (real quick drag leaves the note, held drag moves it), the selection e2e holds a real second. 1114 unit, 125 e2e.

## 2026-11-09: Tracker — a selection across lanes fills only the first

**Course correction (user):** a note pressed with a block spanning several lanes of a track now fills **only the block's first lane** (every Step rows, as before); the other lanes are left as they were — the same note in each lane was redundant. OFF still silences every lane of the block and Delete still empties them all. The status line says "fills the first lane" when the block is wider than one lane.

Tests: `tracker-view` +1 (a two-lane block over a chord: the note fills lane 0 only, lane 1's E-4 untouched; OFF then silences both). 1111 unit.

## 2026-11-09: Tracker — selection, Step-aware fill, and the on-screen keyboard

**The on-screen keyboard enters into the Tracker.** With the Tracker tab on screen, a key goes into the selected cell (the cursor) and the cursor advances by Step, as a typed note does — or fills the selection, below. It is heard once (the keyboard's own audition). Outside any pattern the key is just heard, without a message. Not while Rec runs: a take or step record writes into the Pattern editor as before.

**Selection.** Drag across cells to select a block; Shift-click and Shift-arrows extend it from the cursor. A plain drag that starts on a note's first cell still moves that note — Shift-drag selects from it. The block can't leave its track or its pattern: lanes clamp to the track, rows to the clip's current **repeat** (a repeat seam counts as a pattern boundary, since both repeats are the same notes). It's drawn blue with a tick on every row a note will land on, and the status says how many cells and the Step. Escape, a plain click or a plain cursor move drops it.

**Filling.** A note (typed, or from the on-screen keyboard) fills the block every **Step** rows: 12 rows at Step 4 → `C-3`, three empty, `C-3`, three empty, `C-3`, three empty. The block is emptied first and each note sustains through the empty rows to the next, exactly as if typed. Each selected lane fills on its own. Step 0 fills every row. `1` (OFF) does the same with OFFs, i.e. silences the block; Delete empties it, what sounded into it sustaining through. The selection stays after a fill, so another note replaces it. New model functions `fillRange` / `clearRange` (`tracker-model.js`).

Tests: `tracker-model` +8 (the Step 4 example, emptying first, lanes apart, Step 0, OFF fill, clear sustain incl. OFFs before/after the block); `tracker-view` +8 (drag selects and fills by Step, held to track and repeat, nothing outside a clip, plain vs Shift drag on a note, Shift-click/arrows, Escape, plain click, Delete/OFF on a block, `enterKey` with and without a selection, hidden tab); e2e `tracker` +1 (real drag, Step select and a click on the on-screen C3). 1110 unit, 124 e2e.

## 2026-11-09: Tracker — new patterns by double-click, and library drops

**Double-click empty space in a Tracker track** to make a new one-bar pattern (`Pattern N`, like Section's `+ Pattern`) at exactly that row; the cursor lands on it, ready to type. Double-clicking inside a clip does nothing. If the next clip on the track starts less than a bar below, it is refused with a message — checked before the pattern is created, so a refusal never leaves an orphan in the library.

**Drag a pattern from the Section pane's library onto the Tracker** to place it on the track and row under the pointer (the gap right of a track counts as that track). Dropping onto an existing clip, or where the next clip leaves no room, is refused with a message in the Tracker's status. The library's drag asks `opts.dropOnTracker` (wired in toolbar.js to `tracker.dropPattern`, only while the Tracker tab is on screen) before trying its own lanes; a point outside the visible grid falls through.

Tests: `tracker-view` +6 (double-click creates and places, nothing inside a clip, no room → no orphan; drop places at row incl. the gap, drop onto a clip refused but claimed, outside/hidden falls through); e2e `tracker` +2 (real double-click then typing into the new pattern; real drag from the library onto row 18). 1094 unit, 123 e2e.

## 2026-11-09: Bottom pane — a restore bar under the keyboard

**Every pane item folded, keyboard still up: a bar under the keyboard** (`.bpane-restore`, `▴ Mixer · Edit · Device · Log`) shows what is down there and opens the **Mixer** — before, the pane just vanished and only the top tabs brought it back. Restoring a fully collapsed pane with every item folded now opens the Mixer too, rather than all four, so the two bars agree.

Tests: e2e `layout` — the bar appears under the keyboard at its width, opens the Mixer alone and goes; restoring a collapsed, all-folded pane opens the Mixer (replaces the "opens them all" test). 1088 unit.

## 2026-11-09: Bottom pane collapse — one button for both rows, and a way back

**Fixed: "Collapse the bottom pane" left no way back but the top tabs.** The button lived inside the pane and vanished with it. Now the keyboard strip and the bottom pane share one block (`.dock-bottom`) and the button runs down the right of **both**: collapsing hides the keyboard and the pane together, and the button stays as a bar across the bottom (`▴ Keyboard · Mixer · Edit · Device · Log`) that brings them back. Restoring a pane whose items were all folded opens them all, so it never comes back as the keyboard alone. The state is the existing `paneCollapsed`, still remembered; the top tabs and the handle's double-click behave as before (a tab reopens the keyboard too).

Since the pane is now nested under the block, its height is expressed in `cqh` against `.dock-centre`, made a size container; the stored fraction and the drag are unchanged.

Tests: e2e `layout` +2 (the button spans keyboard top to pane bottom, collapses both, survives a reload, restores both; restoring with every item folded opens them all). Visual baselines `keyboard` and `pianoroll-tab` regenerated (the old `pianoroll-tab` still showed the pre-Tracker tab strip). 1088 unit, 120 e2e.

## 2026-11-09: Mobile Mixer rows, group stretch in the Pattern editor, keyboard strip on desktop

**Mixer on mobile: strips are rows.** Side by side the eight strips filled a third of the screen, the faders were small and the M/S/▶/× row spilled out of the strips. Now each slot is a row and the eight share the panel's height: number, name, value, FX and buttons (28px touch targets) on top, and a full-width fader lying down underneath. CSS only (scoped to `.dock-panel-mixer`, the mobile panel; the desktop bottom pane is untouched). The fader's fill is now a `--vol` custom property that CSS turns into a height or a width, and the drag reads its axis off the fader's shape (wider than tall → left to right).

**Pattern editor: stretching a selected note stretches the whole selection.** Same delta, same edge (right or left), each note clamped on its own (at least a column, inside the pattern), so a short note bottoming out doesn't hold the others back. Abandoning the drag (mouseleave / touchcancel) puts every note back. Grabbing an unselected note's edge drops the selection, as grabbing its body already did. Mouse and touch now share `beginResize`/`applyResizeDelta`/`restoreResize`/`endResize` instead of two copies of the resize code.

**Keyboard: a strip of its own on desktop.** The keyboard (fold bar and keys) left the Pattern panel for `.dock-keyboard`, a strip in the centre column between the main panel and the bottom pane, so it's on screen and playable under Patches, Pattern and Tracker. Mobile is unchanged (the keyboard stays in the Pattern panel). The main panels are ~145px shorter for it; the fold bar still collapses it, remembered.

Tests: `pattern-editor` +3 (group stretch on both edges, per-note clamping and snap-back, unselected edge drops the selection); e2e `mobile` +1 (rows fill the panel, sideways fader drag), `tracker` +1 (keyboard strip between the tracker and the bottom pane, playable); `slot-drop` seeds its floating patch higher, clear of the keyboard strip. 1088 unit, 118 e2e.

## 2026-11-09: Tracker — Edit in the ✎ popover

**The ✎ popover gains an Edit button** that opens the clip in the Pattern editor, exactly like opening it from the Section pane: pending tracker edits are committed first, the transport is parked on the clip's start (so the roll's Play loops this placement), the track's voice becomes active, and the Pattern tab comes up. `toolbar.js` now shares one `openClipInRoll` between the Section editor and the tracker (`onOpenPattern`).

Tests: `tracker-view` +2 (Edit opens with clip/track/pattern ids after committing a pending edit; no Edit without `onOpenPattern`); e2e `tracker` +1 (✎ → Edit lands on the Pattern tab). 1085 unit.

## 2026-11-07: Tracker fix — stranded edges on mobile

**Fixed: the tracker sat centred with huge side gaps on mobile, and with many expanded lanes part of track 1 and all of track 8 could not be scrolled to.** Exactly the failure mode the stylesheet's own stranded-edge warning on `.dock-panel` describes: the panel is a centring flex column, and a child that takes its content width gets centred — narrower than the dock it floats with gaps, wider and the overflow splits across both sides, where the start side can never be scrolled to. `.tracker-container` now sizes itself to the dock (`width: 100%`) and the grid scrolls inside `.tracker-scroll`, like every other panel.

Tests: e2e `mobile` — eight chorded tracks on a 390px viewport: no left gap, container = panel width, and scrolling right reaches the grid's full width (940px stranded before the fix). 1083 unit, 115 e2e.

## 2026-11-07: Tracker phase 3 — editing; the pattern name moves to the margin

**Pattern name in the gap** (user's change to phase 2): the clip's name is no longer drawn in the lanes; it reads **downward in the gap right of the track, under the ✎**, on a strip of the pattern's colour spanning the clip. The lanes keep only a 2px start line, so the clip's first row is free for notes.

**Editing, FT2-style** (`tracker.js`). The grid is focusable; a click places the cursor (and makes the track the active voice). Z-row / Q-row piano by physical key (`e.code`, so any layout), `1` = OFF, Delete/Backspace clears, arrows / PgUp/PgDn / Home/End / Tab move, Numpad ± and the Octave select change octave, Step (0–16) advances the cursor after each entry. Handled keys stop propagation, so the Section's Delete and the roll's shortcuts don't fire while the tracker has focus. Each note is heard on its track's voice as it goes in. **Typing where the track has no clip refuses** with a message pointing at Section and the ✎. The active track shows **one spare sub-lane** when expanded, so a chord is typed a note at a time. Compact tracks edit lane 0.

**Debounced commit.** An edit changes the pattern object at once (the tracker redraws — every placement follows — and the transport re-snapshots, so it is heard) and marks the pattern dirty; the commit — **`relane(p, { fresh: true })`** (lanes repacked to the minimum, low to high) and `touchPattern(…, 'tracker')`, which the roll, Section and autosave hear — waits for **3 s of quiet**, so lanes never reshuffle under the cursor mid-entry. Leaving the tab, a foreign edit, or `pagehide` commits at once.

**Growing patterns.** Dragging a note's start cell up/down moves it within its pattern; **past the end, the pattern gains the bars it needs** and the note lands there. That and the ✎'s `+ Bar` both check **`growBlocker`** first: a pattern placed (in repeats) right above another clip in any section cannot grow into it — refused with a message naming the section. New model helpers: `growBlocker`, `measuresFor`, `moveNote`, `relane({fresh})`.

**Fixed while testing:** focusing the canvas on click scrolled it into view and tucked rows 00–01 under the sticky heads; now `focus({ preventScroll: true })` (e2e fails without it: scrolled 26px).

Tests: `tracker-model` +5 (fresh relane packs and orders, `measuresFor`, `moveNote`, `growBlocker` incl. cut clips), `tracker-view` +8 (FT2 entry with audition and step, OFF/Delete, refusal outside a clip without stepping, spare-lane chord, one session event on commit with lanes packed, leaving the tab commits, drag-past-end adds a bar, blocked growth); e2e `tracker` +3 (real keyboard entry + refusal, keys don't leak to Section's Delete with a clip selected, click doesn't scroll). 1083 unit, 114 e2e.

## 2026-11-07: Tracker phase 2 — the tab, read-only, with compact/expanded tracks

**Stealing is gone from the model** (user: marking a stolen note is a lie — the engine plays the full note). `deriveLanes` now grows to what the busiest chord needs; lanes past the storable cap (`note.lane` ≤ 3) re-derive identically each time. In its place, **two view modes per track**: *expanded* (a sub-lane per concurrent note) and *compact* (one column; a cell with several events shows `C-5 +2`, the full list in a tooltip — `compactCells`, with OFFs swallowed by a note starting in the same cell and lane). `track.compact` replaces `track.lanes`, stored only when true.

**The Tracker tab** (`components/tracker.js`), after Pattern on every viewport: one canvas (hundreds of rows × 8 tracks of text cells; DOM at that scale is what the roll already refused) with a row ruler (bar numbers, row-in-bar, every 4th row lifted), clip blocks in the pattern's colour (subdued) with a name header on the first row (`×n` for repeats) and repeat seams, notes as `C-4`, `OFF` rows per the model's rules. The playhead is a DOM line moved per tick (no redraw), with a Follow toggle. Heads carry the voice colour, a click makes the track the active voice (through the bank's `onSelect`, so the roll and keyboard follow; the bank's selection comes back via `setActiveSlot` without echo), and the ▥/▣ toggle writes `track.compact` through the session. A **✎ in the gap** at each clip's start opens a popover: the clip's repeats (−/+, overlap refused via `updateClip`) and `+ Bar to pattern` (`measures + 1`; every clip follows). **The Section pane outlines the tracker's viewport** (`setTrackerViewport`, a dashed band over the lanes, hidden when the tab is), reported on draw and scroll.

Read-only beyond the ✎; typing notes is phase 3 (TODO updated with the revised decisions).

Tests: `tracker-model` reworked (no steal; cap-overflow derivation; `compactCells`), `tracker-view` (heads, mode toggle packs, selection both ways, ✎ popover writes clip and pattern, viewport reported and cleared); e2e `tracker` (tab after Pattern, chord widens the head, compact folds and stores, the Section band follows the tab, a column click drives the Mixer). 1070 unit, 111 e2e.

## 2026-11-07: Tracker phase 1 — lanes on notes, the pure tracker model

**The plan** (agreed with the user, recorded in TODO.md › Tracker): a Tracker tab that is the Section editor on steroids — rows are the section's sixteenths, columns the 8 tracks, each split into 1–4 monophonic sub-lanes; clips shown in their pattern's colour with a name header; note-on/off only; FT2 keys; mobile later; the Section pane outlines the tracker's viewport.

**Model.** `note.lane` (1–3; **omitted for 0**, so plain patterns store exactly what they did) and `track.lanes` (**omitted for 1**), both through the existing factories; `MAX_LANES = 4`. No schema bump: an older reader drops the fields, which is a loss of layout, not a misreading.

**`tracker-model.js`** (pure). `deriveLanes` spreads notes over lanes in time order, honouring a stored lane while it is free (so notes do not hop), else the lowest free one; past four the **oldest sounding note is stolen** and reported in `stolenAt` for the view to mark — the model keeps its full length. `applyLanes`/`relane` store a derivation. `expandTrack` lays out a track of the section: clip blocks, and every note of every repeat at its absolute column with its lane, its cut end (clip end, steal) and whether an OFF shows (not at the pattern or clip end, not before a legato note, not on a steal). `locate` maps a row into the clip's pattern. Edits — `putNote` (over silence: holds to the lane's next note; inside a held note: cuts it and inherits its OFF), `putOff` (refused over silence: not storable), `clearCell` (a cleared note gives its time back to the note it cut; a cleared OFF holds on) — freeze the visible derivation first, so the notes around an edit keep their lanes. The mapping to `{midi,start,dur}` is exact both ways.

Tests: `tracker-model` (30). 1061 unit, 107 e2e.

## 2026-11-07: Device panel — the external MIDI-out synth in the bottom pane

**New `Device` item between Edit and Log** (desktop bottom pane, a fixed 12rem column; a tab of its own on mobile, also between Edit and Log). It shows the resolved profile name (`(auto)` when detected), the output port or `Not connected`, the device channel, the **current patch** — the name of the voice last loaded into the edit buffer by audition or a guided bank send, decoded from bytes 118–127; `—` when unknown, `Audition off` (with a pointer to the setting in the title) when nothing was ever sent *and* auditioning is off — a dash would sit there forever with no hint why — and forgotten when the output changes — and the Output mode in short form (long form in the title). `MIDI…` opens MIDI › Devices. `html/components/device-panel.js`.

**Stop / Resume** pauses everything musical going to the device: `midi-manager` has `setOutputPaused`/`isOutputPaused`, and the pause gates `isMidiOutEnabled`, `isClockOutEnabled` and `isAuditionEnabled`, so every existing caller honours it without change. Stopping sends a panic first (held notes and a running clock would otherwise hang on the device). In MIDI-only mode, `isInternalEnabled` falls back to the local synth while paused, same as with no device — never silent for no visible reason. Explicit transfers (bank sends) are not gated. **Session-only** on purpose: a pause remembered across a reload would be a silent device nobody can explain. The panel stays live through a new `subscribeOutChange(fn)` fired on output, channel, profile, mode, pause, current-voice and connection changes.

Tests: unit `device-panel` (pause gates notes/clock/audition and falls back to internal, silences first, session-only; current voice name and reset on output change; panel fields follow changes, Stop/Resume, disconnected state, settings button, destroy); e2e `layout` — the pane is Mixer | Edit | Device | Log and the Device tab sits between Edit and Log and toggles it. Visual baseline `mixer-tab` refreshed (the Mixer item is narrower by the new column). 1030 unit, 107 e2e.

## 2026-11-07: Guided bank send for the volcas; volca fm2 as its own profile

**The volcas take no bulk dump.** Tested on the user's volca fm mk2: a 4104-byte bank dump never lands — either the CPU cannot drain it at wire speed or it is simply not implemented (the manual's MIDI chart does not list it). So `bankSend` grew a `strategy` field (`'bulk'` | `'guided'`) and `sendBankToDevice` routes guided profiles to **`sendBankGuided`**: each voice is sent to the edit buffer in turn (`sendVoiceToEditBuffer` with a new `force` option — the dedupe cache is a guess about hardware the user has been saving and knob-turning on between steps), and a modal walks the user through saving it on the device: intro (the Start click is the permission gesture) → per-voice step with name, `Voice n of N`, Resend on failure → Next/Done, Cancel anywhere, the log saying how far it got. No backup leg and no overwrite warning: nothing changes on the device except what the user writes there.

**`volcafm2` is a separate profile** (and `volca fm2` / `mk2` / `mkII` port names detect as it, ordered before the plain `volcafm` rule it also matches): 6-voice where the original is 3 (the old profile wrongly said 6 — fixed), velocity-sensitive where the original ignores it, 64 program slots (`programCount` is now "at least 32"). Both volcas are guided, receive-only, no memory protect.

Tests: `midi-guided-send` (full walk with one 163-byte format-0 dump per step and the right voice in each, forced resend past the dedupe cache, cancel logs `stopped after 2 of 3`, Resend repeats without advancing, failure shows the warning); `midi-devices` and `midi-panel-devices` updated (the volca now opens the guided dialog, not the bulk confirm). 1020 unit, 106 e2e.

## 2026-11-07: The `⤒ WAV` offer only on containers born of WAV inference

**Fixed: `.syx` and demo containers asked for a source WAV they never had.** Loading a `.syx` bank or the demo leaves a job record (`syx_import` / `demo_import`) so the container gets a `jobId`, and `canvas.js` built its WAV block on `ctr.jobId` alone: it looked the blob up, found nothing, and offered `⤒ WAV`. New `isWavJob(job)` in `patch-model.js` gates the whole block — an **allow-list**: `wav_import`, or no type at all (records predating the field; the `Job` class defaults those the same), so a future job type is not mistaken for one. Non-WAV containers now skip the IndexedDB lookup too. The existing re-upload e2e seeded a job typed `'wav'`, which no code writes; it now uses `wav_import`.

Tests: unit `is-wav-job`; e2e `wav-reupload` — a `.syx` and a demo container beside a real WAV job show exactly one offer (three before the fix). 1010 unit, 106 e2e.

## 2026-11-07: Import project on Android Chrome routed the file to the WAV probe

**Fixed: on Android, Import Project… answered "not a valid WAV file".** Android's download manager renames a downloaded file whose extension doesn't match its MIME type, so the exported `name.opproj` (a Blob typed `application/json`) lands on the phone as `name.opproj.json`. The shared file input routed purely by extension — `.opproj` → project, `.syx` → syx, everything else → the WAV probe — so the renamed project went to `/api/probe` and the server refused it. The rename is deterministic, so the double extension became the discriminator and then the canonical name (both decided with the user): **exports are `name.opproj.json` on every platform** — Desktop, Android or Amiga — via `FILE_SUFFIX` in `project-io.js`, so the name no longer mutates in transit. Routing recognises `.opproj.json` and the bare `.opproj` older exports carry, while a bare `.json` — which could be anything — routes nowhere by extension. The input also remembers which menu option opened the picker (`pickKind`); a recognised extension (project, `.syx`, `.wav`) still wins, the remembered intent decides only when the extension says nothing. The project pickers accept `.opproj,.json,application/json` (accept can't say "double extension"; it only governs what the picker shows) so Android's picker shows the file at all. Re-export strips either suffix from the project name before appending, so names don't stack extensions. A dismissed picker clears the intent (`cancel` event). `html/app.js`.

Tests: e2e `project` — the export is suggested as `Nocturne.opproj.json` and round-trips as a second project, and the legacy bare `.opproj` name still imports; unit `project-io` pins `exportFilename`. 1005 unit, 105 e2e.

## 2026-11-07: A voice may sit in several Mixer slots; the roll's tool is a split button

**"One voice, one slot" is gone** (decided with the user). Assigning a banked voice to another slot used to *move* it — the old slot emptied and every clip on that track fell silent — and a project that did hold two tracks of one voice (an import, a slot swap in the Section) got only one strip on load, so the other track was scheduled into a channel the snapshot never loaded a patch for: a silent track with a hole in the Mixer. Now `assignToSlot` writes to the slot asked for and nothing else (occupied by another voice → overwrite, as before; the same voice → just select), `addEntry` and a drop on the Section's empty grid always make a new track, and `loadState` gives every track with a voice its strip. Two Piano tracks with different effects are the point. The voiceKey stays for the slot badge, which now lists every slot (`1·2`), and the ♫ picker marks each slot holding the voice. Moving a voice between slots is the Section editor's slot select (`setTrackSlot`, swaps whole tracks with their clips). `voicebank.js`, `patch-row.js`, `slot-drop.js`.

**The Pattern editor's `⬚ Select` toggle is a tool split button**, `[ ✎ Edit | ▾ ]` like the transport's Play: the label names the tool, the caret lists four — **Edit** (draw; Shift-drag still marquees), **Select once** (one rectangle, or one bare click, then back to Edit by itself), **Select** (every drag a marquee until changed), **Erase** (a press removes the note under it, a drag removes every note it crosses, committed once on release; empty grid draws nothing). Lit when not Edit; Escape or a press elsewhere folds the list. The mobile more-menu lists the four flat. `roll.setTool/getTool`; `setSelectMode/isSelectMode` kept for callers. Cursor: crosshair / cell / pointer.

TODO (done in the entry above, same day): the `⤒ WAV` re-upload offer appears on containers that never came from an inference job (a multitimbral `.syx` load); only job-born containers should ask.

Tests: `voicebank-slot-state` (second strip, overwrite-never-swap, same-voice-same-slot selects, duplicates load), `patch-assign-popover` (`.current` on both), `pattern-editor` (tool list, Select once spends itself by rectangle and by click, Erase click/drag); e2e `voicebank`, `slot-drop` (a second drop adds a second track), `pianoroll` (Select once, Erase). 1005 unit, 104 e2e.

## 2026-11-07: Track effects — delay, drive, compressor, shared reverb, ducker, in WASM

**Decision (with the user):** effects run inside the MSFA WASM, not as eight worklet outputs into a WebAudio graph. `DynamicsCompressorNode` has no sidechain input, so "one track boosted, everybody else ducks" is not expressible natively without main-thread envelope following; and a future piece mixdown renders through the same `render_audio` as live playback, so the export matches what was heard by construction. Drive sits **after** the delay (dirty repeats) and the ducker has one source (user's call).

**Engine** (`external/msfa-wasm/fx.{h,cc}`, `fx_params.h`): `FxRack` runs between the FM engine's per-channel sum and the global ResoFilter in `SynthUnit::GetSamples`. Per channel 0–7: delay → tanh drive (LUT) → block-rate compressor → reverb send; then one shared mono Freeverb and a ducker that follows its source **pre**-effects. Channels 8–15 (the preview on 15) bypass it. The FM engine stays fixed-point; the stage is float at ±1.0 (`FX_IN_SCALE` = 2⁻²⁸ — `audiobuf` is 28-bit full scale there). **Bypass is bit-exact**: with every mask 0 and ducking off the old path runs, tested after every parameter has been set. Silent channels are skipped unless they own a tail. Three exports (`set_fx_enabled/param/global_fx_param`) carry everything; IDs live in `fx_params.h`, mirrored by `html/synth/fx-params.js`, held in step by `test/fx-params-sync.test.js`. `FxRack` is a process-wide global so `reset_engine()` keeps the parameters (as it keeps channel volumes) while `ClearState()` drops the tails. Static allocation throughout.

**Memory:** `channel_outputs_[16][200000]` (12.8 MB) served `get_channel_samples`, which no app code reads; now 8192 samples. Steady-state WASM 30.3 MB → 19.3 MB *with* the delay lines. Shrinking it exposed a latent overrun — `GetSamples` memset the capture to an unclamped `n_samples`, surviving only because the buffer was wider than any render; an 800 ms offline render walked off WASM memory. Fixed; `GetChannelSamples` zero-fills past the window.

**Cost** (Node/V8, this machine): three tracks with everything on **0.83 % of realtime** vs 0.35 % bypassed; eight busy voices 1.30 % vs 0.79 %. The relative figure is large because the FM baseline is small; the effects' cost is roughly fixed while FM scales with voices.

**Model + plumbing:** `track.fx` (four flags + parameters, separate so bypass ≠ reset) and `project.fx`, built from the tables in `fx-params.js` — adding a parameter is one line there. New `clampNum` (no rounding: `clampInt` stored a feedback of 0.35 as 0). `duckSource` is validated not clamped (a stored 99 became slot 7) and `normalizeProject` drops one naming an empty slot. `audio-manager.sendFxSnapshot` is a diff that **switches empty slots off** (a deleted track's delay kept ringing); the worklet takes `fx-param/-global/-enabled/-snapshot`, params before mask. Pushed on `tracks`/`project` events, on worklet `ready`, after emergency stop.

**Mixer UI** (`components/fx-panel.js`): an `FX` button per strip, four letters D O C R lit per effect, opening a `position: fixed` popover of toggles and sliders in `document.body`; `Reverb · Duck` in the header with the boosted track as a select of occupied slots. Slider ticks go live to the engine (`onFxLive` → `setFxParam`), release commits via the session with source `voicebank-fx` (the Mixer redraws letters without re-reading strips; the roll keeps its liveCache). The popover reads its track **by slot on every write**. Header button after the title, not `space-between` — the far end of an eight-strip-wide header was off screen. `window.__opFx` stays as the e2e seam.

Tests: `wasm-fx`, `fx-params-sync`, `track-fx-model`, `fx-snapshot`, `fx-panel`; `e2e/fx.spec.js` incl. the only test that **listens** (AnalyserNode ~1 s after a note: dry 0.000, delay on 0.140, off 0.000). 998 unit, 102 e2e.

Noticed, not fixed: on a 390 px phone the strips' M/S/▶/× row overflows and overlaps the neighbour — pre-existing, identical at the prior commit.

## 2026-11-06: Patch drops that actually land; patches onto Section lanes and new tracks

**Fixed: a container row dragged onto an empty Mixer slot outlined it and did nothing.** The row starts its HTML5 drag with `effectAllowed = 'move'` and the slot answered `dropEffect = 'copy'`; Chromium treats the mismatch as "no drop here" and never fires `drop`. Now `'move'`. My Phase 5 e2e only covered the floating-patch (pointer) drag, which does not go through HTML5 drag at all.

**Patches onto the Section.** Onto a lane or a track head: the patch becomes that track's voice. Onto the grid's empty space: a new track on the first free slot — unless that voice is already in the bank, in which case its slot is selected and nothing is added. All three drags (row star, row touch, floating patch) use one lookup: `slot-drop.js` now has `targetAt(x, y)` → a Mixer slot, a lane/head (`data-slot`), or the grid (`'new'`), `dropAt()`, and `wireDropZone(el)` for HTML5 drags with the hovered target outlined; the voice bank's handler takes `'new'`.

Tests: `e2e/slot-drop.spec.js` rewritten — a row onto an empty Mixer slot makes the track; a row onto a lane re-voices it; a floating patch onto empty grid adds one track, and a second drop of the same patch adds none. 920 unit, 88 e2e pass.

## 2026-11-06: Patches onto Mixer slots, WAV re-upload, Storage…, Import into This Project

**Drag a patch onto a Mixer slot** to assign it there — from a container row by its star (HTML5 drag, the slot outlines green), a row by touch, or a floating patch by its header (which then goes back where it was). `components/slot-drop.js` is the meeting point: `slotAt(x, y)` reads `elementsFromPoint` (not the topmost element — a dragged floating patch is itself over the slot) and `dropOnSlot()` hands the patch to the voice bank's `assignToSlot`, which swaps if the voice is already in another slot.

**Re-upload a missing WAV.** A container whose job's blob is not in this browser (an imported project's WAVs do not travel) shows `⤒ WAV`, titled with the original file name; picking a file stores it under the job id, clears `sourceMissing`, and the waveform appears. `onLoadJobWav` now calls back with null on a miss; a different file name is accepted and logged.

**File → Storage…**, on demand only: each project's size, the WAV upload total, and the uploads no job in *any* project (or container) references, with a button to delete those. Nothing runs on save; project bodies are never compacted or shared (decided with the user). `components/storage-gc.js` plans, app.js deletes.

**File → Import into This Project…**: read an `.opproj` and choose, per item (with an all/none box per group), which **patches** and **patterns** join the open project. Patches already here (same id, which is derived from the bytes) are listed but disabled; chosen patches land in a new container "From <project>"; patterns come in as new, unplaced patterns with a fresh id, renamed `Name (2)`… past a clash, and show in the library. Tracks and sections stay in the file. `components/project-merge.js` (pure).

TODO: Phase 5 revised to the above; MIDI import/export and a Reaper project export added as Ideas.

Tests: `storage-and-merge.test.js`; `e2e/slot-drop.spec.js`, `e2e/wav-reupload.spec.js`, `e2e/storage-import.spec.js`. 920 unit, 87 e2e pass.

## 2026-11-06: Play names its scope; library patterns open in the Pattern tab

**Play and its scope are one split button**: `[ ▶ Play Pattern | ▾ ]`. The label names what a press plays; the caret opens the list of scopes (Piece, Section, Pattern — the current one ticked), a pick sets it and folds the list, as do a press elsewhere and Escape. The caret is disabled while the clock runs (a scope change stops it). The segmented switch is gone; e2e picks a scope through the new `chooseScope()` fixture.

**Library patterns open in the Pattern tab** — by a hold on the item (LONG_PRESS_MS, as a clip's hold opens it), or by dragging it onto the Pattern editor while that tab is on screen (instead of placing it). Through the section editor's new `onShowPattern(patternId)` / `isOverPatternEditor(x, y)` options; the toolbar opens it with the roll's `switchToPattern`, which places an unplaced pattern at the end of the current track first.

**The section select has a "Section" label**, on desktop and mobile alike.

Tests: the split button (label, list, disabled while running) in `transport-bar.test.js`; hold, tap and drop-on-editor in `section-editor.test.js`. 914 unit, 83 e2e pass.

## 2026-11-06: Many sections, the piece played end to end, tempo ramps

**Sections.** The Section pane's toolbar opens with the piece's sections in order: a select to pick the one on screen, ▲/▼ to move it earlier or later, `+ Section` (new, empty, at the end, becomes the edited one) and ✕ (never the last; removing the edited one moves the edit to its neighbour). `session.addSection/removeSection/moveSection/setSectionTempo`; `moveSection` and `pieceLayout` in the model. Selections and an armed stamp are dropped on a switch.

**Piece mode** — a third transport mode, first on the bar (`Piece | Section | Pattern`). `createPieceSequence(project)` lays the sections end to end on bar lines (`pieceLayout`; an empty section takes no room) and compiles each over its full length — a section's own loop is for working on it — delegating `eventsAt`/`locate` to the section a column falls in and adding `localize(col)` → which section, and the column inside it. The **Section pane follows**: as the playhead enters a section the transport makes it the edited one (`session.setSection`, source `transport`), so what is on screen is what sounds; nothing in the transport listens to the session, so the sequence is not rebuilt by the switch. `sectionCol` in the position broadcast (and `getSectionColumn()`, which the editor now uses) is the column on the *edited* section's timeline, -1 while the piece is elsewhere. Record from piece mode records the edited section (the mode switches to `section`).

**Tempo ramps.** `section.bpmEnd` (nullable; clamped; round-trips) is the tempo a section reaches by its last column; `bpmAt(project, section, col)` is the straight line from `effectiveBpm` to it, held past the end. The transport's `getBpm()` is now `bpmAt` at the playhead (in piece mode, in the section the playhead is in), and `rampTempo()` hands a changed tempo to the worker on the tick it changes (integer milli-BPM compared, so a flat section sends nothing); the worker re-anchors on its last tick, so a ramp is seamless. The Section toolbar's **Tempo** pair: start (blank — the project's, shown as placeholder) → end (blank — holds).

**The roll's Pattern select is grouped** as patterns accumulate: *In this section*, *In other sections*, *Not placed* (with one section the placed ones are a flat list and only *Not placed* is a group). The "(not placed)" suffix goes.

Also: the top strip's left column is `minmax(max-content, 1fr)` and transport buttons `nowrap` — three mode buttons had squeezed Play's label onto two lines; the tabs sit a little right of centre when the bar is wider than half.

Phase 4 of the plan. Tests: `sections in a piece` (model), `the piece sequence` (sequencer), `transport-piece.test.js` (follows, records the section, nothing-to-play, ramps per section), the sections row and tempo fields (section editor), the grouped select (pattern editor); `e2e/piece.spec.js` plays two sections end to end in Chromium and watches the pane follow. The visual baselines held once the bar stopped wrapping. 909 unit, 83 e2e pass.

## 2026-11-06: The pattern library filters by Section or Global

A two-way switch on the library's header: **Section** lists only the patterns placed in the section on screen, **Global** every pattern in the project (the default). Remembered under `openpatches_section_library_scope`; an empty Section view says Global lists them all. Test in `section-editor.test.js`.

## 2026-11-06: Clips show their notes; a pattern library; the roll switches patterns

**One selection on screen.** Phase 2's "the editor pressed last owns the keys" (`key-owner.js`) is replaced, at the user's preference, by mutual deselection (`selection-bus.js`): selecting clips in the Section drops the roll's note selection and armed stamp, selecting notes drops the clips' — so Delete/Escape/Ctrl+C never have two targets.

**Clip thumbnails** (`pattern-thumbs.js`). Exact notes would be unreadable at clip size, so the map rounds up: one cell per **beat** per **octave** (rows down, octaves across, low to high, over the octaves the pattern uses); a cell shows when any note sounds there — a held note marks every beat it covers — and its dot is more opaque the more notes touch it (`0.3 + 0.7 × count/max`). Drawn once per pattern state and size and cached; a data URL rather than a blob URL so it is synchronous (the clip's first render has its dots) and needs no revoking. One pass is drawn and repeated down the clip per repeat.

**Pattern library**, a foldable strip under the Section grid (folded state remembered, `openpatches_section_library`): every pattern by name with its thumbnail and use count. A tap selects it (the next lane click places it); a drag carries a ghost and drops a clip into the snap cell under the pointer; dropped off the grid, nothing.

**The roll switches patterns; its tab is "Pattern".** A Pattern select opens the control row: the pattern's clip on the current voice's track, else wherever it is placed (its voice becomes active and the loop parks there, via the toolbar's new `onOpenClip`), and a pattern placed nowhere is first placed at the end of the current track — the roll edits clips. New roll API: `switchToPattern`.

Phase 3 of the plan. Tests: `pattern-thumbs.test.js`; library and cross-editor deselection cases in `section-editor.test.js` (and an Escape test whose compound selector the harness cannot match, so it passed vacuously, fixed); the Pattern select in `pattern-editor.test.js`; `e2e/patterns.spec.js`. 895 unit, 82 e2e pass. Known flake, older than this: `pattern colours` can fail when two random ids hash to one hue.

## 2026-11-06: Section lanes go thin; clips select and stamp like notes

**Thin lanes, two-row heads.** A lane is 3.4rem (3.6 on mobile), down from 6.5. Its head is a 2×2 grid: the track's **number** — coloured by its voice, with the voice `<select>` stretched invisibly over it, so the closed control shows `1` and the open list the full names — and **✕**; then **M** and **S**.

**Selection and stamp paste, after the roll's.** `⬚ Select` makes a drag on an empty lane a marquee (Shift-drag without the mode; Shift adds to the selection), on the document so it survives leaving the grid, selecting every clip it *touches*. Shift-click toggles one clip. Picked clips wear a dashed ring; the last clicked keeps the solid one and the action bar. Delete removes the selection. `⎘ Copy` (or Ctrl/Cmd+C) arms a **stamp**: dashed ghosts follow the pointer, lane and snap cell, the block clamped so it never hangs off the last track; a press places it — **all or nothing**, every copy checked against the section and the other copies first, since `session.update` has no rollback — the copies become the selection and the stamp is spent. Escape cancels the stamp, then drops the selection. Touch: Select mode marquees, the finger carries the stamp.

**The selection keys belong to the editor pressed last** (`components/key-owner.js`). The roll and the Section both answer Delete/Escape/Ctrl+C on the document; with both on screen, one Delete took notes *and* clips. Each claims the keys on a press inside it (capture phase — a clip's press stops propagation).

**Transport bar:** the Section/Pattern switch moved left of Play, so it reads as the scope of Play and Record.

Phase 2 of the plan. Tests: ten in `section-editor.test.js` (head layout, Shift-click, Delete, marquee in the mode / with Shift / not without either, the stamp's ghosts, offsets and edge clamp, the all-or-nothing refusal, Escape) and one for key ownership; `e2e/section-select.spec.js` drives marquee → Copy → stamp in Chromium. 885 unit, 81 e2e pass.

## 2026-11-06: One transport bar, left of the tabs

**Play, Stop, Record and BPM are on one bar now** (`components/transport-bar.js`), mounted in the top strip to the left of the global tabs — a `.dock-top` grid with an empty right column the width of the left, so the tabs stay centred. On mobile the strip stacks: icon tabs, then the bar as a full-width row. The bar carries a **Section / Pattern switch** saying what Play and Record act on (the transport's two modes, lit from its broadcast; a third, the whole piece, is the plan's phase 4). Play in pattern mode goes through the roll's own `startPlayback` (the empty-roll check, the follow-view rewind); Play during a step record still turns it into a take; Stop ends a take, a step record or playback alike. The BPM box reads and writes the project tempo and hands a mid-playback change to the worker.

Gone: the Section toolbar's Play/Stop/BPM, the piano roll's Play/Stop/BPM (its control row now opens with Follow), and the mobile keyboard row's Record and Play twins. Record and the step-length picker are inserted into the bar by the toolbar, as they were into the roll (`transport-record`, `transport-step-len`). The roll's `getBpm()` reads the session; `insertControl` left its API. Phase 1 of the plan in TODO.md.

Tests: `test/transport-bar.test.js` (Play/Stop in the shown mode, caller-routed presses, the switch, BPM write-through and follow, the bar's place in the dock, pattern-mode Play through the roll); `toolbar-play-empty.test.js` went with the mobile Play; the Section/roll button tests moved here; e2e selectors renamed, `patternMode()` fixture added, the mixer visual baseline retaken (the strip is 2px shorter). 874 unit, 80 e2e pass. HEARME.tts and the tutorial updated.

## 2026-11-06: Three bugs — the stall burst, the mixer's short frame, the hidden Snap

**Ticks held back by a stalled page no longer play as a burst.** Chrome drops focus to its download bubble when a project is exported mid-playback; the clock worker kept ticking but the page's handler ran only when the window came back, and then ran every queued tick at once — every missed note in one cluster (17 notes in 100 ms in the e2e reproduction). The worker now stamps each tick with the epoch time it was *due* (`at`, `performance.timeOrigin + target`, since worker and page have different origins), and `transport.onTick` treats a tick more than `STALE_TICK_MS` (150) late as a playhead move only: no notes, no MIDI clock to a device. Playback picks up with the next fresh tick; the notes due during the gap are skipped, not played late. `test/transport-stale-tick.test.js` (unit) and `e2e/playback-stall.spec.js` (freezes the main thread 2 s mid-playback and counts notes on return).

**The Mixer's frame ended at the pane's viewport.** `.bpane-content` is `width: 100%`; the bank's eight strips are wider, so scrolling the pane right showed strips past the end of the content's background. `.bpane-content-mixer` is now `max-content` with a `100%` minimum. The mixer visual baseline is retaken from the pane's viewport rather than the bank (whose own box reached into the neighbouring panes).

**Sub-bar placement was never lost — Snap defaulted to Bar and nobody found the selector.** `DEFAULT_SNAP` is now 8 (1/2): the half-bar lines show at once that the grid goes below the bar. A stored choice still wins. Two unit tests that asserted the Bar default follow.

## 2026-11-05: Copy is a stamp — the Paste button goes

**Paste-ahead-of-the-selection was clunky; Copy now arms a stamp.** Clicking `⎘ Copy` (or Ctrl/Cmd+C) takes the selection as a block relative to its top-left cell and a **shadow** of it follows the pointer over the grid (semi-transparent, dashed outline, clamped so the block never hangs off the right edge or the bottom row). A **click** on the grid places the copy there; the placed notes become the selection and the stamp is spent — Copy, click, Copy, click repeats a phrase along the pattern. Copy stays lit while armed; Copy again or Escape cancels; leaving the canvas hides the shadow without disarming. On touch the finger carries the shadow and lifting it places. During a step record, placing moves the cursor past the copy. The Paste button, Ctrl+V, `pasteClipboard`/`getClipboard` are gone; `isPlacing`/`getPlacement`/`cancelPlacement` join the roll's API.

Tests: the three paste tests in `pattern-editor.test.js` became four stamp tests (arming and clamping, placing, cancelling, step-cursor advance with a clipped copy); the e2e Copy test hovers, checks the shadow's cell, clicks and asserts the placed notes. HEARME.tts updated.

## 2026-11-05: The marquee survives the canvas edge; touched notes are selected

**Notes touching the canvas border could never be marquee-selected.** The hit test was already intersection ("inside + touched"), but the gesture could not express it there: the sweep for a border note naturally runs *past* the edge, where `mouseleave` killed the marquee outright — and even stopping a pixel short left the rectangle unable to reach across the last cells. A mouse marquee now lives on the **document** (as the Section editor's drags do): `mousedown` on empty grid registers document `mousemove`/`mouseup` handlers, the canvas-level branches stand down, `mouseleave` no longer cancels, and `marqueePoint()` clamps every point back onto the canvas, so dragging far outside pins the rectangle's edge to the border and the notes there fall inside. Touch needed only the clamping — a touch keeps streaming to its start element outside its bounds — and both paths commit through one `commitMarquee()`.

Tests: two unit regressions (a partly covered note is selected; a sweep past the edge — including a real `mouseleave` mid-drag — takes the bottom-right note and draws nothing) and an e2e sweep releasing 80px right of the canvas. 866 unit, 79 e2e pass.

## 2026-11-05: Step record without tap-rests; the roll gets a selection, Copy and Paste

**Step record: the note is on the grid the moment the key goes down, and each further full second held doubles it** (`stepLen × 2^seconds`, clamped to the pattern end). The tap-rest is gone — it did not work out in practice — so every tap is a note, and a rest is the cursor moved by hand: the « Step / Step » buttons, or the playhead dragged in the roll. `toolbar.js`: `stepNoteOn` places at once, `syncStepNote` doubles, `stepNoteOff` only ever advances past the longest note.

**The step cursor is a drag handle along its whole line**, not just its header marker — mouse and touch — with the notes keeping priority: a note under the pointer is moved or resized as before, and only an empty spot on the line seeks. (`nearPlayhead`, checked after the note hit-test.)

**Selection.** `⬚ Select` (desktop row and the mobile more-menu) makes a drag on empty grid a marquee instead of a note; Shift-drag does the same without the mode. Selected notes draw bold; dragging any one of them moves the whole selection as a block, clamped so no member leaves the grid, with ghosts for every origin. Grabbing an unselected note drops the selection. Delete/Backspace removes the selection, Escape drops it (document-level, never while typing in a field). The selection is pruned on every draw, so a track switch or a Clear cannot leave stale members.

**Copy and Paste** (`⎘ Copy`, `⎗ Paste`, also Ctrl/Cmd+C/V). Copy stores the selection relative to its first note. Paste lands at the playhead — the step cursor while a step record is armed (and then moves the cursor past the pasted span, through `onStepSeek`, so the toolbar follows), the play position while the clock runs — else right after the copied phrase and, after each paste, after the last one, so repeated Paste lays the phrase down again and again. Notes that would start past the end are dropped, the rest clamped; the pasted notes become the selection. New roll API: `getSelectedNotes`, `selectNotes`, `clearSelection`, `deleteSelected`, `copySelection`, `pasteClipboard`, `getClipboard`, `setSelectMode`, `isSelectMode`.

Tests: `toolbar-step-record.test.js` reworked to the new contract (instant note, doubling, rests by nudge/seek); `pattern-editor.test.js` gains a selection/copy/paste block including the playhead-vs-note priority; `e2e/pianoroll.spec.js` covers the line drag, the instant step note, a marquee + group move, and Copy/Paste. HEARME.tts updated.

## 2026-11-05: The Section moves to a left pane; time runs down; the pattern list goes

**The Section editor could not use the height it had: as a full-page tab with time running across, a long section was wide and the tracks were eight short rows.** It now lives on desktop in a collapsible, resizable **left pane** (`.lpane`, ~28% wide, handle on its right, folded to a vertical bookmark; the Section tab toggles it exactly as the bottom tabs toggle theirs; state under `openpatches_lpane`). `toolbar.js` gained a `.dock-split` row — left pane | handle | `.dock-centre` (the main panels and the bottom pane) — and the main-panel/bottom-pane widths become the centre column's. Only Patches and Piano Roll remain full-page tabs on desktop; mobile is unchanged apart from the editor itself.

**Inside the editor, time runs down.** Tracks are columns (`--section-track-w`) under a sticky head row; bars are rows beside a sticky left ruler (`--section-ruler-w`); clips are positioned by `top`/`height`, lengthened by their **bottom** edge, moved in time by a vertical drag and between tracks by a horizontal one; the playhead is a horizontal line and the loop band a vertical strip on the ruler. `MEASURE_W` is now the bar's *height*. The grid absorbs a long section downward and many tracks sideways. `section-editor.js` was rewritten around this; the model is untouched.

**The pattern palette is gone.** `+ Pattern` in the toolbar creates a pattern *and places it* at the end of the **selected track** (click a track head to select one — `.section-track-head.selected`; selecting a clip selects its track; with no track at all it adds one on the first free voice; `getSelectedTrackId()` exposes it). Clicking a clip selects its pattern, and a click on an empty lane spot places that pattern again. The pattern's name, colour and Duplicate moved to the selected clip's action bar under the grid (Duplicate places the copy at the end of the clip's track). Pattern *delete* has no home for now — an unplaced pattern is simply not shown; the Piano Roll's planned pattern switcher (TODO) is where that belongs.

**A touch gap closed on the way:** `preventDefault` on a clip's `touchstart` (needed so a drag does not scroll) also swallowed the synthetic click that selected the clip, so a tap never selected on a phone. Touch taps now select in the press/release path.

Docs: tutorial step and demo tour scene follow the new gestures; HEARME.tts describes both panes. Tests: `section-editor.test.js` rewritten for the vertical geometry, track selection, `+ Pattern`, the action bar and the touch tap (76 tests); `openSectionPane` fixture; `layout.spec.js` covers the long-section-downward and many-tracks-sideways containment plus the left pane's fold/unfold; `mobile.spec.js` taps and swipes vertically; visual baselines regenerated. 856 unit and 74 e2e pass; the demo tour rehearses clean.

## 2026-11-05: Bottom pane — one shared scrollbar instead of per-column scrolling

**Params mode (and the Mixer) grew their own little vertical scrollbars inside the pane; now `.bpane-body` is the single scroller per item, horizontal first.** All inner `overflow` went away: the wrapper panels (`.dx7-top-row`, the algo/global panels, the op body halves) dissolve with `display: contents`, so every param group is its own 190px column flowing sideways — pitch envelope, preview note, algorithm diagram, algorithm & feedback, LFO, then per-operator Frequency | Output | Envelope | Keyboard Scaling. The envelope graphs moved (in `edit-panel.js`) from floating panel children into their groups, which keeps each column coherent; stacked on mobile they render in the same order as before.

Two sizing facts made the columns fit: a tighter vertical rhythm in the pane (1px group gap, 22px graphs) brings an 8-slider group under the default pane height, and `min-width: 0` on `.dx7-slider` stops a range input's ~130px intrinsic minimum from bleeding the value text into the neighbouring column. Verified by a scroller audit: the only scrolling elements inside the pane are the two `.bpane-body`s, zero vertical overflow at the default height.

## 2026-11-05: Desktop bottom pane — Mixer, Edit and Log in a resizable strip

**Full-page Mixer, Edit and Log were mostly empty, so on desktop the three moved into a bottom pane** (~25% tall, drag the handle above it to resize, height persisted) under whichever main tab — Patches, Piano Roll, Section — is open. The layout branches at build time in `toolbar.js` on the 600px media query; mobile keeps one full-page panel per tab, untouched.

**Each pane item folds toward the left into a thin vertical bookmark** showing its label; the bookmark toggles it. The top tabs stay and toggle the same items (active = on screen). The strip on the pane's right edge collapses the whole pane; when all three items are folded individually the pane folds itself, and a top tab reopens it. State (`h`, `paneCollapsed`, per-item) lives in localStorage under `openpatches_bpane`, and `_showMixer`/`_showEdit`/`_showLog` now expand their item instead of switching tabs.

**Edit flows sideways in the pane.** `createEditPanel` split its children into `.edit-left` (modes, status, slots, actions, slider) and `.edit-right` (params, tags) — stacked they render as before, and in the pane they sit side by side with the Params sub-panels (pitch envelope, algorithm/LFO, the six operator `<details>`) flowing horizontally. This also retires the TODO bug about `.edit-panel-inner` stranding its left edge: the panel is width-bound in both remaining homes (pane on desktop, `width:100%` on mobile).

**Fallout fixed along the way:** the global `textarea { max-width: 500px }` capped the pane's log; mixer strips lost their 170px minimum inside the pane so the mute/solo row stops clipping, and gained an 84px *minimum width* because narrower strips let the centred S/M/play/remove row spill left under the bookmark (found as a Playwright "bookmark intercepts pointer events" timeout). Tutorial steps and the demo tour's `ui.tab()` now skip clicking an already-active tab — bottom tabs toggle, and a blind click would fold the thing the step points at.

Tests: `openMixerTab` is idempotent; `layout.spec.js` walks the three full-page tabs plus two new bottom-pane tests (containment; fold/auto-fold/reopen behavior). The `pianoroll-tab` and `mixer-tab` visual baselines are regenerated. 851 unit and 73 e2e pass; the demo tour rehearses clean.

## 2026-11-05: Generic stranded-edge guard over every dock panel

**`e2e/layout.spec.js` gained one test that walks all six tabs and holds every visible child of the active `.dock-panel` to the panel's own box** (left edge ≥ −1 px, right edge ≤ +1 px, no sideways dock overflow). This closes the TODO audit of `.pianoroll-row`, `.kb-toggle`, `.keyboard-wrapper` and `.dock-log`: rather than four ad-hoc tests, the invariant is generic, so a future wide child in any panel fails the suite instead of silently stranding its left edge. Checked negatively — forcing `.edit-panel-inner` to 3000 px makes it fail with the inner at −835 px — so it does catch the trap it is for.

The `.edit-panel-inner` item itself stays open: it is latent and its fix is a look decision (full-width vs. the current centred 400 px minimum), not a CSS one-liner. TODO's "Bugs and small improvements assorted" was split into **Bugs** (that one item) and **Features** (section list, whole-piece playback, tempo automation, dedup, WAV re-upload), which were never bugs.

## 2026-11-04: Desktop goes full-page tabs; the canvas becomes the Patches tab

**The tab strip moved to the top, centred, directly under the menu bar, and the canvas became a tab of its own called Patches.** `#page-content` was a two-row grid — night sky above, dock below, `#grid-resize-handle` between — and is now a flex column holding one tabbed region. The desktop layout has converged on the mobile one, which already worked this way; the Patches tab is simply no longer hidden (`.dock-tab-canvas { display: none }` is gone) and `app.js` moves `#night-sky` into its panel at every size, not just under 600px.

**Three things followed from it rather than being separate decisions.** The drag handle had nothing left to split, so the element, its CSS and its ~50 lines of drag/MutationObserver code in `app.js` are gone. The desktop collapse (the ▼ tab, `collapseDock`/`expandDock`, `#piano-dock.collapsed`, `#page-content.dock-collapsed`) existed to fold the dock away and uncover the night sky — with one panel on screen there is nothing behind to reveal, so it went too, and `onPatchCreated` now calls `_showCanvas()` where it used to collapse the dock. And `.pianoroll-scroll` lost its hard `height: 180px`, a leftover from the dock being a fixed strip: the grid is `flex: 1` and fills its tab, which is roughly three octaves at 900px instead of eight semitones. The demo tour's splitter-drag workaround went with it.

**One real regression, caught by screenshot rather than by a test.** `addContainer` centres a new container on `#night-sky.getBoundingClientRect()`, and a hidden element measures 0×0 — so with the Patches tab closed every import landed at (10, 10), stacked on the previous one under the + Container button. It now falls back to the dock's rect, which is the region the panel will fill.

**Tutorial.** Its tab steps used `:nth-child`, which drifted when the Mixer tab was added: `nth-child(4)` is the Mixer, so the step titled "Edit Patches" had been opening the Mixer. Now they target `.dock-tab-section` / `.dock-tab-edit` / `.dock-tab-pianoroll` (new classes on the tabs), and the containers step opens Patches so the thing it describes is on screen.

Tests: `openPatchesTab()` joins the fixtures, and `voicebank.spec.js` / `syx.spec.js` open it before touching canvas rows — including after a reload, which returns to the default tab. The `pianoroll-tab` and `mixer-tab` visual baselines are regenerated (the dock went 426px → 822px). 851 unit and 70 e2e pass.

**Not changed:** desktop still opens on Piano Roll. Patches may be the better first screen now that it is no longer visible by default — flagged for the user rather than decided here.

## 2026-11-04: Piano roll Clear clears the pattern; mobile step-cursor buttons

**Clear empties the pattern on screen and nothing else.** It used to set `project.tracks = []` and `section.clips = []`, then (through the roll's `onClear` hook) wipe the voice bank too — one button that cost the user their whole arrangement. Now its notes go and it shrinks back to one measure, written to the project via the same `setMeasures` + `saveState` path as `✕ Msr`. Tracks, their patches and the section's clips are untouched; a clip's length is derived from its pattern unless it has its own `lengthCols`, so a clip of the cleared pattern stays put as one bar of silence. A pattern placed on several tracks is one pattern, so clearing it empties every placement. `onClear` and `voiceBank._clear` had no other callers and are gone. Closes the TODO item.

**« Step / Step » on the mobile control row** move the step-record cursor by one step length, wrapping at the pattern's ends the way a finished step does — the touch replacement for dragging the playhead's header marker. They go through `setStepCursor` like a completed step, so the cursor is scrolled into view. Disabled unless a step record is armed (with the clock running the playhead is the transport's; seeking that is a different feature), and ignored while a key is down so the step in progress keeps its column. Labelled "Step" so neither reads as Play. The voice picker now wraps to a second line on a 390px screen.

Tests: the old `Clear wipes every track` unit test is replaced by three that pin the new contract (notes and measures gone and persisted; tracks, other patterns and clips unchanged; mobile Clear the same); four unit tests for the nudge buttons; one mobile e2e case tapping them at 390px.

## 2026-11-04: `demo/` — a scripted feature video

A ninety-second tour of the app for musicians and hobbyists: narration plus a Playwright script that drives a real Chrome window through it so the screen and the synth can be captured together. The fuller reference walkthrough is deliberately left for later.

**`narration.js` is the single source of truth.** It holds the spoken text, a `hold` (dead air after the words, for a sound to ring out or footage to be cut in) and a stage direction per scene. `make-voice.mjs` renders it with espeak-ng and measures each take; `feature-tour.mjs` gives every scene exactly as long as its narration takes to say. Change the words and the on-screen pacing follows — the two cannot drift. `SCRIPT.md` is generated by `make-script.mjs` for the same reason. The espeak track is a timing placeholder; the user voices the final.

**Not a test, and kept away from the tests.** `demo/` sits outside `e2e/` so `npm run e2e` never collects it, and no scene asserts: a scene that cannot find its control warns and moves on, because losing a scene beats losing the take. Headed real Chrome (`channel: 'chrome'`) rather than bundled Chromium, so audio reaches the system output; `--headless` exists only to rehearse without taking over the screen. Each run writes `out/cues.json` — every scene's start and end — so lining the voiceover up is mechanical. `cursor.js` draws a pointer with a click ripple in a shadow root, since neither a screen capture nor Playwright's video shows the real one.

**Scenes are a dependency chain, which is the main trap.** The `curation` scene's 🎵 assign fills the Mixer *and* sets the active patch; without it, piano-roll clicks draw nothing, no pattern exists, the Section has no tracks, and four later scenes film empty panels while the run still reports clean. Hence `--shots`: a frame per scene, because "ten scenes, no errors" is not evidence the video shows anything. Three other sharp edges, all found this way and all noted in `demo/README.md`: the Section's clicks time out while the piano roll is playing (its playhead re-renders the lanes, so Playwright's stability check never passes); `.pianoroll-scroll` clips the ~1000px grid canvas to a short band, so clicks aimed at the canvas's own box land below the fold; and the pattern chip's centre is a colour input, so selection needs `.section-pattern-name`.

Scenes: night sky, sound archeology, curation and SYX export, morph/params/mutate, the Mixer's eight strips, a pattern played in the piano roll, clips across a Section, projects, MIDI, outro. The WAV scene needs the fmguessr server on :8080 (`html/app.js:27` already points there on localhost) and is skipped without `--wav` rather than faked — a staged inference result would be the one untrue claim in the video. The MIDI scene's four-second hold is marked `insert` for the user's Volca FM footage.

## 2026-11-02: The Project — a piece of music, exportable, in six phases

A major version change with **no retro-compatibility**: the pre-Project localStorage world is not read, and existing data is wiped. Planned with the user over several turns; the model is theirs.

**The model.** A **Profile** (localStorage, never exported) holds the project index, the current pointer and the global tag vocabulary. A **Project** is one piece of music, its body in IndexedDB, with two dimensions: **Tracks** on the vertical axis, project-level so every section is played by the same band, and an ordered sequence of **Sections** on the horizontal, each arranging **Patterns** as clips on those tracks. "Section" was chosen over "movement" (ambiguous) and "part" (in most DAWs a per-track event container — i.e. this model's *clip* — so it would point at the wrong level). Tempo is the project's with a **nullable per-section override**, the seam the later rit./accel. automation grows from.

**A track is a Mixer strip is a piano-roll voice is a Section lane** — one record, not four kept in step. This killed a live bug: `song.tracks[].mute` gated whether notes were *scheduled* while the voice bank entry's `.muted` gated the channel's *volume*, neither showed the other, and they could disagree. `audibleTracks()` and `effectiveVolume()` now sit side by side so the scheduler's view and the mixer's cannot drift again. Track volume moved to the engine's own 0–127 scale rather than converting at a boundary — converting at a boundary is how the two flags drifted in the first place.

**Persistence.** The open body is the source of truth in memory, so all ~30 synchronous mutators stay synchronous; a debounced flush writes it back whole through a pluggable backend (IndexedDB in the browser, memory in tests). Autosave is every 30 s and only when dirty, skipped while the transport is busy (the clone costs 1.6–4.3 ms of main-thread time — measured — which would jitter note scheduling, not drop audio), and forced when a take ends.

**No "save your changes?" on exit, and there cannot be.** A page cannot show its own `confirm()` during `beforeunload`, and — measured, not assumed — an IndexedDB transaction opened during unload **does not commit**: both handlers run, the transaction is opened inside them, and the page is torn down first. A reload five seconds after typing a note lost the note. localStorage is the only store that survives there, so the last gasp writes the body to a **crash journal** there and the next boot prefers it when it is newer. If even that exceeds the quota the stale journal is dropped (restoring an older copy would look like success) and a marker is left for the next boot to report.

**The save light.** A square in the footer after the circle (audio) and rhombus (MIDI) — the floppy, and a drive light that blinks green while writing, goes red on failure, and saves when clicked. "Saved 2 minutes ago" counts up beside it. A failed write raises a banner that says not to close the tab, with a Save now button.

**Project management** lives in the File menu — New, Projects… (open/rename/duplicate/delete), Rename — because a project is the whole piece, far more than the Section editor's toolbar, where it used to sit. The open project's name sits in the menu bar and renames on click. The Section editor's name field now names the **section**.

**Export / import**: one `.opproj` JSON file, built and parsed in the page. Sections, patterns, tracks with patch bytes inlined, patches, canvas, and only the tags the project uses. **Not** the WAVs (source material, and the bulk of the workspace) — though jobs travel with their `fileName` and a `sourceMissing` marker, with `statusUrl` cleared so an imported job cannot poll someone else's server. **Not** the profile (a port id means nothing on another machine). Import is always a new project; a newer `schemaVersion` is refused loudly rather than returned missing its unknown parts.

**"Clear History" → "Delete All Data…", and it now does.** The old one removed 5 of ~23 keys — patterns, songs, patch renames and the tag vocabulary all survived a "clear all" — and it **orphaned every imported WAV**, because `canvasStore.clear()` dropped the container records without deleting the blobs they referenced. Now three operations (uploads, bodies, profile) with the WAVs first, and the test asserts storage is *empty* rather than that a list of keys was removed.

**Also client-side now:** `.syx` export built with `syx-builder.js` and saved via a new `download.js`, instead of POSTing to `/api/export-syx` and downloading the result — a round trip to make bytes we were already holding, which also meant the export silently needed the optional inference server. (`/api/play` stays: it is the fallback for a client without WASM.)

**The rename pass.** `song-editor.js` → `section-editor.js`, `createSongEditor` → `createSectionEditor`, `songCol`/`songPos` → `sectionCol`/`sectionPos`, transport mode `'song'` → `'section'`, the tab label, ~40 `.song-*` CSS classes → `.section-*`, the CSS custom properties, the tutorial copy, and every e2e selector. `.midi-section` → `.midi-group` to free the word. **Deleted:** `song-model.js`, `song-session.js`, `sequencer.js` and four test suites.

**Bugs found and fixed along the way**, beyond the two mute systems: the Section lane's slot select assigned a slot directly, so two tracks could share a channel and `normalizeProject()` would drop one *with its clips*, in every section (now `setTrackSlot()` swaps); the piano roll skipped `voicebank`-sourced notifications, correct while the bank kept its own array and wrong once it wrote tracks, leaving a stale track list that created a **second track on an occupied slot**; `normalizeVoiceData` rejected **strings**, but base64 is how patches store `voice_data`, so every assigned voice would have been dropped on save; `clampInt(null, …)` returned **0** rather than the fallback, because `Number(null)` is 0 and finite — a null volume read as silence and a null bpm as the slowest tempo; `updatePattern` replaced the stored record and then re-made its note objects, orphaning the roll's reference and breaking `removeNote`, which finds notes by identity; and idle was signalled by "the write settled *and* the body is clean", so a **failed** write wedged `saving` on forever and Play would have hung permanently.

**Tests:** 845 unit (from 731) and 69 e2e (from 54). New suites for the model, the store, the profile, the session, the section sequencer, the save indicator, project I/O, the Projects dialog, downloads, and `track-identity.test.js` — the standing guard that a lane, a strip and a voice are one track, exercised through all three UIs.

## 2026-11-01: Live tempo changes, and the MIDI panel's two clock settings become one choice

Both halves of the MIDI clock were browser-checked against Reaper. Two bugs came out of it, and the second turned out to be the first.

- **Fixed: a BPM change mid-playback did not move the clock.** The tick worker was told its rate once, in the `start` message, and had no way to change it. Typing a new BPM while the roll ran updated the session — so note *durations* followed it (they read the song on every tick) — but the columns kept arriving at the old rate. **This was also why Reaper would not follow our clock out:** `clockColumn()` re-anchors when `msPerClock` changes, so after a BPM bump it emitted its six ticks at the new tighter spacing while the columns still arrived at the old one. The device saw six fast clocks, a long gap, six fast clocks — unfollowable, and Reaper ignored it. Clock *in* was unaffected and had always worked, because there the tempo is measured from the incoming stream.
- **The worker now retempos a running loop, re-anchoring rather than restarting:** the grid is recomputed from the last tick already emitted, so emitted ticks keep their timing, only pending ones move, and `rawCol` never restarts. On the Atomics path this cannot be a message — the loop blocks in `Atomics.wait` and never returns to its event loop, so a `postMessage` would sit unread until the transport stopped. It travels in the previously-reserved `Int32Array[1]` slot (milli-BPM) with the existing `notify` cutting the current sleep short; the `setTimeout` fallback takes a `{type:'tempo'}` message. In both paths the target is recomputed *after* waking and *before* the precision spin — otherwise a tempo drop gets spun through at the old, shorter interval and the tick fires early. `setTickWorkerTempo()` in app.js, threaded through as the transport's `tempoWorker`; the transport pushes it from `refresh()`, which is already the "the song changed under us" entry point both BPM inputs reach.
- **Fixed: "Send MIDI clock" could sit ticked and send nothing.** `isClockOutEnabled()` is `sendClock && !syncToClock && port`, but the two were independent checkboxes — so leaving *Sync to external clock* on from driving us *from* a DAW made clock-out silently inert, with nothing on screen saying why. They are now **one choice**, enforced in midi-manager rather than the UI: switching either on switches the other off (and becoming a slave stops whatever device was being driven). `initFromStorage()` repairs the both-on state an older build may have persisted — sync wins. The `!syncToClock` guard stays as an invariant, now unreachable through the setters.
- **New: clock out warns when there is no output device.** The one remaining way to tick the box and get nothing.
- **The MIDI panel is restructured by signal direction:** Device type first, then an **Input** section (Input, Input channel, Sync to external clock) and an **Output** section (Output, Device channel, Play notes through, slot map, Send MIDI clock, Output latency, Audition, Panic). Clock now sits with its direction, which is also what makes the two boxes read as the halves of one choice. New `.midi-section` / `.midi-section-title` styles. The send-clock hint now says outright that it is independent of "Play notes through" — the clock goes out with the notes staying internal.
- Tests: `test/midi-clock-in.test.js`'s "a slave does not send clock" asserted the exact trap ("the setting is kept… but it is not acted on") and was replaced by both directions of the new exclusion plus the legacy-storage repair (**734 unit passing**). `e2e/transport.spec.js` gains a tempo-change case measuring the column rate either side of a mid-playback doubling — confirmed to fail on the old behaviour; `e2e/midi.spec.js` gains the exclusion through the real checkboxes, the no-output warning, and clock streaming with **Internal synth only** selected while zero note-ons reach the port (**54 e2e passing**).
- Also: `server.py` took `sys.argv[1] or 8000`, which raises `IndexError` with no argument.

## 2026-10-31: Step record ergonomics — step length, beat-jump rests, draggable playhead

- **Step length picker** (`.pianoroll-step-len`, in the transport row after Rec, visible only while a step record is armed): the note each step places — 1/16, 1/8, 1/4, 1/2, 1/1 — and the unit each further held second grows it by. Persisted in `openpatches_step_len`.
- **Rests jump to the next beat.** A tap shorter than a second used to advance one sixteenth (with a 500 ms double-tap for a quarter); it now moves the cursor to the next quarter boundary — a full beat when already on one. The double-tap rule and its `lastRestAt` state are gone.
- **The playhead is draggable while stepping.** The roll's header strip is the cursor's handle: click or drag it and the next step lands there (`seekStep(col)` in pianoroll.js → `onStepSeek` → the toolbar's cursor). The header is now a dead zone for note drawing — a click there used to fall through `pixelToRow`'s clamp and land a note on the top row.
- Tests: `toolbar-step-record.test.js` reworked to the new contract plus step-length, clamp, persistence and seek cases (731 unit passing); `e2e/pianoroll.spec.js` gains a `step record UI` block — picker visibility and persistence, a real-mouse header drag moving the cursor without drawing, and the header staying inert outside a step record (50 e2e passing).

## 2026-10-31: VoiceBank de-flaking — one write path, slot badges, the Mixer tab

The relation between engine patches, the VoiceBank, the playing pattern and the Song editor's tracks was flaky. Root cause was not one bug but an architecture: **four uncoordinated writers** into a bank whose array was `splice`d even though the slot index *is* the synth channel.

- **Fixed: removing a voice silently repointed every track below it.** `removeEntry` (and the drop-dedup path) spliced the entries array, so each entry below shifted channel *and* was recoloured by `reindexColors` — a Song track bound to `slot: 3` started playing slot 4's voice, and the roll's note colours moved under the user. The bank is now a fixed `Array(8)`; removal leaves a `null` hole. Holes survive reload and song save/restore (`serializeBank` keeps them, trimming only the tail).
- **Fixed: duplicates could enter the bank.** Both dedup paths compared `string===string` or `Array===Array` and returned false for any mismatched pair, so a `Uint8Array` entry never matched an `Array` one; `addEntryAt`/`insertEntry`/`_setEntries` skipped dedup entirely.
- **New `voiceKey(voiceData)`** in patch-model.js: a name-independent hash of the patch bytes (name chars zeroed — 118–127 packed, 145–154 VCED), normalised across base64 / `Uint8Array` / `Array`. Unlike patch ids, which deliberately include the name so two records can coexist, **one voiceKey means one slot**. Carries its own base64 decoder — `atob` is not in the node harness.
- **One write path.** `assignToSlot(idx, patch)` is the only mutator. Semantics decided with the user: target occupied + voice unassigned → **silent overwrite**; voice already in another slot → **swap** (both entries move wholesale, keeping ids, names and volumes). Removed: drag-a-patch-into-the-bank, the internal reorder handle, `addEntryAt`/`insertEntry`, the auto-add on *playing* a patch, and the full-row-click assign. Auditioning a patch no longer touches the bank.
- **The ♫ assign popover** (`attachAssignPopover`, also on canvas container headers): eight buttons showing each slot's occupant and colour, `.current` on the patch's own slot, first empty pre-focused; a click commits and closes, Escape or an outside click dismisses.
- **Slot badges on every instance of a patch.** A `voiceKey → {slot, colour}` registry, rebuilt from each bank snapshot, drives a pill on every patch row — canvas, container, header. Identity is the voice bytes, so a renamed copy and the same voice in three containers all wear the same number and move together. Refresh is **by document query, not subscription**: rows are rebuilt on every canvas render, so a subscriber list would accumulate dead elements.
- **New Mixer tab** (🎚️, desktop *and* mobile — the old mobile-only `compact` mode is gone). The bank left the pattern-editor row and renders eight vertical channel strips: slot pill, name, vertical fader, volume, and M / S / ▶ / ×.
- **Mute and Solo with no wasm change.** `entry.volume` stays the fader's value; `entry.effectiveVolume` is what the engine hears (0 when muted, or when another strip is soloed and this one is not). `applyMix()` recomputes the whole bank — solo couples the strips, removing the soloed one releases the rest — and pushes only channels that actually moved. **`sendVoiceSnapshot` now sends `effectiveVolume ?? volume`**: previously the next bank change would have re-sent the fader value and un-muted the channel behind the user. muted/solo persist in localStorage and in each song's bank.
- **Tests:** +42 unit (`voice-key`, `patch-assign-popover`, `patch-slot-badge`, `voicebank-mix`, rewritten `voicebank-slot-state`, a snapshot mute case) for **725 passing**; new `e2e/voicebank.spec.js` (8) covering the popover journey, badges across a reload, swap, the one-voice-one-slot invariant, mute/solo and hole-preserving removal, for **47 e2e passing**. The `pianoroll-tab` visual baseline was regenerated (the bank left that panel) and a `mixer-tab` baseline added showing all four strip states.

## 2026-10-30: Mobile glitch hunt — clip touch-drag crash, inverted keyboard

- **Fixed: clips could not be moved by touch — the drag crashed on release.** `pointer()` in song-editor.js read `e.touches[0]` whenever `e.touches` existed, but on `touchend` the list exists and is *empty* (the finger just left; its final position is in `changedTouches`). Every touch-drag threw `Cannot read properties of undefined (reading 'clientX')` at the commit step and the clip snapped back. Now checks `length` before indexing. Canvas.js has the same truthiness pattern but only in touchstart/touchmove handlers, where the list is never empty — audited, left alone.
- **Fixed: the mobile keyboard was an inverted piano.** White keys are `height: 100%` against a keyboard that only had `min-height: 80px` — an indefinite height, so the percentage collapsed to the 20px label height, while the absolutely-positioned black keys resolved their `62%` against the *used* 80px. Result: 50px black keys towering over 20px white ones. The keyboard now has a definite `height: 80px`.
- **Diagnosed: the remembered "Song editor basically unusable on mobile" was the stranding bug fixed earlier today**, and mobile was its worst case — pre-fix, a single small clip put the Play button at x=-258 and the palette at x=-262 on a 390px screen, because the un-wrapped toolbar alone exceeds the viewport. Reproduced against the old CSS, confirmed cured by the same `width: 100%`.
- **New `e2e/mobile.spec.js`** (4 tests, iPhone-class viewport with touch): song editor fits the screen with a long song; tap places a clip and a swipe scrolls the grid (CDP-driven real touch events); a touch-drag moves a clip without throwing; white keys taller than black and overlapping. The two fix-tests were confirmed to fail with the fixes reverted.
- Swept Canvas, Piano Roll, Song and Edit tabs at 390×844 DPR 3: no other stranded controls, no page errors, layouts coherent.

## 2026-10-30: Visual glitch hunt — song editor stranding, palette row wrap

- **Fixed: a long song made the pattern palette unreachable.** With a clip out at bar 200 the song editor took its *content* width (~10 000 px) instead of the dock's. Because `.dock-panel` centres its panels, that overflow was split across both sides — and the start side of a centred overflow cannot be scrolled to, so the palette sat at **x=-4432** with no way to get to it. `.song-editor` is now `width: 100%; min-width: 0` (and `.song-body` `min-width: 0`), which makes the dock's width authoritative and leaves the grid's own `overflow: auto` to absorb the song's length. Note for the future: `align-items: safe center` does **not** fix this — it was measured and makes no difference.
- **Fixed: pattern palette rows were double-height.** `.song-pattern-len` ("16 bars") is squeezed by the flexible name beside it and broke after the number, so every row in the palette was 28 px instead of 14. Now `white-space: nowrap`.
- **New `e2e/layout.spec.js`** (3 tests): a long song scrolls the grid rather than widening the editor; the panel still contains its content when the grid's overflow is taken away (the case that actually pins the fix — it fails at x=-4432 without it); and palette rows stay on one line. Both fixes were confirmed to fail these tests when reverted.
- **Swept and found clean** at 1440×900 and 1920×1080, across every desktop tab and seeded with long songs, 8 tracks, 12 patterns, zoom ×4 and 120-character names: no off-viewport controls, no unexpected horizontal scrolling, no text escaping its container.
- **Logged, not fixed:** `.edit-panel-inner` has the same content-sized weakness (strands at x=-2384 when forced) but real content tops out at 526 px so nothing triggers it, and it is deliberately centred at `min-width: 400px` — fixing it blind would change how the panel looks. That plus a generic audit of the other panels are in TODO.md.
- `playwright.config.js` moved to port 8123 with `reuseExistingServer: false`: a sibling git worktree running the same `server.py` had bound 8111 and was silently serving its files to the whole hunt, which is why the bug looked unreproducible at first.

## 2026-10-30: e2e test suite, phase 3 — complete

- **MIDI panel end to end** (`e2e/midi.spec.js`) against a fake `navigator.requestMIDIAccess` injected before any app code runs (same shape as the unit stub's ports, reachable at `window.__midiFake`). Proven: the API is untouched until the user clicks Enable (the panel's own privacy promise); device lists populate and a port choice survives a reload; the send-clock checkbox persists; **Play with send-clock on streams a timestamped 24 PPQN clock to the fake port** — Start first, Stop last, ~48 ticks/s at 120 BPM, stamps monotonic and ~20.8 ms apart; and a note-on from the fake input presses the on-screen key (note-off releases it).
- **Visual regression net** (`e2e/visual.spec.js`): four masked, animation-disabled screenshots — menu bar, keyboard, the piano roll tab's chrome with the grid canvas masked, and the MIDI settings modal. Baselines are Linux-Chromium renders in `e2e/visual.spec.js-snapshots/`; `maxDiffPixelRatio` 0.02 absorbs font rasterization wobble. Regenerate with `--update-snapshots` after intentional style changes.
- This closes the e2e parent task: **31 tests, ~35 s, stable over `--repeat-each=2`**, across boot, audio graph, transport timing, pianoroll pointer math, persistence/migration, .syx I/O, MIDI, and visuals. Deferred by decision: loop-marker/foldX hit-testing, real MIDI hardware, exact audio comparison, full-page screenshots. The standing-layer notes live in SESSION.md.

## 2026-10-30: e2e test suite, phase 2

- **Pianoroll mouse interaction** (`e2e/pianoroll.spec.js`, at device pixel ratio 2): drag-draw, click-draw, body move across rows and columns, resize from both edges, double-click delete, and the diagonal-scribble no-op. First machine check of the canvas hit math ever — the unit stub has no layout or pointer. The specs document three browser facts found on the way: the roll's pane is ~180 px tall so only midi ≥ 77 is clickable by raw mouse; drawing the first note grows the legend and shifts the canvas a row (re-measure the box every gesture); and the roll's 350 ms double-click window eats fast consecutive same-cell gestures.
- **Persistence** (`e2e/persistence.spec.js`): notes and tempo over a real reload, and a boot on top of a legacy `openpatches_pianoroll` blob — notes and BPM come through to the song world, the migration marker and pattern store are written, and a second boot does not duplicate the library.
- **.syx I/O** (`e2e/syx.spec.js`): import through the File menu's real filechooser (expected voice count read from the bank's own bytes — DEMO.syx carries 9 named voices, not 32), an in-page `buildBulkDump` → `parseSyxFile` round trip asserting the 4104 bytes rebuild to the imported names/algorithms, and the container's export button producing a `.syx` download with `/api/export-syx` mocked (the static test server has no backend).
- 23 e2e tests, ~27 s, stable over `--repeat-each=2`. No production code changed; `openRollTab` moved into `e2e/fixtures.js`.

## 2026-10-30: e2e test suite, phase 1

- New **Playwright layer** (`e2e/`, `playwright.config.js`, run with `npx playwright test`) covering what `test/harness.js` structurally cannot: the stub has no AudioContext, AudioWorklet, WebAssembly or Worker, so engine init and real clock timing had only ever been checked by hand. 12 tests, ~13 s. The unit suite stays dependency-free and untouched.
- The config starts `python3 server.py 8111` itself, so e2e runs under the same COOP/COEP cross-origin isolation a user gets — and asserts it, which makes a header regression a test failure instead of a silent loss of SharedArrayBuffer.
- `e2e/fixtures.js` seeds the tutorial and demo-offer keys past the first-run prompts, and **fails any test on a console error, uncaught exception or failed request**. That guard is most of the point: a browser-only throw was previously invisible to CI.
- Covered: boot smoke (shell renders, cross-origin isolation, reload-restore path, tutorial still fires on a virgin profile); the audio graph (`msfa.wasm` is served and validates, a key press brings the engine to `ready`, `addModule` runs **exactly once** across many gestures per the singleton rule, notes round-trip through the real worklet); the transport (Play/Stop, the empty-roll no-op, held notes released, and columns advancing at `bpm * 4` sixteenths/min with rawCol strictly monotonic).
- One-line test hook `window.__opDock` in app.js — the transport and roll are otherwise unreachable from outside the module graph. Nothing in the app reads it. `audio-manager.js` needed no hook: importing it from `page.evaluate` returns the same singleton.
- Phases 2-3 (pianoroll mouse interaction, persistence, file I/O, MIDI panel, small visual regression) are in TODO.md.

## 2026-10-30: MIDI clock in — following an external device

- **"Sync to external clock"** in the MIDI settings (off by default). With it on, Play and Record only **arm**: the Play button pulses amber, nothing runs, and the device's Start runs us — from the top — at the device's tempo, measured from its clock (the mean of the last quarter note's worth of periods). Its Stop pauses us and leaves us armed, so its next Start or Continue is followed too; Continue resumes from where we were. Our own Stop disarms. **Song Position is ignored**, by decision.
- Realtime bytes (0xF8 and up) are routed to the clock before SysEx and notes — they may legally arrive mid-SysEx, and the note handler drops them anyway. A slave **does not send clock** (it would loop straight back onto the bus), and switching to slave while clocking a device stops that device first.
- The recorder's time base is now the moment the transport actually begins a take, not the moment Rec was pressed, and its column arithmetic uses the transport's effective tempo: under an external clock the two moments can be seconds apart and the tempos differ. (Rec on a stopped transport is a step record; Play then Rec arms a take.) A take into an empty song still starts on the device's Start.
- `test/midi-clock-in.test.js`; verified in a browser with a hand-driven fake input: armed → Start → columns → device Stop (paused, armed) → Continue → our Stop → a later Start ignored. This closes the "basic internal clock sending / syncing with external" item.

## 2026-10-30: MIDI clock out

- **"Send MIDI clock"** in the MIDI settings (off by default): the app's transport drives an external sequencer or drum machine. Start, Stop, and 24 ticks to the quarter note at the song's tempo, from both Play and Record. Starting anywhere but the top sends a Song Position first and Continues from it — a MIDI Song Position counts sixteenths, which is exactly our columns, so a loop starting at bar 2 tells the device so.
- The tick worker wakes once per column (a sixteenth), so each column is scheduled as **six timestamped clocks in one batch** rather than run off a 24-PPQN timer of our own. Their times come from a base anchored at the first column, not from each tick's own arrival: a device reads the gaps as the tempo, so worker jitter would be audible wobble, and a late batch could otherwise be stamped behind the batch before it. The base re-anchors on a tempo change. Measured in a browser against a fake port: 48 clocks in a second at 120 BPM, every gap 20.833 ms.
- Clock goes out through the same path as notes, so it carries the output latency and the device stays in step with what you hear. It is deliberately independent of "Play notes through" — clocking a drum machine while listening to the internal synth is an ordinary thing to want. Panic stops it, which is what a closing tab calls.
- `test/midi-clock.test.js`. The audition checkbox gained a `.midi-audition` class so a panel test stops identifying it as "the first checkbox".

## 2026-10-30: Sub-bar clips in the Song editor

- **Clips are no longer bar-aligned.** Their geometry is columns (sixteenths): `clip.startCol` replaces `startMeasure`, and a clip's length is either **its own** — `lengthCols`, what dragging its right edge sets, free-form so a clip can stop part-way through a repeat — or **its pattern's**, `repeats` whole pattern lengths that grow with the pattern. Exactly one of the two is ever stored; `clipCols(clip, pattern)` resolves them and replaces `clipSpan()`.
- **No migration.** `createClip` still reads `startMeasure`/`repeats`, so an existing song loads where it always was and keeps following its patterns; it converts itself the first time a clip is moved or resized. `updateClip` now canonicalises its changes before spreading them over the record — passing `{startMeasure}` to a clip that already had `startCol` was a silent no-op.
- **Snap and Zoom** in the song toolbar, both persisted. Snap (Bar, 1/2, 1/4, 1/8, 1/16 — Bar by default, so nothing changes until asked) is the resolution for placing, moving and lengthening; placing floors to the cell the click landed in, while moving and lengthening snap the *distance*, so a clip put deliberately off the grid keeps its offset. Zoom (×1 … ×8) widens the bar: a column is 3px at ×1, under the 4px drag threshold, so the fine snaps are unreachable without it. The sub-bar grid lines are a fainter gradient beneath the bar lines.
- **Sequencer:** a clip starting mid-bar fires its pattern from there; one stopped part-way through a repeat takes its notes with it, including cutting a note still sounding at the clip's end. `patternPlacements` emits the short last placement, so the roll's Play loops exactly what is heard there. A song still plays to the end of the bar its last clip ends in — a clip cut to one beat must not loop the song every beat.
- Tests: `sub-bar placement and length` in `song-editor.test.js`, `clips off the bar line, and cut short` in `sequencer.test.js`, clip-geometry and `updateClip` cases in `song-model.test.js`. The test harness's `style` objects grew `setProperty`/`getPropertyValue`.

## 2026-10-30: Step record — Rec without Play

- **Rec with the clock stopped arms a step record** instead of starting a take. A key (on screen or MIDI) held for a full second puts a sixteenth on the grid at the step cursor and grows it by one for every further second — the length on the grid when the key comes up is the length kept. **A tap shorter than a second is a sixteenth rest; two such taps within half a second are a quarter rest.** Keys down together are a chord with their own hold times; when the last comes up the cursor moves past the longest note (or the rest), wrapping at the pattern's end. The roll centres vertically on each new note and scrolls sideways only when the cursor leaves the view. Undo works as for a take. The cursor is drawn as the roll's playhead (`setStepCursor`) and the Rec button is lit without the pulse (`.step`).
- Steps go **into the pattern on screen** (the roll's `getEditTarget()`), not through the take's slot-based `mapRecordColumn`: the voice select's record slot and the roll can disagree (opening a clip from the Song tab on a track whose slot holds no patch moves the roll but not the recorder, since `_setActiveSlot` ignores empty slots), and the first browser check saw exactly that — notes landing in another track's pattern or nowhere, with no error. With nothing on screen the note starts a track on the record slot. Step notes carry no `_recordedInSession` guard, so they sound on the first pass of a take that follows.
- **Rec over a running clock is still a live take**, and **Play while a step record is armed converts it into one** (the roll's `onBeforePlay` hook; the mobile Play goes through the same path) — which is now how a take on an empty song begins, since Play alone refuses an empty roll. A clock started elsewhere (the Song tab's Play) ends the step record.
- `test/toolbar-step-record.test.js`; the Rec-from-stopped cases in `toolbar-record-keyboard.test.js` now start playback first.

## 2026-10-30: Song tab playhead no longer trails the head column

- The playhead's left offset was a fixed 192px (12rem at a 16px root font) and short of the real head width at any other size or zoom. The head width is one CSS variable (`--song-head-w`) that the head column takes as flex basis and the playhead as margin-left; the editor only positions the playhead within the lane.

## 2026-10-29: Pattern colours in the Song tab

- Patterns carry a `color` (`#rrggbb`), defaulted by the factory from a hash of the id over a new `PATTERN_COLORS` palette distinct from the voice-bank colours, so existing records pick up a stable colour with no migration. Lanes are tinted with their track's voice (translucent background colour under the bar grid); clips are painted with their pattern's colour; each palette row has a colour-picker swatch and a matching left border. A clip moved to another track keeps its colour — the pattern is what the colour belongs to. `pattern colours` block in `test/song-editor.test.js`.

## 2026-10-29: Moving clips between tracks

- Drag a clip in the Song tab into another lane, diagonally if you like; it previews in the target lane in that voice's colour and lands through `updateClip` with the new `trackId`, so an occupied destination is refused and reported like any other edit. Nothing in the model changed: a clip was already only a pattern placed on a track, so the notes move and the instrument stays the track's. Pure vertical drags now count as moves (they were previously ignored as hold-cancellers). `moving clips between tracks` block in `test/song-editor.test.js`.

## 2026-10-29: Song-level play controls; the roll's Play loops the pattern where it sits

- **Song tab Play / Stop** — first in its toolbar; Play there is song mode, state mirrored from the transport's broadcasts.
- **Pattern mode redefined** — the roll's Play (`transport.play({mode:'pattern'})`) loops *the song confined to one placement of the edited pattern*, from its start to its end, so the other tracks accompany inside that window instead of falling silent. A pattern placed several times (clips or repeats) loops the placement **nearest the song position**: the last song column played, or the clip just opened from the Song tab (`openClip` parks it via `setSongPosition`). Inside wins, else the closer edge, ties to the earlier. A pattern placed nowhere still loops alone. An empty pattern plays if its backing has notes.
- Sequencer: `createSongSequence` takes a `range` override; new `patternPlacements` / `nearestPlacement`. Transport: `play({mode})`, `setSongPosition`/`getSongPosition`/`getPlacement`, `pos.songCol`; pattern-mode recording goes through the song path of `mapRecordColumn` (one seam/backing code path). Song-tab playhead now moves in pattern mode too. **Record from the roll is pattern scope as well** (`startRecording({mode})`; the first browser check found a take running on to the end of the song).
- **Accompaniment is its own setting**, split out of the mode toggle after the second check: the roll's loop is always one pattern long, and `♫ With song` / `▭ Pattern only` decides only whether the rest of the song is heard inside it (`transport.getAccompany`/`setAccompany`, persisted, default on; `createSongSequence`'s new `onlyTrackId`). It applies mid-take, since it changes what sounds and not the loop.
- Tests: new `pattern mode placements` block in `transport.test.js`, `placements` in `sequencer.test.js`, buttons/parking in `song-editor.test.js`; the roll's transport tests rewritten to the new contract.

## 2026-10-29: Small wins batch (MIDI on reload, record autoscroll, pattern rename, clip gestures)

- **MIDI access on reload** — the "SysEx permission gets lost" report. Nothing was lost: nothing was ever asked for again. `requestMidi()` was only reachable from the settings modal and the send-bank flow, so every page load started with no grant and the audition box ticked on top of nothing. midi-manager now persists an `enabled` flag (set by any successful grant) and `resumeIfEnabled()`, called from `initMidiUi()`, re-requests at startup at the tier audition needs; Chrome remembers the permission so there is no prompt. A refused silent request leaves the state `closed` with Enable still on offer. `test/midi-auto-resume.test.js`.
- **Recording scrolls to the note** — a recorded note whose row is off screen centres the roll vertically; one already in view leaves the grid alone, and the horizontal position is never touched (that belongs to follow-scroll, or the user). `pianoroll.revealRow()`, `test/pianoroll-record-reveal.test.js`.
- **Pattern rename** — a ✎ button on each palette row (touch has no double-click), and the roll's legend now shows the edited pattern's name after the voice, click to rename in place. Both write through `patternStore` and notify the session, so the two editors agree. Tests in `song-editor.test.js`, `pattern-editor.test.js`.
- **Clip gestures match the roll** — double-click / double-tap on a Song-tab clip removes it; a press held still for 600 ms opens it in the piano roll (previously double-click opened). Detected from press/release so touch has both; only a tap release arms the double-tap, so re-grabbing a clip right after dragging it is safe; the click that follows a removing tap no longer re-selects the ghost. The ✎ Open / Remove buttons in the selected-clip bar remain. `clip gestures` block in `test/song-editor.test.js`.

## 2026-10-29: Patterns, Tracks and the Song editor

The sequencer is rebuilt around reusable **patterns**. Six phases, one commit each.

- **Model** (`html/components/song-model.js`) — Pattern (a bar or more of notes, monotimbral: notes carry no voice), Track (bound to a voice-bank slot = synth channel = MIDI channel), Clip (a pattern on a track at a bar, with repeats), Song (tracks + clips + bpm + loop). Factories are total, so stored or hand-edited data comes back well-formed. Id-keyed stores, so names are free and two patterns may share one. One clip per track per bar.
- **Migration** — the old flat roll (whose per-note `slot` was the voice) becomes one pattern + track per used slot; legacy saved songs convert the same way, keeping their voice bank. Versioned and idempotent; the legacy keys are never deleted.
- **Sequencer core** (`html/synth/sequencer.js`) — pure: given a song and its patterns, what starts at column N and on which slot. Patterns are snapshotted at compile time (reading one parses localStorage, which must never happen on a tick); mute/solo are read live. Solo beats mute.
- **Pattern editor** — the piano roll now edits one pattern, the active voice's. Other tracks draw as read-only ghosts behind it. `notes` became a binding repointed at the active pattern, which is why the editing layer survived the change untouched.
- **Song editor** (`html/components/song-editor.js`, Song tab) — tracks × bars grid, pattern palette, place/move/repeat/remove clips, per-track voice + mute/solo, song select/name/BPM/loop. Autosaves; model refusals ("Clip overlaps") surface in a status line. A shared `song-session.js` owns the current song so neither editor overwrites the other.
- **Transport** (`html/synth/transport.js`) — one owner of the clock, subscribed to the tick worker exactly once (previously the roll and the toolbar each drove it). Modes: Song (default, and identical to the old behaviour) and Pattern. Drives both playheads and recording; recording still sounds the whole arrangement as a backing.
- **Cleanup** — `song-bar.js` and the legacy `songStore` removed; the voice bank now follows the song on a switch; tutorial and HEARME.tts updated.

Caught in review along the way: recording into an empty song dropped the note; the tutorial was opening the wrong tab after the Song tab shifted the indices; and songs saved through the old song bar after the first migration would have been stranded by its removal.

## 2026-10-29: Bug survey sweep (2026-10-23 survey)

- **WAV import results lost** — `Job.complete()` wrote a stale container copy back over the per-patch saves, so `patchIds` ended up `[]` and Assign/Export/Sort saw nothing (and `restore()` repeated it on every reload). It now writes canvas entries directly and saves the container once. `test/job-complete-patches.test.js`.
- **Grouped containers** — a patch added by hand to a WAV-match container was invisible (only groups render); it is filed under an `ADDED` group. Removing a patch also removes it from its group. Touch reorder applies to the group holding both rows, not just the flat list. `test/canvas-container-edit.test.js`.
- **Touch drag** (patch-row): dragging out and back in no longer clones the patch on drop; `touchcancel` aborts cleanly in patch rows, floating patches, container drag/resize and the piano roll.
- **Floating patch tap** no longer drops the patch into whatever container its box overlaps — only a real drag does.
- **Listener leaks** — one document `mouseup` for all star handles; more-menu close handlers go through `onDoc()` and die with the render; `initCanvas()` replaces the sky drop handlers and the window `touch-drop-patch` handler instead of stacking them.
- **Edit panel** — Params Save stores the edited algorithm/feedback (was the values the patch was opened with); Save no longer requires `/api/play` (local audition first, server fallback, neither mandatory); the shared Morph/Random slider keeps a value per mode instead of being clamped on every switch. `test/edit-panel-slider.test.js`.
- **Piano roll** — clicks on the second (loop) grid copy find the notes there instead of creating duplicates; right-edge resize cannot run past the loop end; the mobile Play button only shows "Stop" when playback actually started. `test/pianoroll-loop-hittest.test.js`, `test/toolbar-play-empty.test.js`.
- **WAV decoder** walks the RIFF chunks generally (LIST/fact between `fmt ` and `data`, stereo/N-channel mixdown, 32-bit float). `test/wav-decode.test.js`.
- **SYX parser** rejects non-bank format bytes and verifies the checksum (warn-only, surfaced in the log). `test/syx-parser-format.test.js`.
- **Patch ids** hash `voice_data|name`, so one voice under several match-group names is several records. `test/patch-id.test.js`.
- **Preview blob URLs** from `playPatch` are revoked by the consumer once the waveform is drawn (`releaseWavUrl`).
- Harness: `[attr="value"]` selectors, `document.createTextNode`, `window.removeEventListener`.

## 2026-10-28: Songs

Named sequencer snapshots. `songStore` in patch-model.js (`openpatches_songs`, keyed by trimmed name; `create()` never overwrites — a collision throws `'Song exists'`). A song = the roll's notes/bpm/measures + the voice bank's eight slots, so the sounds travel with the notes. UI is `html/components/song-bar.js` above the piano roll: Save while typing, Delete (with confirm) once loaded, ✕ detaches the name, a custom suggest list (not a `<datalist>`, which cannot tell "picked" from "typed"). Load goes `stopAll()` → `voiceBank._setEntries()` → `pianoroll.loadSong()`. `test/song-store.test.js`, `test/song-bar.test.js`.

## 2026-10-28: Desktop Record + playback view

Record was mobile-only by accident (the `kb-controls` row is hidden on desktop); a second button now sits in the piano roll's transport row via `pianorollRef.insertControl()`, both driving one `toggleRecording()`. Follow-scroll is opt-in and off by default (`followPlayhead`, persisted): the canvas is single-width unless following, ticks never write `scrollLeft`, `canvas.width` is assigned only on change, and a 2 px red playhead shows position. The on-screen keyboard folds under a `.kb-toggle` bar (`openpatches_kb_collapsed`). `test/pianoroll-playhead.test.js`, `test/toolbar-record-keyboard.test.js`.

## Earlier fixes from the 2026-10-23 survey (landed before this log existed)

- `dx7-params.js` byte 13 KVS/AMS swap (`test/dx7-params-kvs-ams.test.js`).
- Tick-worker restart race — generation counter (`test/tick-worker-restart.test.js`); Record stops playback first.
- Keyboard `mouseleave` note-off for unpressed keys; key released before `acquire()` resolves no longer sticks 30 s.
- `audio-manager initAudio()` tears down on rejection so the next `acquire()` retries.
- Emergency stop re-sends the snapshot; worklet `reinit` calls `reset_engine()`.
- Persisted channel volumes pushed on initial load (`test/channel-volume-snapshot.test.js`).
- Voice bank: volume 0 is a value, colors re-indexed after splice (`test/voicebank-slot-state.test.js`).
- `removeContainer` stops and removes the linked job.
- `dx7-processor` ring lookahead cut to ~12 ms (was ~300 ms note-on latency).
- `msfa_bridge.cpp` SynthUnit leak and identical canvas thumbnails — per-render `reset_engine()` (`test/wasm-engine-reset.test.js`).
- WAV import resets `fileInput.value`; "Start Matching" disables itself; play-original URL revoked; `freqDisplay` uses the real DX7 formulas (`test/dx7-freq-display.test.js`).
