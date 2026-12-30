# Repmark

Repmark is a fitness website for logging workouts, tracking exercise progress, planning meals, and getting training guidance. You can log an entire workout manually. The camera is optional for Form Trainer sessions.

[Open Repmark](https://repmark-eight.vercel.app) · [Workout Log](https://repmark-eight.vercel.app/workouts) · [Dashboard](https://repmark-eight.vercel.app/dashboard)

## Workout history and activity

Workout Log shows weight, rep, or duration bars in saved workouts and previous sets. Drop sets and supersets sync through the workout API. A pending workout stays on the device until the server confirms it, and the history entry shows its sync status.

Activity supports walks, runs, and other outdoor sports. Profile shows recorded distances and, on supported Android devices, daily Health Connect step totals.

## Current status

| Area | What works today | Status |
| --- | --- | --- |
| **Workout Log** · `/workouts` | Log warm-ups and working sets, track each side independently, preview and reuse previous sets, edit saved workouts, and save routines. | Drafts persist on the device per account. Finished workouts queue for Supabase sync. |
| **Dashboard** · `/dashboard` | Explore workout time, working sets, reps, and sessions by period. View body-part and exercise breakdowns and mark today's gym visit. | Training totals use completed manual logs. The final **Recorded sessions** card shows Form Trainer activity. |
| **Activity** · `/activity` | Record walking sessions, manual daily steps and distance, walking goals, seven-day activity and history. | Browser and installed PWA recording pause when hidden. Manual entry is available. |
| **Nutrition** · `/nutrition` | Choose multiple goals, estimate energy and macro targets, build a meal plan, and save or export it. | Targets use the built-in calculator. Meal planning runs in the app. Saved meal plans use Supabase, and meal check-offs stay on the device. |
| **Coach** · `/coach` | Chat about training, view workout plans, save answers on the device, and download a PDF. | The standard Coach uses Groq. The development build also offers a local Ollama chat preview using Qwen2.5:3B and a trained passage selector. |
| **Form Trainer** · `/form-coach` | Track reps, sets, and joint angles with MoveNet, calibrate movement, use voice cues, and review session ratings. | Rating history and personal recognition examples stay in the browser. Session totals can be saved to Supabase. On-camera candidate analysis and stable-arm tracking are development previews. |
| **Account** · `/signin`, `/register` | Sign up, sign in, request a password reset, and manage your photo, training profile, gym attendance, and sign-out from the profile menu. | Uses Supabase Auth and its email settings. |
| **Phone installation** | The website has a responsive layout, a Repmark app icon and manifest, and production service-worker configuration. | Live on Vercel over HTTPS. Physical-device installation checks on Android and iPhone are pending. |

**Protect on-device workouts.** Before clearing browser data, verify that pending entries have synced to your account. Browser data clearing can remove local workouts. Explicit sign-out prompts before discarding pending workouts or drafts.

## Logging a workout

1. Open **Workout Log → Today → Start workout**. Search for an exercise and select **Add exercise** to log it manually.
2. To reuse the most recent earlier session for that movement, select **Show previous sets**. Review the table, then choose **Copy these sets**. The copied reps, weights, sides, and warm-up labels are ready to use. Mark each set done as you complete it. If today's exercise already has entries, **Append previous sets** preserves them.
3. For timing, tap **Start set** (or **Start warm-up**) and then **Done**. Rest timing starts after completion. History counts a gap as regular-set rest when both sets are regular sets of the same exercise. The whole-workout timer includes setup and transitions. **Pause workout** or **Save for later** pauses it. The standalone stopwatch has its own laps and controls.
4. Choose **Finish workout** to save. To correct a previous entry, open **History → workout → Edit → Change exercise**, choose the replacement, then **Apply change → Save changes**. The correction keeps the logged sets and timing. For an accidental start, choose **Exit workout → Discard workout**.

5. To remove test workouts for a specific date, select the date in Today or expand it in History and choose **Delete day's workouts**. Confirm which workouts to remove and whether to clear that date's gym attendance. Changes use the existing pending-delete synchronization path.

## Walking activity

Open **Activity → Walking tracker** and choose Indoor or Outdoor. Keep the browser or installed PWA visible. Pause and resume as needed, then finish and review your walk. GPS routes stay on this device by default. Load streets to request map tiles from OpenStreetMap. In history, open Walk details to compare sessions, see splits, optionally sync a private route or export a PNG stats story. Daily entries take priority over individual walks for the same metric. Apply the walk_details migration for cross-device details.

## Reading your training history

- **Workout time** opens on your lifetime total. Tap a Dashboard card to filter by today, yesterday, this month, last month, this year, or a particular month or year. Older manual entries use their saved duration in minutes.
- **Working sets and reps** exclude warm-ups. Timed working sets contribute sets and duration. A chest-and-back workout counts as one logged workout and one session under each trained body part. Repeating the same exercise within that workout adds its sets and reps while counting one exercise session.
- **History** can show the last 5, last 10, or all matching workout dates for a body part. **Gym attendance** is a manual check-in. Mark a visit on the Dashboard or mark a past date in History or **Profile → Account**. Orange squares mean a visit was recorded. Unmarked dates stay blank.

## Local setup

Use Node.js 20 or newer, npm, and a Supabase project with email/password auth. Add a Groq key only if you want the standard Coach. Form Trainer requires a supported browser and camera permission.

Install dependencies from the project root.

```bash
npm ci
```

Create `.env.local` with these values.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-public-anon-key
GROQ_API_KEY=your-server-only-groq-key
# Optional
# GROQ_MODEL=your-groq-model
# AI_GYM_DATA_COLLECTION=1
# Account deletion is disabled until the deployment's retention policy is verified.
# REPMARK_ACCOUNT_DELETION_ENABLED=1
# SUPABASE_SERVICE_ROLE_KEY=[SERVER_ONLY_KEY]
```

Keep the Groq key server-side and keep `.env.local` out of source control. Set the Supabase Auth site URL for your deployment and allow `http://localhost:3000/signin` plus your deployed `/signin` URL for email confirmation and recovery.

Account deletion requires the current migration set, a server-only Supabase service-role key and explicit enablement. Test with disposable accounts before enabling it in a hosted deployment. Document provider backup expiry and the procedure for clearing data on other devices. Never expose the service-role key through a public environment variable.

Start the dev server with `npm run dev`, then open [http://localhost:3000](http://localhost:3000). The workspace layout uses the Supabase session to require sign-in. Authenticated API routes validate the access token and enforce data ownership.

### Database setup

Use the Supabase project referenced in `.env.local`. For a fresh project, apply the [repository migrations](supabase/migrations) in order. For an existing project, check its applied migration history before pushing. The first migration creates `profiles`, `exercise_progress`, and `meal_plans`. The [workout migration](supabase/migrations/20261227081106_workout_log.sql) adds `workout_log` with per-user row-level access. The [attendance migration](supabase/migrations/20261228115249_gym_attendance.sql) stores gym check-ins by user and visit date. After applying the migrations, test sign-in, workout saving, and history from two devices before relying on cloud sync.

## Development previews

- **Model candidates** · `/model-preview` uses local starter artifacts. The Form candidate evaluates pose clips, and the Nutrition predictors use simulated records. The Coach combines a draft source selector and an existing Ollama generator. These are development tools. Production promotion is still pending.
- **Local Coach** · The interactive preview needs Python, generated starter artifacts, and Ollama with `qwen2.5:3b`. The fixed-sample and benchmark paths use `qwen3:4b`.
- **Model data collection** · Set `AI_GYM_DATA_COLLECTION=1` to open `/model-data` and export consented pose or nutrition records locally. See the [model development guide](ai/README.md) for dataset requirements and training commands.

## Commands and code

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development website |
| `npm run build` | Build for production, including the PWA service worker |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npx tsc --noEmit --incremental false` | Check TypeScript |
| `python -B -m unittest discover -s ai -p "test_*.py"` | Run the AI development test suite |

- `src/app/` contains pages, API routes, and the app manifest.
- `src/components/` contains the shared layout, account, and feature components.
- `src/lib/` contains workout schemas, browser storage, Supabase integration, and feature utilities.
- `public/` contains static assets and Repmark app icons.
- `supabase/migrations/` contains database migrations and access policies.
- `ai/` contains model development and evaluation tools.

**Project plans** · [Workout tracking specification](WORKOUT_TRACKING_SPEC.md) · [Workout tracking implementation plan](WORKOUT_TRACKING_IMPLEMENTATION_PLAN.md)

## Install Repmark on a phone

Run `npm run build` and `npm run start` for a production preview. The development server leaves the service worker disabled. To install the hosted app, open [Repmark](https://repmark-eight.vercel.app) on your phone.

- **Android** · Open the hosted site in Chrome and choose **Install Repmark** when the site offers it, or use the browser's install menu.
- **iPhone** · Open the hosted site in Safari, use **Share → Add to Home Screen**, then enable **Open as Web App** if shown.

The production app provides an offline page when a new screen cannot load. While the Workout Log is open, local storage holds drafts and queues saves for reconnection. Cloud history and cross-device syncing require a signed-in account and a network connection. The workout copy flow and Dashboard filters have been tested in a phone-sized browser. End-to-end workout sync between two physical devices still needs verification.
