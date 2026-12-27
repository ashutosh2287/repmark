# AI Gym Workout Log — website implementation plan

Companion to [the product specification](WORKOUT_TRACKING_SPEC.md). This plan maps the feature onto the current repository. Build the first usable path from Dashboard → finish and save → history before adding routines and analytics.

## 1. Website navigation and layout

| Destination | Placement and behavior |
|---|---|
| Dashboard, `/dashboard` | Make **Log workout** the main action. Show **Resume workout** when a draft exists. Keep **Use camera** as a secondary action to the existing Form Trainer. Initially add a separate Workout Log summary so the current Form Trainer figures retain their meaning. |
| Workout Log, `/workouts` | Add one item to the shared navigation in `src/components/ClientLayout.tsx`. Show a selectable week strip, sessions for the selected day, and **Start workout**, **Log past workout**, and **History**. Highlight Workout Log in the sidebar and mobile navigation on nested routes. |
| Workout editor, `/workouts/new` | Select an exercise, enter working sets, and log reps and load or elapsed time as appropriate. Show the last completed values alongside the current inputs. Each set has **Done** and **Undo**. Show the rest timer after completion and a sticky **Finish workout** action above mobile navigation. |
| History, `/workouts/history` | Group sessions by their workout date. Allow date and exercise filters. Select a session to open `/workouts/[id]` for review, editing, deletion, or repeat as a new draft. |
| Routines and Progress | Add links inside Workout Log after the first release slice. Routines start editable sessions from defaults. Progress presents one exercise and compatible metrics at a time with a text table alongside the chart. |

Use existing `gym-card`, `gym-field`, and button styles. On phones, show one exercise card per row, numeric keyboards, large completion buttons, and a visible save state. Use the existing motion patterns for adding a set or confirming a save, honor reduced-motion preferences, and keep focus on the current set.

## 2. Build order and engineering handoff

### Phase 1 — Persist and retrieve one manual workout

- Add an additive migration under `supabase/migrations/` for the exercise catalog, workout sessions, workout exercises and workout sets. Seed a small catalog from the movements already supported by AI Gym and verify measurement types. Keep catalog IDs stable and store the exercise label with the session for historical display.
- In `src/lib/workouts/`, define validation and unit conversions shared by the editor and API. Store weights in kilograms, accept kg/lb in the UI, and preserve the distinction between a bodyweight entry and an unknown load. Store the user's selected workout date separately from UTC timestamps.
- Under `src/app/api/`, implement exercise search and workout creation, list, detail, update and delete from the spec. Authenticate the current Supabase session and apply row-level ownership at every table. Use a single database transaction for the session and its children. Use a client-generated session ID so a repeated request after a lost response creates only one session. Use a version check on edits.
- Add the Workout Log navigation, Dashboard entry and editor. The minimum usable flow is to select an exercise, mark at least one valid set complete, save, refresh, and reopen the same session.
- **Exit check:** One account can create and reopen its session on another device. Another account cannot read it or mutate any child row. A failed nested write leaves no partial session, and retrying the original request does not duplicate it.

### Phase 2 — Make daily logging practical

- Add quick repeat from history, copyable previous values, rest timers and past-date entry. Calculate timer display from a stored deadline so it reopens correctly after switching apps. Show **Saved**, **Pending sync**, and actionable errors near **Finish workout**.
- Store drafts and pending saves in account-scoped IndexedDB. Verify the workout screen can continue during a connection drop. Retry after reconnect or on reopening the app. If the session expired, keep the queue locked until the same account signs in. Surface edit conflicts for review. Confirm before discarding pending work at sign-out, then clear that account's local draft and queue.
- Configure workout API responses as private and non-cacheable in the PWA. Test the service worker in a production build since it is disabled in development. Scope the first offline release to a workout screen that was opened while connected.
- **Exit check:** Start on a phone, disable the connection, complete sets, close and reopen the app, then reconnect. The entries survive, upload once, and are never visible after switching accounts.

### Phase 3 — History, repeatable routines and progress

- Add date/exercise filters, detail editing, delete confirmation and routine creation from scratch or from a completed workout. A routine is a snapshot when a workout starts. Edits to later templates cannot rewrite completed workouts.
- Add weekly sessions and completed working sets to Dashboard. Build per-exercise trends for reps, known-load volume or timed duration. Keep the metrics definition in one server-side location and test recalculation after edits and deletes.
- Display legacy `exercise_progress` as labeled Form Trainer summaries. The existing `/api/exercise-history` route and trainer save action already serve that history. If the unified dashboard includes these rows, use source IDs to count each record once. Archive no rows during initial rollout.
- **Exit check:** Log two workouts on the same date, edit one, delete the other, and verify the calendar and charts reflect the changes. Changing time zone or editing a routine preserves the original logged dates and workout contents.

### Phase 4 — Connect Form Trainer and roll out

- Add **Review in Workout Log** to the Form Trainer's finished state in `src/app/form-coach/page.tsx`. Prefill the exercise, reported reps and duration, and separate sets only where the live session actually recorded them. Label estimates and let the user correct them before saving. Use one save path per session so saving a review does not create duplicate legacy and new entries.
- Deploy the additive migration to staging first. Test with two accounts, private responses, rapid repeat saves, disconnect/reconnect, desktop and mobile layouts, and existing Dashboard and Form Trainer history. Enable Workout Log for a pilot before expanding access. A rollback hides the entry points and preserves saved data.
- **Exit check:** A camera-derived draft can be corrected and saved once. Manual tracking still works with the camera denied. Pilot users can consistently finish and find their saved sessions.

## First implementation slice

Build Phase 1 against local or staging Supabase. Use a manual session containing a loaded exercise, a bodyweight exercise, and a timed exercise as the acceptance walkthrough. Complete it on a narrow screen, save, reload, open it from history, edit one set, then verify access from a second account is denied. This proves the full path before investing in timers, routines, graphs, or camera handoff.

The MVP assumes manual strength and timed exercises, a responsive web/PWA release, and optional camera review later. Native wearable integrations remain outside this implementation plan.
