# OpenPatches API Contract

The OpenPatches frontend communicates with the fmguessr inference server via REST API. All endpoints accept/return JSON unless noted. Errors are always `{"error": "message"}` with appropriate HTTP status codes.

Always the page's own address. Caddy passes `/api/` on to the server in production; in development `server.py` does, to `localhost:8080` (or `FMGUESSR=host:port`).

---

## POST /api/probe

Fast audio analysis without running the full matching pipeline.

**Request:** `multipart/form-data` or raw `audio/wav` body (max 800 KB)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `file` | file | yes (multipart) | WAV audio file |
| `note` | string | no | MIDI note hint ("C4" or "60") |
| `attack_ms` | float | no | Override attack time |
| `decay_ms` | float | no | Override decay time |
| `sustain_level` | float | no | Override sustain (0-1) |
| `release_ms` | float | no | Override release time |
| `gate_ms` | float | no | Override gate duration |
| `brightness` | float | no | Override brightness (0-1) |
| `harmonicity` | float | no | Override harmonicity (0-1) |

**Response (200):**
```json
{
  "attack_ms": 12.5,
  "decay_ms": 200.0,
  "sustain_level": 0.6,
  "release_ms": 300.0,
  "gate_ms": 500.0,
  "note_on_ms": 0.0,
  "note_off_ms": 500.0,
  "f0_hz": 261.63,
  "f0_confidence": 0.95,
  "midi_note": 60,
  "root_note": "C4",
  "brightness": 0.7,
  "harmonicity": 0.3,
  "spectral_centroid_hz": 1200.0,
  "f1_hz": 600.0,
  "f2_hz": 1200.0,
  "f3_hz": 2400.0,
  "seen_before": false,
  "best_match": {
    "name": "PIANO 1",
    "distance": 0.05,
    "algorithm": 5,
    "feedback": 3
  }
}
```

---

## POST /api/match

Submit a WAV file for full matching pipeline (GA + ML). Returns a job ID for async polling.

**Request:** `multipart/form-data` (max 800 KB)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `file` | file | yes | WAV audio file |
| `note` | string | no | MIDI note hint |

**Response (202):**
```json
{
  "job_id": "job_1710000000_123456",
  "status": "queued",
  "queue_position": 1,
  "status_url": "/api/status/job_1710000000_123456"
}
```

**Errors:** 400 (bad input), 405 (wrong method), 413 (too large), 429 (queue full)

---

## GET /api/status/{jobID}

Poll job progress and retrieve results.

**Response (200):**
```json
{
  "job_id": "job_1710000000_123456",
  "status": "completed",
  "progress_percent": 100,
  "phase": "Done",
  "root_note": "C4",
  "midi_note": 60,
  "f0_hz": 261.63,
  "best_distance": 0.035,
  "syx_url": "/exports/job_xxx/bank.syx",
  "matches": [
    {
      "rank": 1,
      "algorithm": 5,
      "feedback": 3,
      "distance": 0.035,
      "wav_url": "/exports/job_xxx/match_1.wav",
      "voice_data": "base64..."
    }
  ],
  "timbral_matches": ["..."],
  "full_matches": ["..."],
  "formant_matches": ["..."],
  "favorites": ["..."]
}
```

Status values: `queued`, `processing`, `completed`, `failed`

**Errors:** 400 (missing ID), 404 (not found)

---

## POST /api/play

Render a DX7 patch to WAV for preview playback.

**Request:** `application/json`
```json
{
  "voice_data": "base64...",
  "note": 60,
  "duration_ms": 1000
}
```

Either `voice_data` (base64 128-byte patch) or `syx_url` + `slot` must be provided.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `voice_data` | string | one of these | Base64-encoded 128-byte DX7 patch |
| `syx_url` | string | or this | Path to .syx bank file |
| `slot` | int | with syx_url | Patch slot (0-31) in bank |
| `note` | int | yes | MIDI note (0-127) |
| `duration_ms` | int | no | Duration in ms (default: engine default) |

**Response (200):**
```json
{
  "wav_url": "/exports/play_1234567890/play.wav"
}
```

**Errors:** 400 (invalid JSON/bad params), 405 (wrong method)

---

## POST /api/morph

Morph one DX7 patch toward another, optimizing spectral distance.

**Request:** `application/json`
```json
{
  "source_data": "base64...",
  "target_data": "base64...",
  "note": 60,
  "ratio": 0.5
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `source_data` | string | yes | Base64-encoded 128-byte source patch |
| `target_data` | string | yes | Base64-encoded 128-byte target patch |
| `note` | int | no | MIDI note (default: 60) |
| `ratio` | float | no | Target distance ratio -1.0 to 1.0 (default: 0.5) |

**Response (200):**
```json
{
  "voice_data": "base64...",
  "syx_url": "/exports/morph_xxx/morphed.syx",
  "wav_url": "/exports/morph_xxx/morphed.wav",
  "source_dist": 0.05,
  "morph_dist": 0.03,
  "ratio": 0.5,
  "alpha": 0.6,
  "iterations": 42
}
```

**Errors:** 400 (invalid JSON/missing fields/bad base64/wrong size), 405

---

## POST /api/voice

Extract raw voice data from a .syx bank file.

**Request:** `application/json`
```json
{
  "syx_url": "/exports/job_xxx/bank.syx",
  "slot": 0
}
```

**Response (200):**
```json
{
  "algorithm": 5,
  "feedback": 3,
  "voice_data": [128 byte values...]
}
```

**Errors:** 400 (invalid JSON/bad slot), 404 (file not found), 405

---

## POST /api/export-syx

Export selected patches as a downloadable .syx bank file.

**Request:** `application/json`
```json
{
  "name": "My Bank",
  "patches": [
    {
      "voice_data": "base64...",
      "name": "PIANO 1"
    },
    {
      "syx_url": "/exports/job_xxx/bank.syx",
      "slot": 3,
      "name": "BASS 1"
    }
  ]
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | no | Export filename (without .syx) |
| `patches` | array | yes | 1-32 patches |
| `patches[].voice_data` | string | one of these | Base64 128-byte patch |
| `patches[].syx_url` | string | or this | Source .syx path |
| `patches[].slot` | int | with syx_url | Slot in source bank |
| `patches[].name` | string | no | Patch name (10 chars max) |

**Response (200):**
```json
{
  "syx_url": "/exports/export_xxx/patches.syx",
  "count": 5
}
```

**Errors:** 400 (invalid JSON/bad patches), 405

---

## GET /api/health

Server health check.

**Response (200):**
```json
{
  "status": "ok",
  "queue_length": 0,
  "max_queue": 5,
  "model_loaded": true,
  "codebook_loaded": true
}
```

---

## Accounts and shared projects

There only if the server runs with `-db <file>` (SQLite); without it these answer 404. An account is a code of six random words, with a name if its user has chosen one. Requests that need one carry `Authorization: Bearer <token>`.

| Request | Account | Does |
|---------|---------|------|
| `POST /api/account` | | Makes an account: `{"code": "six words …", "token": "…"}`. The code is never shown again; the server keeps a hash. |
| `GET /api/account` | yes | `{"declared", "alias", "color"}`: whether the account has declared to be responsible for what it shares, and the name and colour others see (`""` = none chosen). For the account of whoever runs the server also `"reports"`, how many are open |
| `PUT /api/account` | yes | `{"alias", "color"}`, a name of up to 24 characters and `#rrggbb`. 204. 409 = that name is reserved for somebody else |
| `DELETE /api/account` | yes | Deletes the account with everything it has shared and saved. 204 |
| `POST /api/login` | | `{"code": "…"}` → `{"token": "…"}`. Case and punctuation don't matter. 400 names a word no code has, 401 = no such account. |
| `POST /api/logout` | yes | Ends the token. 204. A token unused for a year ends by itself. |
| `GET /api/shared` | for `mine` and private items | Newest first: `{"items": […], "more": false}` |
| `GET /api/shared/tags` | for private items | The most used tags: `{"tags": [{"tag": "bell", "count": 3}]}` |
| `GET /api/shared/<id>` | for private items | The document |
| `POST /api/shared` | yes | Publishes `{"name", "author", "tags", "doc", "declare"}`; 201 with the item. `"declare": true` is the user's declaration to be responsible for what they share; the server keeps its date, and refuses to publish without one (403). `"private": true` instead saves it for the owner only: no declaration needed, and for anybody else it does not exist (404) |
| `PUT /api/shared/<id>` | owner | The same body, a new version under the same id. It cannot turn something private public or the other way round (404) |
| `DELETE /api/shared/<id>` | owner | 204 |
| `GET /api/synced` | yes | The account's synced projects, last changed first: `{"items": [{"id", "name", "version", "modified", "size"}]}` |
| `GET /api/synced/<id>` | yes | The same with the `doc` |
| `PUT /api/synced/<id>` | yes | `{"name", "base", "modified", "doc"}` → the item with its new `version`. `base` is the version it was made from, `""` for a project that is not there yet. If the current one is another, nothing is stored: 409 with that `item`. 404 if it has been removed. |
| `DELETE /api/synced/<id>` | yes | 204 |
| `POST /api/report` | | `{"text", "item"}`: a message of up to 2000 characters to whoever runs the server, about the shared item with that id or, without `item`, about anything. 201 with `{"code": "ABCD-…"}`, which opens the answer and is never shown again. 503 = too many are waiting |
| `POST /api/report/answer` | | `{"code"}` → `{"item", "text", "answer", "created", "closed"}`, where `item` is a name; no `answer` = none yet. 404 = no such message, or closed more than 90 days ago |
| `GET /api/codebook` | the server's own | Searches the voices the server matches with: `q` (every word has to occur in the name or a tag), `limit` (24, at most 100) and `offset`. `{"items": [{"id", "kind": "patch", "name", "tags", "voice_data"}], "more": false}`. 403 for all accounts but one, which is set with `-codebook-for` |

Whoever runs the server can take a shared item down (`server moderate` on the machine; there is no request for it). For everybody else it does not exist any more; its owner still gets it, with `"removed": "the reason"`, and can delete it. A new version of it is refused with 451, and so is anything for everyone that contains a voice which has been blocked, whatever its name.

Synced projects are apart from the shared items: only their account sees them, under the project's own id. `modified` is when the user last changed it, in ms.

`GET /api/shared` takes `q` (every word has to occur in the name, the author or a tag), `tag` (repeatable, all have to be there), `kind` (`project`, `container` or `patch`), `mine=1`, `limit` (24, at most 100) and `offset`.

An item:

```json
{
  "id": "k3v9q2m7xw4a",
  "kind": "project",
  "name": "Night Drive",
  "author": "Ann",
  "tags": ["slow", "synthwave"],
  "summary": {"bpm": 120, "sections": 2, "tracks": ["Bass", "Kit"]},
  "size": 42393,
  "created": 1798314036989,
  "updated": 1798314036989,
  "mine": true
}
```

A private item has `"private": true` as well. The summary of a container is `{"count": 32, "patches": ["Bell", …]}`, with the first 16 names.

A document is what `project-io.js` writes to disk (`"kind": "openpatches.project"`), or `{"kind": "openpatches.patch", "schemaVersion": 1, "patch": {"name", "voice_data"}}` with 128 bytes in base64, or `{"kind": "openpatches.container", "schemaVersion": 1, "container": {"name", "patches": [{"name", "voice_data"}]}}` with 1 to 128 of them. The server drops a project's `jobs`, which name the user's recordings, and refuses a project in which nothing sounds, unless it is private.

Limits: 4 kB for a patch, 64 kB for a container, 512 kB for a project (413; the server stops reading a longer request); 200 items, 200 synced projects and 20 MB per account, 1 GB together (507 when full); per address 5 new accounts an hour, 10 logins in ten minutes, 60 uploads, 300 syncs and 5 reports an hour, 20 looks at an answer in ten minutes (429).

---

## Static File Routes

| Route | Description |
|-------|-------------|
| `GET /` | Serves `index.html` |
| `GET /html/*` | Serves static frontend files |
| `GET /exports/*` | Serves generated files (WAV, SYX) |

---

## Error Format

All errors return JSON with an `error` field:

```json
{"error": "human-readable error message"}
```

HTTP status codes: 400 (bad request), 401 (log in first), 404 (not found), 409 (changed in another place), 405 (method not allowed), 413 (payload too large), 429 (rate limited), 500 (server error), 507 (no room left).
