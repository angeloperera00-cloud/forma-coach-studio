-- =============================================================================
-- Tonia · Personal Trainer Studio — schema additions (safe, additive, re-runnable)
--
-- Nothing is deleted or rewritten. New columns are nullable or have defaults, so
-- existing rows keep their meaning:
--   * coach_profile.preferences      favourite exercises, WhatsApp message templates
--   * exercises.notes / hidden        notes for custom exercises; "hidden" = created inside a
--                                     sheet without "Salva nella mia libreria"
--   * workout_exercises.rpe / rir     optional advanced options
--   * foods: per-100 values nullable  custom foods may have unknown values (never estimated)
--   * foods.notes / preparation       notes and preparation steps (recipes / custom meals)
--   * meal_entries.alternative        "oppure" items (excluded from totals)
--   * meal_entries.slot               custom meals ("custom_<id>") besides the standard ones
--   * nutrition_plans.settings        names of days and meals, meal times and notes
-- The app detects this migration through public.tonia_schema_version(); without it the
-- existing features keep working and the new ones ask to update the database.
-- =============================================================================

alter table public.coach_profile add column if not exists preferences jsonb not null default '{}'::jsonb;

alter table public.exercises add column if not exists notes text;
alter table public.exercises add column if not exists hidden boolean not null default false;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'exercises_notes_len') then
    alter table public.exercises add constraint exercises_notes_len check (notes is null or char_length(notes) <= 600);
  end if;
end
$$;

alter table public.workout_exercises add column if not exists rpe numeric(3, 1);
alter table public.workout_exercises add column if not exists rir smallint;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workout_exercises_rpe_range') then
    alter table public.workout_exercises add constraint workout_exercises_rpe_range check (rpe is null or rpe between 1 and 10);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'workout_exercises_rir_range') then
    alter table public.workout_exercises add constraint workout_exercises_rir_range check (rir is null or rir between 0 and 10);
  end if;
end
$$;

-- Unknown nutritional values are stored as NULL (existing values are unchanged).
alter table public.foods alter column kcal_100 drop not null;
alter table public.foods alter column protein_100 drop not null;
alter table public.foods alter column protein_100 drop default;
alter table public.foods alter column carbs_100 drop not null;
alter table public.foods alter column carbs_100 drop default;
alter table public.foods alter column fat_100 drop not null;
alter table public.foods alter column fat_100 drop default;
alter table public.foods add column if not exists notes text;
alter table public.foods add column if not exists preparation text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'foods_notes_len') then
    alter table public.foods add constraint foods_notes_len check (notes is null or char_length(notes) <= 600);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'foods_preparation_len') then
    alter table public.foods add constraint foods_preparation_len check (preparation is null or char_length(preparation) <= 2000);
  end if;
end
$$;

alter table public.meal_entries add column if not exists alternative boolean not null default false;
alter table public.meal_entries drop constraint if exists meal_entries_slot_check;
alter table public.meal_entries add constraint meal_entries_slot_check check (
  slot in ('breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner', 'pre_bed') or slot ~ '^custom_[a-z0-9]{1,16}$'
);

alter table public.nutrition_plans add column if not exists settings jsonb;

-- -----------------------------------------------------------------------------
-- Atomic plan saves, now including the new fields (same signatures as before).
-- -----------------------------------------------------------------------------
create or replace function public.save_workout_plan(p jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_plan_id uuid := (p ->> 'id')::uuid;
  v_status  text := p ->> 'status';
begin
  insert into workout_plans as wp (id, client_id, name, status, notes, published_at)
  values (
    v_plan_id,
    nullif(p ->> 'clientId', '')::uuid,
    p ->> 'name',
    v_status,
    p ->> 'notes',
    case when v_status = 'published' then now() end
  )
  on conflict (id) do update set
    client_id    = excluded.client_id,
    name         = excluded.name,
    status       = excluded.status,
    notes        = excluded.notes,
    published_at = case
      when excluded.status = 'published' and wp.status = 'published' then coalesce(wp.published_at, now())
      when excluded.status = 'published' then now()
      else null
    end;

  delete from workout_days
  where plan_id = v_plan_id
    and id not in (select (d ->> 'id')::uuid from jsonb_array_elements(coalesce(p -> 'days', '[]'::jsonb)) d);

  insert into workout_days as wd (id, plan_id, weekday, title, category, goal, duration_minutes, notes)
  select (d ->> 'id')::uuid, v_plan_id, (d ->> 'weekday')::smallint, d ->> 'title', d ->> 'category', d ->> 'goal',
         (d ->> 'durationMinutes')::int, d ->> 'notes'
  from jsonb_array_elements(coalesce(p -> 'days', '[]'::jsonb)) d
  on conflict (id) do update set
    weekday          = excluded.weekday,
    title            = excluded.title,
    category         = excluded.category,
    goal             = excluded.goal,
    duration_minutes = excluded.duration_minutes,
    notes            = excluded.notes
  where wd.plan_id = v_plan_id;

  delete from workout_exercises we
  using workout_days wd
  where we.day_id = wd.id
    and wd.plan_id = v_plan_id
    and we.id not in (
      select (e ->> 'id')::uuid
      from jsonb_array_elements(coalesce(p -> 'days', '[]'::jsonb)) d,
           jsonb_array_elements(coalesce(d -> 'exercises', '[]'::jsonb)) e
    );

  insert into workout_exercises as wx (id, day_id, exercise_id, position, sets, reps, rest_seconds, weight_kg, tempo, notes, superset_id, rpe, rir)
  select (e ->> 'id')::uuid, (d ->> 'id')::uuid, (e ->> 'exerciseId')::uuid, (x.ord - 1)::int,
         (e ->> 'sets')::int, e ->> 'reps', (e ->> 'restSeconds')::int, (e ->> 'weightKg')::numeric,
         e ->> 'tempo', e ->> 'notes', e ->> 'supersetId', (e ->> 'rpe')::numeric, (e ->> 'rir')::smallint
  from jsonb_array_elements(coalesce(p -> 'days', '[]'::jsonb)) d,
       jsonb_array_elements(coalesce(d -> 'exercises', '[]'::jsonb)) with ordinality as x(e, ord)
  on conflict (id) do update set
    day_id       = excluded.day_id,
    exercise_id  = excluded.exercise_id,
    position     = excluded.position,
    sets         = excluded.sets,
    reps         = excluded.reps,
    rest_seconds = excluded.rest_seconds,
    weight_kg    = excluded.weight_kg,
    tempo        = excluded.tempo,
    notes        = excluded.notes,
    superset_id  = excluded.superset_id,
    rpe          = excluded.rpe,
    rir          = excluded.rir;
end;
$$;

create or replace function public.save_nutrition_plan(p jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_plan_id uuid := (p ->> 'id')::uuid;
  v_status  text := p ->> 'status';
begin
  insert into nutrition_plans as np (id, client_id, name, notes, status, week_start, target_kcal, target_protein, target_carbs, target_fat, settings, published_at)
  values (
    v_plan_id,
    nullif(p ->> 'clientId', '')::uuid,
    p ->> 'name',
    p ->> 'notes',
    v_status,
    (p ->> 'weekStart')::date,
    (p -> 'targets' ->> 'kcal')::int,
    (p -> 'targets' ->> 'protein')::int,
    (p -> 'targets' ->> 'carbs')::int,
    (p -> 'targets' ->> 'fat')::int,
    p -> 'settings',
    case when v_status = 'published' then now() end
  )
  on conflict (id) do update set
    client_id      = excluded.client_id,
    name           = excluded.name,
    notes          = excluded.notes,
    status         = excluded.status,
    week_start     = excluded.week_start,
    target_kcal    = excluded.target_kcal,
    target_protein = excluded.target_protein,
    target_carbs   = excluded.target_carbs,
    target_fat     = excluded.target_fat,
    settings       = excluded.settings,
    published_at   = case
      when excluded.status = 'published' and np.status = 'published' then coalesce(np.published_at, now())
      when excluded.status = 'published' then now()
      else null
    end;

  delete from meal_entries
  where plan_id = v_plan_id
    and id not in (select (m ->> 'id')::uuid from jsonb_array_elements(coalesce(p -> 'meals', '[]'::jsonb)) m);

  insert into meal_entries as me (id, plan_id, day, slot, position, food_id, name, image_url, amount, unit, kcal, protein, carbs, fat, nutrition_source, notes, alternative)
  select (m ->> 'id')::uuid, v_plan_id, (m ->> 'day')::smallint, m ->> 'slot', (m ->> 'position')::int,
         nullif(m ->> 'foodId', '')::uuid, m ->> 'name', m ->> 'imageUrl', (m ->> 'amount')::numeric, m ->> 'unit',
         (m ->> 'kcal')::numeric, (m ->> 'protein')::numeric, (m ->> 'carbs')::numeric, (m ->> 'fat')::numeric,
         m ->> 'nutritionSource', m ->> 'notes', coalesce((m ->> 'alternative')::boolean, false)
  from jsonb_array_elements(coalesce(p -> 'meals', '[]'::jsonb)) m
  on conflict (id) do update set
    day              = excluded.day,
    slot             = excluded.slot,
    position         = excluded.position,
    food_id          = excluded.food_id,
    name             = excluded.name,
    image_url        = excluded.image_url,
    amount           = excluded.amount,
    unit             = excluded.unit,
    kcal             = excluded.kcal,
    protein          = excluded.protein,
    carbs            = excluded.carbs,
    fat              = excluded.fat,
    nutrition_source = excluded.nutrition_source,
    notes            = excluded.notes,
    alternative      = excluded.alternative
  where me.plan_id = v_plan_id;
end;
$$;

-- Marker used by the app to know this migration ran.
create or replace function public.tonia_schema_version()
returns int
language sql
immutable
as $$ select 1 $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.save_workout_plan(jsonb) from public, anon';
    execute 'revoke execute on function public.save_nutrition_plan(jsonb) from public, anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.save_workout_plan(jsonb), public.save_nutrition_plan(jsonb) to authenticated';
    execute 'grant execute on function public.tonia_schema_version() to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.save_workout_plan(jsonb), public.save_nutrition_plan(jsonb) to service_role';
    execute 'grant execute on function public.tonia_schema_version() to service_role';
  end if;
end
$$;
