# AI Gym Daily Workout Tracking

Product and engineering review · 27 December 2026

## 1. Research Summary

Survey of public product and developer documentation. The data models below describe visible records and documented API objects. Internal storage schemas are [UNKNOWN].

| Competitor | Core functionality and user flow | Observable data model | Integrations and distinctive value |
|---|---|---|---|
| **Strava** | Start, pause, finish and save an activity with a privacy setting. Browse history by date and sport. Strength users can edit exercise details or start a saved template. | Athlete → activity → ordered strength exercises → sets with reps, weight or duration. GPS and sensor metrics apply to supported activities. | Scoped OAuth, webhooks and activity API. Devices and selected partners can supply activity data, including exercise-level strength details where supported. Distinctive value is a shared history for endurance and strength. [Recording](https://support.strava.com/en-us/articles/15402137-how-do-i-record-an-activity-on-strava) · [Strength log](https://support.strava.com/en-us/articles/15401547-strength-training) · [Templates](https://support.strava.com/en-us/articles/18692837-how-do-i-build-my-own-strength-workout-on-strava) · [Developer guide](https://developers.strava.com/docs/getting-started/) |
| **Hevy** | Start a blank workout or routine, add and reorder exercises, log each set, confirm completion and use the rest timer. See and reuse previous values while training. | Workout or routine → exercises linked to exercise templates → sets with load, reps or duration, plus supported set types and optional effort. | Developer API covers workouts, routines and exercise templates. Scoped OAuth and workout webhooks support connected apps. Distinctive value is fast set entry and in-session comparison. [Logging](https://www.hevyapp.com/features/track-workouts/) · [Previous values](https://www.hevyapp.com/features/track-exercises/) · [API](https://developers.hevy.com/) · [Authentication and webhooks](https://developers.hevy.com/authentication) |
| **Fitbod** | Set goals and equipment, review a suggested session, swap movements or adjust prescriptions, then log actual sets and review history. | Profile and equipment preferences → suggested workout → exercise prescriptions and logged sets with reps, load and optional reps in reserve. | Apple Health and Strava connections. Public write API [UNKNOWN]. Distinctive value is using recorded performance and activity to update future recommendations. [Workout generation](https://help.fitbod.me/hc/en-us/articles/360004429814-How-Fitbod-Creates-Your-Workout) · [Exercise details](https://help.fitbod.me/hc/en-us/articles/30721437384215-How-to-Navigate-the-Exercise-Details-Screen) · [Apple Health](https://help.fitbod.me/hc/en-us/articles/360047357794-Apple-Health) · [Strava](https://help.fitbod.me/hc/en-us/articles/360040720154-Strava-Integration) |
| **MyFitnessPal** | Open the daily exercise diary, search or reuse an exercise, enter cardio duration or strength details and save. Mobile also supports reusable multi-exercise routines. | Date → diary entries. Cardio uses duration and energy estimates. Strength records contain sets, reps and weight. Routines group multiple exercises. | Apple Health sync with user permissions. Public write API [UNKNOWN]. Distinctive value is seeing food and exercise in one daily record, with behavior that varies by entry type. [Exercise diary](https://support.myfitnesspal.com/hc/en-us/articles/360032626071-How-to-log-an-exercise-to-your-diary) · [Routines](https://support.myfitnesspal.com/hc/en-us/articles/360036071232-Workout-Routines) · [Apple Health](https://support.myfitnesspal.com/hc/en-us/articles/360032271092-Apple-Health-connection-and-syncing) |
| **Nike Training Club** | Choose a class, self-paced circuit or multi-week program, follow demonstrations and log completion. | Program → workout → prescribed movements and sets or reps. Completed workouts contribute to milestones. A general-purpose performed-set schema is [UNKNOWN]. | Apple Health can receive workouts and permitted metrics. Public write API [UNKNOWN]. Distinctive value is guided execution and completion milestones. [Workout formats](https://www.nike.com/help/a/ntc-info/app) · [Completion and milestones](https://www.nike.com/nl/en/ntc-time-to-move) · [Apple Health](https://www.nike.com/help/a/connect-nrc-health-app/app) |

**Patterns and opportunities.** Fast logging comes from reusing routines and recent values. Useful history keeps session summaries and exercise details accessible from the same timeline. The products surveyed emphasize different parts of that flow. AI Gym can combine private set logging, recovery from interrupted sessions, and a clear distinction between manual entries and user-confirmed camera estimates. Treat this as a product hypothesis to test with users.

## 2. Design Specification

### Architecture

**MVP** covers manual strength and timed exercise logging, reusable routines, dated history, exercise trends and recovery from connectivity loss during logging. Users can log several workouts on one day.

**Diagram description**  
Dashboard and responsive Workout Log → local draft and pending save queue → authenticated Next.js workout API → transactional Supabase Postgres writes → history and progress reads. Supabase Auth supplies identity. The Form Trainer can later send an optional summary into the review screen. The user confirms it before saving. Coach model development and wearable imports are separate work.

### Tech Stack

| Layer | Choice |
|---|---|
| Frontend | Existing Next.js App Router, React, TypeScript and Tailwind. Responsive web and PWA first. Native delivery uses [MOBILE_PLATFORM] and the same API contract. |
| Backend | Next.js Route Handlers, schema validation and transactional session writes. API base [API_BASE_URL]. |
| Identity and storage | Supabase Auth and PostgreSQL with row-level security. IndexedDB stores account-scoped drafts and pending writes. |
| Delivery | [DEPLOYMENT_HOST], [MONITORING_PROVIDER], [DATA_REGION] and [RETENTION_POLICY]. |

[Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers) · [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

### Data Model

| Entity | Attributes and relationships |
|---|---|
| Exercise | UUID, name, primary muscle group, equipment, measurement type, optional owner for private custom entries. Catalog entries are readable by authenticated users. |
| Routine | UUID, owner, title, ordered exercise IDs and per-exercise defaults for sets, reps or time and rest. Starting a workout copies defaults into a draft. |
| Workout session | Client-generated UUID, owner, optional routine ID, title, local workout date, IANA time zone, UTC start/end where known, duration seconds, notes, version, timestamps. |
| Workout exercise | UUID, session ID, exercise ID, label snapshot and order. A session has many exercise entries, including repeated instances. |
| Workout set | UUID, workout exercise ID, order, set type, reps, optional load kg, duration seconds, optional effort and provenance. Exercise measurement type determines required fields. Camera estimates can carry a source reference in a later release. |

Index sessions by owner, workout date and ID. Use foreign keys and parent ownership policies. Preserve the logged date when users travel. Keep zero load distinct from unknown load. Compute volume from completed working sets with known load and reps. Compare records within an exercise and measurement type.

Existing Form Trainer activity is stored in `exercise_progress`. Surface legacy rows as summaries during transition. Map them once by source row ID if migrated, preserving timestamp, reps and duration with unknown fields blank. Do not synthesize past sets.

### User Stories and Acceptance Criteria

| Story | Acceptance criteria |
|---|---|
| Start quickly | Dashboard opens a blank workout or routine. Previous values can be copied and edited. They count only when a set is marked complete. |
| Save today's workout or backfill | User can choose a date, edit entries and save a session with at least one completed set. Multiple sessions coexist on one date. |
| Resume after interruption | Reloading restores the account's draft and completed sets. An offline finish is marked pending. Reconnect retries using the same ID and yields one session. |
| Review or correct history | Select a day to see sessions, then edit, delete or repeat one. Summaries and personal records reflect corrections. Repeating creates a new draft. |
| Compare workouts | Filter by exercise and date. Show session count, completed sets and compatible trend metrics. Empty ranges display an empty state. |
| Keep workouts private | A second account cannot open or change the session or read the first account's local draft. Sign-out clears local workout data after resolving pending saves or confirming discard. |

### API Design

Use the signed-in Supabase session bearer token. Validate it server-side and derive ownership there. Use the caller's identity for database access and enforce RLS for parents and children. Scope IDs in nested payloads to the session and validate exercise references against catalog access.

| Endpoint | Request → success response |
|---|---|
| `GET /exercises` | `q, cursor, limit` → `{items, nextCursor}`. |
| `GET /routines`, `POST /routines` | List with cursor, or submit `{title, exercises[]}` → collection or created routine. |
| `PUT /routines/{id}`, `DELETE /routines/{id}` | Update or remove an owned routine → updated routine or `204`. Existing workouts retain snapshots. |
| `POST /workouts` | Submit `{id, title, workoutDate, timeZone, durationSeconds, routineId?, exercises[]}` → `201` and complete session with `version`. Optional times and notes follow schema. |
| `GET /workouts`, `GET /workouts/{id}` | Filter by `from, to, cursor, limit` for summaries, or get one full session. |
| `PUT /workouts/{id}`, `DELETE /workouts/{id}` | Replace editable details or delete using `If-Match` version → updated session or `204`. |
| `GET /workout-stats` | `from, to, exerciseId?` → `{sessions, workingSets, durationSeconds, series[]}`. Series records include date, value and unit. |

Nested exercise input contains `{id, exerciseId, position, sets[]}`. A set contains `{id, position, type, reps?, loadKg?, seconds?, effort?}`; submit completed sets. Repeating a create with the same ID and original payload returns the existing session. A changed create payload returns `409`. Stale edits return `412` and require review before retry. Errors use `{code, message, fieldErrors?}` with `400/422` for invalid input, `401` for expired auth and `404` for missing or inaccessible records.

### UI/UX Outline

- **Today** shows daily sessions, a compact week strip, **Start workout**, **Log past workout** and **Resume** when a draft exists.
- **Active workout** shows exercise cards with previous values, rep/load or time fields, set completion controls and a rest timer. Use timestamp-based timers, keyboard access and visible focus. Show offline and pending states.
- **Finish and edit** shows the date, duration, completed sets and notes. Finish confirms persistence or shows pending sync. Deletion requires confirmation.
- **History and progress** shows a calendar/list and an exercise trend with an accessible data table. Dashboard totals link to the underlying sessions.

### Testing & Deployment

- **Unit** tests unit conversion, zero versus unknown load, session dates across time zones and daylight saving, and summaries after edits.
- **Integration** tests RLS for two users, atomic nested writes, duplicate retries, stale updates, unknown exercises, and idempotent legacy mapping.
- **End-to-end** tests routine-to-finish, backfill, offline reload and retry, account switching, mobile layout and keyboard navigation.
- **Rollout** ships additive migrations to staging, then enables logging with [WORKOUT_LOG_FLAG] for a pilot. Verify saved-session counts and legacy visibility. Monitor save errors, duplicate attempts, sync lag and finish completion without logging workout payloads. Roll back by disabling entry points while retaining workout records. Expand access after pilot checks and ownership tests pass.
