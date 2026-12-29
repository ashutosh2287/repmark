# Repmark — date deletion and walking activity

## Web implementation status

The web candidate includes date-level selection and deletion using the existing version-checked pending-delete queue, optional attendance removal, Activity goals, manual daily or walk records, foreground GPS and motion estimation, indoor estimated distance, history, export and account-scoped offline draft storage. The selected workouts are queued together locally and synchronized individually by the existing API. A transactional server batch, optional camera-total deletion, midnight segment attribution and native health integrations remain future work. Physical phone accuracy and screen-lock behavior require device verification. No production data is used for staging tests.

## Scope

Two independent changes to the existing Next.js PWA, Supabase account and Workout Log. Implement date deletion first because incorrect history affects current totals. Add walking as a new activity category with its own data, goals, history and synchronization. No existing production records are changed during planning.

## 1. Delete workouts for a specific day

### User experience

- In Workout Log → History, each expanded date gets a visible **Delete day's workouts** action. In Today, the selected date gets the same action and matching count. Keep individual workout deletion available.
- Show the complete date, including weekday and year, and the number of saved workout sessions. Show a small summary of exercise count, working sets and duration.
- Provide **Select workouts** for removing only some sessions on that date. The full-date action always previews all workout sessions for the selected date, including sessions hidden by a muscle-group or search filter.
- Confirmation includes **Also clear gym attendance for this date**, selected by default for the full-date correction, and a separate optional **Discard unfinished workout on this date** if a draft exists. Show any affected draft count before confirmation. Individual workout deletion leaves attendance as recorded.
- If the date contains saved Form Trainer sessions, show an independent optional **Delete camera session totals for this date**, unchecked initially. These records use a different table and must be handled with an explicit date and time zone. Do not remove routines, nutrition plans, walk records, or any other date.
- Use the existing orange Repmark theme, accessible confirmation dialog, reduced-motion support, touch-sized controls and a short collapsing animation when a date disappears. After a completed permanent deletion, reopen the nearest remaining date or show an empty state.

### Data and rules

The existing `workout_log` stores session/routine payloads, dates, UUIDs and versions. `gym_attendance` stores explicit user/date check-ins. Workout Log already has account-scoped IndexedDB and a versioned pending-delete queue.

- Use exact stored workout dates (YYYY-MM-DD) and owner identity. Do not derive dates using UTC midnight. Saved routines keep their independent identity even if created that date.
- Build a complete target snapshot from durable local data and the server. Include IDs and versions, session kind, date, attendance state and any explicitly chosen extra targets. Never delete based solely on visible rows.
- Add a date-deletion operation with a unique operation ID to the local account store. Queue it durably if offline, suppress selected sessions from history and Dashboard, and label the operation Pending sync until confirmed.
- Add an authenticated batch endpoint `POST /api/workouts/delete-day`, backed by a single transactional PostgreSQL operation for selected saved sessions and attendance. Validate date, IDs, versions, ownership, session kind and actual matching set. If the date or versions changed since preview, return a conflict and prompt the user to review current records. Do not silently delete new or modified sessions from another device.
- Use targeted deletes only, with owner-scoped RLS. The confirmed operation is idempotent. Keep a minimal operation/deleted-ID marker for a bounded retry window if required to prevent stale uploads from recreating removed sessions. Delete workout payloads and selected local draft/recovered content after synchronization; no deleted workout payload is kept by the feature for an undo history.
- Existing local unsynced saves and pending deletes need reconciliation. Queue and apply the deletion before stale saves for the same IDs. Use the existing account-generation, transaction and synchronization locks. Other active tabs receive a state update; an offline stale tab must reconcile before upload.
- If the user selected camera totals, run that explicitly confirmed deletion in the same owner/date-scoped transaction, with a local-day time interval derived from the user's time-zone selection. Keep the default separate.
- Once synchronized, conditionally clear favorites referencing deleted IDs, invalidate Dashboard summary and previous-set cache, update chart and streak counts, and remove the date card if empty. Saved routines and other dates remain available.

### Example

Sunday has two test workouts, eight completed sets, 40 minutes and an attendance square. Confirm deleting both workouts with Clear gym attendance selected. History removes both, the attendance square becomes blank, weekly and lifetime training totals lose those records, and next week's previous-set lookup skips Sunday.

### Acceptance tests

- Delete a single date containing multiple workouts and different body parts, including entries hidden by the active filter.
- A real date with two sessions allows deleting just one while retaining the remaining session and attendance.
- Delete attendance even when the date no longer has workouts. No other date or routine is affected.
- Verify Dashboard total sessions, reps, sets and workout time, history, prior-set lookup, favorites and export after the deletion.
- Retry after a lost response; verify no resurrection, double deletion or data loss elsewhere.
- Offline delete and reconnect, second tab/device editing the same date, conflict review, stale pending save and date boundary tests.
- Test authorization with two synthetic accounts in repmark-staging, and test the confirmation on Android-sized and desktop browsers. Do not use the user's Sunday data in a test.

## 2. Walking and steps

### Product flow

Add an **Activity** area accessed from the Dashboard and desktop sidebar. Keep the existing five-item mobile navigation and use a large Dashboard Activity card to avoid crowding it. Activity includes daily totals, a live walk recorder and a walking history.

The Dashboard card displays:

- Steps today and configurable step goal with animated progress ring.
- Walking distance, active walking time, and optionally average pace when measured.
- Start walk, Log manually, and View activity actions.
- Source and last-updated status. When only tracked walks are recorded, describe the result as recorded walk steps. When a phone health service provides a full-day aggregate, describe it as daily steps.
- Seven-day trend and a date selector on Activity. Add weekly, monthly and yearly filters, average steps per recorded day, total distance and active walking time. Missing days display unavailable data rather than treating gaps as zero.

The live screen shows a large timer, steps, distance and pace, location/motion status, Pause/Resume, Finish and Discard. Include a save-for-later option with a durable draft, and allow manual corrections before saving. Show editable notes, source, recorded duration and a per-walk detail page. Provide delete and edit controls per walking session.

Goals may be set in Profile → Activity, with optional reminder-free progress display. The user can enter any reasonable personal step/distance goal; a default goal is a UI preference and never a prescribed health target.

### Tracking options and platform capability

| Mode | Steps | Distance | Availability |
| --- | --- | --- | --- |
| Outdoor walk | On-device motion estimate if supported | GPS from permitted location samples | Foreground web/PWA on supported phones |
| Indoor/treadmill | Motion estimate if supported | Manual treadmill distance or calibrated step-length estimate | Foreground web/PWA |
| Manual entry | User enters steps or leaves unknown | User enters distance or leaves unknown | All platforms including desktop |
| Connected phone | Native OS health aggregate | Native OS health aggregate | Later native app integration |

Repmark is currently a PWA. It can use browser geolocation on HTTPS and motion data on compatible phones after user permission. The Geolocation specification limits acquisition when the document is hidden, and browser background execution can be suspended. An installed PWA cannot reliably record continuous passive steps or GPS through screen lock. Track while the walk page is active; detect gaps, checkpoint, pause or flag interrupted tracking, and offer manual completion. Do not invent missed steps or draw distance across a tracking gap.

For reliable whole-day steps and lock-screen tracking, add a native bridge in a later phase (e.g. Capacitor wrapping the existing web app with dedicated Android and iOS integrations). Android Health Connect can return aggregate steps and distance when permissions and device support allow. iOS HealthKit provides aggregate steps and walking/running distance; Core Motion provides live pedometer data on supported devices. Explain capability and permission limits per device. An OS walking/running aggregate must be labeled accordingly and is not a GPS-measured walk.

Official references: [MDN geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition), [MDN motion permissions](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static), [Geolocation specification](https://www.w3.org/TR/geolocation/), [MDN PWA background operation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation), [Android Health Connect](https://developer.android.com/health-and-fitness/health-connect/get-started), [Apple Core Motion](https://developer.apple.com/documentation/coremotion/cmpedometer), [Apple HealthKit activity data](https://developer.apple.com/documentation/healthkit/data-types).

### Accuracy approach

1. Outdoor GPS: request high accuracy during an active walk, record time and accuracy for each point, calculate distance between accepted coordinates using Haversine or an equivalent geodesic calculation. Reject unusable accuracy, impossible jumps, repeated points and stationary drift. Tune thresholds with phone testing; use a new segment after pause, loss of visibility or a gap rather than adding a straight-line jump.
2. Steps: use accelerometer magnitude, filtering, adaptive peak detection and plausible cadence intervals. Calibrate with a measured manual walk; reject isolated shakes and mark unsupported or insufficient motion data as unavailable. Web estimates are explicitly labeled **estimated steps**. Native OS counts replace the estimated full-day source when available with permission.
3. Indoor distance: GPS is disabled while indoor tracking is selected. If the user calibrates step length, estimate distance in metres from steps × metres per step. Otherwise accept treadmill/manual distance. Unknown step length means unknown estimated distance; GPS distance alone cannot prove a step count.
4. Pace = moving time ÷ measured distance, with no pace when distance is missing or too small. Pause and background gaps do not contribute to active walking time. Store elapsed and moving duration separately. Optional estimated calories would need validated method and a profile weight; defer this until the tracking data is reliable.
5. Use device timestamps, local date and IANA time zone. Split crossing-midnight contributions at the correct local-day boundary without duplicating the session. Account for daylight-saving changes and travel. Store metres, milliseconds and integer steps; convert to km/mi and readable durations on display.

### Data model

Reuse Supabase Auth, RLS, account-deletion cascade and offline patterns. Add migrations only on staging initially.

| Table | Key fields |
| --- | --- |
| `walking_sessions` | id UUID, user_id, started_at, ended_at, local_date, time_zone, mode (outdoor/indoor/manual), steps nullable, distance_m nullable, moving_ms, elapsed_ms, step_source, distance_source, quality, notes, version, created_at, updated_at |
| `activity_daily_sources` | user_id, date, time_zone, provider/source ID, metric scope, steps nullable, distance_m nullable, last_synced_at, external revision; unique source/date key |
| `activity_goals` | user_id, daily_steps_goal nullable, daily_distance_m_goal nullable, preferred_units, updated_at |

Store walk segments locally when needed to recover an interrupted recording or attribute midnight boundaries. Save compact aggregates and metadata in Supabase. Route map storage would require separate explicit opt-in and deletion support, so it is outside the first release. Avoid persistent raw GPS traces by default.

Full-day import totals may include tracked walks. For each date/metric, prefer a user-selected full-day aggregate from the connected health provider or an explicit full-day manual override. Only sum unique individual walk sessions if no full-day source/override exists. Display the coverage and source; never add a day's Health Connect/HealthKit total to recorded walking steps for the same day. Store walking session detail independently for distance, time and pace. Do not add walking steps into gym rep counts or mark gym attendance for an outdoor walk. Keep nutrition targets unchanged initially to avoid double-counting activity estimates.

### API and local storage

- `GET /api/activity/summary?from=...&to=...` returns owner-scoped totals, coverage, goals and compact trends.
- `GET /api/activity/walks?page=...` returns paginated walking history.
- `POST /api/activity/walks`, `PUT /api/activity/walks?id=...`, `DELETE /api/activity/walks?id=...` use stable UUIDs and optimistic revisions, as Workout Log does.
- `PUT /api/activity/daily` upserts a full-day manual or native source entry idempotently.
- `GET/PUT /api/activity/goals` retrieves or changes personal goals.
- The session is validated on the server. RLS restricts all records to the owner. Validate dates, intervals, source values, missing data and arithmetic on input. Include walking history, goals and imports in applicable data export, local clear-device and account deletion flows.
- Add an account-scoped IndexedDB activity store for an active session, draft checkpoints, pending writes/deletes and conflict state. Persist at regular intervals and on lifecycle events. Avoid writing to the server on every sensor sample. Retry once connected and preserve an interrupted draft.
- Prevent simultaneous active walks on one device using the existing lock/revision patterns. Finish sends one stable session ID; retries cannot duplicate it. Sync the Dashboard on activity changes and prevent stale tabs from overwriting newer data.

### Suggested verification targets (provisional)

- Compare foreground counts on a 100-step and a 500-step manually counted walk; test multiple phone positions, indoor/outdoor, pause and shake-only scenarios. Target median absolute step error ≤5% in supported, calibrated conditions.
- Compare GPS distance against a measured outdoor 1 km route. Target ≤5% error under good GPS conditions. Report poor-signal and background scenarios separately; do not claim accuracy for unsupported or incomplete recordings.
- Check manual entry, unsupported sensors, denied permission, airplane mode, lock, loss of location, web app kill/reopen and duplicate provider imports.
- Validate one walk and all-day source overlap, midnight, edits, deletes, charts, goals, two-device sync, account isolation, export, privacy controls and accessible keyboard/touch actions.
- Measure battery impact and sensor listener cleanup during a 30-minute walk. Confirm GPS and motion listeners stop on pause, finish, discard and sign-out.

## 3. Implementation order

| Phase | Deliverable | Estimate |
| --- | --- | --- |
| 1 | Date-level deletion preview, batch sync, optional attendance clear, Dashboard and history updates, regression tests | 1–2 dev days |
| 2 | Activity storage/schema/API, Dashboard card, manual log, goals, daily/history views | 2–3 dev days |
| 3 | Foreground outdoor GPS and step estimator, indoor/manual mode, calibrated recovery and permission flows | 3–5 dev days |
| 4 | Physical-phone accuracy, offline and ownership tests, accessibility, staging review, approved rollout | 2–4 dev days plus device availability |
| Later | Native Android/iOS health integrations and reliable full-day daily sync, background-aware native walk tracking | Separate native-app work |

These are planning estimates. First release uses existing Supabase and browser capabilities, no AI model, paid maps or paid API is required. Keep the audit backlog separate as requested. Test on repmark-staging before changing the live website.
