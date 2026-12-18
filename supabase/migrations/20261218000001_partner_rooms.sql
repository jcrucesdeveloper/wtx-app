-- Partners see each other's live rooms on Friends, with a way to join.
--
-- A room is visible to the people who follow each other with someone in it
-- (mutual follows, nobody blocked), unless its host made it private. Rooms
-- themselves stay members-only: get_partner_rooms() hands out only what the
-- card shows, and joining still goes through join_room() by code.

alter table public.rooms add column is_private boolean not null default false;

-- create_room learns one option: a private room never shows up for partners.
drop function public.create_room(text, text, text);

create function public.create_room(
  p_routine_wtt text,
  p_routine_name text,
  p_unit text default null,
  p_private boolean default false
)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code     text;
  v_room     public.rooms;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  perform private.enforce_rate_limit(v_uid, 'room_create', 20, interval '1 hour');

  for attempt in 1..10 loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;

    begin
      insert into public.rooms (code, host_id, routine_name, routine_wtt, unit, is_private)
      values (v_code, v_uid, left(p_routine_name, 120), p_routine_wtt, left(p_unit, 16), coalesce(p_private, false))
      returning * into v_room;
      exit;
    exception when unique_violation then
      v_room := null;  -- code clash with an open room: try another
    end;
  end loop;

  if v_room.id is null then
    raise exception 'room_code_exhausted';
  end if;

  insert into public.room_members (room_id, user_id) values (v_room.id, v_uid);
  perform private.record_rate_limit_event(v_uid, 'room_create');
  return v_room;
end;
$$;

revoke execute on function public.create_room(text, text, text, boolean) from public, anon;
grant execute on function public.create_room(text, text, text, boolean) to authenticated;

-- The rooms your partners are working out in right now, for the cards on
-- Friends. A partner is someone you follow who follows you back, with no
-- block either way, still working out in the room (not finished, not left).
-- Private rooms, finished ones and rooms you're already in are left out, and
-- so is a lobby nobody started within an hour or a workout older than four:
-- the 7-hour sweep would show them as "starting" or "training" far too long.
-- Returns only what the card needs: the routine (to count its exercises), the
-- host's plan fields (to say which one they're on), the code (to join) and
-- who is in it.
create function public.get_partner_rooms()
returns table (
  id              uuid,
  code            text,
  status          text,
  routine_name    text,
  routine_wtt     text,
  created_at      timestamptz,
  started_at      timestamptz,
  exercise_order  smallint[],
  removed_slots   smallint[],
  added_exercises text[],
  focus_slot      smallint,
  member_count    integer,
  partner_ids     uuid[],
  partner_names   text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.code, r.status, r.routine_name, r.routine_wtt, r.created_at, r.started_at,
         r.exercise_order, r.removed_slots, r.added_exercises, r.focus_slot,
         (select count(*) from public.room_members all_m where all_m.room_id = r.id)::integer,
         array_agg(m.user_id order by m.joined_at),
         array_agg(p.display_name order by m.joined_at)
  from public.rooms r
  join public.room_members m
    on m.room_id = r.id and m.finished_at is null and m.left_at is null
  join public.profiles p on p.id = m.user_id
  where (select auth.uid()) is not null
    and not r.is_private
    and (
      (r.status = 'lobby' and r.created_at > now() - interval '1 hour')
      or (r.status = 'active' and coalesce(r.started_at, r.created_at) > now() - interval '4 hours')
    )
    and m.user_id <> (select auth.uid())
    and exists (select 1 from public.follows f
                where f.follower_id = (select auth.uid()) and f.followee_id = m.user_id)
    and exists (select 1 from public.follows f
                where f.follower_id = m.user_id and f.followee_id = (select auth.uid()))
    and not private.is_blocked_between((select auth.uid()), m.user_id)
    and not exists (select 1 from public.room_members me
                    where me.room_id = r.id and me.user_id = (select auth.uid()))
  group by r.id
  order by r.created_at desc
  limit 10;
$$;

revoke execute on function public.get_partner_rooms() from public, anon;
grant execute on function public.get_partner_rooms() to authenticated;
