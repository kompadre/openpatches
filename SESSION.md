# SESSION.md

Living project state. Agents own this file: update it as the codebase and the
work-in-progress change. AGENTS.md holds the durable rules; everything that
drifts belongs here.

## Current Tasks & Goals

### MIDI import: a patch for each instrument, from Shared — asked for 2026-12-29, **ready for review**

A 🔍 by every instrument of the import dialog looks in Shared for patches with
a name like it: hear one, use it. What it looks for is in a field beside it, the
instrument's name until the user types there (user). The new track gets it, and on import it goes
into the container DOWNLOADED, as from the Shared tab.

- `patch-finder.js`: single shared patches and, for the account let in, the
  codebook. DX7 names have ten letters, and the server wants every word of a
  search, so each word is asked for by itself, by its first five letters, and
  `rankPatches` sorts here. Tried on the real codebook's names.
- Not there for drums, nor where the track has a sound already or belongs to the
  instrument above it (merged). Patches inside shared containers are not found:
  the server searches a container's own name and tags only.
- ▶ plays the middle note of the part, not C4.
- **Names from General MIDI** (user, 2026-12-29): a part called nothing, or only
  "Track 3", or by the song's name (one track with several channels in it) gets
  its program's name (`gm-instruments.js`; the program its channel has at its
  first note, set by any track). "Left hand" stays, and the program is what is
  looked for. Without a program change in the file it is not guessed.

### File menu: Import and Export are submenus — asked for 2026-12-29, **ready for review**

`.menu-sub` in index.html; `openSubmenu` in app.js. A mouse opens one by pointing
(150 ms, so that the way to its list may cross other entries), fingers and keys by
the entry itself; on phones the list unfolds under it. The entries kept their ids.
"Into This Project…" is "Parts of Another Project…" now (user: say what is imported).
The tour opens it (`openSub`) and stands beside it. e2e: `fileSubmenu` in
fixtures.js.

### Phones: landscape, every view its own full screen — DONE 2026-12-28

Landscape instead of portrait on phones (user). Sideways, a phone used to get
the *desktop* page at 390 px of height: no tracker, no roll. Upright is
unwieldy too: one octave of keys, no way to edit the tracker's grid.

**The user's rules (2026-12-28):**
- Every view is a full screen of its own: Piece, Section, Tracker, Pattern,
  and what is in the desktop's bottom pane.
- The Tracker and the Pattern editor each have the folding keyboard.
- The Tracker also gets a pane of handheld controls, as in an emulator, so
  that it can be played like LSDJ.
- An upright phone sees "Turn your phone" above everything else, with a way
  out ("I know, I want portrait"). So the upright layout stays.

**Phases:**
- **P1 — the landscape layout** (agreed). Icon rail on the left, menu and
  transport in one row, Piece a view of its own, two octaves of keys. Patches,
  Piece, Section, Tracker, Pattern, Mixer. What is a phone is decided in one
  place, by touch and the short side, so that turning it mixes no layouts;
  tablets and desktops stay as they are. **Done 2026-12-28**;
  e2e `phone-landscape`, unit `phone`.
  - `components/phone.js` has the three media queries (PHONE, UPRIGHT,
    SIDEWAYS) and `onTurn`; style.css repeats them word for word and
    `test/phone.test.js` holds the two together. No other width queries.
  - The dock is built once, for a phone or not; which way it is held is CSS,
    except the keys (one or two octaves) and the Mixer's meters: `onTurn`.
  - The Section editor takes `pieceApart` and hands out `pieceElement`; the
    Section's toolbar then has the list of sections, as nothing else says which
    one is on screen. Upright phones have the Piece view as well.
  - Upright, the octave buttons 6 and 7 went: there are no keys above C6.
- **Tracker controls** (agreed 2026-12-28). LSDJ's habits: A the last note, A +
  D-pad its value, B + D-pad bars and tracks, B + A delete, Select, Start. Never
  three at once: anything rarer has a button of its own (user). They take turns
  with the keyboard (user). **Done 2026-12-28**; unit and e2e
  `tracker-pad`.
  - `tracker-pad.js` is buttons and fingers; what they do is `tracker.pad` in
    tracker.js, through the same functions as the keys. The cursor stays after an
    entry (Step is for typing); on a kit the D-pad goes from drum to drum.
  - Sideways the two halves stand at the grid's sides (17 rows instead of 10),
    upright they are a pane under it.
  - [Pad | Keys] on the tools line, a tap on the lit one folds it
    (`openpatches_tracker_pane`). The Pattern editor's keyboard folds separately.
  - A CDP touch sequence cannot lift one finger of several: e2e lifts all.
- **Turn your phone** (agreed), and the browser's bars, which left a sideways
  phone hardly any height (user). **Done 2026-12-28**; e2e
  `phone-screen`, unit `manifest`; full screen tried by the user on their phone.
  - `phone-screen.js`: the overlay; its button goes full screen and locks
    landscape. "I know, I want portrait" is remembered
    (`openpatches_portrait_ok`), Help › Ask Me to Turn the Phone takes it back.
  - Turning the phone asks for full screen by itself (Chrome allows it inside
    `screen.orientation`'s change event only), until it was left once; ⛶ in the
    top line while the bars are there, Help › (Leave) Full Screen.
  - `html/manifest.json` and icons: from the home screen it opens without bars,
    sideways. iPhones have no full screen or lock, as far as known: the overlay
    speaks of the rotation lock and the home screen.
  - With the bars on some 230 px are left: the pad shrinks to fit (`dvh`).
  - e2e: the fixture sets "portrait is fine"; `portraitOk: false` for a new visitor. Rotating the page by CSS was rejected: 11 files read pointer
  positions, and the phone's own keyboard would still come up sideways.
- **The rest** (agreed): Shared, Edit, Scope, Device, Log, dialogs, typing with
  the phone's keyboard open, the tutorial; the phone tests move to landscape.
  **Done 2026-12-28**, played on a real phone by the user.
  - Edit is two halves, each scrolling by itself: what is edited, and its
    parameters. Scope, Device and Log fill their view. Shared was right already.
  - Dialogs take nearly the whole low height. `modal.js` `keepAboveKeyboard`
    (phones only) holds an open dialog to `visualViewport` while the phone's
    keyboard covers part of the page. e2e uses a stand-in: no browser here has
    such a keyboard. Outside dialogs the browser itself is left to show the field.
  - The tour: a step's `phone` text where a phone does it differently; the
    step's tab (or ☰, ⋯) stays lit; without the placeholder picture sideways.
  - `mobile.spec.js` runs sideways, with an `upright` block at the end for what
    only exists there; note-timing, groove and shared run sideways as well.

### Ratchet, triplets, groove, syncopation — phases DONE 2026-12-27

A row is six ticks, as in the classic trackers (user), so an eighth triplet is
8 ticks and a sixteenth triplet 4. No quintuplets: too rare to be worth it (user).

- **P1 — between the rows.** A note may carry `tick` (1–5: how far into its
  first row it starts; its end stays on the grid) and `hits` (2–8: struck that
  often, evenly from there to its end). Both absent at their defaults, so old
  projects are stored as before; format version 4, which older pages refuse.
  - `velEnd` (user's idea): the velocity on a ratchet's note-off, which its last
    hit has; those between go there evenly, down or up. Tracker: the velocity
    cell beside the OFF. Both editors: [End vel] next to [Hits], also for notes
    without an OFF of their own. Humanize moves the whole ratchet by the same.
    It is not sent as a MIDI release velocity.
  - `note-timing.js`: where hits fall, nudging, the [Hits] [◂ 0 ▸] controls.
    Pattern editor: the selected notes (a click or tap now selects a note),
    Alt+Left/Right nudge, Alt+Up/Down hits; a nudge goes on into the next row.
    Tracker: selection or cursor cell, Alt+Up/Down and Alt+Left/Right; stays
    within the row, since lanes and note identity are by row. `↓3×4` = 3 ticks
    late, 4 hits.
  - Fixed in passing: in the Tracker a mouse move that Chrome makes up for a
    resting pointer pulled a carried block back from where the arrows had it.
    The Tracker's toolbar wraps on narrow screens.
  - The browser test "a clipped row clears by tapping its meter" fails about one
    time in five when run alone, with and without P1 (compared on HEAD).
  - `player.js`: everything has its time in ticks of the clock; what is due
    later than the row being armed waits in `queue`. The same pitch again on a
    slot drops what the older note still had to do.
  - **The time of a note off the tick is kept by the engine**, not by a page
    timer: `at` goes along through note-output → playNote → audio-manager, and
    the worklet renders up to it (engine protocol 4). Humanize uses it too. For
    MIDI out the message is stamped, but held back until 30 ms before: what is
    at the port cannot be recalled by Stop.
  - Same in the WAV export, the MIDI export (20 file ticks each), auditions,
    live sessions, undo, sync and sharing. The live session's note atom gained
    the two fields; both sides need the new page to hear them.
  - Unit: `note-timing`, `processor-queue`, `player`, `transport`,
    `midi-output-routing`. e2e: `note-timing`.
- **P2 — triplets.** Per beat 4, 3 or 6 steps; both editors draw such a beat with
  its own cells beside normal ones.
  - Dividing a beat moves its notes onto the new steps (`setBeats`). First they
    kept their time, as agreed; but notes on rows 1, 3 and 4 then filled the three
    cells and played as note, rest, note, note (user's report). Up to as many
    notes as steps get one each; with more, two share a step, and a second one
    of the same pitch stays off it with its mark. Nudges stay if they fit.
    Dividing again goes from where a note was at first (`before`, in memory
    only), so 4 → 3 → 6 → 4 gives the same beat back. A beat divided before this
    change: choose 4, then 3.
  - `pattern.beats = {beatNo: 3|6}`, absent = 4. A note may carry `cut` (1–5: the
    ticks it ends before the end of its last row), so it can end between rows.
    Format version 5, live-session protocol 5: both sides need the new page. The
    player never looks at `beats`; it is only the grid to edit on.
  - `beat-grid.js`, pure: a *cell* is a row, or a step of a triplet beat, named by
    where it begins, in rows (so with a fraction there). Always go through
    `place`/`onTick`: positions are then whole ticks and compare with `===`.
  - A note's identity is now `start[.tick]:midi` (several of one pitch in a row).
  - Pattern editor: a click or tap on the strip above the grid divides that beat,
    4 → 3 → 6 → 4; [Beat] does it for the beats of the selected notes. Tracker:
    [Beat], for the beats under the cursor or the selection. The Tracker's ruler
    and effects column keep to the rows.
  - Step record goes by those steps; a live take goes to the nearest one.
  - Fixed in passing: a pattern placed in no Section played without its
    velocities, hits and nudges (golden `pattern-lone` changed for that). The
    Tracker's message no longer makes its toolbar taller, which moved the grid
    under the pointer while carrying a copy.
  - Unit: `beat-grid`, `note-timing`, `player`, `toolbar-step-record`,
    `midi-builder`. e2e: `note-timing`.
- **P3 — groove.** One per project (user), tracks can opt out.
  Not now: a groove that differs by section, as some salsa has.
  - `project.groove = {feel, amount, accent}`, `track.straight`; both absent at
    their defaults. Format version 6, live-session protocol 6.
  - `groove.js`, pure: a curve of shifts over the bar, straight lines between the
    rows. Swing 8ths and 16ths (100% = triplet; beats of triplets left alone),
    laid back and pushed (beats 2, 4 and the offbeats, two ticks at most).
    Accents: up to ±20 velocity, the beat up, the rest down.
  - The Player applies it when a note is played, on the Section's clock, so slow
    and short tracks lean along; stored notes never change. Same in the WAV
    export and auditions; the MIDI export stays as written. A live take is
    written back onto the grid (`unshift`).
  - [Groove ▾] beside the tempo: feel, amount, accents, tracks.
  - Fixed in passing: an edit while playing could strike a note twice that had
    already gone out early (humanize had this too).
  - Unit: `groove`, `toolbar-step-record`. e2e: `groove`.
- **P4 — syncopation: dropped** (user). Moving and nudging notes already does it.

### Cut one sound out of a longer .wav before the upload — DONE 2026-12-28

One sound per import; several at once may come later. What to keep in mind:

- `wav-slicer.js` is pure: `findSounds`, split at silences and at attacks that
  rise 6 dB above the last 60 ms; `cutWav` → 16-bit mono. *No fades, on
  purpose:* the matcher scores the first 100 ms in detail and treats a hard end
  as a cut. Not found: soft or legato changes, sounds playing at once; those are
  marked by hand.
- `wav-cutter.js`, `openWavCutter(…)` → `{bytes, name}` or null; one sound up to
  4 s (the server's limit) skips it. Green = the 2 s the matcher compares. Play
  sounds the very bytes Import sends. Its keys (Space, arrows, Escape) are
  captured, or Space would start the song.
- app.js `pickSound()` is the one way in; a file the page cannot decode goes to
  the server as it is, for its error message. e2e: `wav-cutter`.

### Transpose the project, and its key — DONE 2026-12-28

A setting of the project, −24…+24 semitones (user), in the Piece panel's first
line; on a phone in the Piece view. First built as File-menu commands that
rewrote the notes by an octave (4538887); replaced.
- `project.transpose`, absent at 0. Heard, not written: `soundedMidi(project,
  track, midi)` in project-model.js gives the pitch. The sequencer uses it, so
  playing, MIDI out, the WAV export and project previews have it.
- Notes played by hand (keys, MIDI input, Tracker entry, a note clicked in the
  Pattern editor) sound transposed too, and are written as the key pressed, so a
  take plays back as it was heard. Sounding patches in Patches/Edit is not
  transposed.
- Drums stay. Past 0–127 a note comes back by octaves.
- The MIDI export is of one pattern and writes it as written, as with the groove.
- Format version 7, live-session protocol 7: both sides need the new page.
- **Key** (user): root and scale, C major by default; `project.key = {root,
  scale}`, absent for C major, `components/key.js`. It moves no notes. The
  Transpose list names the key heard, "+2 · D maj": always the key's own scale.
- The Piece panel folded hides them; the section's name and tempo and the block
  playing stay (user).
- Unit `transpose`, e2e `transpose`.

### Tracker: the clip under the cursor is the active one — DONE 2026-12-28

First an edit made a pattern the one Play Pattern plays; then placing the cursor
was enough (user), and the active one is drawn in more of its colour (user).
- `activate` in tracker.js → `onActivateClip` in toolbar.js: opens the clip in the
  Pattern editor, whose edit target is the one source of what is active
  (`getActiveClipId`), and parks the section position on it.
- Off any clip the last one stays. Not during a take. A pattern loop already
  running moves along.
- On its fill OFF and default velocities are near black (user): grey drowned.
- Lit is the one clip, not every place of its pattern. The roll's
  `onTargetChange` redraws the Tracker when it is chosen elsewhere.
- e2e `tracker`.

### The ♫ picker floats over the page — DONE 2026-12-28

It hung inside the patch's row, where a container's scrolling list cut it off.
Now it is on the body, placed by `placeMenu` (patch-menu.js): under the button,
or over it where there is no room. A press or the wheel elsewhere closes it, not
the scroll event: a list coming to rest sends one after the tap that opened it.
e2e `voicebank`, `phone-landscape`.
- Seen once, not again in 24 rounds with and without this: e2e `fx` › "Escape
  and a click elsewhere close it".

### The server's codebook in the Shared tab — DONE 2026-12-28

As in trkr: whoever the server lets in (the account named by its
`-codebook-for`, Kompadre) can search its 2,000 voices, hear and add them.
- "Codebook" in the tab's list of kinds, only once `GET /api/codebook` has said
  yes: asked once per login and account name, never for an account without one.
  The page itself knows no name.
- Only results are shown (user): with an empty search nothing is fetched.
  The server matches words in names and tags, so a tag there is a word more.
- `codebookPatch` in share-model.js lets a voice in like any shared patch.
- **[Download]** on any single patch, shared or from the codebook, puts it into
  one container, DOWNLOADED (user; as in trkr), made on first use and found by
  its name. A shared container still arrives as one of its own ([Add]).
- **Rows instead of cards** in the whole tab (user): ▶, name, a grey summary
  and the main button on one line; the name unfolds the rest (tags, tracks,
  Import parts…, Remove, Report…). The codebook comes 60 at a time.
- e2e `codebook`; tried once against the real server and codebook. Online it
  needs the server from fmguessr 71cb72e on, started with `-db`.

### Shared projects and patches, and a login — phases agreed 2026-12-26, DONE 2026-12-27

Find, play and import what others have published; log in on another browser
and go on where one left off. Scope (user): search by name and tag, preview
before opening or importing parts, SQLite on the server, no personal
information. Publishing needs a login, browsing does not. Uploaded recordings
stay private: only patches and notes are shared.

- **P1 — server, DONE.** `pkg/share` in fmguessr, on with
  `-db`; endpoints and limits in API.md. The login is a code of six random
  words; the server keeps a hash of it, so a lost code cannot be recovered.
  Volume `shared` in docker-compose.yml. `server.py` passes on PUT, DELETE and
  the login header.
- **P2 — the "Shared" tab, DONE.** `shared-tab.js`: search, tags,
  cards; play, open a copy, import parts, add a patch, remove one's own.
  `share-dialog.js` (File › Share…, and the tab): project or patch, name, tags.
  - **No moderation** (user): what causes problems is deleted by hand. Instead
    the user declares, with the first thing they share, to be responsible for
    it. The server refuses to publish without and keeps the date.
  - **Playing** renders the whole piece with the WAV export's worker
    (`synth/shared-preview.js`, at most 5 min), not the shelf's audition: that
    is one dry section at the open project's tempo.
  - **`share-model.js` is the filter, both ways.** Nothing a stranger wrote is
    taken over as it is; jobs never leave, and a container still named after
    its recording is renamed "Import n".
  - Sharing a project again replaces its earlier version unless unticked
    (`openpatches_account` in localStorage: token, and what was shared as what).
  - The first share needed an account, so making one and logging in with a code
    are already in the share dialog; P3 is the rest.
  - e2e `shared` runs against a stand-in; `SHARE_SERVER=1 FMGUESSR=host:port`
    runs it against a real server started with `-db`.
- **P3 — login, private saves, containers, size limits — DONE.**
  The last three are the user's (2026-12-26).
  - In the Profile since P4: log in, log out,
    delete the account with everything in it. Delete All Data logs out too and
    says that what is online stays.
  - **Saved for oneself**: "Who can see it: Only me" in the share dialog. The
    same items with `private`; for anyone else they don't exist. A new version
    never changes who sees an item, so the private and the public version of a
    project are two items (`saved` and `shared` in `openpatches_account`).
    Opening one's own item links the copy to it: sharing or saving again
    replaces it.
  - **Containers** are a third kind: heard patch by patch or in turn, added as
    a container. One still named after its recording is proposed as "Import".
  - **Limits**: patch 4 kB, container 64 kB / 128 patches, project 512 kB,
    20 MB per account (typical project 40 kB, very large 350 kB).
  - Database version 2 (`steps` in fmguessr's store.go).
  - Privacy: legal/PRIVACY.md §4, the same in short in index.html, the footer's
    note. Caddy's access log (IP addresses) stays, against abuse, capped at
    3 × 10 MB in docker-compose.yml.
  - Known: saved from two browsers, the later one wins. Sync (P4) is for that.
- **P4 — Profile and sync, agreed 2026-12-26, DONE 2026-12-27.** File › Profile…
  replaces Collaborate…: who you are, the account, sync, live sessions.
  - **Sync is a switch per project** (user). "Only me" items are not synced:
    they are saved when they are saved. Synced projects never show in the
    Shared tab; the Profile lists them, to open or remove.
  - After a save, on opening, on coming back to the window or leaving it, on
    opening the Profile. Changed only here:
    uploaded; only online: loaded; **both: the user decides, with the dates of
    both** (this one, the online one, both; closing decides nothing and pauses).
    The server refuses an upload based on an old version (409).
  - Recordings and their names stay on their device, and are kept there when
    the online version is loaded. Turning sync off or deleting the project here
    leaves the online copy.
  - Nothing is replaced while playing, recording or in a live session.
  - `sync.js` (what, when, never overwriting unseen: read its header),
    `profile-panel.js` (account and sync in the dialog, the question, the chip
    in the menu bar when sync is not working), `share-model.js` `fingerprint` /
    `mergeSynced`; fmguessr `pkg/share/sync.go`, database version 3.
  - **From trying it out (user, 2026-12-27):** the name and colour go with the
    account (`account-name.js`, database version 4; the account's wins at a
    login). **Keep both** opens the copy: what is on screen goes on as
    “… (other version)”, the old project becomes the online one, so in no
    window do the notes change. Windows side by side are never hidden, hence
    focus and blur.
  - Only the open project is synced, and the one just closed.
  - e2e `sync`; `share-server.js` is the stand-in for `shared` and `sync`.

### Undo and redo — asked for 2026-12-26, DONE

`html/components/undo.js` watches the session like a collab session does: it
keeps the project's atoms (`collab-ops.js`) as of the last announced change,
and what differs after the next one is a step. Undo applies it backwards,
announced with source `undo`, so no editor knows about it. Ctrl/Cmd+Z,
Shift+Z or Y, and History › Undo / Redo with what they would act on.

- **Steps:** patterns, tracks and effects, sections, the piece, tempo, name.
  Not the bench (patches, containers, jobs) nor mute, solo, loop, folding.
  Everything one action announces in a tick is one step; the same atoms from
  the same source within 1 s too (sliders); a take is one step.
- **Packets** (user): similar steps in a row are undone one by one while they
  are the latest; a step of another sort packs them into one. The Tracker
  announces after a typing pause, so it marks each keystroke
  (`session.markEdit`) and undo cuts the change there.
- **An editor holding unannounced changes** must be able to announce them at
  once: `tracker.commit()`, called through `settle`.
- **Shared projects:** own edits only. A group whose atoms someone changed
  since is left alone, and nothing is undone that would break an invariant.
- In memory, 200 steps, dropped when another project opens.
- `scopePrefix` moved from collab.js to collab-ops.js. Tests: `undo` (unit,
  e2e), `collab` › "undo takes back…".

### The page talks to its own address only — asked for 2026-12-25, DONE

On any address containing "localhost" the page asked `localhost:8080`, which
the Caddy site's `connect-src 'self'` forbids: matching never worked in a
browser at `localhost:8000`. `baseUrl` is now always the page's origin, and
`server.py` passes `/api/` (except the room relay) and `/exports/` on to
fmguessr at `localhost:8080`, or `FMGUESSR=host:port`. A plain static server no
longer reaches the match server. Unit: `dev-server`.

### MIDI import/export — phases agreed 2026-11-23, re-ordered 2026-12-25; all three phases DONE 2026-12-29

Whole-piece export is in TODO.md, and so is transcription, parked for a session
of its own (user, 2026-12-29). The step from notes to patterns is its own module
that knows nothing of MIDI files, because transcription feeds it too.

Moved from TODO.md › Ideas. The scope decisions are the user's (2026-11-23):

1. **Export = the whole piece**, as a multi-track SMF (type 1).
2. **Import = multi-track**: patterns + a new section with clips placed.
   *User idea, now P3:* detect patterns that repeat identically in the
   file and reuse them as one OpenPatches pattern instead of one per span.
3. **Import asks about channels**: a checkbox "honour channel mapping"
   (the MIDI settings' slot→channel map), yes/no.
4. **Velocity** round-trips (`vel?`, default 100 when absent).

**Phases (agreed):**

- **P1 — SMF writer + single-pattern export (type 0), menu wired. DONE
  2026-11-23.** New `html/components/midi-builder.js`: `encodeVLQ`
  (big-endian 7-bit groups), `patternToMidi(pattern, {bpm, channel, name})`
  → MThd/format 0/1 track/480 TPQN (120 ticks per column = exact 16ths),
  tempo meta from the caller's bpm (nonsense falls back to 120), track-name
  meta, off-before-on at equal ticks, end-of-track at the pattern's end.
  File → **Export MIDI…** (between Export/Import Project) writes the pattern
  `pianorollRef.getPattern()` returns, bpm from `projectSession.getBpm()`,
  `downloadBytes(name + '.mid')`, log says bars/notes/BPM; no pattern →
  `showError`. *Gate passed: `midi-builder` unit 16/16 (exact bytes), full
  suite 1642/1642, new e2e `midi-file` (2: the download's MThd magic + both
  notes + tempo + name; refusal with nothing open), `boot`/`project`/`layout`
  (30) green.* Committed 2026-12-25.
- **P2 — SMF reader + single-pattern import. DONE 2026-12-29.**
  File → **Import MIDI…** makes one new, unplaced pattern, as Import into This
  Project does. Unit `midi-parser` (round trip with P1, and 300 random patterns
  compared by what is heard), e2e `midi-file`.
  - `midi-parser.js`: `parseMidiFile(buffer)` → tempo, metre and one *part* per
    track and channel that plays, places in rows. No sustain pedal, only the
    first tempo. Refuses SMPTE time.
  - `notes-to-pattern.js` is the shared step: `notesToPattern(notes, {drums,
    step, end})`, notes as `{midi, vel, from, to}` in rows, not rounded. It is
    decided once per part: *written* (four in five begin on a tick) keeps
    triplets and nudges; *played* snaps to 16ths, or to a triplet when both its
    inner steps are there. `step` 0 = measured, as transcription will be.
  - Same-key runs of a length no cell holds become `hits` again. Hits as long as
    a cell come back as notes of their own: they sound the same.
  - General MIDI drums only on channel 10. Our own export of a kit is on channel
    1 with our keys and must stay untranslated.
  - It offers the file's tempo, never by itself.
- **P3 — whole-file import. DONE 2026-12-29.** The same menu item:
  a new section with a track per instrument (the default for several), or one
  instrument as a pattern, as in P2. *Gate passed:* what the Player plays is the
  notes that came in, for 60 random songs and every .mid on this machine.
  - `midi-import.js` is the dialog. Each instrument has a track to go to: none
    leaves it out, the same for two merges them (user's drop, merge, rename).
    Drums only go on a kit, others only on a patch, neither on a track with a
    speed of its own (`takes`). All drums share a track, and keep one when it
    gets tight (`assignSlots`). "Tracks by the channels in the MIDI settings" is
    the user's "honour channel mapping", off by default.
  - `song-plan.js` is pure and, like `notes-to-pattern.js`, knows no MIDI:
    `toClips` cuts only at bar lines no note rings across, equal bars are one
    pattern, and bars that always follow one another a phrase of up to four.
    `addSong` puts it into the project. New tracks: INIT VOICE or the default kit.
  - **A track that ends before the others begins again**, so each gets a rest up
    to the end of the song.
  - The file's tempo becomes the section's own, if it differs (can be unticked).
  - Fixed on the way: `pieceNotes` sorted by unrounded ms, and a key struck again
    between the rows could be silenced by its own earlier note, in .WAV exports.

### Rack-level delay + live bit crusher — DONE 2026-11-22 (committed f3c54c9)

The FX panel has to catch up with the engine, which moved under it. Two
product decisions are already made (user, 2026-11-22):

1. **Delay is one bus, stored in `project.fx`.** Rack Time/Feedback join the
   shared reverb and ducker as `FX_G_DELAY_TIME` / `FX_G_DELAY_FEEDBACK`,
   appended to the global enum (append-only: saved projects store these IDs by
   position). The per-channel `FX_DELAY_TIME`/`FEEDBACK` IDs keep routing to
   the same bus, so nothing saved breaks. On load, if `project.fx` has no rack
   delay, the **lowest-numbered track's** stored `delayTime`/`delayFeedback`
   seeds it.
2. **The placeholder slot passes on.** Bit crusher goes live with Bits/Rate
   rows, and the panel's reserved "Soon" section goes to the next effect
   (Chorus).

**Phases (agreed; P1 DONE 2026-11-22):**

- **P1 — engine + contract tables (audio-neutral). DONE 2026-11-22.** In
  `/home/alex/Projects/msfa-engine`: appended `FX_G_DELAY_TIME`/`FX_G_DELAY_FEEDBACK`
  to `FxGlobalParam` in `src/fx_params.h` and routed them in `SetGlobalParam()`
  to the same bus fields (`delay_samples_target_`, `delay_feedback_`) the
  per-channel IDs write. Footprint golden updated (+304 B, intentional). In
  `html/synth/fx-params.js`: mirrored `FxGlobalParam`, `FX_GLOBAL_RANGES`,
  `FX_GLOBAL_FIELDS`; moved `delayTime`/`delayFeedback` out of `FX_FIELDS`
  into `FX_GLOBAL_FIELDS`; `crushBits`/`crushRate` already in `FX_FIELDS`.
  *Gate passed: engine goldens CRC `2447db6f` unchanged; `fx-params-sync` 13/13.*
  WASM rebuilt from the engine repo.

- **P2 — model + migration. DONE 2026-11-22.** Rack-delay rescue in
  `normalizeProject()` runs **before** `createProjectFx`/`createTrackFx`: if
  `project.fx.delayTime` is absent, the lowest-numbered track's stored
  `delayTime`/`delayFeedback` seed the rack bus. `createTrackFx` no longer
  creates those fields (they left `FX_FIELDS`). Tests updated to the new
  truth: delay lives on `project.fx`, not `track.fx`. `sendFxSnapshot` pushes
  them as global params. No `exportProject` change needed (`fx: body.fx`
  travels wholesale). *Gate passed: `project-model`, `project-io`,
  `track-fx-model`, `storage-and-merge`, `fx-params-sync`, `fx-snapshot` —
  all green.*

- **P3 — panel. DONE 2026-11-22.** `GLOBAL_SECTIONS` gained a Delay section
  (Time/Feedback → `project.fx`); the track's Delay section keeps only **Mix**;
  Bit crusher went live (`[['crushBits','Bits'], ['crushRate','Rate']]`,
  `disabled` off); the placeholder slot is now Chorus with
  `note: 'Not in the engine yet'`. The failing tests were rewritten into their
  new truth. *Gate passed: `fx-panel` 31/31 green.*

- **P4 — verification. DONE 2026-11-22.** `node --check` on every touched
  file (fx-params.js, project-model.js, fx-panel.js, all test files). Full
  `node --test test/` — **1626/1626 green** (baseline was 1624/1626). Playwright
  `e2e/fx.spec.js` — **17/17 green**. Engine `make check` — **4/4 green**,
  goldens at `2447db6f`.

**Where the tree stands (2026-11-23):** P1–P4 committed as `f3c54c9`.
Tracker cap handles committed as `d374111`. Full unit **1626/1626**; full
Playwright **184/185** (1 known flaky: mobile metering, documented below);
engine **4/4** with goldens at `2447db6f`.

### Projects on the Patches tab, auditioned as modules — phases agreed 2026-11-20; P0, P1, P2 DONE

New task (not from TODO.md). See the other projects from the Patches tab,
play one **together with the open project** without opening it, re-voice it,
and bring it in — a melody or a drum beat used as a **module**.

**The user's direction (2026-11-20):**

1. A project on the canvas is a **module to be imported into the open
   project**, e.g. a melody or a drum beat.
2. It must be possible to **audition it together with the open project**.
3. Open it from there (the ordinary project switch).
4. Relations between projects: the patches they have in common.
5. **All online features are parked** (public projects, related projects
   from the internet) — see TODO.md.
6. The **project-saving bug** belongs in this plan as P0 (user: "when a
   project was saved or exported, some effects' parameters (ducking?) were
   lost"). Not in any log; found by a round trip — see P0 below.

**Course correction on "a second SynthInstance mixed into the bridge":** not
needed. One `SynthUnit` already has 16 channels, 16 voice slots and a shared
32-note polyphony; the open project uses 0–7, the preview 15, and **8–14 are
free**. A module plays on 8–14 in the same engine: one mix, one master meter,
nothing to sum, nothing to build twice. The costs, to decide on rather than
discover:
- **Seven channels**, so a module of up to 7 tracks (a project may have 8).
- **No effects on 8–14** today (`FX_CHANNELS` = 8). Widening the rack to 16
  is a C++ change + rebuild with its own CPU cost; until then a module is
  heard dry.
- **Polyphony is shared** — a dense module steals voices from the project.

**The user's answers (2026-11-20):**

- **Re-voicing a closed project is not destructive** — it changes the
  audition copy only; the stored project is never written from a card.
- **A closed project starts playing at its first section.**
- **Importing is the existing import of parts** (File › Import › Parts of Another Project…: pick patches and
  patterns) — "if it imported all it would be *open another project*". P4
  is that dialog fed from a card instead of a file.

**The phases** (agreed 2026-11-20):

- **P0 — the project-saving bug. DONE 2026-11-20.** `exportProject()`
  (project-io.js) lists the body's fields one by one and **`fx` was not
  among them**: an exported file carried no project effects, so importing it
  gave the shared reverb and the whole ducker (source, amount, threshold,
  attack, release) their defaults. Track effects travel inside `tracks` and
  were never affected. IndexedDB saves, the crash journal, collab and
  duplicate all copy the whole body and were checked by the same round trip:
  unaffected. Fix: `fx: body.fx` in the export. **Any new project-level
  field must be added to that list too** — it is the one place that names
  fields instead of copying the body. Tests: `project-io` +2 (the project
  effects round-trip — fails against the old export — and the track
  effects); e2e `project` / `storage-import` / `fx` (34) green.
- **P1 — project cards on the Patches tab. DONE 2026-11-20.** As built:
  - **`components/project-shelf.js`**: `createProjectShelf({session,
    onOpened, appendLog})` → a `.project-shelf` strip, **above** the canvas
    in the Patches panel (app.js mounts it beside `#night-sky`; the panel
    gets `has-shelf`, which makes the sky a `flex: 1` item — on a phone too,
    where it was `position: absolute` filling the panel). Placement was the
    agent's call (the user did not pick one): cards on the canvas itself
    would have to store their positions in the *open* project.
  - One `.project-card[data-project-id]` per **other** project (the open one
    is the canvas): name, `n sections · BPM`, the **voiced** tracks in slot
    order with the Mixer's slot colour and the patch's display name
    (`patchNames` › patch record › track name), muted ones dimmed, and
    **Open** (= `session.open`, then app.js's `afterProjectChange`). A body
    that cannot be read marks the card `missing` and disables Open.
  - **Read-only by construction:** bodies come from the new
    **`session.read(id)`** (a copy from `store.read`, null on a throw), never
    `open`. Cached by id + the index's `modified`, so an unchanged project is
    not read twice; nothing is read while the shelf is **folded** (the fold
    persists in `openpatches_project_shelf_folded`; the count still shows).
  - Redraws on session `project` events and from `afterProjectChange` (the
    Projects dialog's Delete/Duplicate). With no other project it is one
    line: "No other projects…".
  - `projectSummary(body)` is the pure part, and what P2–P5 should read.
  - Tests: `project-shelf` (9); e2e `project-shelf` (3: a card read from
    IndexedDB without opening, the canvas below the shelf, Open turns the
    shelf round, the fold survives a reload). 1605 unit; e2e layout / mobile /
    visual / project / persistence / boot / collab / slot-drop / syx /
    storage-import / wav-reupload + the new spec (72) green.
- **P2 — audition. DONE 2026-11-20.** As built:
  - **`synth/audition.js`** `createAudition({transport, engine, log})`,
    pure of DOM/audio (engine and transport injected). `start(body)` plays
    **`firstSection(body)`** — the piece's first part *with clips*, else the
    first section with clips, else the first section (an empty first part
    would make Play mean refuse) — through its own Player over
    `createSectionSequence(body, section)`. **`assignChannels`**: voiced
    tracks in slot order → channels **8..14**, at most seven; the rest are
    `dropped` and the card says "7 of 8 voices heard". Voices via
    `loadGuestSound`, levels via `setGuestVolume` (new in audio-manager,
    guarded to 8..14, uncached); a muted/unsoloed track gets its voice at
    volume 0. Heard **dry** and **at the open project's tempo**.
  - **The transport's guest** (`setGuest(g)` / `clearGuest(g)` /
    `getGuest()`): `g.tick({rawCol, stale, at, hostCol, msPerCol})` after the
    host's own `fire`, every tick; `g.stopped()` from `stop()` and when
    replaced. **`play()` lets a guest run the clock alone** when the host has
    nothing to play (host playhead stays -1, ticks reach only the guest; not
    when slaved to an external clock). **`setHostMuted(on)`** drops the
    host's note-ons in `fire` (offs pass; muting cuts what rings) — the
    card's **Alone**, deliberately not a Mixer mute (project data);
    `clearGuest` resets it.
  - The guest comes in on the host's next **bar line** (`hostCol % 16`), at
    once when the host has no playhead; stale ticks pass offs only;
    humanize offsets are not scheduled (early notes sound on the tick).
  - **Who stops what:** the transport stopping (Stop, emergency stop, mode
    switch) ends the audition; stopping the audition stops the clock **only
    if the audition started it**. A project switch ends it (the shelf
    watches the open id; a rename does not). One audition at a time — a
    second card replaces the first.
  - **Shelf:** `▶ Play` / `■ Stop` per card, `Alone` on the playing card,
    `.auditioning` outline. Play awaits `acquire()` and **re-reads** the body
    (`session.read`) at the press. `window.__opAudition` for e2e.
  - Tests: `audition` (12), `transport` +5 (the guest hook),
    `project-shelf` +4; e2e `audition` (3, real audio, measured on the
    engine's per-channel meters: the card sounds on channel 8 and not 0;
    Alone silences 0 while 8 plays; stopping leaves the user's playback
    running; the transport's Stop ends it). 1626 unit; e2e audition /
    shelf / transport / playback-stall / piece / audio / meters / scope / fx
    / layout / mobile / visual / pianoroll / tracker / project (139) green
    but for the flake below.
- **P3 — re-voice.** Drop a patch on a card's track to change what it sounds
  while auditioning. Proposed: it changes the **audition copy**, not the
  stored project — what is imported carries it.
- **Import parts… on the cards** (user, 2026-12-28). **DONE 2026-12-29.** The
  parts dialog (app.js `chooseParts`) fed from the card, as
  the user answered above: patches and patterns, the stored body read at the
  press, never opened. The dialog lists patches by the name their user gave
  them, as the card does. Unit and e2e `project-shelf`.
- **P4 — import the module** beyond that, not agreed: its tracks into free slots
  (with their patches) and its clips placed — where, to decide.
- **P5 — relations:** shared patches between projects (`voiceKey`, the
  name-independent hash) marked on the cards and the canvas.
- **Maybe — effects for 8–14** (widen `FX_CHANNELS`), only if a dry module
  is not good enough.

### Collaborative editing — M1–M4 DONE 2026-11-12; only M3-3 (the Go relay) remains, parked

**M4-3 — soft locks and takes** (collab.js, project-session.js; tests
`collab` › "a take…", "while someone records…", "an edit under
something…"; `project-session` › "open edits"; e2e "a take…").

- **A take is one edit.** The roll's transport subscriber calls
  `session.beginEdit({ recording: true }, 'record')` when `pos.recording`
  turns on and `session.endEdit('record')` when it turns off. A
  `recording` scope is **not** closed by `changed()` (whatever source the
  recorder writes through) — only by `endEdit`, which announces `end` to
  begin-subscribers. `scopePrefix({recording})` is `''` → every atom is
  under it, so nothing travels during the take; on `end` the guest sends
  at once (`editTimer` 0) and the host `hint = all` + `flushNow`. The
  take's long `elapsed` ranks under the 2-minute cap (M2-3). `openPrefixes`
  filters `p != null`, not `Boolean` — `''` is a real prefix.
- **Advisory, repeated** (user): `nagFor(ops)` at every `sendEdit` /
  `judgeOwn` → a notice (`⚠ Bob is recording — your change may conflict
  when the take lands`; or `Bob is editing this too — one of you may lose
  it` when an op lies under another peer's open scope). Never refused;
  the referee decides when the take lands. Scope of the recording warning
  is **everything** (user: scoping it opens fractal cases).
- `status().recording` = `[{peer, alias}]` of peers whose presence scope
  has `recording`; `status().recordingHere`. Chip appends `· ● Bob
  recording`; the dialog's presence line says "Bob is recording — best
  not to edit until the take lands". Recorder's `editing` entry clears
  when its edit lands, or by the new `end {peer}` message when nothing
  came of the take (`sendEdit` with no ops and `begun`).
- `session.isRecordingEdit()`; PROTOCOL 2 messages now also `cursor`,
  `end`.



**M4-2 — remote cursors** (`cursors.js`; tests `cursors`, `collab` ›
"cursors travel…"; e2e "remote cursors…"). Rule (user): **the local view
never follows** — a remote position is drawn only when it lies inside
what is already on screen here; nothing switches tab, section or
pattern. Editors `reportCursor(editor, where)` in their draw/render
(tracker: `{sectionId, slot, lane, col}`; roll: `{patternId, notes:
[[start, midi]]}` = the selection; section: `{sectionId, clipIds}` =
picked); collab.js gathers for 100 ms and sends one `cursor` message
(room broadcast — guests hear each other directly, the host does not
relay; a joiner gets everyone's last via `sendAllCursors`). Incoming →
`setRemoteCursor(peer, alias, color, wheres)`; `dropRemoteCursor` on
leave/drop; `clearRemoteCursors` in `stopTimers`. Editors read
`cursorsIn(editor, {sectionId|patternId})` and redraw on `onCursors`.
Drawing: tracker `drawRemoteCursors` (cell outline + alias, before the
own cursor), roll `drawRemoteSelections` (note outlines + alias, after
the active notes), section `.peer-selected` class + `data-pickers`.
Registry is per module: two collabs in one Node process share it (test
through content, not identity).

**Bug fixed on the way (M2-4):** guests skipped every `section` session
event, so `addSection`/`renameSection`/`setSectionTempo`/`removeSection`
never travelled. Now only `saving` and `collab`-sourced events are
skipped; a plain section switch diffs to nothing and sends nothing.



**M4-1 — presence in the editors.** `presence.js` is a module registry
(`setPresence`, `presenceOn({patternIds, trackId, sectionId})`,
`markPresence(el, people)`, `onPresence`). collab.js writes it on every
`emit()` (role-less → empty; the host leaves out its own entries; guests
never get their own back). `begin`/`presence` messages now carry
`color` (from the profile identity). Marked: Section clips
(`renderClip`: pattern or track), Tracker heads (track, or any pattern
placed on it in the edited section), Mixer strips (`entry.id` = track).
CSS `.peer-editing` = outline in `--peer-color` + an `::after` alias tag
from `data-peers`; only `.voicebank-item` gets `position: relative`
(clips and heads are absolute already — do not add it to the base
rule). Two collabs in one Node process share the registry: test it
through `status().editing`, not `getPresence()`.



**M3-2 — links that drop** (collab.js; tests `collab` › "dropped links…",
"relay channel reconnects"; e2e "a dropped socket reconnects…"):

- `relayChannel` reconnects a socket that drops **after** opening
  (500 ms doubling to 5 s; reset on a good open), queues sends meanwhile,
  calls `onLink(kind)` (`'reconnecting'`), and on reopen delivers
  `{relay:'reconnected'}` to its own onMessage. Never-opened → fallback
  as before. It takes `setTimeout/clearTimeout` (collab passes its own).
- Heartbeats: `beat {peer}` from everyone every `beatMs` (5 s). Host: a
  guest silent > `silentMs` (20 s) or named by `{relay:'left'}` is
  `dropPeer`ed; its next beat re-adds it **with a snapshot**. Guest: the
  host named in `left`, or silent > 20 s → `hostAway` + notice, and after
  `graceMs` (15 s) `endSession('The host has gone')` (screen kept, as on
  bye). Any host message (not other guests' join/edit/begin/beat) clears
  it ("The host is back").
- Reconnected guest → `resync` (pending edits rebased by the same-project
  snapshot path); reconnected host → `flushNow` + snapshot to all.
- `status()` gained `hostAway`; `link` can be `'reconnecting'`. Chip:
  "Reconnecting…", "Waiting for the host…", host "· reconnecting…".
- Relay notices have no `p` and are handled **before** `readMessage`.
- Not covered: a host that comes back after the guest's grace ended
  (guest is `ended`; rejoin by hand), and the host's own page reload
  (a new room code — the session is not persisted).



**M3-1 — the room relay.** `server.py` is now a `ThreadingHTTPServer`
(each socket holds a thread) with a stdlib WebSocket relay at
`/api/room/<CODE>?peer=<id>` (code `[A-Z0-9]{4,12}`): forwards each text
message unchanged to the room's other connections, never echoes, answers
pings, 32 MB message cap, and on a drop sends the others
`{"relay":"left","peer":id}` (no `p`, so `readMessage` ignores it today —
M3-2 consumes it). The Go service is **not** touched (user, 2026-11-12):
in production `/api/room` is absent, so the client falls back.

- `relayChannel(room, onMessage, {peer})` is collab.js's default
  channel: queues sends until open, JSON over the socket; if the socket
  errors/closes **before** opening, it switches to `broadcastChannel`
  with the queue. `kind`: `'connecting' | 'relay' | 'local'`, shown as
  `status().link`. A drop **after** opening is not handled yet (M3-2).
- The host opens with `peer: 'host'`; guests with their peer id.
- e2e `collab` › "another machine" uses `browser.newContext()` — no
  shared storage or BroadcastChannel — so it passes only via the relay.
- The dialog's hint no longer says "other computers come next".



TODO.md › Collaborative editing has M3/M4; CHANGELOG 2026-11-12 has M2 as
built. What the next agent must not break (the standing shape):

- **Two layers travel**: host → guests **parts** (`collab-model.js`:
  `patterns/<id>`, `patches/<id>`, other top-level keys, as JSON text,
  diffed by string inequality from `source`-hinted session events,
  gathered 100 ms, numbered `v`); guest → host **edits** (`collab-ops.js`:
  atoms → grouped `{atom, before, after}` ops; `collab-referee.js` judges
  them on the host). **One version counter**: `v` = `referee.version`.
- **Atoms are JSON text with sorted keys**, absent = `null`; a note is
  `pattern/<id>/note/<start>:<midi>` → dur, no ids, lane never an atom.
  **Only committed state is atomised**: `session.beginEdit(scope, source)`
  opens a scope (`pattern/<id>/`, `track/<id>/`, `section/<id>/`) and
  nothing under it is diffed or sent until a `changed()` from that source
  closes it (tracker first keystroke → commit; roll press; section clip
  grab; mixer fader grab). `'begin'` events reach only
  `subscribe(fn, { begin: true })` subscribers — never the editors.
- **Referee**: CAS per op; mismatch is a conflict only if the atom's
  writer has `version > edit.base`; value beats deletion; then
  `effectiveStart` = max(start, end − 2 min), end, peer id. Losing one
  op loses the group. Deleted entities keep a **tomb** (the whole group)
  and are revived by a winning edit under them. Invariants
  (`checkInvariants`) run on a scratch copy; implicated groups are
  rejected with the reason.
- **No clock sync** (user, 2026-11-12): a guest sends `elapsed` (own
  monotonic clock); the host stamps `end` = arrival, `start` = arrival −
  elapsed (`stampEdit`). Play/stop/record are local; a recording is one
  big edit sent when consolidated; "Listen in" is streamed audio (TODO).
- **Guest state** (`collab.js`): `confirmed` (own deep **clone** of the
  host's body — the factories keep bench maps by reference), `pending`
  edits, `knownLive` atoms; `reconcile()` merges per atom, keeping dirty
  atoms; `base` = version at the **first touch** since the last send.
  Rejected groups snap to the host's value on the ack. Resync rebases
  pending edits. Edits carry `project`; the host drops a stale one.
- **Host's own edits** go through `judgeOwn()` on every flush (peer
  `'host'`); a losing group is put back from `shadow`.
- `status()`: `alias`, `conflicts` (rows {kind conflict|invariant|
  overridden, reason, edit, module, atoms, mine, theirs, kept, at}, cap
  200), `pending`, `editing` (presence; the host relays `presence` to
  guests). `reapply(row)` re-applies `mine` locally from source
  `'reapply'` so it travels as a fresh edit; `clearConflicts()`.
- **Identity**: `profileStore.identity()/setIdentity()`; the dialog asks
  for a name (and colour) before the first Share or Join and refuses
  without one (`showError` updates in place — a re-render would clear
  the typed code). Peer colours are stored but not yet shown (M4).
- **Ephemeral store** (`adoptEphemeral`, `isEphemeral`): never written,
  journaled or upserted into the profile. Any `open`/`adoptNow` ends it.
- Same-browser caveat: two tabs share localStorage/IndexedDB (profile,
  identity, current project). Fine for BroadcastChannel; M3's other
  machines do not have it.
- PROTOCOL = 2. Messages: join/resync/leave/snapshot/parts/bye +
  begin/edit/ack/overridden/presence (`readMessage` validates all).

### Piece: repeats per block — DONE 2026-11-16

- An entry may carry `repeats` (2..`MAX_ENTRY_REPEATS` = 64; **absent
  means once** — `createEntry` drops 1, read it through `entryRepeats()`).
  `pieceLayout` parts carry `passCols` and `repeats`; `endCol - startCol`
  is every pass. The piece sequence folds a column into one pass, so the
  section, its playhead and its tempo ramp restart each pass;
  `localize()` adds `partCol` (from the entry's start), `pass`, `repeats`.
- Anything that measures a block must use `partCol` over the part's
  length, not `col` (that is inside one pass).
- Travels inside the `arrangement` atom (whole), so collab and export
  needed nothing.

### Tracker — DONE, phase 4 (phones) 2026-12-28

The Section as rows.
What the next agent must not break:

- **Lanes are derived, then stored** (`note.lane`, omitted for 0; ≥ 4 never
  stored, re-derives identically). `deriveLanes` honours a stored lane while
  free — notes must not hop mid-edit. **No stealing anywhere**: expanded
  shows every concurrent note (the view must not lie about what plays);
  compact folds to one column with `C-5 +n` cells. `track.compact` is the
  stored per-track mode (omitted unless true).
- **Edits apply at once, commit debounced 3 s** (`dirty` map in tracker.js):
  the commit is `relane(p, {fresh:true})` (pack lanes, low-to-high) +
  `touchPattern(…, 'tracker')`. Leaving the tab / pagehide / a foreign edit
  commits immediately. Lanes may legitimately move at commit time.
- **Selection** (`sel` in tracker.js): a block of cells in one track, inside **one repeat of one clip** (`repeatAt`), re-validated on every rebuild by clip id. **Drag selects, hold moves** (`startPress`/`armHold`, `HOLD_MS` = 1 s): a press dragged off its cell straight away selects, from any cell (a note's first row too); held still a second, a press **inside the selection** arms moving the block (`moveBlock`: notes starting in it travel with their lengths, the destination is overwritten, rows clamped to the repeat and lanes to the track, the selection follows), one **on a note's first row** moves the note; held elsewhere arms nothing. A release before any of that is a click (inside the selection: drops it). Shift-click / Shift-arrows extend from the cursor, Escape / plain click / plain cursor moves drop it. A note fills **only the block's first lane** via `fillRange` (empty that lane's rows, then the note every `step` rows, Step 0 = every row) — other lanes are left alone, a second copy would be redundant (user, 2026-11-09); OFF fills every lane with OFFs, Delete `clearRange`s every lane (what sounded in sustains to the next event after). Entries keep the selection and don't move the cursor.
- **Copy → stamp** (as in the roll and Section, and fully keyboard-driven): `⎘ Copy` / Ctrl+C snapshots the selected block (`copyBlock`) into `stamp`; the shadow **starts over the selection** and moves with the arrows (`nudgeStamp`: Page = a bar, pinned at a repeat's edge it hops to the next, at the track's lanes it crosses tracks; `revealStamp` scrolls it into view) or the pointer (`stampTarget`, null off any clip). **Enter / Ctrl+V / a click** `pasteBlock` it (overwrites like `moveBlock` lands) and the copy becomes the selection; the shadow goes but the block stays in `clip` (the clipboard): **Ctrl+V with no stamp armed pastes it at the cursor** (`pasteAtCursor`: top-left exactly at the cursor, rows past the repeat dropped, nothing without a pattern under the cursor; the paste becomes the selection). **Escape** (`forgetClipboard`) empties the clipboard, cancels a stamp in flight and drops the selection — Ctrl+V after it does nothing and isn't claimed. Copy again cancels just the stamp; hiding the tab cancels the stamp but keeps the clipboard. While armed the stamp owns Arrow/Page/Enter — the cursor does not move. No Paste button. **Ctrl+X = cut**: the same stamp with `cut: true` and `source` (the pattern + its note objects via `blockNotes`); the first placement `removeNotes` them first, then pastes (later Ctrl+V pastes are copies) — so a block moves across tracks/patterns. Nothing is removed until placed (Escape leaves all as it was); the source is dimmed + red-outlined meanwhile. Ctrl+C/X on an armed stamp switch copy ↔ cut. No Cut button (keyboard only, by request). Ctrl+C is stopped at the canvas so Section and the roll don't copy too.
- **On-screen keyboard → Tracker**: toolbar's key `handleStart` calls `trackerRef.enterKey(midi)` while the Tracker tab is active and neither a take nor a step record runs; it fills the selection or writes at the cursor (then steps), without a second audition, and declines quietly outside a pattern. MIDI input does not enter (it goes through `noteOn` only).
- **Mobile: the keyboard follows the tab** (2026-11-19, CHANGELOG). Desktop has its own `dock-keyboard` strip under every main panel; mobile had the toggle + keys inside the Pattern panel only, so the Tracker had no way to enter a note on a phone. Now `placeKeyboard(panel)` (toolbar.js, set only in the mobile layout) is called from `activateTab` and **moves** `kbToggle` + `kbWrapper` into the Pattern or Tracker panel as it shows (one set of key elements — not a copy; other tabs leave it where it is, hidden with its panel), then re-measures the black keys. CSS: the `.dock-panel-pianoroll .kb-toggle / .keyboard-wrapper / .keyboard` mobile rules also match `.dock-panel-tracker`, with `flex-shrink: 0` on the strip so `.tracker-container` (height 100 %, min-height 0) gives way above it. e2e `mobile` › "the keyboard shows under the Tracker and a key enters a note".
- **Trap — mock timers in `tracker-view.test.js`:** use the per-test `t.mock.timers` (taken in `beforeEach(t)`), not the global `mock.timers` with enable/reset hooks: with the global one the clock silently stopped being mocked partway through the file (Node 20) and holds never armed.
- **Typing outside a clip refuses.** New patterns come from a **double-click on empty track space** (one bar at that row; refused before creating anything if the next clip leaves less than a bar, so no orphan) or a **drag from the Section library** — `section-editor` asks `opts.dropOnTracker` (toolbar → `tracker.dropPattern(x, y, id)`, true = over the visible grid, placed or refused) before its own lanes. Growth
  is explicit: the ✎ popover (clip repeats, + Bar) and note-drag past the
  pattern end — both gated by `growBlocker` (checks every section).
- The ✎ popover's **Edit** opens the clip in the Pattern editor through
  `opts.onOpenPattern` — the same `openClipInRoll` in toolbar.js the Section
  pane uses; it commits pending edits and parks the transport on the clip.
- Keys by `e.code` (layout-independent), `stopPropagation` while focused so
  Section's Delete / the roll's shortcuts stay out. The grid focuses with
  `{preventScroll: true}` — a plain focus() scrolls rows under the sticky
  heads (e2e pins this).
- `.tracker-container` is `width:100%` — the dock-centring stranding trap
  below; the grid scrolls inside `.tracker-scroll` only.

### Device panel + MIDI-out pause — DONE 2026-11-07

Bottom pane, between Edit and Log (`device-panel.js`). Profile/port/channel,
current patch (= `midi.getCurrentVoice()`, set by `sendVoiceToEditBuffer`,
"Audition off" when the option is off and nothing was sent), output mode,
Stop/Resume. The pause lives in midi-manager (`setOutputPaused`) and gates
`isMidiOutEnabled` / `isClockOutEnabled` / `isAuditionEnabled`, so callers
need no changes; it panics first and is **session-only** (never persisted).
`subscribeOutChange` is the panel's one update path — new midi-manager
setters that change anything the panel shows must call `notifyOutChange()`.

### Mixer: a voice may be in several slots — DONE 2026-11-07

- **No voice dedup anywhere.** `assignToSlot` touches only its slot;
  `loadState` makes a strip of every track with a voice. The old `seen`
  skip is what silently muted a duplicate track. `voiceKey` remains for the
  badge (`1·2`) and the picker's `.current`; nothing else may use it to
  refuse, move or merge.
- **Moving a voice between slots is the Section editor's slot select**
  (`setTrackSlot`, swaps whole tracks with clips). The Mixer has no move.

### Pattern editor: the grid tool — DONE 2026-11-07

- `tool` ∈ `edit | select-once | select | erase` replaces `selectMode`;
  `isSelecting()` covers both selects. `select-once` is reset to `edit`
  inside `commitMarquee` — by a rectangle **or** a bare click — so any new
  marquee entry point gets it for free.
- **Erase commits once per gesture** (`erasedAny` → `commitNotes` on
  release / mouseleave / touchend), not per note: one undo step, one save.
- The split's list items and the mobile more-menu items are the **same
  `mkToolMode` buttons**; `toolModeBtns` lights whichever hold the tool.
  `h.tool(id)` in `test/pattern-editor.test.js` scopes to the desktop list.

### Track effects — DONE 2026-11-07 (all four phases, see CHANGELOG)

Live state only — what a future change could trip over:

- **Effects run in WASM, float, between the per-channel sum and the
  ResoFilter.** `audiobuf` is 28-bit full scale there (`FX_IN_SCALE` 2⁻²⁸).
  Nothing may run before the `fx_active` check: the bypass path is
  bit-exact and `test/wasm-fx.test.js` asserts it after params are set.
- **`fx_params.h` ↔ `html/synth/fx-params.js` is one contract in two
  languages.** Append to the enums only; `test/fx-params-sync.test.js`
  parses the header. Adding a parameter = one enum line, one range, one
  field name, one panel section entry — model and plumbing follow.
- **`FxRack` is a process-wide global**: `reset_engine()` keeps params,
  drops tails. A *fresh worklet* has engine defaults — the snapshot is
  pushed on `ready`, and `sendFxSnapshot` is a no-op until then (e2e must
  start audio first, or observes nothing).
- **`get_channel_samples` captures only the first 8192 samples** of a
  render now (was 200000 / 12.8 MB). Diagnostic, tests only.
- **Fractional fields use `clampNum`, not `clampInt`.** `duckSource` is
  validated against real slots, never clamped.
- **Popover commits are source `voicebank-fx`**; the Mixer ignores
  `voicebank` (its own fader writes) but redraws the FX button on `-fx`.
  The popover is for the *slot* and re-reads the track on every write.
- **The strip's FX button encodes its state as colour**, off `data-fx-count`
  (0..4): neutral `#9aa0b8`, then green warming to orange, with a glow from
  1 up. The ramp lives in `style.css`, not JS. It leads the strip's action
  row (`FX M S ▶`); remove (×) sits apart in the strip's corner and confirms.
- **`fxSummary` skips `disabled` sections.** The Bit crusher is a
  placeholder: no params, no persisted flag, no change listener, nothing in
  `fx_params.h` — so there is no field for a saved project to carry and
  nothing to migrate when the real effect lands.
- **`BlockCoef(sr, ms)` takes a RECOVERY time, not a time constant** (the
  `3.0f` in the exponent). Shared by the ducker and the per-channel
  compressor; without it a dialled 180 ms duck release let go over ~540 ms.
  The compressor envelope is still block-rate (~1.45 ms), so its attack
  dial cannot mean anything below that — it is glue, not a limiter.
- **The generic `button {}` rule is a large pink pill**; every small Mixer
  control overrides it.
- **Measured** (Node/V8): 3 tracks, everything on, 0.83 % realtime.

### Desktop full-page tabs — DONE 2026-11-04

Tabs at the top centred, canvas is the Patches tab. See CHANGELOG.md. Live
state:

- **Desktop opens on the Tracker** (user, 2026-11-16; `initialTab` in
  app.js; phones open on Patches). The
  tracker draws only once told it is on screen: toolbar.js calls
  `trackerRef.setShown(true)` for an initial Tracker tab, since otherwise
  only a tab click does. The keyboard strip shows under it, so `openApp()`
  still waits on the keyboard.
- **A hidden panel measures 0x0.** `addContainer` centred on `#night-sky`
  and silently piled every container at (10, 10) once the canvas became a
  tab. Anything else that measures a panel needs the same fallback.
- Gone with the layout: `#grid-resize-handle`, the desktop dock collapse,
  and `.pianoroll-scroll`'s fixed 180px height.

### Feature video (`demo/`) — DONE 2026-11-04

Script + Playwright tour, recorded by the user in headed Chrome. See
CHANGELOG.md. Live state:

- **Outstanding:** the final voice is the user's to record (espeak scratch is
  only for timing), and the Volca FM insert footage is theirs to shoot. The
  `archeology` scene has never run against a live fmguessr — it needs the
  server on :8080 and a `--wav`, and both were absent here.
- **Rehearse with `npm run demo:rehearse`** (headless, 4×, frames to
  `demo/out/shots/`) and *look at the frames*. A run reporting ten clean
  scenes filmed four empty panels; the traps are listed in `demo/README.md`.
- `demo/` is outside `e2e/` on purpose — `npm run e2e` does not collect it.

### Project + Export — DONE 2026-11-02, all six phases

Delivered and written up in CHANGELOG.md (2026-11-02). 845 unit / 69 e2e.
The architecture map below is current; what follows is only what a future
change could trip over, which does not belong in a changelog.

- **A track is a Mixer strip is a piano-roll voice is a Section lane** —
  one record. Any UI that mutes, renames, re-patches or re-slots a "lane"
  is mutating `project.tracks`. `test/track-identity.test.js` is the
  standing guard; extend it rather than writing a parallel assertion.
- **Never assign `track.slot` directly** — use `setTrackSlot()`, which
  swaps. Two tracks on one slot is resolved by `normalizeProject()`
  *dropping* one, with its clips, in every section.
- **An IndexedDB write started during `pagehide` does not commit.**
  Measured, not assumed: the handlers do run, the transaction does open,
  and the page dies first. The synchronous localStorage crash journal is
  the only reason a reload does not lose the last edits. Do not simplify
  it away.
- **`clampInt(null, …)` returns the fallback by an explicit guard**,
  because `Number(null)` is 0 and finite. Any new numeric field inherits
  that; any new clamp helper must repeat it.
- **`normalizeVoiceData` accepts base64 strings** — which is how patches
  actually store `voice_data` — and the `{"0":1,"1":2}` shape
  `JSON.stringify` makes of a typed array.
- **`node --check file.js` parses as a script**, so it misses
  module-level mistakes: a nested function shadowing an import caused
  infinite recursion and passed. Copy to `.mjs` and check that too.
- Decided with the user: **no dedup across projects** — only the
  on-demand WAV sweep in File → Storage…. The section list,
  whole-piece playback and tempo automation landed 2026-11-06 (phase 4).

_(The MIDI clock entry that sat here is finished and recorded in
CHANGELOG.md 2026-11-01; its standing limits are in the midi-manager
architecture entry below.)_

### Feature: Web MIDI (4 phases)

Plan agreed 2026-10-25. Three features: record from a MIDI keyboard, play the
pianoroll out to hardware, upload SYX banks. MIDI access is requested lazily,
only when a feature needs it, and SysEx is a separate upgrade on top.

- [x] **Phase 1 — access, device selection, panic.** `html/synth/midi-manager.js`
  (singleton, mirrors audio-manager), `html/components/midi-panel.js` (settings
  modal + guarded bank-send flow), MIDI menu + footer status dot, container
  "Send to device" button. Bulk transport (`receiveBank`/`sendBank`) is a
  deliberate stub that drives the progress UI then rejects. `test/midi-manager.test.js`.
- [x] **Phase 2 — MIDI in → recording.** Per-key closures in `toolbar.js`
  replaced by shared `noteOn(midi, velocity, when)` / `noteOff(midi, when)` /
  `releaseAllHeld()`, driven by both the on-screen keys and
  `handleMidiMessage`. Velocity-0 note-on = note-off; CC 120/123 release
  everything; system messages (status ≥ 0xF0) ignored. Recorder switched to
  `performance.now()` so `MIDIMessageEvent.timeStamp` is used directly. Omni /
  channel-N input filter persisted in midi-manager. Notes outside the C2–C6
  grid are **octave-folded** into range (note-on and note-off fold identically,
  so nothing sticks). MIDI activity lamp in the recording controls.
  `test/midi-input-recording.test.js`.
- [x] **Phase 3 — playback → MIDI out.** Fan-out in app.js `playNote()`
  (`joinStops` merges the internal + MIDI stop functions) and `stopNoteFn`.
  Output mode Internal / MIDI / Both, default Internal; "MIDI only" with no
  reachable device falls back to the internal synth rather than going silent.
  Per-slot → channel map, identity default, free-form — **no monotimbral
  special-casing**: a monotimbral synth ignores channels it is not set to,
  which is harmless. Patch previews stay internal regardless of mode (nothing
  is loaded on the device to preview with until Phase 4). Note-offs for piano
  roll notes are **timestamped** `time + OUTPUT_LATENCY_MS + durMs - NOTE_OFF_GAP_MS`
  (2 ms gap so a repeat of the same pitch is not cut); held keys pass
  `{sustained:true}` and are released explicitly instead, since their 30 s is a
  safety value not a duration. `test/midi-output-routing.test.js`,
  `test/pianoroll-stop-release.test.js`.
- [x] **Output latency (2026-10-28).** Bench-tested against a Korg Volca FM:
  unstamped MIDI reached the hardware ~⅓ s before the internal synth sounded
  the same note, so "both" mode flammed. The latency is a persisted setting
  (`getOutputLatency`/`setOutputLatency`, clamped 0..`MAX_OUTPUT_LATENCY_MS`
  = 1000, default `DEFAULT_OUTPUT_LATENCY_MS` = 317) applied in exactly one
  place, `sendAt()`; every note-path message goes through it: note-on,
  scheduled note-off, `stop()`, `stopNoteOut`, `releaseAllOut`, raw `send()`,
  and panic's second sweep. The invariant the
  tests guard is **no note-off may reach the wire ahead of its own note-on**
  (shifting only the note-on, the first attempt, stuck every note shorter
  than 317 ms). `panic()` sends its 32 CCs twice: unstamped (so it still goes
  out on `pagehide`) and again at `+OUTPUT_LATENCY_MS` to catch note-ons
  queued in the window — Chrome never implemented `MIDIOutput.clear()`.
  SysEx (edit buffer, bank, dump request) stays unstamped on purpose: the
  audition VCED gets a 317 ms head start on its ~50 ms wire time.
  `sendNoteOnChannel` takes a `time` option (performance.now() clock,
  default now) that the note-on, note-off and bookkeeping timer are all
  relative to — the hook Phase 3b note-on scheduling will use. Tests: the
  `output latency` block in `test/midi-output-routing.test.js` pins
  `performance.now` for exact stamps.
- [x] **Latency calibration UI (2026-10-28).** "Output latency" field in the
  MIDI settings modal: range slider + number box + Default button writing
  through live, and a **test tone** loop — once a second `playTestNote`
  (app.js: INIT VOICE via `playNoteRealtime` on the preview channel) sounds
  locally while `midi.playLatencyProbe()` sends the same note to the device's
  basic channel, exactly as a piano-roll note is. The probe's `onWire`
  callback fires at `+latency`, i.e. when the note-on leaves, and the modal
  lights `.midi-latency-flash` on it (no transition in, short fade out). The
  user is told to slide until the flash lands on the tone from the speakers;
  with audition on the device gets the same INIT VOICE (`testVoiceData`) so
  the two notes can be heard fusing. `prepareTestNote` (= `acquire`) warms
  the synth before the first tick. The panel receives all of this via opts,
  toolbar-style, so it stays importable under the harness; the loop is torn
  down on Stop and on modal close. `test/midi-latency-calibration.test.js`.
- [x] **Modals scroll (2026-10-28).** `.modal-dialog` is now `max-height: 88vh`
  + column flex, `.modal-body` is `flex: 1 1 auto; min-height: 0; overflow-y:
  auto` (the `min-height: 0` is the part that actually enables the scroll).
  The MIDI settings grew past the viewport once the latency block landed and
  the top and bottom were unreachable. Shared shell, so every modal benefits.
- [x] **SysEx escalation on reload (2026-10-28).** `auditionEnabled` is
  persisted but the permission tier is not, so a returning user got the box
  ticked on top of a plain `{sysex:false}` grant: auditioning silently did
  nothing and the only cure was untick → retick. Two-part fix: the panel's
  **Enable MIDI** now requests `{sysex: getAuditionEnabled()}`, so the saved
  settings decide the tier and a first-time user still sees the weak prompt;
  and `midi.auditionNeedsSysex()` (audition on + a grant held + not sysex)
  drives a `.midi-sysex-warning` row with a **Grant SysEx** button for the
  cases the pre-request cannot cover (MIDI enabled before audition was
  switched on, or the prompt dismissed). `refresh()` re-syncs the checkbox
  from `getAuditionEnabled()` so the UI cannot drift from the real state.
  `test/midi-panel-permissions.test.js`.
- [x] **MIDI device profiles (2026-10-28) — first cut.** `html/synth/midi-devices.js`
  is a data table of what differs between DX7-dialect synths: `generic`,
  `dx7` (Mk I, also TX7), `dx7ii` (II-D/II-FD/DX7s/TX802), `dexed`, `volcafm`,
  and (2026-11-07) `volcafm2`.
  Per profile: `bankSend {supported, target, memoryProtect|null}`,
  `bankReceive {supported, dumpRequest, manualHint, reason}`, `programCount`,
  `polyphony`, `velocity`, `multitimbral`, `editBufferNote`,
  `sysexChannelNote`, `notes[]`. Facts encoded: the **Mk I ignores dump
  requests** (front panel: Function › 8 › MIDI › Transmit) and has memory
  protect; the **II-series answers dump requests**; **Dexed and the volca fm
  are receive-only** (no dump request, cannot transmit) and have no memory
  protect; the original volca is 3-voice and ignores velocity, the fm2 is
  6-voice, 64 slots, velocity-sensitive (separate profiles since 2026-11-07). The
  `generic` fallback is optimistic (sends the request) and verbose. Selection:
  `midi.getDeviceType()`/`setDeviceType(id)` persisted, default `'auto'` →
  `detectDeviceType(portName)` on the output's name (rules ordered
  most-specific first: dx7ii before dx7; II/2 matched without a trailing
  word boundary so "DX7 IIFD" works). `getResolvedDeviceType()` /
  `getDeviceProfile()` resolve auto, falling back to the **remembered port
  name** when MIDI is not yet enabled — the send-bank confirm dialog runs
  before the permission prompt. **Transport:** `receiveBank()` refuses up
  front with `bankReceive.reason` on receive-only devices (before the
  input-port check, nothing sent, no collector left armed), skips the dump
  request when `dumpRequest` is false, and its timeout message names the
  device and carries `manualHint`. `sendBank()` checks `bankSend.supported`.
  **(2026-11-07)** `bankSend.strategy` ('bulk' | 'guided'): the volcas take no
  bulk dump (ignored on real hardware), so `sendBankToDevice` routes them to
  `sendBankGuided` — each voice to the edit buffer via
  `sendVoiceToEditBuffer(vd, {force})`, a modal walks the user through saving
  each on the device (Start/Next/Resend/Done/Cancel), no backup leg.
  `test/midi-guided-send.test.js`. **Panel:** "Device type" select
  (`.midi-device-type`, Auto-detect shows the detected name) with the
  profile's notes under it; the send-bank confirm uses `bankSend.target` in
  the overwrite warning, shows the memory-protect box only when the profile
  has one, and disables + unticks the backup checkbox with the reason when
  the device cannot be dumped. Not yet wired (data only): `polyphony`,
  `velocity`, `multitimbral` — the latter is the Phase 3b hook. Unverified
  details flagged for a hardware pass: TX802 bank placement (64 internal
  voices, which half a 32-voice dump fills), whether
  Dexed really ignores `F0 43 2n 09 F7` (believed so). Verified on hardware
  (2026-11-07, user's volca fm mk2): bulk dumps do not land — hence guided. Tests:
  `test/midi-devices.test.js`, device block in
  `test/midi-sysex-transport.test.js`, `test/midi-panel-devices.test.js`.
- [ ] **Phase 3b (later, as agreed)** — note-on scheduling (the `time` option
  on `playNoteOut` is already in place), and letting the user declare (or
  autodetect) that a device is multitimbral.
- [x] **Phase 4 — SysEx bulk transport + live audition.**
  `html/components/syx-builder.js` is the write side of syx-parser: bulk dump,
  single-voice edit-buffer dump, dump request, `sysexChecksum`,
  `validateBulkDump`, `unpackVoice` (packed 128 → VCED 155, built on
  dx7-params' `readOp`/`readGlobal` so bit layouts have one authority) and a
  programmatically-built `makeInitVoice()` for padding. Real `receiveBank`
  (dump request + SysEx collector that reassembles split messages, ignores
  unrelated SysEx, validates the checksum) and `sendBank` (one message, no
  chunking; progress estimated from the 31250-baud byte rate since MIDI gives
  no completion signal). Audition sends a VCED to the device's edit buffer,
  deduped by content, then plays on the device channel — wired into
  `playNote`'s preview path, `playPatch`, and edit-panel's
  `playVoiceDataLocally`. `test/syx-builder.test.js`,
  `test/midi-sysex-transport.test.js`.
- [x] `HEARME.tts` updated: new Chapter Eleven on Web MIDI (old Chapter Eleven
  renumbered to Twelve), preamble hash/date refreshed to `1cd2ea1`.

Bug survey 2026-10-23 — swept 2026-10-29; everything fixed is in CHANGELOG.md. Still open:

- [ ] `audio-manager` ready-handshake resolves unconditionally after 2 s (deliberate fallback, left alone).
- [ ] Recorded notes are not clamped to the loop end on insert (the recorder seam-splits held notes, so this does not occur in practice); only interactive resize is clamped.

### e2e suite (Playwright) — complete, now a standing layer

All three phases done 2026-10-30 (see CHANGELOG.md). 154 tests, ~3.5 min. What a
future agent needs:

```bash
npx playwright test                  # whole suite; starts server.py on `npm run -s e2e:port`
npx playwright test e2e/midi.spec.js
npx playwright test e2e/visual.spec.js --update-snapshots   # after an intentional style change
npx playwright show-trace test-results/<dir>/trace.zip
```

- Layer covers what `test/harness.js` structurally cannot: real AudioContext/
  AudioWorklet/WASM init, real Worker clock timing, canvas pointer math,
  reload/migration boots, filechooser/download plumbing, a fake
  `navigator.requestMIDIAccess` end to end, and four masked screenshots.
  The unit suite stays dependency-free; `@playwright/test` is the project's
  only npm dependency.
- `e2e/fixtures.js` seeds past the first-run prompts and **fails any test on a
  console error, uncaught exception or failed request** (ignore list is tiny;
  `net::ERR_ABORTED` is the downloader, not a failure). `openApp`/`openRollTab`
  live there too.
- Test hook: `window.__opDock` (app.js, next to `pianoDockWrapper`). Importing
  a module URL from `page.evaluate` returns the app's own singleton.
- Browser facts the specs are written around (each documented where it bites):
  `.kb-btn-play` is mobile-only; the roll's pane is ~180 px tall so raw mouse
  work stays at midi ≥ 77; the legend growing on first draw shifts the canvas
  a row (re-measure boundingBox every gesture); the roll's 350 ms dblclick
  window eats fast same-cell gestures; `initAudio()`'s 2 s fallback means
  "ready" alone doesn't prove the WASM loaded; DEMO.syx carries 9 named
  voices; `/api/export-syx` needs the real backend and is mocked with
  `page.route`.
- Visual baselines are Linux-Chromium renders in `e2e/visual.spec.js-snapshots/`
  (maxDiffPixelRatio 0.02 for font rasterization). They will not match on
  macOS/Windows — regenerate or skip there.
- Deferred by decision: loop-marker/foldX hit-testing (needs looping+follow
  playback state mid-gesture), real MIDI hardware, exact audio output
  comparison, full-page screenshots (night sky and spectrograms animate).

## Open Questions / Gotchas In Flight

_(Things discovered mid-task that the next agent needs to know, but that aren't
yet stable enough to be an AGENTS.md rule.)_

- **A track's sound** (2026-12-25, CHANGELOG): `project-model.js` owns it —
  `trackSound()`, `setTrackSound()`, and `hasSound()`, the one check. **Never test
  `voiceData` for "is this track voiced".** `engine` is absent on FM tracks.
  A small **sample engine** is planned as a third, so never assume two: it needs
  a case in `trackSound` / `parkedSounds`, the Mixer's `copySound` / `swapEngine`,
  and `audio-manager.js` `soundOf()`.
- **Drums:** the keys and layout are a contract, `msfa-engine/src/perc_params.h`
  = `html/synth/perc-params.js` (`perc-params-sync` test). `reset_engine` forgets
  kits like patches. General MIDI's kick, snare and hats (36, 38, 42, 46) land on
  the right drums; its clap (39) and toms do not, so importers must translate.
- **Edit pane, Save:** makes a new patch on the canvas; it does not change the
  strip the spanner came from. Offered to the user, not asked for yet.
- **Two old flaky specs:** `collab` › "each kind of conflict" relies on a 30 ms
  gap and fails about a third of the time beside other workers — run it with
  `--workers=1`. `scope` › "draws the voice that sounds" sometimes reads an empty
  canvas (about 3 in 10 at `1d49e07`).
- **A rare unit failure:** `piece-render` › "humanize comes out the same" ('no
  nudge') failed 1 run in 80 on 2026-12-28. The nudges come from the random
  track id, and it wants one of two notes to be late.
- **One selection at a time spans three editors** (2026-11-23, CHANGELOG):
  `selection-bus.js` carries roll, Section **and** the Tracker. The Tracker
  publishes on any canvas mousedown, on `extendFromCursor` and on `armStamp`,
  and subscribes to drop its `sel`/stamp and **blur its canvas** — a Section
  clip's mousedown preventDefaults, so without that blur the canvas kept the
  keys and Delete went to the grid while a clip looked selected. Anything new
  that answers Delete/Escape/Ctrl+C must join the bus or the ambiguity is
  back.
- **Limits kept on purpose:** a Section loop is whole bars only; dragging
  a multi-selection of clips moves only the clip grabbed.
- **The e2e counts in CHANGELOG were not always a full green run:** the
  `mixer-tab` baseline was stale from 73d8697 to 7ab9e7d while entries
  reported every e2e test passing. Run the whole suite before claiming it.

- **e2e `mobile` › "a clipped row clears by tapping its meter" is flaky**
  (2026-11-20): ten velocity-127 notes on one voice sometimes leave the
  meter just short of full scale, so it never latches. Measured on a clean
  checkout of 9885f25: 1 failure in 4 full runs of the spec (passes alone).
  Not fixed yet — it wants a louder, deterministic way to clip.
- **A drag that starts on a Section lane never scrolls the grid** (it
  `preventDefault`s so a clip can be dragged); on a phone the grid scrolls
  from the ruler gutter or bare grid only. e2e `mobile` swipes the ruler,
  measured from the grid's own box — fixed offsets below a lane broke twice
  as soon as anything above the editor grew a few pixels.
- 2026-10-30: **the dock centres its panels, which is a stranding trap.**
  `.dock-panel { align-items: center }`: a panel wider than the dock overflows
  on *both* sides, and the start side of a centred overflow cannot be scrolled
  to — the left edge is gone for good, not merely off screen. So **every dock
  panel must size itself to the dock and scroll internally; none may take its
  content width.** `.section-editor` violated this and a clip at bar 200 put the
  pattern palette at x=-4432 (fixed: `width: 100%`). `align-items: safe center`
  does **not** rescue this — measured, no effect. `.edit-panel-inner` is still
  vulnerable but unreachable in practice; see TODO.md. Bit again 2026-11-07:
  the Tracker shipped without `width:100%` and sat centred on mobile with both
  edges stranded (`e2e/mobile.spec.js` pins it). Every new dock panel starts
  at `width: 100%`.
- 2026-10-30: **`e.touches` is truthy-but-empty on `touchend`** — the lifted
  finger's position is only in `e.changedTouches`. Any handler shared between
  touchmove and touchend must check `length`, not existence, before indexing
  (section-editor's `pointer()` is the reference). The unit harness has no
  TouchEvent, so this class only ever surfaces in `e2e/mobile.spec.js` or on a
  device. Related: a child sized with `height: 100%` needs a parent with a
  *definite* height — `min-height` alone resolves the percentage as `auto`
  (the mobile keyboard collapsed this way; absolutely-positioned siblings
  resolve against the used height instead, which is how it ended up inverted).
- 2026-10-30: **a sibling worktree's dev server will silently serve you the
  wrong files.** Parallel checkouts under `.cache/claude-hfi/.../<name>` all run
  the same `server.py`, so whoever binds the port first wins and the loser's
  `python3 server.py <port>` dies quietly. This cost real debugging time: the
  Section-editor bug looked unreproducible for several runs because the port was
  held by the `elm` worktree. `playwright.config.js` now derives the port from
  the worktree and tmux pane (`npm run -s e2e:port`; AGENTS.md has the rules). When probing by hand,
  check `pwdx $(pgrep -f 'server.py <port>')` before trusting a result.

- 2026-10-24: single-engine refactor (committed in c55711b). One long-lived worklet engine for all audible output; previews (canvas playPatch, edit panel) now play realtime on channel 15 instead of offline-render → decode → inject. `playNoteRealtime` releases the previous preview note before starting a new one (note-off matches all notes with same channel+midi). One shared main-thread offline instance (`dx7-synth.js` `renderOffline` + `batchRenderWaveforms`, re-exported by audio-manager) — was two. New WASM exports: `all_notes_off()` (keyup+fade, state survives; also CC 120/123) and `get_channel_samples(ch, n)` (pre-filter int32 capture of last render; single static buffer — read before the next call). `send_midi` drops messages instead of nanosleep-spinning when the ring is full. Deliberately ONE wasm build: compile-flagging `channel_outputs_` out would have meant either losing per-channel capture everywhere or shipping two binaries. `playSamplesInWorklet`/`play-samples` kept but currently unused.

## Architecture

OpenPatches is a browser-based DX7 patch editor and sequencer. It communicates with the fmguessr inference server via REST API (see API.md).

**Frontend (Vanilla JS, no framework):**
- `html/app.js`: main orchestrator. Wires file input, menu bar, canvas, toolbar. Creates tick worker, `stopTickWorker` helper. PlayNote/playPatch with multi-channel support. Emergency stop with voice reload.
- `html/components/canvas.js`: Canvas — patches + PatchContainers on night-sky. Drag-to-reposition, snap-into-container (only after a real move — a tap on a floating patch's header never absorbs it), resize containers. State derived from linked Job. Uses `onDoc()` helper for **every** document-level listener (drag/resize/touchcancel, more-menu close) with cleanup via `clearDocListeners()` on each `renderAll()` to prevent stale closures. `initCanvas()` is re-entrant: the sky drop handlers and the window `touch-drop-patch` handler are kept in module vars and replaced, not stacked. `addPatchToContainer()` on a grouped container files the patch under an `ADDED` group (`ADDED_GROUP_LABEL`) so it renders; `removePatchFromCanvas()` also drops it from its group. All interactive elements in `#night-sky`.
- `html/components/project-session.js`: the one owner of the open project **and** of which section is edited. Cannot leave a state the UI has no rendering for: `init()` falls through remembered → most recent → new (every read allowed to fail), a stale `sectionId` falls back to the first, removing the last project mints a fresh one. `update(mutator, source, kind)` hands the mutator `(project, section)`; kinds are `project`/`section`/`pattern`/`tracks`/`patches`/`saving` and editors filter on them (a patch dragged on the canvas must not make the roll re-read its arrangement). Pattern CRUD lives here rather than in a global store: `touchPattern()` for in-place edits (the roll owns the object), `updatePattern()` for partial changes — it writes **into** the record and rebuilds notes only when the caller passed notes, because the roll holds references to both the record and its notes array and `removeNote` finds a note by identity. `createNew`/`createFrom`/`adoptNow` are synchronous; only `open`/`duplicate`/`remove` await. Every change upserts the profile index.
- `html/components/section-editor.js`: the **Section** tab (`createSectionEditor`, `.section-*` classes). Arranges the edited section's clips on the project's tracks: Play/Stop (`transport.play({mode:'section'})`), tracks × bars grid, pattern palette, clip place/move/repeat/remove, per-lane voice + mute/solo, the **section's** name and loop and the **project's** BPM. A lane *is* a track, so its M/S is the Mixer's and its slot select calls `setTrackSlot()` (swaps). Project switching is **not** here — File menu. `openClip` parks `setSectionPosition` so that placement is what the roll loops; the playhead draws from `pos.sectionCol`. Clip gestures mirror the roll's (double-tap removes, long press opens, a body drag moves in both axes with the lane re-parented as a preview). Snap/zoom persist and feed `--section-snap-w`/`--section-measure-w`. Model refusals show in `.section-status`. `destroy()` unhooks the document keydown and the session.
- `html/components/toolbar.js`: Unified dock with tabs: Patches | Pattern | Tracker | Section | Mixer | Edit | Device | Log | Mute. Creates the tracker after the section editor (it reports its viewport to `sectionEditor.setTrackerViewport`) and the device panel in the bottom pane between Edit and Log; the bank's `onSelect` fans the active slot out to the roll **and** the tracker. The voice bank lives in the **Mixer** panel (`mixerPanel`, `wrapper._showMixer()`), not in `pianorollRow` — on every viewport. Creates the song session before the roll and hands it to both the roll and the song editor (`wrapper._session`, `wrapper._songEditor`, `wrapper._voiceBank`); applies a song's `voiceBank` when the session switches song and snapshots the live bank back on every bank change (source `'voicebank'`); opening a clip from the Song tab or the Tracker's ✎ → Edit (shared `openClipInRoll`) sets the voice bank's active slot, calls `pianorollRef.openClip()` and switches to the Piano Roll tab. **Keyboard:** on desktop the `.kb-toggle` + `.keyboard-wrapper` live in `kbDock` (`.dock-keyboard`), a strip of its own in `.dock-centre` after the main panels and before the bottom pane — on screen under Patches, Pattern and Tracker. The keyboard strip, the bottom pane's handle and the pane sit in `bottomCol` inside `bottomWrap` (`.dock-bottom`), with `.bpane-pane-collapse` down the right of both rows: pane-collapsed hides both and the button becomes a restore bar (opening the Mixer if no item was open). Every item folded with the keyboard up shows `.bpane-restore` under the keyboard — the same bar, `Mixer · Edit · Device · Log`, which opens the Mixer. Because the pane is no longer a direct child of `.dock-centre`, its height is `bpaneState.h` in **`cqh`** — `.dock-centre` is a `container-type: size` container. On mobile they stay in the Piano Roll panel with the mobile-only `kb-controls` row and octave selector. **Mobile tab bar** (2026-11-20): Patches, Pattern, Tracker, Section, Mixer, **⋯ Misc**, Mute — Edit, Scope, Device and Log are the same buttons moved into `.dock-misc-menu`, which drops from the bar; `activateTab` lights `.dock-tab-misc` while one of their panels shows. Collapsible (state in `openpatches_kb_collapsed`). VoiceBank select dropdown. Undo button for recording. Mobile octave selector (0–7). **Record** exists twice: `.kb-btn-record` in the mobile-only `kb-controls` row and `.pianoroll-record` inserted into the piano roll transport row for desktop; both call `toggleRecording()`. Uses tick worker for precise playback/recording timing. **Note dispatch:** every note source goes through `noteOn(midi, velocity, when)` / `noteOff(midi, when)` — on-screen keys, and `handleMidiMessage` for external MIDI. `heldNotes` (a Set) is the authority on what is down; `noteOff` is a no-op for anything not in it. Timing is `performance.now()` so `MIDIMessageEvent.timeStamp` can be passed straight in as `when`. The midi-manager import is namespaced `midiManager` because `midi` is the note-number parameter name throughout the file. The take's time base (`recordStartTime`) is re-based on the transition into recording (`takeRunning`), and `colAt` uses the transport's effective tempo — under an external clock Rec and the device's Start can be seconds apart. **Rec is two things:** over a running clock a live take (`recording`, `startTake`); with the clock stopped a **step record** (`stepping`): a key held a full second puts one **step length** (the stepping-only `.pianoroll-step-len` select, persisted) at `stepCol` **in the pattern on screen** (`addStepNote` uses the roll's `getEditTarget()`; since Player phase 3 a live take targets the same track — `recordSlot()` is the roll's active slot, there is no separate record slot), grows by one more step length per further second (`syncStepNote`, a 100 ms timer, `pianoroll.setNoteDur`); a tap under a second is a rest that jumps the cursor to the next beat; the last key-up of a step advances the cursor, wrapping at the pattern's end; the cursor is draggable by the roll's header strip (`onStepSeek`). Play while stepping (the roll's `onBeforePlay` hook, or the mobile button through `startPlayback`) converts it into a take; any clock start seen on the transport ends it.
- `html/components/meters.js`: everything about showing a level, so the Mixer strips and the transport bar cannot drift: `meterFraction(peak)` (dB scale, −60 dBFS floor), `createMeterBar({horizontal, label, onClipClear})` (instant attack, 1.7 bars/s fall, a 1.1 s peak hold), `watchMeters` / the general `watchWhileShown(el, {onFrame, onIdle}, {subscribe})`, which subscribes only while the element is on screen (IntersectionObserver). **The clip latch belongs to the owner, not the bar** — voicebank.js re-renders every strip on any edit, so it keeps `clipped[16]` itself; transport-bar.js keeps the master's. The master meter is in the always-visible transport bar, so on desktop metering is never actually off. Test seams: `createVoiceBank({subscribeMeters})`, `createTransportBar({subscribeMeters})`.
- `html/components/scope.js`: the Scope — one triggered, auto-gained trace per filled slot, in the voice's colour; cards rebuilt only when the slot set changes. A bottom-pane item beside Edit, **folded by default** (`bpaneState.items.scope = false`), and only subscribed while shown. Anything listing the bottom-pane items by name must include `scope`. Seam: `createToolbar({subscribeScope})` / `createScope({subscribeScope})`.
- **Mixer record light** (voicebank.js, driven from toolbar.js `pushRecordTarget()`): semi-lit on `recordSlot()` while a take or step record is armed, a 260 ms blink when a note was actually written (also on Tracker entry, via `trackerRef.entrySlot()`). On a phone `.voicebank-head` and `.voicebank-fader-row` are the grid items, not the number and the fader.
- `html/components/project-shelf.js`: the Patches tab's **shelf of the other projects**, cards above the canvas (`.dock-panel-canvas.has-shelf`; the sky is a flex item there). Read-only: bodies via `session.read(id)` (a copy, never `open`), cached by id + `modified`, not read while folded. `projectSummary(body)` is the pure card model. Open = `session.open` + `afterProjectChange`. `projectShelf` in app.js is declared near the top on purpose (TDZ: the dock is built during module evaluation).
- `html/synth/audition.js`: a **closed project heard beside the open one** — the transport's guest, on channels 8–14, its first filled section looped at the open project's tempo, dry. `firstSection`, `assignChannels` and `createAudition` are pure; the engine is injected (`loadGuestSound`, `setGuestVolume`, `playNoteOnChannel`). The transport's guest hook (`setGuest`/`clearGuest`/`setHostMuted`) is generic — anything else that should ride the clock can use it, one at a time.
- `html/components/edit-panel.js`: Morph / Params / Random editing — or, for a drum strip, its kit (`openKitEdit`). One shared range slider: `setSliderMode()` swaps min/max/step and restores the mode's own last value from `dataset.<mode>Val` (the browser clamps on a range change, which used to destroy the other mode's setting). Params **Save** takes algorithm/feedback from the edited `currentMutation.globals` and saves offline — audition is local-synth first, `/api/play` as fallback, and neither is required.
- `html/components/job.js`: Job class — steering object for WAV import lifecycle. Owns: probe → match → poll → complete/fail. `complete()` writes the canvas entries and `ctr.patchIds` itself and saves the container once — it must not go through `addPatchToContainer()`, whose per-patch re-read/re-save would be overwritten by the stale copy.
- `html/components/project-model.js`: the sequencer data model, pure data — no DOM, audio, MIDI or storage. **Project** (one piece of music: tracks on one axis, an ordered sequence of sections on the other, plus patterns, patches, canvas, jobs, tags), **Section** (clips + loop + a **nullable** `bpm` override), **Track** (= Mixer strip = roll voice = Section lane: `{id, name, slot, patchId, voiceData, volume 0–127, mute, solo}`; the slot is the synth and MIDI channel), **Pattern** (reusable, monotimbral, `color` defaulted from a hash of the id over `PATTERN_COLORS`), **Clip** (a pattern on a track at `startCol`, in columns; length is *either* `lengthCols` *or* `repeats`, never both — `clipCols()` is the only resolver). `effectiveBpm(project, section)` is the **one** place tempo is decided and the seam automation grows from. `normalizeProject()` holds what no single factory can see: one track per slot (a duplicate is **dropped, not renumbered**), ≤ `MAX_SLOTS` tracks, ≥1 section, no orphan clips — and `removeTrack`/`removePattern` sweep **every** section. `setTrackSlot()` **swaps** rather than colliding. `audibleTracks()`/`effectiveVolume()` sit together so the scheduler and the mixer cannot disagree. `SCHEMA_VERSION` goes into every body. Traps: `clampInt` guards `null` explicitly (`Number(null)` is 0 and finite); `normalizeVoiceData` accepts base64 strings and the stringified-typed-array object shape.
- `html/components/project-store.js`: persistence. The **open body is the source of truth in memory**, so all ~30 synchronous mutators stay synchronous; a flush writes it back whole through a pluggable backend (`createIdbBackend` in the browser, `createMemoryBackend` in tests). Autosave is a 30 s ticker, dirty-only, skipped when the injected `canSave()` says the transport is busy; `flush({force:true})` bypasses that and is what open/adopt/close/remove, the end of a take and unload use. `isSaving()`/`whenIdle()` are the Play deferral. A pending-write **counter** decides idle, not the dirty flag — a failed write leaves it dirty, which once wedged `saving` on forever and would have hung Play. **Crash journal:** `pagehide`/`visibilitychange→hidden` write the body to localStorage *synchronously first*, because an IndexedDB transaction opened there does not commit (measured); the next `open()` prefers the journal when it is newer and rewrites it. A quota failure drops the stale journal and leaves a marker `takeLostSaveMarker()` reports once. `adoptNow(partial, {write})` is the synchronous open, `read(id)` a body without opening it.
- `html/components/profile-store.js`: `openpatches_profile` — the project index (upserted from each body, so it cannot drift), the current pointer (falls to the most recent on removal), and the **global tag vocabulary**. Small and synchronous; the bodies are what needed IndexedDB. `uniqueName(wanted, {ignoreId})` is the import collision rule — the **incoming** name takes the suffix.
- `html/components/project-io.js`: export/import as one `.opproj.json` document (the double extension on every platform — Android renamed a bare `.opproj` to it anyway; plain `.opproj` still imports), built and parsed in the page. Carries sections, patterns, tracks (patch bytes inlined, so an import sounds), patches, renames, canvas, and **only the tags the project uses** (`usedTags`). Deliberately omits the WAVs — jobs travel with `fileName` + `sourceMissing` and a cleared `statusUrl`, so an imported job cannot poll someone else's server — and the profile. No id is written, so every import is a new project. A **newer** `schemaVersion` is refused via `ImportError` rather than half-read; older is fine, the factories are total.
- `html/components/project-menu.js`: the Projects dialog — open / new / rename / duplicate / delete in one place, reached from the File menu because a project is the whole piece. Only *open* awaits (the body is read back from IndexedDB).
- `html/components/save-indicator.js`: the footer's **square** (after the circle for audio and the rhombus for MIDI — the floppy, and a drive light): dark idle, green blinking while writing, red on failure, and a click forces a save. `describeSave()` is pure and separately tested — the wording rules live there, and a dirty-after-save state is said in the `title`, never the text, because the text must not claim a save that did not happen. The DOM half watches the **edge** where a write finishes, the only moment “last saved” can be learned. `attachSaveWarning()` raises the banner when a write fails or a previous page load could not journal.
- `html/components/download.js`: `downloadBlob`/`downloadBytes`/`downloadJson`/`safeFilename`. Everything saveable is built in the page; the object URL is revoked on a timer, not in the click's task, because revoking there cancels the download in some browsers.
- `html/components/modal.js`: `openModal`/`el`, shared by the MIDI and Projects dialogs.
- `html/components/patch-model.js`: patches, canvas layout and jobs — all **owned by the open project** and written with its body. The store APIs are unchanged; underneath, six `loadX`/`saveX` pairs read and write `project.patches` / `.patchNames` / `.canvas` / `.jobs`. The session is **injected** (`bindProjectSession`, called once by app.js) rather than imported, so this file stays clear of the project machinery and tests can bind their own; unbound, reads give nothing and writes are dropped. Writes announce `kind:'patches'`, which the sequencer-side editors ignore. The **tag vocabulary is the exception** and lives on the profile — the user's taxonomy, reused across projects. `createPatch()` ids hash `voice_data|name`, so one voice under two names is two records; **`voiceKey(voiceData)`** is the opposite by design — a *name-independent* hash normalised across base64 / `Uint8Array` / `Array`, so a renamed copy is the **same voice**. Patch id answers “which record”, voiceKey “which sound”. Carries its own base64 decoder (node:test has no `atob`).
- `html/components/patch-row.js`: Unified patch row rendering with star drag handle, mini spectrogram, slot badge, assign/edit/remove buttons. **`attachAssignPopover(btn, anchor, patch, opts)`** is the one way into the voice bank (also used by canvas container headers): ♫ opens `.patch-assign-pop`, eight buttons showing each slot's occupant, `.current` on the patch's own slot, first empty pre-focused, click commits via `opts.onAssignSlot(patch, idx)` and closes. **`updateBankSlots(entries)`** (driven by app.js's `onSnapshot`) rebuilds a module-level `voiceKey → {slot,color}` registry and refreshes every `.patch-slot-badge` **by document query, not subscription** — rows are rebuilt on every canvas render, so a subscriber list would accumulate dead elements. `createSlotBadge(patch)` renders the pill, hidden when the voice is not banked. A click on the row body no longer assigns. Touch drag between containers with floating clone; crossing back into the body cancels the drag-out (clone removed, no clone on drop), `touchcancel` aborts cleanly. `reorderContainerPatch()` applies a touch reorder to the group that holds both rows **and** the flat list (a grouped container renders only its groups; a move across groups is refused). One document `mouseup` disarms the star-armed row instead of one listener per row.
- `html/components/patch.js`: Waveform helpers only — `decodeWavSamples` (general RIFF chunk walk: `fmt ` and `data` in any order with LIST/fact between, 16-bit PCM or 32-bit float, N channels mixed to mono), `drawMiniWaveform`, `wavSampleCache`, `releaseWavUrl` (revokes the `blob:` URL `playPatch` returns, once the waveform is drawn — the consumer owns it).
- `html/components/voicebank.js`: the **Mixer** (8 strips) — and the strips **are** `project.tracks`. `saveState()`/`loadState()` write and read them; a strip's id *is* its track's id, on creation too. A track with no sound (`hasSound()`: a patch or a drum kit) is not a strip (the roll makes bare tracks the moment a note is drawn), and assigning a voice **fills that track in** rather than replacing it, so its clips survive; emptying a strip clears the patch and keeps the track. The index IS the channel — removal leaves a `null` hole, colours are `PATCH_COLORS[i]`. The fader's fill is the `--vol` custom property (0–1) and the drag reads its axis off the fader's shape: on mobile (`.dock-panel-mixer`, CSS only) strips are rows sharing the panel's height and the fader lies down. **One write path:** `_assignToSlot(idx, {name, voiceData, patchId})` — it touches only its slot (an occupied one is overwritten). A voice may sit in several slots (2026-11-07): `voiceKey()` is for the badge and the picker's `.current`, never to refuse, move or merge. **Mute/Solo** are volume overrides: `entry.volume` is the fader, `entry.effectiveVolume` what the engine hears; `applyMix()` recomputes and pushes only moved channels. There is **one** mute per strip now, on the track, which is the one the sequencer reads.
- `html/components/tracker-model.js`: the Tracker's pure half. `deriveLanes` (stable, stored-lane-honouring, unbounded — no stealing), `applyLanes`/`relane({fresh})`, `expandTrack` (clip blocks + every note of every repeat at absolute columns, OFF rules), `compactCells`, `locate`, the edits (`putNote`/`putOff`/`clearCell` — exact both ways against `{midi,start,dur}`), `growBlocker`/`measuresFor`/`moveNote` for pattern growth. No DOM/session/storage.
- `html/components/tracker.js`: the **Tracker** tab (`createTracker`). One canvas grid (rows = section sixteenths, columns = tracks × sub-lanes), sticky DOM heads with the ▥/▣ compact toggle (writes `track.compact`), clip-margin ✎ popover (Edit → Pattern editor via `onOpenPattern`, repeats, + Bar), FT2 key entry with octave/step and audition, 3 s debounced commit (`dirty` → `relane fresh` + `touchPattern`), DOM playhead + follow, viewport reported to the Section pane. `width:100%` — the dock-centring trap. **Draws at the layout's width** (`gridW` from `rebuild()`), never `inner.offsetWidth`: on a reload the first render runs detached (the toolbar's `setShown(true)` precedes the dock joining the document); a `ResizeObserver` on the scroller re-reports the viewport. Head buttons: ▥/▣, **speed** (`SPEEDS`/`SPEED_LABELS` → `track.divider`, 1× … ¹⁄₁₆×), ≈ humanize. Margin buttons are `pencils` (`kind: 'edit'` ✎ on a clip's first row → popover; `'grow'` + on its last row → `growPattern`, only on clips spelled in repeats); hovering sets the canvas title.
- `html/components/device-panel.js`: the **Device** bottom-pane item — the external MIDI-out synth: profile/port/channel/current patch/output mode, Stop/Resume (midi-manager's session-only `setOutputPaused`), redrawn via `subscribeOutChange`.
- `html/components/pianoroll.js`: **Pattern editor** (still the piano roll on screen). Edits one monotimbral Pattern — the active voice slot's track; other tracks are read-only ghosts behind it. `notes` is a binding repointed to the active pattern's array, which is why the editing code is untouched by the Pattern move; `ensureActiveTrack()` creates a track+pattern on the first note. Measure buttons and Clear span every track. Playback is the transport's (`getTransport()`, `getMode()`, `setMode()`); **Play and Record from the roll are pattern scope** (`transport.play({mode:'pattern'})` / `startRecording({mode:'pattern'})`) — the pattern on screen, looped where it sits in the song and never longer. The `.pianoroll-accompany` button is **not** a scope switch: it toggles `transport.setAccompany()`, i.e. whether the rest of the song is heard inside that window. The roll subscribes to the transport's positions and is purely a view of them — `playCol` is `edit.patternCol`, `-1` where its pattern is not under the song's playhead. `addNote({..., clipId})` lets the recorder name the clip. Reads the current song from the shared session (`opts.session`, or its own); `tracks` is a per-song-track view (opened clip or first clip + its pattern), `liveCache` the copies being edited, cleared on foreign notifications. Patterns have individual lengths; measure buttons act on the edited one. `openClip(clipId)` edits a specific clip's pattern. View prefs in `openpatches_roll_prefs`. `getSong()`/`loadSong()` still speak the legacy flat slot-tagged shape for song-bar.js. Sequencer with looping. Hit-testing folds the second (loop) grid copy onto the first (`foldX`), interactive right-edge resize is clamped to the loop end (`clampDur`), `touchcancel` restores whatever was mid-move. **A selection moves and resizes as one**: grabbing a selected note's body moves them all (`groupMove`, clamped as a block), its edge stretches them all by the same delta on the same edge (`groupResize`, each note clamped on its own); grabbing an unselected note drops the selection. Mouse and touch share `beginResize`/`applyResizeDelta`/`restoreResize`/`endResize`. Notes store per-note `voiceData` and `channel`. Touch support: `TOUCH_RESIZE_MARGIN = 20`, visual resize handles, double-tap to delete. Long-press (1s) to create note when stopped, drag to scroll. `revealRow(midi)` scrolls vertically to centre a row only when it is off screen — what `addNote` does while recording (stopped, it centres on both axes). The legend's active entry carries the edited pattern's name (`.pianoroll-legend-pattern`), click to rename in place; saved through `saveState([pattern])` so the Song tab follows. **Follow-scroll is opt-in** (`followPlayhead`, default off, persisted): only then is the canvas double-wide (content drawn twice for a seamless loop) and the view scrolled per tick; otherwise the red 2 px playhead is the only motion. `canvas.width` is assigned only on change. `handlePlaybackTick(col)` driven by tick worker. `setRecordingTickHandler` for recording delegation. `insertControl(el)` lets the toolbar place its Record button after Stop. `setStepCursor(col)` draws the step record's cursor exactly like the playhead (which wins whenever the clock runs) and scrolls sideways if it is out of view; `setNoteDur(note, dur)` is the step record's in-place resize; `addNote({reveal:'row'})` centres the row (`centerRow`) and reveals the column (`revealCol`); `getEditTarget()` is the pattern on screen as the transport sees it; `opts.onBeforePlay()` lets the toolbar claim a Play press. `getSong()`/`loadSong(data)` are the song store's view of the roll.
- `html/components/syx-parser.js`: `.syx` reader. Rejects anything whose format byte is not `0x09` (32-voice bank); verifies the checksum but only **warns** (`patches.checksumOk === false`, surfaced in the log by `importSyxBank`) because hex-edited banks with stale checksums are common.
- `html/components/syx-builder.js`: DX7 SysEx **encoder** (syx-parser.js is the reader). Bulk dump `F0 43 0n 09 20 00 <4096 packed> <cksum> F7` = 4104 bytes; edit-buffer voice `F0 43 0n 00 01 1B <155 unpacked> <cksum> F7` = 163; dump request `F0 43 2n 09 F7`. Checksum = `(128 - (sum & 0x7F)) & 0x7F`. `patch.voice_data` is already the packed 128-byte form so a bank is a straight concatenation, padded to 32 with `makeInitVoice()`. `unpackVoice()` expands packed 128 → VCED 155 (17-byte ops become 21, 26 global bytes become 29) using dx7-params' `readOp`/`readGlobal`. **`html/DEMO.syx` is the golden test fixture** — parse → rebuild is asserted byte-identical, and unpack → repack is asserted lossless across all 32 voices.
- `html/components/tag-editor.js`: Tag editor component with autocomplete.
- `html/components/tutorial.js`: First-run tutorial modal with overlay highlights. Skips clip-path on mobile.
- `html/synth/audio-manager.js`: Singleton AudioContext + AudioWorklet. `acquire()` creates once, `initAudio()` loads modules once. Multi-channel: `sendVoiceSnapshot()`, `playNoteOnChannel()`. `emergencyStop()` reinitializes MSFA engine. No malloc/free — uses static WASM buffers. `playNoteOnChannel` guards against stale note-off via self-reference check. **Metering and the scope** (2026-11-19): `onMeters(cb)` / `onScope(cb)` return an unsubscribe — the first subscriber switches the worklet's feed on, the last off; subscribing before the engine exists is honoured at init. Frames: `{peaks[16], clips[16], master, masterClips}` (peaks in 0..1 but **can exceed 1**, so clamp) and `{channels: 8, length: 1024, sampleRate, samples}` (one Float32Array, channel c at c·1024). **`ENGINE_PROTOCOL`** (2026-11-20) must equal the processor's: it is echoed in `ready` (a mismatch is a console warning — a stale cached processor otherwise drops unknown messages without a word) and is in the processor and wasm URLs as a cache key, so **bump both whenever either side's messages change**. Caddy and `server.py` send `Cache-Control: no-cache`; Chrome's worklet module fetch ignores hard reload and DevTools' Disable cache, so without it returning users ran a new page against an old processor.
- `html/synth/midi-devices.js`: device profile table + `detectDeviceType(portName)`; see the profiles entry above. Pure data/regex, no DOM, no MIDI.
- `html/synth/midi-manager.js`: Web MIDI singleton, same shape as audio-manager. **Clock out** (`sendClock`, persisted, default off; `clockStart`/`clockColumn`/`clockStop`): 24 PPQN = six clocks per column, scheduled per column as one timestamped batch off a start-anchored base so worker jitter never reaches the device; Song Position + Continue when starting anywhere but the top; stopped by `panic()`. Independent of `outputMode`. **Clock in** (`syncToClock`, persisted, default off): the input listener hands status ≥ 0xF8 to `handleRealtime` first; `subscribeClockIn` emits start/continue/stop/column(rawCol, every sixth clock from Start)/sync; `getExternalBpm()` is a trailing mean over 24 periods, reset by a 2 s gap. **`sendClock` and `syncToClock` are one choice, not two** — setting either clears the other (and becoming a slave stops a running clock-out), `initFromStorage` repairs a both-on state left by an older build with sync winning, and the `!syncToClock` term in `isClockOutEnabled()` stays as an invariant now unreachable through the setters. They were independent until 2026-11-01, and the result was clock-out ticked and silently inert whenever sync had been left on. Holds the persisted `deviceType` ('auto' or a profile id) and resolves it via `getDeviceProfile()`; `receiveBank`/`sendBank` consult the profile. Access is requested only on demand and never at import time — except `resumeIfEnabled()`, which app.js calls from `initMidiUi()`: once a grant has been held (persisted `enabled` flag, set by any successful `requestMidi`) later loads re-request at the tier `auditionEnabled` needs; the browser remembers the permission so there is no prompt. A silent failure leaves the state `closed`, never `denied`. Two permission tiers: `requestMidi({sysex:false})` for notes, `requestMidi({sysex:true})` for bulk dumps — the upgrade re-prompts and swaps the `MIDIAccess`, so `attachInputListener()` re-binds the input handler by object identity, and a generation counter stops an older in-flight request clobbering a newer grant. Port selection persists to localStorage by id **with a name fallback** (ids are not stable across sessions). `panic()` = CC 120 + CC 123 on all 16 channels; called on emergency stop, output change, `pagehide` and tab-hide. `receiveBank`/`sendBank` are the real SysEx transport (see syx-builder). Test seams: `_reset()`, `_getAccess()`. **Note output:** `outputMode` (internal/midi/both), `slotChannels[8]` (slot → MIDI channel, identity default), `playNoteOut()`/`stopNoteOut()`/`releaseAllOut()` with an `outNotes` map keyed `"channel:midi"`. `isInternalEnabled()` returns true when MIDI-only is selected but no device is reachable — the app must never go silent because a cable was unplugged. **Output latency:** a persisted setting (`getOutputLatency`/`setOutputLatency`, default 317 measured against a Volca FM, max 1000) added to every note-path timestamp by `sendAt()`, the single send helper; SysEx is unstamped. `panic()` sweeps twice, now and at `+latency`. `playLatencyProbe(midi, {durMs, voiceData, onWire})` is the calibration tick for the settings modal.
- `html/components/midi-panel.js`: MIDI settings modal, laid out **by signal direction**: enable, **device type** (with profile notes), then an `Input` section (input select, input channel, sync to external clock) and an `Output` section (output select, device channel, output mode, slot map, send MIDI clock, **output-latency slider + flashing test-tone calibrator** fed by `opts.playTestNote`/`prepareTestNote`/`testVoiceData` from app.js, audition, panic). `section(title)` builds each; the headings are `h4.midi-section-title`, deliberately not `label`s — e2e finds selects by `.midi-field:has(label:text-is("Output"))`. The two clock boxes are the two halves of one choice and live one per section; `refreshClockBoxes()` reads both back from midi-manager (never from each other) and raises `.midi-clock-warning` when clock out is on with no output port, the one remaining way to tick it and get nothing. Also `sendBankToDevice()` — the guarded confirm → optional backup → send flow. A failed backup aborts the send; it never falls through to "proceed anyway". Transport is real since Phase 4; the backup step uses `receiveBank`.
- `html/synth/transport.js`: **the clock**. Also drives MIDI clock out when it is switched on — `clockStart` on play/record, `clockColumn` first thing in `onTick`, `clockStop` on stop; it imports midi-manager directly and never asks whether a device is listening. **Or follows one:** with sync on, Play/Record only **arm** (`armed`, `pos.waiting`, worker ticks ignored); the device's Start/Continue runs it (Start from the top, Continue from `lastCol` — Song Position is ignored by decision), its columns are `onTick(rawCol)`, its Stop pauses but leaves it armed, our Stop disarms. `effectiveBpm()` (the device's measured tempo when known) times notes and rides in `pos.bpm`. Sole subscriber to the tick worker; owns mode (`song`/`pattern`, persisted), play/stop/record, sequence rebuilds (`refresh()` after every edit — the rebuilt **Player** restores the old one's `snapshot()`, else the next tick seeks), and the position broadcast both editors draw from (`col`, `sectionCol`, `edit`, `seam`, `heads`). **Firing and locating are the Player's** (2026-11-17, see `html/synth/player.js`): each tick the transport seeks the Player if the worker count is not `nextRaw`, logs `player.positions()` into the `takeLog` while recording, `tick()`s it and sends the typed events through the one `note-output` (`fire(events, stale, at, early)` — offs always, ons unless stale, humanized ons via `setTimeout` from the tick's due time, cancelled by `startGen` on Stop). **`refresh()` also pushes the tempo** (`retempo()` → `opts.tempoWorker`), because BPM is one of the things an edit can change and the worker is told its rate once at start; it is the entry point both BPM inputs already reach (the roll's directly, the Song tab's via the session subscription), and a no-op while stopped or armed. **Pattern mode is the song confined to one placement of the edited pattern** (one pattern length, other tracks audible inside it); the placement is the one nearest `songPos` — the last song column played, or where `setSongPosition()` parked it — via `patternPlacements`/`nearestPlacement`; a pattern placed nowhere falls back to `createPatternSequence`. `play({mode})` and `startRecording({mode})` switch (and persist) the scope first. **Accompaniment** (`getAccompany`/`setAccompany`, persisted under `openpatches_transport_accompany`, default on) is orthogonal: in pattern mode it passes `onlyTrackId` to the song sequence so only the edited track sounds. It changes what sounds, never the loop, so it applies mid-take without stopping. Positions carry `songCol` (-1 only for the lone-pattern loop) and `edit` is placement-relative. Recording in pattern mode goes through the song path of `mapRecordColumn`. `mapRecordColumn(absCol, slot?)` maps a recorded column onto a pattern (`{patternCol, clipId}` / `{fresh:true}` / `null`): without `slot` the **edit target's** track, at the row its head had at that tick (`takeLog`), the nominal column when there is no entry. Created by the roll unless one is passed in.
- `html/synth/player.js`: **the Player** — one head per track with a clip in the scope (section range, one pass of a piece part, or the pattern-mode window). Heads walk one row per tick; at the **exact** end of a track's last clip a head wraps to the scope's first row and is `looped`; no clip in scope → no head. **Transition vote**: a head on its last row, unlooped, while every other is looped, stopped or on its own last row; `break` decides it; all stopped ends it. Then every head → row 0 of the next scope (next pass/part, or the same Section), looped/stopped cleared, `seam` on that tick, every sounding note flushed as offs ahead of row 0's ons. **One row ahead**: `tick()` returns `{col, events, seam, early}` for the armed row then advances and arms the next; `start(col)` replays the walk from the top (commands included) — no notes gathered, nothing early; `snapshot()`/`restore()` hand the state to a rebuilt Player; `adopt()`/`sounding()` the notes out. Typed events: `on` (with `vel`, `dur` in ticks, `offset` in ticks, `early`) and `off`; the sounding registry counts **real ticks**. **Speed**: a head holds each row for `seq.ticksPerRow(trackId)` ticks (`phase`), fires the row on its first tick with `dur` scaled, and counts as on its last row only on that row's last tick; `col()` wraps at the scope's range. Commands read at arm time (`seq.commandAt`): jump/back/skip move the next step (backwards or past the end = loop), stop rests the head, break votes. Humanize per note from a mulberry32 PRNG over (track, row, `passes` since start, `seed`). `positions()`/`locate()`/`where()` for the views. Position state is never stored or synced.
- `html/synth/note-output.js`: the one output the transport sounds through — `noteOn(ev, durMs, voiceData)` calls `playNote` with `sustained: true` (the nominal duration is the chain's safety net) and keeps the stop it returns (promise-aware: an off before the stop lands runs it on arrival); `noteOff`; `allOff` on Stop. A second on for a sounding slot-and-pitch replaces the entry.
- `html/synth/tracker-commands.js`: the effects column's registry — stored letter (FT2's where FT2 has the effect: `B` jump, `D` break; ours: `R` back, `K` skip, `S` stop), human-readable `name`, `ft2` origin, `help`; `commandByLetter`, `commandByName` (either spelling), `describeCommand` for the status line. Unknown letters are stored and ignored.
- `test/golden-capture.js` + `test/golden/*.json` + `golden-playback.test.js`: the Player's phase-0 goldens — today's sequencers per column over twelve fixtures (`today`), the mixed-length ones with the loop-rule target (`player`, from a reference walk). Regenerate with `npm run golden:update` (the golden test run with `UPDATE_GOLDENS=1`: it writes instead of comparing) only when a playback change is intended, and say so in the commit. There is deliberately no script under `test/`: `node --test test/` runs every `.js` file there, and the old `test/golden/update.js` rewrote the goldens on every run. `player.test.js` drives the Player over the same fixtures.
- `html/synth/section-sequencer.js`: pure sequencer core — what starts at column N, on which slot. The **project** supplies tracks and the pattern library, the **section** supplies clips and the loop. `createSectionSequence(project, section, {range, onlyTrackId})` and `createPatternSequence(pattern, slot)` share one interface (`length`, `range`, `columnForTick`, `eventsAt`, `locate`). Patterns are **snapshotted** (a tick must never read a store); mute/solo are read **live** via `audibleTrackIds`, which wraps project-model's `audibleTracks` so the scheduler and the mixer are the same function. The sequence's `range` is still rounded to the **bar** (the nominal length the piece layout and `columnForTick` use); the Player ends a track at its clip's exact end (`tracks()`), reads a row's command live (`commandAt`), and `eventsAt(col, trackId)` filters to one track and carries the track's live `humanize`. Events and `locate` are in **rows**, never scaled by speed; `ticksPerRow(trackId)` reads the track's speed (`track.divider`) live for the Player. `patternPlacements(project, section, patternId)` (one per repeat) + `nearestPlacement` are how pattern mode picks its window.
- `html/synth/tick-worker.js`: Web Worker heartbeat for pianoroll. Atomics.wait path (SharedArrayBuffer) for zero-CPU sleeping, setTimeout fallback. Absolute targeting (`anchorAt + (col - anchorCol) * msPer`), spin for sub-ms precision. Start/stop via a generation counter in shared memory (`Int32Array[0]`): app.js `startTickWorker`/`stopTickWorker` bump it + `Atomics.notify`; a loop exits when the counter moves, and a `start` whose `gen` is outdated is ignored. Always start through `opts.startWorker`, never raw `postMessage`. Worker stays alive for reuse. **Live tempo** (`Int32Array[1]`, milli-BPM — formerly the reserved slot): `setTickWorkerTempo` in app.js stores it and notifies; the fallback path takes a `{type:'tempo'}` message instead. It cannot be a message on the Atomics path — that loop blocks in `Atomics.wait` and never returns to its event loop, so a `postMessage` sits unread until the transport stops. A change **re-anchors**, it does not restart: the grid is recomputed from the last tick emitted, so emitted ticks keep their timing, pending ones move, and `rawCol` keeps counting. Gotcha when editing either loop: recompute the target *after* waking and *before* the precision spin, or a tempo drop is spun through at the old, shorter interval and the tick fires early.
- `html/synth/piece-render.js`: the piece without the clock, for File → Export Piece to .WAV. `pieceJob()` → timed notes, sounds, volumes and effects as plain data, from the same sequence, Player and tempo as playback; `renderPiece()` → 16-bit samples. `piece-worker.js` runs it with an engine of its own; `components/piece-export.js` is the dialog.
- `html/synth/dx7-synth.js`: Batch waveform rendering only (main thread WASM). No realtime synth code.
- `html/components/patch-menu.js` / `recent-patches.js`: the recent patches under a DX7 strip's name.
- `html/components/kit-panel.js`: the drum kit's pads and knobs, `createKitEditor()`, shown in the Edit pane by the Mixer's spanner.
- `html/synth/perc-params.js`: a drum kit — its drums, keys, names, knobs, `DEFAULT_KIT`, `createKit()`, `kitBytes()`. Mirrors `msfa-engine/src/perc_params.h`.
- `html/synth/dx7-processor.js`: AudioWorkletProcessor wrapping MSFA DX7 engine. Ring buffer (~300ms lookahead) for audio stability. Handles `voice-snapshot`, `midi`, `patch`, `play-samples`, `channel-volume`, `reinit` messages. MIDI logging via `logMidi` no-op (override to enable). `meters` / `scope` on-off messages: metering is read after `process()`'s output (the master, exactly what is heard) plus `read_channel_meters()` (per channel, ~12 ms ahead because of the ring's lookahead — not worth correcting); `captureScope(n)` must run **right after every `render_audio()`** (fill loop and underrun path), because the next render overwrites the engine's single capture. The real processor class runs under node:test given just `AudioWorkletProcessor`, `registerProcessor` and `sampleRate` (`test/processor-meters.test.js`).
- WASM: `html/synth/wasm/msfa.wasm`, built by `Makefile.msfa` from **`/home/alex/Projects/msfa-engine`** (separate git repo: `src/` is the engine, `targets/wasm/msfa_bridge.cpp` is the AudioWorklet adapter). `external/msfa-wasm/` is a **stale copy that no build reads any more** — deletion candidate, and `CREDITS.md` still names it. Binary fetched on main thread, passed to AudioWorklet via `processorOptions`. Static buffers: `get_patch_buffer()`, `load_voice_from_buffer()`. Voice stealing with 64-sample fade-out. **16 channels, 16 voice slots, 32 notes of polyphony shared by all.** Channels 0–7 are the Mixer's and the only ones through the effects rack (`FX_CHANNELS` = 8; 8–15 are summed dry via `fx_rest_`); 15 is the preview; **8–14 are unused**. The rack's chain is delay → drive → bitcrush → compressor → reverb send, with **one shared delay bus** (time and feedback are rack-wide; a track's `delayMix` says whether it takes part at all, since a device with ~511 KB cannot have eight of them) and one ducker. `read_channel_meters()` → 32 int32s (16 peaks, then 16 clip counts) since the last call, which clears them; full scale is `1 << 28`. `get_channel_samples()` is **post-effects** for 0–7 where the rack runs (`FxRack::ChannelOut`), without the shared reverb return or the global filter. `init_engine(sr)` once per instance (builds LUTs, sets volumes); `reset_engine()` before every offline render — **re-initialises the one static SynthUnit in place** (`Reset()`: zeroes the object, rebuilds the constructor's invariants, placement-new of `filter_` because `ResoFilter` is polymorphic) and clears the MIDI ring buffer, so renders stay independent and the engine holds **no heap at all**: it never deletes and recreates the object. The main-thread renderers (`dx7-synth.js`, `audio-manager.js` offline path) each hold their own instance.

**Layout (CSS Grid):**
- `#page-content`: CSS grid, `grid-template-rows: 1fr 1fr`, `height: calc(100vh - header - footer)`. Top half: night-sky, bottom half: piano dock.
- `#night-sky`: CSS grid (`grid-template: 1fr / 1fr`), `overflow: auto`. Background, border, and border-radius applied directly. `pointer-events` managed on children.
- `#piano-dock`: `overflow: auto`. Tab bar + active panel.
- Phones (what is one: `components/phone.js`). Sideways: a rail of tabs on the left, one line at the top, every view the rest of the screen (the last block of style.css). Upright: `#page-content` is `display: block`. `#piano-dock` is `position: fixed`, full-screen below header. Icon-only tabs (labels in `title`), opening on Patches. Hamburger menu. The song editor stacks palette over grid.

**MSFA DX7 synth architecture (multitimbral):**
- 16 MIDI channels, 32 patch slots, 16 polyphonic voices, 16 LFOs.
- Fixed channel→slot mapping: channel N always reads from slot N. Set at init via `ProgramChange(ch, ch)`.
- `SetVoice(slot, data)` → `memcpy` into `patch_data_[slot*128]` + `UnpackPatch` into `unpacked_patch_[slot]` + LFO reset. Channel uses new patch immediately on next note-on.
- Default patch: silent INIT (all output levels 0). All 32 slots initialized with it.
- Note-on reads `unpacked_patch_[cmd_ch]` where `cmd_ch = MIDI_status & 0x0f`.
- VoiceBank → synth via `sendVoiceSnapshot(entries)`: worklet receives `voice-snapshot` message, loops `loadPatch(data, slot)` per entry. No ProgramChange needed. Volumes are sent as **`entry.effectiveVolume ?? entry.volume`** — the Mute/Solo-folded value. Sending the raw fader value would let the next unrelated bank change silently un-mute a channel.
- Preview: offline render on main thread (`offlineWasm`) + sample injection into worklet (`play-samples` message).
- Realtime preview (`playNoteRealtime`) uses the dedicated preview slot/channel 15 — never slots 0-7, which belong to the VoiceBank.
- Pianoroll playback: `playNoteOnChannel(channel, midi)` via worklet `send_midi(0x90 | ch, ...)`. Channel = VoiceBank array index.

**Deploy:** Docker via `deploy/Dockerfile` + `deploy/docker-compose.yml`. Caddy reverse proxy for static files + API proxy to fmguessr server. COOP + COEP headers enabled for SharedArrayBuffer support. `index.html` comes from the project folder, mounted whole as `/project`, by one fixed route: mounted by itself it stayed the old file whenever it was replaced (2026-12-28). `docker-compose.yml` and `Caddyfile` go out together; the Caddyfile is still a single file, so after changing it restart the container. Its `*:80` answers one-word hosts only: test with `localhost`, not `127.0.0.1`.
