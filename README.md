# tonia. · Personal Trainer Studio

Web app for Tonia, personal trainer, to do three things quickly from a phone or a computer:

1. **Workout sheets** (schede di allenamento) — days, exercises with photos, sets, reps, load, rest, notes.
2. **Nutrition sheets** (schede alimentari) — days, meals with times, foods and recipes with quantities, alternatives (“oppure”), preparation and notes.
3. **Sharing** — PDF (A4) or images (PNG/JPG) of the whole sheet, a day or a single exercise, sent through WhatsApp.

The interface is in Italian only.

## Features

- **Home** — “Buongiorno, Tonia!”, the two main actions (new workout sheet, new nutrition sheet), shortcuts, recent sheets and clients. No analytics.
- **Navigation** — five sections (Home, Clienti, Schede, Alimentazione, Altro): compact sidebar on computers, bottom bar on phones, a back button on every inner page.
- **Workout builder** — client → name → days → exercises → details → preview → share. Three columns on computers (Giorni / Esercizi / Dettagli esercizio), stacked on phones. Unlimited days and exercises, drag and drop or up/down, duplicate, replace, search with filters and favourites, rest in seconds or minutes, instructions and notes, advanced options (superset/circuit, RPE, RIR, tempo), templates, duplicate for another client.
- **Nutrition builder** — client → name → days → meals and foods → details → preview → share. Standard and custom meals with optional time, notes, preparation and image; foods or recipes from the library or added by hand; alternatives; quantities with units. Totals say whether values are verified, estimated or unavailable (unknown values are never invented, and alternatives are not added to totals). Custom foods with per-100 g values only when known, optionally saved to the library. Editing or deleting a library food never changes sheets already saved (each sheet keeps its own copy of the values).
- **Libraries** — exercises in 11 categories with photos, custom exercises (“Salva nella mia libreria”); foods and recipes.
- **Clients** — Nome, Cognome, Numero WhatsApp, Email (optional), Obiettivo, Note, plus optional details; search by first or last name; quick creation inside the builders; history of all the client's sheets.
- **Saving** — autosave with visible status (“Salvataggio in corso…”, “Tutte le modifiche sono state salvate.”, “Impossibile salvare. Riprova.”), local draft recovery after a refresh or a lost connection (“Bozza recuperata.”), manual save, undo/redo, warning before leaving with unsaved changes, confirmations for destructive actions.
- **PDF** — A4 with Tonia branding, client, title, date, days or meals, notes and “Pagina X di Y”. Two styles: “Scheda con immagini” and “Scheda semplice”. Rows and note boxes are never split across pages; day and meal titles never stay alone at the bottom of a page.
- **Images** — PNG or JPG of the sheet content only (no app interface). Long days are split (7 exercises or 4 meals per image) so text stays readable on a phone.
- **Client area** (optional) — invited clients sign in and see their published sheets read-only, with PDF/PNG/JPG downloads.
- **Other tools** (under “Altro”) — progress records, calendar, notifications, settings (profile, default WhatsApp messages, PDF footer, data export).

Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Radix UI, Lucide, React Hook Form + Zod, dnd-kit, @react-pdf/renderer, next/og + sharp (images), Supabase (Postgres, Storage, Auth). Playwright is used for browser checks.

## WhatsApp sharing — how it really works

A web page **cannot attach files to a WhatsApp link**: `wa.me` only opens a chat with a prepared text. So:

- The share window prepares the PDF and the images **as soon as it opens**, so the tap on “Invia PDF” / “Invia immagini” can open the share panel immediately (browsers require that).
- **Phones and tablets**: the system share panel (Web Share API) opens with the files and the message; choose WhatsApp and the chat. Some apps drop the text when files are shared: “Copia” puts the message on the clipboard.
- **Computers**: the files are downloaded and WhatsApp Web opens with the message; attach the files with the paperclip 📎 and press send. If the browser blocks the new tab, a link is shown instead.
- Nothing is ever sent automatically, and the app never says “Inviato”: WhatsApp does not tell a web page whether a message was sent.
- The message is editable each time and can be saved as the default (“Usa sempre questo messaggio”).

## Quick start (demo mode)

Requirements: Node.js ≥ 20.9 and npm.

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no environment variables the app runs in **demo mode**: fictional sample data is created in `.demo-data/db.json` (uploads in `.demo-data/media/`). Reset it from **Altro → Impostazioni → Dati**, or delete the `.demo-data` folder.

Demo mode is for trying the app: on serverless hosting (e.g. Vercel) files are not kept between requests, so **use Supabase for real use**.

## Security and data

- **Real client data always requires sign-in.** When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, sign-in is enforced whatever `REQUIRE_LOGIN` says, and the demo credentials are disabled. Only the demo store (fictional data) can run without sign-in.
- **Demo and real data are separate**: demo data lives only in `.demo-data/`; nothing copies it into Supabase.
- Sessions are checked on the server for every page, server action and PDF/image/export/upload route; failed sign-ins are rate-limited.
- All tables have Row Level Security; each coach sees only their own data. The service role key is used only on the server (never `NEXT_PUBLIC_`).
- Uploads are checked by their real file type (JPG/PNG/WebP, max 5 MB).
- **Photos are private**: uploads are stored in a private Supabase bucket and served by the app only to their coach (and that coach's invited clients); PDF and image exports embed only the requester's own photos.
- Every reference a coach saves (client, plan, day, food, exercise) must be their own row or a shared library item: enforced by the database, not only by the app.
- Security headers on every response; `npm audit` reports 0 known vulnerabilities.

## Database setup (Supabase)

1. Create a project at [supabase.com](https://supabase.com).
2. Run the migrations **in order** (`supabase db push`, or the SQL Editor):
   1. `supabase/migrations/20261115000000_forma_init.sql`
   2. `supabase/migrations/20261116000000_multi_coach_auth.sql`
   3. `supabase/migrations/20261117000000_client_access.sql`
   4. `supabase/migrations/20261204000000_tonia.sql` — additive and re-runnable: custom meals, alternatives, meal settings, advanced exercise options, unknown nutrition values stored as empty instead of 0. Nothing is deleted or rewritten.
   5. `supabase/migrations/20261205000000_security_hardening.sql` — additive and re-runnable: reference ownership checks, private photo bucket (saved links rewritten). On an existing installation deploy the app first, then run it: see [`docs/PRODUCTION.md`](docs/PRODUCTION.md).
3. Load the starter library: run `supabase/seed.sql` (safe to run more than once).
4. Copy `.env.example` to `.env.local` and fill it in (see below). On Vercel, set the same variables in Project → Settings → Environment Variables.
5. Sign-in providers: [`docs/AUTH_SETUP.md`](docs/AUTH_SETUP.md).

The technical names (`forma_init`, cookie names, the Vercel project `forma-coach-studio`) are unchanged on purpose, so existing deployments and data keep working.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | real use | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | real use | Server-only key for data access |
| `SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEY` | Supabase Auth | Public key used for sign-in |
| `SITE_URL` | Supabase Auth | Public URL used in OAuth/email redirects |
| `REQUIRE_LOGIN` | no | `true` to require sign-in in demo mode too (always on with Supabase) |
| `COACH_EMAIL` | real use | Supabase Auth: first administrator. Local sign-in: the only account |
| `COACH_PASSWORD` | local sign-in | Password when not using Supabase Auth (≥ 8 characters) |
| `AUTH_SECRET` | local sign-in in production | Signs the session cookie (≥ 32 random characters) |
| `NEXT_PUBLIC_APP_TIMEZONE` | no | Default `Europe/Rome` |
| `DEMO_DATA_DIR` | no | Demo data folder (default `.demo-data`) |

Never commit `.env.local` (it is ignored by git).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm run lint` | ESLint |
| `npm run typecheck` | Route types + TypeScript |
| `npm run db:seed-sql` | Regenerate `supabase/seed.sql` from the starter library |
| `npm run check:prod [-- --live]` | Pre-deploy check of the production variables (and, with `--live`, of the Supabase project: migrations, private bucket, library) |
| `npm run test:unit` | Unit tests (photo paths and access rules) |
| `npm run test:db` | All migrations on real PostgreSQL in memory (PGlite): seed, RLS isolation between coaches, reference ownership, private photo links |
| `npm run test:e2e` | Playwright end-to-end tests (desktop 1440, tablet 820, phone 390) on a fresh, fictional demo store with sign-in required |
| `npm run build && E2E_SERVER=prod npm run test:e2e` | Same tests against the production build |
| `npm run audit:responsive -- <url> <dir> <paths…>` | Screenshots at 320–1920 px and horizontal-overflow check |
| `node scripts/dialog-audit.mjs <url> <dir>` | Opens the main dialogs and menus at 320–1440 px and checks they fit the screen |
| `node scripts/export-examples.mjs <url> <dir>` | Screenshots of the main pages and example PDF/PNG/JPG exports |

The tests use Google Chrome (`PW_CHANNEL=""` to use Playwright's Chromium instead). Uploaded images are re-encoded on the server: EXIF rotation applied, metadata (e.g. GPS position) removed, max 1600 px, WebP stored as JPG/PNG.

## Deploy

Vercel or any Node host: set the environment variables (Supabase mode for real use), then `npm run build && npm start`. PDF and image generation run in the Node runtime and read the bundled fonts from `src/lib/pdf/fonts` and images from `public/`.

Follow [`docs/PRODUCTION.md`](docs/PRODUCTION.md). Use a **preview deployment** to test changes; promote to production only after checking sign-in, saving, PDF/images and WhatsApp sharing on a real phone.

## Project structure

```
src/app/(app)/        coach pages (home, clients, workouts, nutrition, “altro” tools, settings)
src/app/portale/      read-only client area
src/app/api/          PDF, images, client-area downloads, export, uploads, demo media
src/components/       UI by feature (shell, workouts, nutrition, editor, share, clients, library…)
src/lib/data/         repository interface + Supabase and demo implementations, seed data
src/lib/domain/       types, constants, zod schemas, workout/nutrition calculations
src/lib/export/       how sheets are split into images
src/lib/pdf/          PDF documents and share images
src/lib/auth/         sessions (Supabase Auth or signed cookie)
src/proxy.ts          sign-in redirect + Supabase session refresh
supabase/             SQL migrations and starter seed
```

## Credits

- Exercise photos: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain / Unlicense).
- Food illustrations and emoji: [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT).
- Font: [Inter](https://rsms.me/inter/) (SIL Open Font License, `src/lib/pdf/fonts/OFL.txt`).
- Nutrition values of the starter foods are indicative (shown as “stimati”); verify them against your reference source.
