# Lamplight

A pixel-art study-partner finder for **Fisher Fine Arts Library**, built as an installable
multiplayer PWA (iPhone: Safari → Share → *Add to Home Screen*).

- **Frontend:** React 19 + Vite 8 + Tailwind v4, hosted on **Vercel**.
- **Backend:** **Supabase** — Postgres (RLS + SECURITY DEFINER RPCs), Auth (username + password),
  Realtime (change signals), Edge Function (Web Push), Cron (`pg_cron` + `pg_net`).
- No separate API server.

> Availability reflects Lamplight check-ins, not live seat sensors. Actual seats may differ.

Project rules: [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md). Current status/handoff: [`docs/HANDOFF.md`](docs/HANDOFF.md).

## AI use and attributions

Much of this code was generated with AI tools. Full details: [`ATTRIBUTIONS.md`](ATTRIBUTIONS.md).

- **Figma Make AI (Figma)**, used by all three team members, generated the original pixel-art
  prototype (`figma[bot]` commits). **OpenAI Codex** edited that prototype's V2 code before export.
- **ChatGPT image generation (OpenAI)** drew the pixel-art floor maps from Fisher's official floor plans.
- **Claude Code (Anthropic, Claude Opus 5.5)** wrote nearly all later code: the Supabase backend,
  multiplayer client, PWA, tests and `hello-world/`. Jianyao Luo directed, reviewed and tested it.
  These commits carry a `Co-Authored-By: Claude Opus 5.5` line.
- Teammate **Wenqing Zhao** (csmasteruu) made the `uu-dev` changes (PR #1) with Claude Code.
- Every source file begins with an `Attribution:` comment naming where it came from.
- Reused work: Pixelify Sans and VT323 fonts (SIL OFL 1.1, licenses in `public/fonts/`), open-source
  npm libraries (MIT, Apache-2.0, MPL-2.0; listed in `ATTRIBUTIONS.md`), and Fisher Fine Arts
  Library's official floor plans, used as the reference for the floor maps.

---

## 1. How it works

| Concern | Where |
| --- | --- |
| Tables, groups, memberships, records, push | `supabase/migrations/20261130000100_core_schema.sql` |
| All writes (join / create / swap / arrive / end, preferences) | `supabase/migrations/20261130000200_rpc.sql` |
| Fixed Fisher tables (67, Ground–4F, 4- and 6-seat) | `supabase/migrations/20261130000300_seed_fisher.sql` (generated: `pnpm gen:seed`) |
| Reservation expiry + reminder dispatch schedules | `supabase/migrations/20261130000400_cron.sql` |
| Web Push sender | `supabase/functions/hourly-reminders/index.ts` |
| Client state (auth, cache, realtime, polling, offline end) | `src/lib/useLamplight.ts` |
| Pure product rules (unit-tested) | `src/lib/rules.ts` |
| Service worker (offline shell **and** push in one file) | `src/sw.ts` |

Key rules enforced **in the database**, not the browser:

- One active seat (reserved or arrived) per account — partial unique index + per-user advisory lock.
- Physical capacity is a hard limit; partner preference ("Just me", …) is only a soft notice.
- Joining holds a seat for **3 minutes** from server confirmation; retries/second devices never reset it.
  Expired holds are excluded from every capacity check immediately, and a cron job releases them every minute.
- Arrival vs. expiry is decided under row locks with the server clock.
- Swapping tables is one transaction: validate target → end + record old session → hold new seat. Any failure leaves the old seat and timer untouched.
- Locks are always taken in the same order (user → tables by id → rows) to avoid deadlocks; the client retries deadlock/serialization errors with the same request id.
- Every mutating RPC is idempotent via a request id.
- Clients can only `SELECT` their own private rows; all writes go through RPCs. Public map data contains nicknames and the current session's preference snapshot of **active** members only — never emails, user ids, history or records.

---

## 2. Local development

Requirements: Node 22+ (`.mise.toml`), pnpm 10 (`npx pnpm@10.34.3` works), Docker, Supabase CLI ≥ 2.90.

```bash
pnpm install
supabase start                 # local Postgres/Auth/Realtime/Mailpit; applies all migrations
supabase status -o env         # shows API_URL and PUBLISHABLE_KEY for the local stack
cp .env.example .env.local     # fill VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY from the line above
pnpm dev                       # http://localhost:8443
```

Create an account in the app with any username + password (8+ characters). No email is involved.

Optional (local push testing): generate VAPID keys with `npx web-push generate-vapid-keys`, put the public key in
`.env.local` as `VITE_VAPID_PUBLIC_KEY`, and create `supabase/functions/.env` (gitignored) with
`CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:you@example.com`, then
`supabase functions serve --env-file supabase/functions/.env`.

### Tests

```bash
pnpm test        # unit tests (rules, colors, majors, map geometry, seed consistency)
pnpm typecheck   # app + service worker
pnpm build       # production build incl. service worker
pnpm test:db     # REAL database tests against the LOCAL stack only (creates test users; refuses non-local URLs)
```

`pnpm test:db` uses real Auth users (username + password sign-up), real RPCs and real concurrent requests
(last-seat races, double-device claims, cross swaps). Test data exists only in the local stack.

---

## 3. Supabase project setup (production)

Free plan is sufficient to start (see §8 for limits).

1. **Create / choose a project** (Dashboard). Note the *Project URL* and *publishable (anon) key*
   (Project Settings → API). Never put the `service_role`/secret key in the frontend or Vercel.
2. **Apply migrations** (non-destructive, creates new objects only):
   ```bash
   supabase login
   supabase link --project-ref <project-ref>
   supabase db push            # applies supabase/migrations/* in order
   ```
   If `pg_cron`/`pg_net` creation fails, enable both under Database → Extensions and run `supabase db push` again.
3. **Auth → URL Configuration**
   - Site URL: `https://<your-vercel-domain>`
   - Redirect URLs: `https://<your-vercel-domain>/**` (plus `http://localhost:8443/**` for development)
4. **Auth → Sign In / Providers → Email:** keep the Email provider **enabled** (it backs username login),
   turn **Confirm email OFF**, and set **Minimum password length = 8**. "Allow new users to sign up" stays on.
5. **No SMTP is needed.** Accounts are *username + password*: each username maps to an internal
   placeholder address `<username>@users.lamplight.invalid` (a reserved, non-deliverable domain) that users
   never see and that never receives mail.
6. **Realtime:** nothing to click — the migration adds `table_activity` and `group_members` to the
   `supabase_realtime` publication. RLS still applies to change events.
7. **Push + Cron:** see §5.

## 4. Accounts and password resets

- Usernames: 3–20 characters, letters/numbers/`_`, start with a letter, case-insensitive, unique, private
  (only for signing in). Other students see only the nickname, which users can change anytime.
- Signed-in users can change their password under **Library card → Change password**.
- **Forgot password:** there is no self-service reset (no inbox to send a link to). The admin resets it in
  the Supabase SQL editor, then tells the user the temporary password through a trusted channel:
  ```sql
  update auth.users
     set encrypted_password = extensions.crypt('<temporary password>', extensions.gen_salt('bf')), updated_at = now()
   where email = lower('<username>') || '@users.lamplight.invalid';
  ```
  Ask the user to change it right after signing in.
- To remove an account: Dashboard → Authentication → Users → delete (their profile, history, records and
  push devices are deleted with it; public map data never contained their login name).

## 5. Hourly reminders (Web Push + Cron)

How it works: every minute `pg_cron` runs `private.dispatch_reminders()`. Only if some arrived session
has just completed another full hour (and the user enabled reminders and has a device), it calls the
`hourly-reminders` Edge Function via `pg_net`. The function claims **only the current hour** per session
(`reminder_deliveries` primary key = session id + hour, so retries never duplicate and outages never
cause a burst), re-checks that the session is still active, sends standard Web Push (VAPID), drops
dead endpoints (404/410), and retries transient failures up to 3 times. The notification `tag`
also de-duplicates on the device. Reminders never end a session.

Setup:

```bash
npx web-push generate-vapid-keys              # keep the PRIVATE key secret
# put VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (https://<your-site> or mailto:) in a
# gitignored file, e.g. supabase/.env.production, then:
supabase secrets set --env-file supabase/.env.production --project-ref <project-ref>
supabase functions deploy hourly-reminders --no-verify-jwt --project-ref <project-ref>
```

Then in the SQL editor (values stay in Supabase Vault, not in git). The cron secret is generated
inside the database and never needs to be copied; the function verifies callers with
`public.check_cron_secret` (migration `20261130000500`):

```sql
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1', 'lamplight_functions_url');
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'lamplight_cron_secret');
```

And set `VITE_VAPID_PUBLIC_KEY=<public>` in Vercel. Check jobs under Database → Cron (`lamplight-*`).

Users turn reminders on in **Library card → Hourly study reminders**. Lock-screen notifications need an
explicit tap on *Allow lock-screen notifications* (iOS requires the Home Screen app, iOS 16.4+).
Without permission, reminders still appear in-app while Lamplight is open. Delivery depends on network,
iOS settings and Focus modes and is not guaranteed to be on the exact hour.

## 6. Deploying to Vercel

1. Vercel → *Add New Project* → import `JianyaoLuoPenn/Lamplight_512`, branch of your choice.
   `vercel.json` sets: install `pnpm install --frozen-lockfile`, build `pnpm run check:assets && pnpm run build`,
   output `dist`, SPA fallback to `index.html`, no-cache headers for `sw.js`/`index.html`.
2. Environment variables (Production + Preview):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_ANON_KEY`)
   - `VITE_VAPID_PUBLIC_KEY`
   These are **public** values baked in at build time — after changing any of them, **redeploy**.
3. Vercel provides HTTPS automatically (required for service workers and push). Put the final domain
   into Supabase Auth URL configuration (§3.3).
4. **Binary assets / Git LFS:** `.gitattributes` marks `*.png`/`*.ttf` for LFS. The current floor art and
   fonts are committed as real binaries, and `public/icons/*.png` are explicitly excluded from LFS.
   If you ever commit assets *through* LFS, enable *Git LFS* in Vercel project settings — otherwise
   `check:assets` fails the build instead of shipping pointer files.
5. The build does not depend on Figma Make: the `.figma/make/site.json` import only sets the page title/meta.

## 7. iPhone install & multi-user acceptance

Install: open the Vercel URL in **Safari** → Share → **Add to Home Screen** → open *Lamplight* from the
Home Screen (standalone, no browser bars).

Acceptance script (two real phones, two different email addresses, A and B):

1. A and B each create an account (username + password) and set a nickname. Sign A in on a second device with the same username/password → same nickname, preferences, history and current session. A wrong password is refused.
2. A completes the front desk (2 steps). Reopen the app → preferences are pre-filled. Library card → *Past preferences* → reuse an old entry → becomes the newest; the old one is unchanged. B cannot see A's history.
3. A pulls the chain, taps an empty table → *Start a table here* → 3:00 countdown. B sees A's lamp, nickname, preferences and **On the way**, plus the disclosure line, before joining.
4. B joins. Both tap *I've arrived* → timers start from the server arrival time.
5. A changes preferences at the front desk → B still sees A's original snapshot.
6. Lock A's phone for a few minutes / force-quit and reopen → still studying, timer correct.
7. Hold a seat and wait > 3 minutes without arriving → the seat is released (the other phone's map updates within ~20 s at most).
8. Fill a 4-seat table with four accounts; a fifth sees *No seats free*.
9. Swap A to a full table → refused, A's seat and timer unchanged. Swap to an open table → old session appears in A's study log, new table shows a fresh 3-minute hold.
10. Airplane mode on B → banner "Offline…", join/arrive buttons disabled; *End Study* → "Waiting to sync"; airplane mode off → syncs once, one record in the log.
11. Enable reminders + allow notifications on A (Home Screen app), arrive, and leave it for an hour → lock-screen notification "You've studied for 1 hour"; tapping it opens the study screen. End the session → no further reminders. Sign out → no reminders on that device.
12. Last member ends → table becomes empty on the map; if others remain, their timers continue.

## 8. Free-tier notes (verify current terms before launch)

- **Supabase Free:** limited DB size / MAU / Edge Function invocations; projects **pause after a period
  of inactivity** (paused projects stop cron jobs and reminders until resumed). Cron and Realtime are
  available on Free.
- **Vercel Hobby:** intended for personal, non-commercial projects.
- Upgrading either plan is a decision for the project owner; nothing in this repo requires a paid plan.

## 9. Known limitations

- Seat availability comes only from Lamplight check-ins; there is no physical detection.
- At 100% zoom on small phones, neighbouring table markers overlap; zoom in (pinch or +) to tap precisely.
- Web Push on iOS needs the Home Screen app and iOS 16.4+; desktop results do not prove lock-screen delivery.
- A Lamplight account is not Penn identity verification; anyone can create one.
- No self-service password reset; the admin resets passwords (§4).
