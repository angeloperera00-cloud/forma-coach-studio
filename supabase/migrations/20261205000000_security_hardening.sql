-- =============================================================================
-- Tonia — security hardening (additive, re-runnable, deletes nothing)
--
-- 1. Write policies also check what a row POINTS TO. Foreign keys ignore Row Level Security,
--    so until now a coach could save a plan, day, meal or note that referenced another coach's
--    client or plan (they could not read it, but the row was accepted, and the clients' area
--    — which reads with the service role, filtered by client — could show it to that client).
--    Now every reference must be one of the coach's own rows (or a shared library item).
-- 2. Photos: the Storage bucket "media" becomes PRIVATE. Images are served by the app at
--    /api/media/s/<owner>/<folder>/<file> after checking who is asking. Saved public links are
--    rewritten, and a trigger rewrites any old link written later (e.g. from an old draft).
--
-- ORDER: deploy the app version that serves /api/media/s/ FIRST, then run this migration.
-- Undo for step 2 (if ever needed): update storage.buckets set public = true where id = 'media';
-- (the rewritten links keep working either way, because the app reads them with the service role).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ownership of references
-- -----------------------------------------------------------------------------
do $$
declare
  own constant text := 'coach_id = auth.uid() and public.is_coach()';
  client_ref constant text := ' and (%1$I.client_id is null or exists (select 1 from public.clients c where c.id = %1$I.client_id and c.coach_id = auth.uid()))';
  t text;
  extra text;
begin
  foreach t in array array['activity', 'appointments', 'client_notes', 'progress_records', 'workout_plans', 'nutrition_plans'] loop
    extra := format(client_ref, t);
    execute format('drop policy if exists %I on public.%I', t || '_own', t);
    execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s%s)', t || '_own', t, own, own, extra);
  end loop;

  execute 'drop policy if exists workout_days_own on public.workout_days';
  execute format($p$create policy workout_days_own on public.workout_days for all to authenticated using (%1$s) with check (%1$s
    and exists (select 1 from public.workout_plans p where p.id = workout_days.plan_id and p.coach_id = auth.uid()))$p$, own);

  execute 'drop policy if exists workout_exercises_own on public.workout_exercises';
  execute format($p$create policy workout_exercises_own on public.workout_exercises for all to authenticated using (%1$s) with check (%1$s
    and exists (select 1 from public.workout_days d where d.id = workout_exercises.day_id and d.coach_id = auth.uid())
    and exists (select 1 from public.exercises e where e.id = workout_exercises.exercise_id and (e.coach_id is null or e.coach_id = auth.uid())))$p$, own);

  execute 'drop policy if exists meal_entries_own on public.meal_entries';
  execute format($p$create policy meal_entries_own on public.meal_entries for all to authenticated using (%1$s) with check (%1$s
    and exists (select 1 from public.nutrition_plans p where p.id = meal_entries.plan_id and p.coach_id = auth.uid())
    and (meal_entries.food_id is null or exists (select 1 from public.foods f where f.id = meal_entries.food_id and (f.coach_id is null or f.coach_id = auth.uid()))))$p$, own);

  execute 'drop policy if exists recipe_ingredients_write on public.recipe_ingredients';
  execute format($p$create policy recipe_ingredients_write on public.recipe_ingredients for all to authenticated using (%1$s) with check (%1$s
    and exists (select 1 from public.foods r where r.id = recipe_ingredients.recipe_id and r.coach_id = auth.uid())
    and exists (select 1 from public.foods f where f.id = recipe_ingredients.food_id and (f.coach_id is null or f.coach_id = auth.uid())))$p$, own);
end
$$;

-- Report rows that already point at another coach's data (nothing is changed: review them by hand).
do $$
declare
  n bigint;
  total bigint := 0;
  q text;
begin
  foreach q in array array[
    'select count(*) from public.workout_plans x join public.clients p on p.id = x.client_id where p.coach_id is distinct from x.coach_id',
    'select count(*) from public.nutrition_plans x join public.clients p on p.id = x.client_id where p.coach_id is distinct from x.coach_id',
    'select count(*) from public.client_notes x join public.clients p on p.id = x.client_id where p.coach_id is distinct from x.coach_id',
    'select count(*) from public.progress_records x join public.clients p on p.id = x.client_id where p.coach_id is distinct from x.coach_id',
    'select count(*) from public.appointments x join public.clients p on p.id = x.client_id where p.coach_id is distinct from x.coach_id',
    'select count(*) from public.activity x join public.clients p on p.id = x.client_id where p.coach_id is distinct from x.coach_id',
    'select count(*) from public.workout_days x join public.workout_plans p on p.id = x.plan_id where p.coach_id is distinct from x.coach_id',
    'select count(*) from public.workout_exercises x join public.workout_days p on p.id = x.day_id where p.coach_id is distinct from x.coach_id',
    'select count(*) from public.meal_entries x join public.nutrition_plans p on p.id = x.plan_id where p.coach_id is distinct from x.coach_id'
  ] loop
    execute q into n;
    total := total + n;
  end loop;
  if total > 0 then
    raise warning 'Tonia: % rows reference data of another coach. See docs/PRODUCTION.md ("Controllo dati") before going live.', total;
  else
    raise notice 'Tonia: no rows reference data of another coach.';
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. Private photos
-- -----------------------------------------------------------------------------
-- Public Storage link → app link. Paths: <owner>/<folder>/<file> or, from the first version, <folder>/<file>.
create or replace function public.tonia_media_url(u text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when u ~ '^https?://[^/]+/storage/v1/object/public/media/([0-9a-f-]{36}|studio)/(avatars|exercises|foods)/[0-9a-f-]{36}\.(jpg|png|webp)([?#].*)?$'
      then regexp_replace(u, '^https?://[^/]+/storage/v1/object/public/media/([^?#]+).*$', '/api/media/s/\1')
    when u ~ '^https?://[^/]+/storage/v1/object/public/media/(avatars|exercises|foods)/[0-9a-f-]{36}\.(jpg|png|webp)([?#].*)?$'
      then regexp_replace(u, '^https?://[^/]+/storage/v1/object/public/media/([^?#]+).*$', '/api/media/s/legacy/\1')
    else u
  end;
$$;

-- Same, for links inside the nutrition settings JSON (meal images).
create or replace function public.tonia_media_json(j jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select case when j is null then null else regexp_replace(regexp_replace(j::text,
    'https?://[^/"]+/storage/v1/object/public/media/((?:[0-9a-f-]{36}|studio)/(?:avatars|exercises|foods)/[0-9a-f-]{36}\.(?:jpg|png|webp))(?:[?#][^"]*)?', '/api/media/s/\1', 'g'),
    'https?://[^/"]+/storage/v1/object/public/media/((?:avatars|exercises|foods)/[0-9a-f-]{36}\.(?:jpg|png|webp))(?:[?#][^"]*)?', '/api/media/s/legacy/\1', 'g')::jsonb end;
$$;

create or replace function public.tonia_private_media()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  case tg_table_name
    when 'clients', 'coach_profile' then new.avatar_url := public.tonia_media_url(new.avatar_url);
    when 'exercises' then new.image_urls := array(select public.tonia_media_url(x) from unnest(new.image_urls) with ordinality as u(x, i) order by i);
    when 'foods', 'meal_entries' then new.image_url := public.tonia_media_url(new.image_url);
    when 'nutrition_plans' then new.settings := public.tonia_media_json(new.settings);
  end case;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['clients', 'coach_profile', 'exercises', 'foods', 'meal_entries', 'nutrition_plans'] loop
    execute format('drop trigger if exists tonia_private_media on public.%I', t);
    execute format('create trigger tonia_private_media before insert or update on public.%I for each row execute function public.tonia_private_media()', t);
  end loop;
end
$$;

-- Rewrite saved links (only rows that still contain a public link).
update public.clients set avatar_url = public.tonia_media_url(avatar_url) where avatar_url like '%/storage/v1/object/public/media/%';
update public.coach_profile set avatar_url = public.tonia_media_url(avatar_url) where avatar_url like '%/storage/v1/object/public/media/%';
update public.exercises set image_urls = image_urls where array_to_string(image_urls, ' ') like '%/storage/v1/object/public/media/%';
update public.foods set image_url = public.tonia_media_url(image_url) where image_url like '%/storage/v1/object/public/media/%';
update public.meal_entries set image_url = public.tonia_media_url(image_url) where image_url like '%/storage/v1/object/public/media/%';
update public.nutrition_plans set settings = public.tonia_media_json(settings) where settings::text like '%/storage/v1/object/public/media/%';

do $$
begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets set public = false where id = 'media';
  end if;
end
$$;

create or replace function public.tonia_security_version()
returns int
language sql
stable
as $$ select 1 $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.tonia_security_version() to authenticated, service_role';
  end if;
end
$$;
