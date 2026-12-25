# TODO.md

Project backlog. Parent tasks with nested subtasks; `[ ]` pending, `[x]` done,
`[-]` superseded. Starting a parent task moves it into SESSION.md.

## Project

### Transcribe a recording into tracks and patterns (next, user 2026-12-25)

Drop in a recording, get notes as patterns (which also export as MIDI), later
one track per instrument with a matched patch, drums as one kit track. Now
ahead of MIDI import P2, so the step from notes to patterns is built here and
MIDI import reuses it. Runs in fmguessr as its own endpoint, `/api/transcribe`,
beside the matcher and the pitch detector. Licences: Basic Pitch (Apache 2.0)
is allowed as a helper, MuScriptor (non-commercial) is not.
- [ ] **P0 — trial, no interface**: about 20 short pieces rendered from known
  notes (1, 2 and 4 instruments) plus real phone recordings; count right,
  missed and invented notes, drums separately. The numbers decide on the rest.
- [ ] **P1 — whistle a melody**: one pattern on a chosen track, tuning evened
  out, a preview with the tempo; then one recorded instrument, patch matched.
- [ ] **P2 — several instruments and drums**: a track, patch and pattern each;
  drop and merge in the preview.
- [ ] **P3 — whole pieces**: repeats, clips and sections, shared with MIDI
  import P4.

### Tracker (agreed 2026-11-07)

Phases 1–3 (model, view, editing) are done (CHANGELOG 2026-11-07; SESSION.md
has what must not break).
- [ ] **Phase 4 — Mobile** (later): tap-to-cursor. Phones open on Patches
  until then; desktop opens on the Tracker.
  - [x] The on-screen keyboard follows the tab, so a played key enters at the
    cursor on a phone too (CHANGELOG 2026-11-19) — the entry pad, for now.

### Collaborative editing (agreed 2026-11-10)

M1–M4 and M3-1/M3-2 are done (CHANGELOG 2026-11-12; SESSION.md has the
standing shape). Host-authoritative; transport and playback stay local to
each peer.
- [ ] **M3-3 The Go service's relay** (parked by the user 2026-11-12): same protocol as
  the stub — `/api/room/<CODE>?peer=<id>`, forward text frames to the
  room's others, `left` notice on drop; Caddy must proxy the upgrade.
- [ ] **Listen in** — hear what a collaborator hears, as streamed audio.
  Transport stays local to each peer; nothing plays in sync.

### Piece panel follow-ups (parked 2026-11-15)

The Piece panel shipped 2026-11-15 (CHANGELOG). Not started; nothing is decided beyond the one-liners.
- [x] **Repeat count per block** (`Chorus ×2`): done 2026-11-16 (CHANGELOG).
- [ ] **Loop a run of blocks**: Shift-select consecutive blocks and loop that stretch of the piece. Today a loop only works inside one section.
- [ ] **Ruler above the strip**: bar numbers or mm:ss, so the piece reads as time.
- [ ] **Phones**: a layout for the Piece panel. The strip is hidden under 600 px for now; the header and the select row still work.

### Projects online (parked by the user 2026-11-20)

Split off "Projects on the Patches tab" (SESSION.md). Nothing exists for it:
no project endpoint in API.md, the Go server's source is not in this repo,
and the CSP allows `connect-src 'self'` only.
- [ ] **Related public projects** loaded from the internet.
- [ ] Publishing one's own projects (undecided whether it is part of it).

### Ideas

- [ ] **Tracker as the single source of truth** (user, 2026-11-17): the
  Tracker view becomes the one home of timeline events; other views read
  it. Explicitly *not* a sudden pivot — a direction to drift towards.
- [ ] Import and export **MIDI** → moved to SESSION.md (active 2026-11-23).
- [ ] Export (and maybe import) the project as a **Reaper project** (.rpp): tracks, clips as MIDI items, tempo.
- [ ] Per section track configuration.
