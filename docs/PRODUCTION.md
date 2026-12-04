# Going to production

A step-by-step checklist for publishing Tonia on Vercel with Supabase. Nothing here runs automatically.

## 1. Supabase project

1. Create the project (EU region, e.g. Frankfurt, for clients in Italy) and enable **daily backups / Point-in-Time Recovery** (Project → Database → Backups).
2. Run the migrations **in this order** (SQL Editor or `supabase db push`):
   1. `20261115000000_forma_init.sql`
   2. `20261116000000_multi_coach_auth.sql`
   3. `20261117000000_client_access.sql`
   4. `20261204000000_tonia.sql`
   5. `20261205000000_security_hardening.sql` — **only after step 3 below** if the app is already live (see "Existing installation").
3. Run `supabase/seed.sql` (starter exercise and food library; safe to run again).
4. Authentication → URL configuration: **Site URL** = your public address (same as `SITE_URL`); add `https://<your-domain>/auth/callback` to the redirect URLs. Providers: see [`AUTH_SETUP.md`](AUTH_SETUP.md).

## 2. Vercel environment variables (Production and Preview)

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | `https://<project>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key — **never** with a `NEXT_PUBLIC_` prefix |
| `SUPABASE_ANON_KEY` (or `SUPABASE_PUBLISHABLE_KEY`) | public key, for Supabase Auth |
| `SITE_URL` | `https://<your-domain>` |
| `COACH_EMAIL` | the studio owner's email: becomes the first administrator |

Local sign-in instead of Supabase Auth (single studio): `COACH_EMAIL`, `COACH_PASSWORD` (≥ 12 characters) and `AUTH_SECRET` (`openssl rand -hex 32`). The app refuses to sign sessions without `AUTH_SECRET` when real data is configured.

Do not set `DEMO_DATA_DIR`, `REQUIRE_LOGIN=false` or `ENABLE_ENGLISH` in production.

## 3. Check, then deploy a Preview first

```bash
npm run check:prod             # variables (reads .env.production.local / .env.local or the shell)
npm run check:prod -- --live   # also: migrations applied, photo bucket private, library loaded (read-only)
```

Deploy a **Preview** (push a branch), then on a real phone and a computer: sign in, create a client, a workout sheet with a custom exercise **with a photo**, a nutrition sheet, reload, download PDF and images, share to WhatsApp (phone: share panel with files; computer: downloads + WhatsApp Web). Only then promote to Production.

## Existing installation (photos already uploaded)

Photos are moving from a public bucket to a private one served by the app.

1. Deploy the new app version first (it serves `/api/media/s/…` and still shows old public links).
2. Run `20261205000000_security_hardening.sql`. It makes the bucket private, rewrites saved photo links to `/api/media/s/…`, and adds a trigger that rewrites old links written later (e.g. from a draft saved in a browser before the update).
3. Check a few photos (client avatar, custom exercise, meal image) in the app and in a PDF.

Undo if ever needed: `update storage.buckets set public = true where id = 'media';` — rewritten links keep working either way.

Files uploaded by the very first version (stored without a coach folder) are readable by any approved coach or invited client of the studio; their names are random and never listed. Everything uploaded since is readable only by its coach and that coach's invited clients.

## Controllo dati

The security migration prints a warning if existing rows point at another coach's data (possible only through direct API calls before this migration). To list them:

```sql
select 'workout_plans' t, x.id from workout_plans x join clients c on c.id = x.client_id where c.coach_id is distinct from x.coach_id
union all select 'nutrition_plans', x.id from nutrition_plans x join clients c on c.id = x.client_id where c.coach_id is distinct from x.coach_id
union all select 'workout_days', x.id from workout_days x join workout_plans p on p.id = x.plan_id where p.coach_id is distinct from x.coach_id
union all select 'meal_entries', x.id from meal_entries x join nutrition_plans p on p.id = x.plan_id where p.coach_id is distinct from x.coach_id;
```

Review them before deleting anything.

## Verification included in the repository

| Command | What it checks |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `npm run build` | Types, lint, production build |
| `npm run test:unit` | Photo path validation and access rules |
| `npm run test:db` | All migrations on real PostgreSQL (PGlite): order, re-runs, seed, RLS isolation between coaches, reference ownership, private photo links, limits |
| `npm run build && E2E_SERVER=prod npm run test:e2e` | Browser tests on desktop, tablet and phone (fictional demo data) |

`test:db` runs PostgreSQL itself but not the Supabase services (PostgREST, Auth, Storage): the Preview check in step 3 covers those.

## Security summary

- Sign-in required for every page, server action and download when real data is configured; sessions verified on the server.
- Per-coach isolation by Row Level Security (queries run as the signed-in coach); references checked on write.
- Photos in a private bucket, served after an ownership check; exports only embed the requester's own photos; uploads re-encoded (EXIF rotation, metadata such as GPS removed, max 1600 px).
- Security headers: no framing, `nosniff`, strict referrer, HSTS, unused browser features disabled.
- `npm audit`: 0 known vulnerabilities at the time of writing.
