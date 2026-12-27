# Repmark

Repmark is a fitness website for logging workouts, tracking exercise progress, planning meals, and getting training guidance. You can log an entire workout manually. The camera is optional for Form Trainer sessions.

## Current status

| Area | What works today | Status |
| --- | --- | --- |
| **Workout Log** · `/workouts` | Log weighted, bodyweight, and timed exercises. Mark sets complete, use a rest timer, repeat or edit sessions, save routines, and filter history and progress by exercise and date. | Drafts and workouts save in browser storage per account. Cloud sync is configured and the workout migration has been applied. Database ownership policies are verified. Signed-in save and cross-device sync testing are pending. |
| **Dashboard** · `/dashboard` | Open or resume the Workout Log, see today's on-device logging summary, and review saved Form Trainer rep totals and recent sessions. | Manual workouts and Form Trainer sessions are displayed separately. |
| **Nutrition** · `/nutrition` | Choose multiple goals, estimate energy and macro targets, build a meal plan, and save or export it. | Targets use the built-in calculator. Meal planning runs in the app. Saved meal plans use Supabase, and meal check-offs stay on the device. |
| **Coach** · `/coach` | Chat about training, view workout plans, save answers on the device, and download a PDF. | The standard Coach uses Groq. The development build also offers a local Ollama chat preview using Qwen2.5:3B and a trained passage selector. |
| **Form Trainer** · `/form-coach` | Track reps, sets, and joint angles with MoveNet, calibrate movement, use voice cues, and review session ratings. | Rating history and personal recognition examples stay in the browser. Session totals can be saved to Supabase. On-camera candidate analysis and stable-arm tracking are development previews. |
| **Account** · `/signin`, `/register` | Sign up, sign in, request a password reset, and edit the display name from the profile menu. | Uses Supabase Auth and its email settings. |
| **Phone installation** | The website has a responsive layout, a Repmark app icon and manifest, and production service-worker configuration. | HTTPS deployment and installation checks on Android and iPhone are pending. |

**Protect on-device workouts.** Before clearing browser data, verify that pending entries have synced to your account. Browser data clearing can remove local workouts. Explicit sign-out prompts before discarding pending workouts or drafts.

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
```

Keep the Groq key server-side and keep `.env.local` out of source control. Set the Supabase Auth site URL for your deployment and allow `http://localhost:3000/signin` plus your deployed `/signin` URL for email confirmation and recovery.

Start the dev server with `npm run dev`, then open [http://localhost:3000](http://localhost:3000). The workspace layout uses the Supabase session to require sign-in. Authenticated API routes validate the access token and enforce data ownership.

### Database setup

Use the Supabase project referenced in `.env.local`. For a fresh project, apply the [repository migrations](supabase/migrations) in order. For an existing project, check its applied migration history before pushing. The first migration creates `profiles`, `exercise_progress`, and `meal_plans`. The [workout migration](supabase/migrations/20261227081106_workout_log.sql) adds `workout_log` with per-user row-level access. After applying it, test sign-in, workout saving, and history from two devices before relying on cloud sync.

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

Run `npm run build` and `npm run start` for a production preview. The development server leaves the service worker disabled. For phone testing, deploy the Next.js app to an HTTPS host with the same server environment settings and add the hosted sign-in URL to the Supabase Auth redirect list.

- **Android** · Open the hosted site in Chrome and choose **Install Repmark** when the site offers it, or use the browser's install menu.
- **iPhone** · Open the hosted site in Safari, use **Share → Add to Home Screen**, then enable **Open as Web App** if shown.

The production app provides an offline page when a new screen cannot load. While the Workout Log is open, local storage holds drafts and queues saves for reconnection. The Repmark workout migration has been applied. Cloud history and cross-device syncing require a signed-in account and a network connection. Test sign-in, installation, draft recovery, and a save from a phone before sharing the pilot URL.
