-- Explore: routines people chose to share with every WTX account, plus a
-- starter set written by WTX.
--
-- shared_routines        one row per shared routine: a copy of its `.wtt`
--                        text, made when its author tapped "Share to
--                        Explore" (and again on "Update shared copy").
--                        author_id null means WTX wrote it. Anyone signed in
--                        can read it, except across a block. Written only
--                        through share_routine() / stop_sharing_routine().
-- shared_routine_trains  who finished a workout from a shared routine, once
--                        per person. Nobody reads it directly: the app only
--                        ever gets counts ("12 people trained it").
--
-- What is shared is the routine and the author's display name, nothing
-- else: weights logged, notes on workouts and the workouts themselves stay
-- private. Which routines fit you is worked out on your phone from your own
-- log; the server never sees why a routine was picked.

-- ===== shared_routines =====

create table public.shared_routines (
  id         uuid primary key default gen_random_uuid(),
  -- null = written by WTX.
  author_id  uuid references public.profiles (id) on delete cascade,
  -- The author's routine this is a copy of (routines.id); null for WTX's.
  routine_id uuid,
  name       text not null check (char_length(name) between 1 and 120),
  raw_text   text not null check (char_length(raw_text) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One shared copy per routine.
  unique (author_id, routine_id)
);

create index shared_routines_created on public.shared_routines (created_at desc);

create trigger shared_routines_updated_at
  before insert or update on public.shared_routines
  for each row execute function private.set_updated_at();

-- Everyone can read these, so the word filter covers the name and every
-- exercise line. Refused outright: the app checks first, so this only
-- catches a bypassed client.
create function private.shared_routines_content_filter()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.author_id is not null
     and (private.contains_blocked_terms(new.name) or private.contains_blocked_terms(new.raw_text)) then
    raise exception 'objectionable_content' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger shared_routines_content_filter
  before insert or update of name, raw_text on public.shared_routines
  for each row execute function private.shared_routines_content_filter();

revoke execute on function private.shared_routines_content_filter() from public, anon, authenticated;

alter table public.shared_routines enable row level security;
revoke all on public.shared_routines from anon;
revoke insert, update, delete on public.shared_routines from authenticated;

create policy "shared_routines: read unless blocked" on public.shared_routines
  for select to authenticated
  using (author_id is null or not private.is_blocked_with(author_id));

-- ===== shared_routine_trains =====

create table public.shared_routine_trains (
  shared_routine_id uuid not null references public.shared_routines (id) on delete cascade,
  user_id           uuid not null references public.profiles (id) on delete cascade,
  trained_at        timestamptz not null default now(),
  primary key (shared_routine_id, user_id)
);

-- Deleting an account, and "people trained yours this week".
create index shared_routine_trains_user on public.shared_routine_trains (user_id);
create index shared_routine_trains_recent on public.shared_routine_trains (shared_routine_id, trained_at desc);

alter table public.shared_routine_trains enable row level security;
-- Counts only, through the RPCs below: who trained what is nobody's business.
revoke all on public.shared_routine_trains from anon, authenticated;

-- ===== RPCs =====

-- Shares one of your routines to Explore, or replaces its shared copy with
-- the current text ("Update shared copy"). At most 50 shared routines per
-- account, and 60 shares or updates a day.
create function public.share_routine(p_routine_id uuid, p_name text, p_raw_text text)
returns public.shared_routines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.shared_routines;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_routine_id is null then
    raise exception 'not_found';
  end if;

  perform private.enforce_rate_limit(v_uid, 'routine_share', 60, interval '1 day');

  if not exists (select 1 from public.shared_routines where author_id = v_uid and routine_id = p_routine_id)
     and (select count(*) from public.shared_routines where author_id = v_uid) >= 50 then
    raise exception 'share_limit' using hint = 'An account can share up to 50 routines.';
  end if;

  insert into public.shared_routines (author_id, routine_id, name, raw_text)
  values (v_uid, p_routine_id, left(trim(p_name), 120), p_raw_text)
  on conflict (author_id, routine_id)
  do update set name = excluded.name, raw_text = excluded.raw_text
  returning * into v_row;

  perform private.record_rate_limit_event(v_uid, 'routine_share');
  return v_row;
end;
$$;

-- Takes one of your routines off Explore. Copies people already saved stay
-- theirs; the count goes with it.
create function public.stop_sharing_routine(p_routine_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  delete from public.shared_routines where author_id = auth.uid() and routine_id = p_routine_id;
end;
$$;

-- Explore's list: every WTX routine, everything shared by people you follow,
-- and the 200 newest from everyone else, never across a block and never
-- your own. With each one: the author's name, how many people trained it
-- (not counting its author) and whether you follow the author.
create function public.get_explore_routines()
returns table (
  id            uuid,
  author_id     uuid,
  author_name   text,
  name          text,
  raw_text      text,
  created_at    timestamptz,
  trained_count integer,
  by_followee   boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with visible as (
    select s.*, private.follows_user(s.author_id) as followee
    from public.shared_routines s
    where (select auth.uid()) is not null
      and (s.author_id is null
           or (s.author_id <> (select auth.uid())
               and not private.is_blocked_between((select auth.uid()), s.author_id)))
  ),
  picked as (
    select * from visible where author_id is null or followee
    union
    (select * from visible where author_id is not null and not followee
     order by created_at desc limit 200)
  )
  select v.id, v.author_id, p.display_name, v.name, v.raw_text, v.created_at,
         (select count(*) from public.shared_routine_trains t
          where t.shared_routine_id = v.id and t.user_id is distinct from v.author_id)::integer,
         coalesce(v.followee, false)
  from picked v
  left join public.profiles p on p.id = v.author_id
  order by v.created_at desc;
$$;

-- Counts you as someone who trained a shared routine, once. Called when you
-- finish a workout started from Explore. Your own routine doesn't count.
create function public.record_explore_train(p_shared_routine_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  insert into public.shared_routine_trains (shared_routine_id, user_id)
  select s.id, v_uid from public.shared_routines s
  where s.id = p_shared_routine_id
    and s.author_id is distinct from v_uid
    and (s.author_id is null or not private.is_blocked_between(v_uid, s.author_id))
  on conflict do nothing;
end;
$$;

-- Your shared routines, for the routine page ("On Explore · 8 people trained
-- it", "You changed it since you shared it") and the bell ("8 people trained
-- your Push Day this week"). week_count and week_first_at cover trains since
-- Monday (UTC).
create function public.get_my_shared_routines()
returns table (
  id            uuid,
  routine_id    uuid,
  name          text,
  raw_text      text,
  updated_at    timestamptz,
  trained_count integer,
  week_count    integer,
  week_first_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.routine_id, s.name, s.raw_text, s.updated_at,
         (select count(*) from public.shared_routine_trains t where t.shared_routine_id = s.id)::integer,
         (select count(*) from public.shared_routine_trains t
          where t.shared_routine_id = s.id and t.trained_at >= date_trunc('week', now()))::integer,
         (select min(t.trained_at) from public.shared_routine_trains t
          where t.shared_routine_id = s.id and t.trained_at >= date_trunc('week', now()))
  from public.shared_routines s
  where s.author_id = (select auth.uid())
  order by s.created_at desc;
$$;

revoke execute on function public.share_routine(uuid, text, text) from public, anon;
grant execute on function public.share_routine(uuid, text, text) to authenticated;
revoke execute on function public.stop_sharing_routine(uuid) from public, anon;
grant execute on function public.stop_sharing_routine(uuid) to authenticated;
revoke execute on function public.get_explore_routines() from public, anon;
grant execute on function public.get_explore_routines() to authenticated;
revoke execute on function public.record_explore_train(uuid) from public, anon;
grant execute on function public.record_explore_train(uuid) to authenticated;
revoke execute on function public.get_my_shared_routines() from public, anon;
grant execute on function public.get_my_shared_routines() to authenticated;

-- ===== Reports =====

-- A shared routine can be reported like a shared workout. Its author is a
-- stranger, usually: the routine itself is what makes them reportable.
alter table public.content_reports
  add column shared_routine_id uuid references public.shared_routines (id) on delete set null;

create index content_reports_shared_routine on public.content_reports (shared_routine_id)
  where shared_routine_id is not null;

grant insert (shared_routine_id) on public.content_reports to authenticated;

-- A shared routine is reportable by anyone signed in who isn't its author.
create function private.can_report_shared_routine(p_user_id uuid, p_shared_routine_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return p_user_id <> auth.uid() and exists (
    select 1 from public.shared_routines
    where id = p_shared_routine_id and author_id = p_user_id
  );
end;
$$;

revoke execute on function private.can_report_shared_routine(uuid, uuid) from public, anon;
grant execute on function private.can_report_shared_routine(uuid, uuid) to authenticated;

drop policy "content_reports: file a report" on public.content_reports;

create policy "content_reports: file a report" on public.content_reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and reported_user_id is not null
    and status = 'open'
    and (
      (shared_routine_id is null and private.can_report(reported_user_id, session_id))
      or (session_id is null and private.can_report_shared_routine(reported_user_id, shared_routine_id))
    )
  );

-- ===== WTX's own routines =====

-- The starter set, written by WTX. Every exercise name is in the app's
-- catalog, so each one has a picture and counts toward "You know 5 of 6".
insert into public.shared_routines (author_id, routine_id, name, raw_text) values
(null, null, 'Full body A', $w$# Full body A
unit: kg
description: The big lifts, once each. Three times a week works well.

Squat | reps 3x8 | rest 2m
Bench Press | reps 3x8 | rest 2m
Bent Over Barbell Row | reps 3x8 | rest 1m30s
Shoulder Press (Dumbbell) | reps 3x10 | rest 1m30s
Plank | time 45s | rest 1m
$w$),
(null, null, 'Full body B', $w$# Full body B
unit: kg
description: The other half of A: hinge, incline press, pull down.

Deadlift | reps 3x5 | rest 2m30s
Incline Dumbbell Press | reps 3x10 | rest 1m30s
Wide-Grip Lat Pulldown | reps 3x10 | rest 1m30s
Leg Press | reps 3x12 | rest 1m30s
Cable Crunch | reps 3x12 | rest 1m
$w$),
(null, null, 'Full body, dumbbells', $w$# Full body, dumbbells
unit: kg
description: Everything with one pair of dumbbells and a bench.

Squat (Dumbbell) | reps 3x10 | rest 1m30s
Bench Press (Dumbbell) | reps 3x10 | rest 1m30s
One-Arm Dumbbell Row | reps 3x10 | rest 1m
Shoulder Press (Dumbbell) | reps 3x10 | rest 1m
Dumbbell Lunges | reps 3x10 | rest 1m
Bicep Curl (Dumbbell) | reps 2x12 | rest 1m
$w$),
(null, null, 'Full body, no equipment', $w$# Full body, no equipment
unit: kg
description: Floor, a table to row under, and nothing else.

Pushups | reps 3x12 | rest 1m
Freehand Jump Squat | reps 3x12 | rest 1m
Inverted Row | reps 3x10 | rest 1m
Walking Lunge (Bodyweight) | reps 3x12 | rest 1m
Mountain Climbers | reps 3x20 | rest 45s
Plank | time 45s | rest 45s
$w$),
(null, null, 'Upper body, short', $w$# Upper body, short
unit: kg
description: Six exercises, about 45 minutes.

Bench Press | reps 3x8 | rest 1m30s
Bent Over Barbell Row | reps 3x8 | rest 1m30s
Dip (Triceps) | reps 3x10 | rest 1m
Side Lateral Raise | reps 3x15 | rest 45s
Barbell Curl | reps 3x10 | rest 1m
Face Pull | reps 3x15 | rest 45s
$w$),
(null, null, 'Lower body', $w$# Lower body
unit: kg
description: Squat, hinge, then the machines.

Squat | reps 4x6 | rest 2m30s
Romanian Deadlift | reps 3x8 | rest 2m
Leg Press | reps 3x12 | rest 1m30s
Lying Leg Curls | reps 3x12 | rest 1m
Standing Calf Raises | reps 3x15 | rest 45s
$w$),
(null, null, 'Push', $w$# Push
unit: kg
description: Chest, shoulders and triceps.

Bench Press | reps 4x6 | rest 2m
Shoulder Press (Barbell) | reps 3x8 | rest 1m30s
Incline Dumbbell Press | reps 3x10 | rest 1m30s
Side Lateral Raise | reps 3x15 | rest 45s
Triceps Pushdown | reps 3x12 | rest 1m
$w$),
(null, null, 'Pull', $w$# Pull
unit: kg
description: Back and biceps, heavy first.

Deadlift | reps 3x5 | rest 2m30s
Pullups | reps 3x8 | rest 1m30s
Seated Cable Rows | reps 3x10 | rest 1m30s
Face Pull | reps 3x15 | rest 45s
Hammer Curls | reps 3x12 | rest 1m
$w$),
(null, null, 'Legs', $w$# Legs
unit: kg
description: Quads, hamstrings and calves.

Squat | reps 4x8 | rest 2m
Leg Press | reps 3x10 | rest 1m30s
Romanian Deadlift | reps 3x10 | rest 1m30s
Leg Extensions | reps 3x12 | rest 1m
Seated Leg Curl | reps 3x12 | rest 1m
Seated Calf Raise | reps 3x15 | rest 45s
$w$),
(null, null, 'Chest and triceps', $w$# Chest and triceps
unit: kg
description: Three presses, a fly and a pushdown.

Bench Press | reps 4x8 | rest 2m
Incline Dumbbell Press | reps 3x10 | rest 1m30s
Butterfly | reps 3x12 | rest 1m
Close-Grip Barbell Bench Press | reps 3x8 | rest 1m30s
Triceps Pushdown (Rope) | reps 3x12 | rest 1m
$w$),
(null, null, 'Back and biceps', $w$# Back and biceps
unit: kg
description: Rows and pulldowns, then curls.

Bent Over Barbell Row | reps 4x8 | rest 2m
Wide-Grip Lat Pulldown | reps 3x10 | rest 1m30s
Seated Cable Rows | reps 3x12 | rest 1m30s
Face Pull | reps 3x15 | rest 45s
Barbell Curl | reps 3x10 | rest 1m
Hammer Curls | reps 3x12 | rest 1m
$w$),
(null, null, 'Shoulders and arms', $w$# Shoulders and arms
unit: kg
description: A press, two raises, then arms.

Standing Military Press | reps 4x8 | rest 2m
Side Lateral Raise | reps 3x15 | rest 45s
Reverse Flyes | reps 3x15 | rest 45s
EZ-Bar Skullcrusher | reps 3x10 | rest 1m
Preacher Curl | reps 3x10 | rest 1m
$w$),
(null, null, 'Dumbbell upper body', $w$# Dumbbell upper body
unit: kg
description: Push and pull with dumbbells only.

Bench Press (Dumbbell) | reps 4x10 | rest 1m30s
One-Arm Dumbbell Row | reps 4x10 | rest 1m
Arnold Dumbbell Press | reps 3x10 | rest 1m
Flyes (Dumbbell) | reps 3x12 | rest 1m
Bicep Curl (Dumbbell) | reps 3x12 | rest 45s
Tricep Dumbbell Kickback | reps 3x12 | rest 45s
$w$),
(null, null, 'Dumbbell legs', $w$# Dumbbell legs
unit: kg
description: Legs with dumbbells only.

Squat (Dumbbell) | reps 4x10 | rest 1m30s
Dumbbell Lunges | reps 3x10 | rest 1m
Split Squat with Dumbbells | reps 3x10 | rest 1m
Step Ups (Dumbbell) | reps 3x10 | rest 1m
Calf Raise On A Dumbbell | reps 3x15 | rest 45s
$w$),
(null, null, 'Bodyweight upper body', $w$# Bodyweight upper body
unit: kg
description: A bar and parallel bars, or a playground.

Pushups | reps 4x15 | rest 1m
Pullups | reps 4x6 | rest 1m30s
Dip (Triceps) | reps 3x10 | rest 1m
Chin-Up | reps 3x6 | rest 1m30s
Plank | time 1m | rest 1m
$w$),
(null, null, 'Core', $w$# Core
unit: kg
description: Fifteen minutes, after anything.

Plank | time 1m | rest 45s
Hanging Leg Raise | reps 3x10 | rest 1m
Cable Crunch | reps 3x15 | rest 45s
Russian Twist | reps 3x20 | rest 45s
Ab Roller | reps 3x10 | rest 1m
$w$),
(null, null, 'Glutes and hamstrings', $w$# Glutes and hamstrings
unit: kg
description: Hip thrusts and hinges.

Barbell Hip Thrust | reps 4x10 | rest 1m30s
Romanian Deadlift | reps 3x10 | rest 1m30s
Lying Leg Curls | reps 3x12 | rest 1m
Glute Kickback | reps 3x15 | rest 45s
Thigh Abductor | reps 3x15 | rest 45s
$w$),
(null, null, 'Machines only', $w$# Machines only
unit: kg
description: The whole body on machines, easy to learn.

Chest Press (Machine) | reps 3x10 | rest 1m30s
Leg Press | reps 3x12 | rest 1m30s
Shoulder Press (Machine) | reps 3x10 | rest 1m
Leg Extensions | reps 3x12 | rest 1m
Seated Leg Curl | reps 3x12 | rest 1m
Bicep Curl (Machine) | reps 3x12 | rest 45s
$w$),
(null, null, 'Strength 5x5', $w$# Strength 5x5
unit: kg
description: Three lifts, five heavy sets each.

Squat | reps 5x5 | rest 3m
Bench Press | reps 5x5 | rest 3m
Bent Over Barbell Row | reps 5x5 | rest 2m
$w$),
(null, null, 'Arms finisher', $w$# Arms finisher
unit: kg
description: Biceps and triceps, short rests.

Bicep Curl (Dumbbell) | reps 3x12 | rest 45s
Hammer Curls | reps 3x12 | rest 45s
Triceps Pushdown | reps 3x12 | rest 45s
Cable Rope Overhead Triceps Extension | reps 3x12 | rest 45s
Concentration Curls | reps 2x12 | rest 45s
$w$);
