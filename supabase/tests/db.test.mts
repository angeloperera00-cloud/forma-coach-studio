/**
 * Database verification on real PostgreSQL (PGlite, in memory — no Docker, no Supabase project):
 * every migration in order, re-runs, the starter seed, RLS isolation between coaches, reference
 * ownership, private photo links and constraints matching the app's limits.
 * Supabase internals the migrations use (auth.users, auth.uid(), storage.buckets, roles) are stubbed
 * with the same names and meaning. Fictional data only.
 *
 * Usage: npm run test:db
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- rows of ad-hoc test queries */
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { createDemoData } from "@/lib/data/seed/demo";
import { nutritionPlanInput, workoutPlanInput } from "@/lib/domain/schemas";

const repo = process.cwd();
const mig = (f: string) => fs.readFileSync(path.join(repo, "supabase/migrations", f), "utf8");
const migrations = fs.readdirSync(path.join(repo, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();

// Payloads exactly as the app sends them: demo seed → the app's own input schemas.
const demo = createDemoData();
const payloads = {
  workout: workoutPlanInput.parse(demo.workoutPlans.find((p) => p.days.some((d) => d.exercises.length > 0))),
  nutrition: nutritionPlanInput.parse(demo.nutritionPlans.find((p) => p.meals.length > 0)),
};

type Row = Record<string, any>;
let pass = 0, fail = 0;
const ok = (cond: unknown, label: string) => (cond ? (pass++, console.log("  ✓", label)) : (fail++, console.log("  ✗", label)));
async function throws(fn: () => Promise<unknown>, label: string, re?: RegExp) {
  try { await fn(); ok(false, `${label} (no error)`); }
  catch (err) { const e = err as Error; ok(!re || re.test(e.message), `${label}${re && !re.test(e.message) ? ` — unexpected: ${e.message}` : ""}`); }
}

const db = new PGlite();

// ---- Minimal Supabase platform stubs (same names/semantics as Supabase) ----
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, phone text, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant select on auth.users to service_role;
  create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
`);

console.log("1. Migrations in order");
for (const f of migrations) {
  try { await db.exec(mig(f)); ok(true, f); } catch (err) { const e = err as Error; ok(false, `${f}: ${e.message}`); }
}
console.log("2. Re-runnable migrations and seed");
const rerunnable = migrations.filter((f) => f >= "20261204");
for (const f of rerunnable) {
  try { await db.exec(mig(f)); ok(true, `${f} applied twice`); } catch (err) { const e = err as Error; ok(false, `${f} twice: ${e.message}`); }
}
const seed = fs.readFileSync(path.join(repo, "supabase/seed.sql"), "utf8");
for (const n of [1, 2]) {
  try { await db.exec(seed); ok(true, `seed run ${n}`); } catch (err) { const e = err as Error; ok(false, `seed run ${n}: ${e.message}`); }
}
const counts = (await db.query<Row>("select (select count(*) from exercises)::int e, (select count(*) from foods)::int f")).rows[0];
const seedEx = (seed.match(/insert into public\.exercises/g) ?? []).length, seedFood = (seed.match(/insert into public\.foods/g) ?? []).length;
ok(counts.e === seedEx && counts.f === seedFood, `library seeded once after two runs (${counts.e}/${seedEx} exercises, ${counts.f}/${seedFood} foods)`);
const bucket = (await db.query<Row>("select public from storage.buckets where id = 'media'")).rows[0];
console.log(`   media bucket public = ${bucket?.public}`);

// ---- Users: A and B approved coaches, P pending ----
const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002", P = "cccccccc-0000-4000-8000-000000000003";
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'tonia@example.com', '{"full_name":"Tonia Prova"}'), ('${B}', 'altro.coach@example.com', '{}'), ('${P}', 'sconosciuto@example.com', '{}')`);
const acc = (await db.query<Row>("select count(*)::int n, bool_and(status = 'pending') pending from coach_accounts")).rows[0];
ok(acc.n === 3 && acc.pending, "new auth users get a pending account (trigger)");
await db.exec(`update coach_accounts set status = 'approved' where user_id in ('${A}', '${B}')`);

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user ?? ""}', false);`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);"); }
}
async function asAnon<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("set role anon;");
  try { return await fn(); } finally { await db.exec("reset role;"); }
}

console.log("3. Coach A works normally");
const clientA = "11111111-1111-4111-8111-111111111111";
await as(A, async () => {
  await db.query<Row>(`insert into clients (id, first_name, last_name, phone, goal) values ($1, 'Giulia', 'Prova', '+393331234567', 'strength')`, [clientA]);
  const w = { ...payloads.workout, clientId: clientA };
  await db.query<Row>("select public.save_workout_plan_checked($1::jsonb)", [JSON.stringify(w)]);
  const n = { ...payloads.nutrition, clientId: clientA };
  await db.query<Row>("select public.save_nutrition_plan_checked($1::jsonb)", [JSON.stringify(n)]);
  // save again (autosave updates the same plan)
  await db.query<Row>("select public.save_workout_plan_checked($1::jsonb)", [JSON.stringify({ ...w, name: "Scheda aggiornata" })]);
  const r = (await db.query<Row>(`select (select count(*) from clients)::int c, (select name from workout_plans where id = $1) wn,
    (select count(*) from workout_exercises we join workout_days d on d.id = we.day_id where d.plan_id = $1)::int ex,
    (select count(*) from meal_entries where plan_id = $2)::int meals,
    (select coach_id from workout_plans where id = $1) owner`, [w.id, n.id])).rows[0];
  const expectedEx = payloads.workout.days.reduce((s, d) => s + d.exercises.length, 0);
  ok(r.c === 1, "A sees own client");
  ok(r.wn === "Scheda aggiornata", "workout plan saved and updated via RPC");
  ok(r.ex === expectedEx, `all ${expectedEx} exercises saved (no duplicates after re-save)`);
  ok(r.meals === payloads.nutrition.meals.length, `all ${payloads.nutrition.meals.length} meals saved`);
  ok(r.owner === A, "rows owned by A (coach_id default)");
  await db.query<Row>(`insert into exercises (id, name, primary_muscles, equipment, difficulty, is_custom) values ('22222222-2222-4222-8222-222222222222', 'Esercizio di A', '{glutes}', 'bodyweight', 'beginner', true)`);
});

console.log("4. Coach B cannot see or touch A's data");
await as(B, async () => {
  const r = (await db.query<Row>(`select (select count(*) from clients)::int c, (select count(*) from workout_plans)::int w,
    (select count(*) from nutrition_plans)::int n, (select count(*) from meal_entries)::int m, (select count(*) from workout_exercises)::int we,
    (select count(*) from exercises where name = 'Esercizio di A')::int ownEx, (select count(*) from exercises)::int libEx`)).rows[0];
  ok(r.c === 0 && r.w === 0 && r.n === 0 && r.m === 0 && r.we === 0, "B sees no clients, plans, meals or exercises rows of A");
  ok(r.ownex === 0, `B does not see A custom exercise (${r.ownex})`);
  ok(r.libex === counts.e, `B sees the shared starter library (${r.libex}/${counts.e})`);
  const upd = await db.query<Row>(`update clients set first_name = 'Hacked' where id = $1`, [clientA]);
  ok(upd.affectedRows === 0, "B cannot update A's client");
  const del = await db.query<Row>(`delete from workout_plans where id = $1`, [payloads.workout.id]);
  ok(del.affectedRows === 0, "B cannot delete A's plan");
  const shared = await db.query<Row>(`update exercises set name = 'Rotto' where coach_id is null`);
  ok(shared.affectedRows === 0, "B cannot modify the shared library");
  await throws(() => db.query<Row>("select public.save_workout_plan_checked($1::jsonb)", [JSON.stringify({ ...payloads.workout, clientId: clientA, name: "Sovrascritta" })]), "B cannot overwrite A's plan by id or use A's client");
  await throws(() => db.query<Row>("select public.save_workout_plan_checked($1::jsonb)", [JSON.stringify({ ...payloads.workout, clientId: null, name: "Sovrascritta" })]), "B cannot overwrite A's plan by id (no client)");
  await throws(() => db.query<Row>(`insert into workout_plans (id, client_id, name, status) values (gen_random_uuid(), $1, 'x', 'draft')`, [clientA]), "B cannot attach a plan to A's client");
  await throws(() => db.query<Row>(`insert into clients (id, first_name, last_name, goal, coach_id) values (gen_random_uuid(), 'X', 'Y', 'strength', $1)`, [A]), "B cannot insert rows owned by A");
});
const still = (await db.query<Row>(`select (select name from workout_plans where id = $1) n, (select first_name from clients where id = $2) c`, [payloads.workout.id, clientA])).rows[0];
ok(still.n === "Scheda aggiornata" && still.c === "Giulia", "A's data unchanged after B's attempts");

console.log("5. Pending coach and anonymous visitors");
await as(P, async () => {
  const r = (await db.query<Row>(`select (select count(*) from clients)::int c, (select count(*) from exercises)::int e`)).rows[0];
  ok(r.c === 0, "pending coach sees no clients");
  ok(r.e === 0, `pending coach sees no library (${r.e})`);
  await throws(() => db.query<Row>(`insert into clients (id, first_name, last_name, goal) values (gen_random_uuid(), 'X', 'Y', 'strength')`), "pending coach cannot insert");
});
await asAnon(async () => {
  await throws(() => db.query<Row>("select * from clients"), "anon cannot read clients", /permission denied/);
  await throws(() => db.query<Row>("select public.save_workout_plan_checked('{}'::jsonb)"), "anon cannot call save RPC", /permission denied/);
});

console.log("6. Constraints match the app's limits");
const lim = (await db.query<Row>(`select conrelid::regclass::text t, pg_get_constraintdef(oid) d from pg_constraint where contype = 'c' and pg_get_constraintdef(oid) like '%char_length(notes)%'`)).rows;
const notes = Object.fromEntries(lim.map((r) => [r.t, Number(r.d.match(/<= (\d+)/)?.[1])]));
console.log("   notes limits:", JSON.stringify(notes));
ok(notes.nutrition_plans === 500, "nutrition_plans.notes ≤ 500 (editor and schema: 500)");
ok(notes.workout_plans === 1000, "workout_plans.notes ≤ 1000 (editor and schema: 1000)");

console.log("7. References must point at the coach's own rows (security hardening)");
const dayA = payloads.workout.days[0].id;
const recipeShared = (await db.query<Row>("select id from foods where kind = 'recipe' and coach_id is null limit 1")).rows[0]?.id;
const anyFood = (await db.query<Row>("select id from foods where coach_id is null and kind <> 'recipe' limit 1")).rows[0].id;
const libEx = (await db.query<Row>("select id from exercises where coach_id is null limit 1")).rows[0].id;
await as(B, async () => {
  await db.query<Row>(`insert into workout_plans (id, name, status) values ('33333333-3333-4333-8333-333333333333', 'Piano di B', 'draft')`);
  await db.query<Row>(`insert into workout_days (id, plan_id, weekday, title) values ('44444444-4444-4444-8444-444444444444', '33333333-3333-4333-8333-333333333333', 1, 'Giorno B')`);
  await db.query<Row>(`insert into workout_exercises (id, day_id, exercise_id, position, sets, reps, rest_seconds) values (gen_random_uuid(), '44444444-4444-4444-8444-444444444444', $1, 0, 3, '10', 60)`, [libEx]);
  ok(true, "B builds own plan with a library exercise");
  await throws(() => db.query<Row>(`insert into workout_days (id, plan_id, weekday, title) values (gen_random_uuid(), $1, 2, 'Iniettato')`, [payloads.workout.id]), "B cannot add a day to A's plan", /row-level security/);
  await throws(() => db.query<Row>(`insert into workout_exercises (id, day_id, exercise_id, position, sets, reps, rest_seconds) values (gen_random_uuid(), $1, $2, 9, 3, '10', 60)`, [dayA, libEx]), "B cannot add an exercise to A's day", /row-level security/);
  await throws(() => db.query<Row>(`insert into workout_exercises (id, day_id, exercise_id, position, sets, reps, rest_seconds) values (gen_random_uuid(), '44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 1, 3, '10', 60)`), "B cannot use A's custom exercise", /row-level security/);
  await throws(() => db.query<Row>(`insert into meal_entries (id, plan_id, day, slot, position, food_id, name, amount, unit) values (gen_random_uuid(), $1, 0, 'breakfast', 9, $2, 'Iniettato', 100, 'g')`, [payloads.nutrition.id, anyFood]), "B cannot add a meal to A's nutrition plan", /row-level security/);
  await throws(() => db.query<Row>(`insert into client_notes (id, client_id, body) values (gen_random_uuid(), $1, 'nota')`, [clientA]), "B cannot add a note to A's client", /row-level security/);
  await throws(() => db.query<Row>(`update workout_plans set client_id = $1 where id = '33333333-3333-4333-8333-333333333333'`, [clientA]), "B cannot move own plan onto A's client", /row-level security/);
  if (recipeShared) await throws(() => db.query<Row>(`insert into recipe_ingredients (id, recipe_id, food_id, amount, position) values (gen_random_uuid(), $1, $2, 10, 9)`, [recipeShared, anyFood]), "B cannot change a shared recipe", /row-level security/);
});
await as(A, async () => {
  await db.query<Row>("select public.save_workout_plan_checked($1::jsonb)", [JSON.stringify({ ...payloads.workout, clientId: clientA, name: "Dopo hardening" })]);
  await db.query<Row>("select public.save_nutrition_plan_checked($1::jsonb)", [JSON.stringify({ ...payloads.nutrition, clientId: clientA })]);
  ok(true, "A still saves full workout and nutrition plans through the RPCs");
});

console.log("8. Private photos");
const host = "https://abcd.supabase.co/storage/v1/object/public/media/";
const f1 = "0f8fad5b-d9cb-469f-a165-70867728950e.jpg";
ok((await db.query<Row>("select public from storage.buckets where id = 'media'")).rows[0].public === false, "media bucket is private");
// links saved BEFORE the migration (trigger off, like an old database), then the migration runs again
await db.exec("alter table clients disable trigger tonia_private_media; alter table exercises disable trigger tonia_private_media; alter table nutrition_plans disable trigger tonia_private_media;");
await db.query<Row>(`update clients set avatar_url = $1 where id = $2`, [`${host}${A}/avatars/${f1}`, clientA]);
await db.query<Row>(`update exercises set image_urls = array[$1, '/exercises/squat.jpg', $2] where id = '22222222-2222-4222-8222-222222222222'`, [`${host}exercises/${f1}`, `${host}studio/exercises/${f1}?t=1`]);
await db.query<Row>(`update nutrition_plans set settings = jsonb_set(coalesce(settings, '{}'), '{img}', to_jsonb($1::text)) where id = $2`, [`${host}${A}/foods/${f1}`, payloads.nutrition.id]);
await db.exec("alter table clients enable trigger tonia_private_media; alter table exercises enable trigger tonia_private_media; alter table nutrition_plans enable trigger tonia_private_media;");
await db.exec(mig(migrations.find((f) => f.includes("security_hardening"))!));
const m = (await db.query<Row>(`select (select avatar_url from clients where id = $1) a, (select image_urls from exercises where id = '22222222-2222-4222-8222-222222222222') e, (select settings ->> 'img' from nutrition_plans where id = $2) s`, [clientA, payloads.nutrition.id])).rows[0];
ok(m.a === `/api/media/s/${A}/avatars/${f1}`, `saved avatar link rewritten (${m.a})`);
ok(JSON.stringify(m.e) === JSON.stringify([`/api/media/s/legacy/exercises/${f1}`, "/exercises/squat.jpg", `/api/media/s/studio/exercises/${f1}`]), `exercise images rewritten, bundled kept (${m.e})`);
ok(m.s === `/api/media/s/${A}/foods/${f1}`, `link inside nutrition settings rewritten (${m.s})`);
await as(A, async () => {
  await db.query<Row>(`update clients set avatar_url = $1 where id = $2`, [`${host}${A}/avatars/${f1}`, clientA]);
  await db.query<Row>(`insert into foods (id, name, category, kind, unit, serving_size, kcal_100, image_url) values (gen_random_uuid(), 'Foto vecchia', 'fruit', 'food', 'g', 100, 50, $1)`, [`${host}foods/${f1}`]);
});
const t2 = (await db.query<Row>(`select (select avatar_url from clients where id = $1) a, (select image_url from foods where name = 'Foto vecchia') f`, [clientA])).rows[0];
ok(t2.a === `/api/media/s/${A}/avatars/${f1}` && t2.f === `/api/media/s/legacy/foods/${f1}`, "old links written later are rewritten by the trigger");
ok((await db.query<Row>("select public.tonia_media_url('https://evil.example/storage/v1/object/public/media/../x.jpg') u")).rows[0].u.startsWith("https://evil"), "invalid paths are left unchanged (not turned into app links)");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
