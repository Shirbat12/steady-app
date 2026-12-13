# Steady import format (`steady.v1`)

Instinct (the owner's coach app) writes a JSON file in this format; the owner imports it in Steady (Plan tab → Import). Steady shows a preview of what is new or changing and applies nothing until the owner confirms.

Give this whole document to Instinct when asking it for a file. Examples: `docs/examples/week.json`, `docs/examples/notes.json`.

## Rules for every file

- UTF-8 JSON, one object. Hebrew (or any language) is fine in text fields.
- **Units are in the field names**: `_km`, `_min`, `_s`, `_kg`. Numbers are plain JSON numbers (`5`, `5.5`), never strings (`"5k"`, `"30 min"`).
- **Dates** are calendar dates `YYYY-MM-DD` (no time zone). `generated_at` is a full date-time with offset, e.g. `2026-12-13T18:30:00+02:00`.
- **Unknown fields are refused**, so typos and wrong units are caught (`distance_miles` is an error, not ignored).
- Text fields have length limits (below) so a mistake can't fill the app with noise.

## Envelope

| Field | Required | Notes |
| --- | --- | --- |
| `format` | yes | Always `"steady.v1"` |
| `source` | yes | Who made it, e.g. `"Instinct"` |
| `generated_at` | yes | When the file was made (date-time with offset). Steady warns if it is older than the file already applied for that week |
| `week` | one of `week` / `notes` | The plan for one week |
| `notes` | one of `week` / `notes` | Coach Notes: feedback on done workouts and suggestions |

## `week`

| Field | Required | Notes |
| --- | --- | --- |
| `start` | yes | The Monday of the week |
| `summary` | no | Up to 300 characters, shown above the week |
| `sessions` | yes | 0 to 21 sessions. An empty list means "this week has no sessions" (all removed, after confirmation) |

The file is the **whole** week: a session that was in Steady's week but is missing from the file is shown as *removed* in the preview.

### Session

| Field | Required | Notes |
| --- | --- | --- |
| `id` | yes | Instinct's stable id for this session, 1-80 characters of `A-Z a-z 0-9 . _ : -`. **Keep the same id when the session changes**, so Steady shows it as changed rather than removed + added |
| `date` | yes | Inside the week (`start` to `start` + 6) |
| `type` | yes | `run`, `strength`, `pilates`, `yoga` |
| `title` | yes | Up to 80 characters |
| `duration_min` | yes | Whole minutes, 5-300 |
| `start_time` | no | `HH:MM` (24 h) |
| `intensity` | no | `easy`, `moderate`, `hard` |
| `notes` | no | Up to 500 characters: purpose, instructions |
| `run` | runs only, required | See below |
| `exercises` | strength only, required | 1-15 exercises, see below |

### `run`

| Field | Required | Notes |
| --- | --- | --- |
| `kind` | yes | `easy`, `recovery`, `long`, `tempo`, `intervals`, `race` |
| `distance_km` | yes | 0.5-60 |
| `target` | no | Up to 120 characters: pace, heart rate or effort, e.g. `"5:45-6:05 /km"` |
| `structure` | no | Up to 300 characters, e.g. `"10 min easy, 6 x 400 m @ 5k pace w/ 90 s jog, 10 min easy"` |

### Strength exercise

| Field | Required | Notes |
| --- | --- | --- |
| `name` | yes | Up to 80 characters. Matched to Steady's exercise library by name when possible (for demos and cues) |
| `sets` | yes | 1-10 |
| `reps_min`, `reps_max` | one of reps / `duration_s` | Whole numbers 1-50, `reps_min <= reps_max` (equal for a fixed number) |
| `duration_s` | one of reps / `duration_s` | For timed exercises (plank), 5-600 |
| `load_kg` | no | 0-300; leave out for bodyweight |
| `rest_s` | no | 0-600 |
| `notes` | no | Up to 200 characters |

## `notes` (Coach Notes)

A list of 1-20 notes. Notes never change the plan: a suggestion stays a suggestion until the owner adds it.

| Field | Required | Notes |
| --- | --- | --- |
| `id` | yes | Stable id; importing the same note again is skipped |
| `about` | yes | The workout the feedback is about: `{ "date": "YYYY-MM-DD", "session_id": "<Instinct session id>", "type": "run" }` (`session_id` and `type` optional) |
| `language` | yes | `he`, `en`, ... (2-5 letters). Hebrew is shown right-to-left |
| `feedback` | yes | Up to 2000 characters |
| `suggestion` | no | A proposed next session, same shape as a week session. Its `date` must be after `about.date` |

## What Steady checks on import

Refused (file not imported, with the exact field path):
- Wrong `format`, missing fields, unknown fields, wrong types or units, values out of range.
- Dates that are not real dates, a `week.start` that is not a Monday, sessions outside the week.
- Duplicates: the same session id twice, or two sessions with the same date, type and title.

Shown in the preview for review (the owner decides):
- **Kept automatically**: sessions already done, partly done or skipped are never changed or removed by an import.
- **Your edit**: sessions changed by hand in Steady since the last import keep the hand edit unless the owner ticks "use Instinct's version". Same for sessions dated in the past.
- **Big jumps** (flags, never blocks): weekly running distance more than +10% over last week, a long run beyond the bigger of +10% / +1.5 km over the longest run in the last 3 weeks, more than 2 hard runs or hard runs on consecutive days, strength loads above the usual step over the heaviest logged load, total training time more than +30%. Thresholds are the owner's limits in Settings.
- **Check units**: a run whose pace is faster than 3:00 /km or slower than 12:00 /km (usually a miles/km or seconds/minutes mix-up).
- **Older file**: `generated_at` earlier than the file already applied for that week; **same file**: already imported.
