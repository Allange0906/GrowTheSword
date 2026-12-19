-- 레이드를 "매일 같은 시각"이 아니라 정해 둔 날짜와 시각에만 연다 (축제 일정).
-- 20261219000000_raid.sql 다음에 실행한다. 여러 번 실행해도 된다.
--
-- 일정 바꾸기 (한국 시각):
--   insert into public.raid_times values ('2026-12-22 20:00+09');
--   delete from public.raid_times where starts_at = '2026-12-22 18:00+09';

create table if not exists public.raid_times (starts_at timestamptz primary key);
alter table public.raid_times enable row level security;
revoke all on public.raid_times from anon, authenticated;

insert into public.raid_times values
  ('2026-12-20 18:00+09'),   -- 일
  ('2026-12-21 12:30+09'),   -- 월
  ('2026-12-21 18:00+09'),
  ('2026-12-22 12:30+09'),   -- 화
  ('2026-12-22 18:00+09')
on conflict do nothing;

create or replace function private.raid_current() returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  c    public.game_config%rowtype;
  v_id bigint;
  v_at timestamptz;
begin
  select id into v_id from public.raids
   where starts_at <= now() and ends_at > now() order by starts_at desc limit 1;
  if v_id is not null then
    return v_id;
  end if;

  select * into c from public.game_config where id = 1;
  select starts_at into v_at from public.raid_times
   where now() >= starts_at and now() < starts_at + make_interval(mins => c.raid_duration_min)
   order by starts_at desc limit 1;
  if v_at is null then
    return null;
  end if;

  insert into public.raids (starts_at, ends_at, boss, max_hp, hp)
  select v_at, v_at + make_interval(mins => c.raid_duration_min),
         private.raid_next_boss(), c.raid_max_hp, c.raid_max_hp
  on conflict (starts_at) do nothing;

  select id into v_id from public.raids where starts_at = v_at and ends_at > now();
  return v_id;
end;
$$;

create or replace function public.raid_state() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  r      public.raids%rowtype;
  v_next timestamptz;
  v_mine bigint;
  v_rank int;
  v_top  jsonb;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  perform private.raid_current();

  -- 열려 있지 않으면 마지막 레이드의 결과를 보여 준다
  select * into r from public.raids where starts_at <= now() order by starts_at desc limit 1;

  select min(starts_at) into v_next from public.raid_times where starts_at > now();

  select damage into v_mine from public.raid_players where raid_id = r.id and user_id = v_uid;
  if coalesce(v_mine, 0) > 0 then
    select count(*) + 1 into v_rank from public.raid_players where raid_id = r.id and damage > v_mine;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('nickname', t.nickname, 'damage', t.damage, 'me', t.me)
                            order by t.damage desc), '[]'::jsonb) into v_top
    from (select p.nickname, rp.damage, rp.user_id = v_uid as me
            from public.raid_players rp
            join public.profiles p on p.id = rp.user_id
           where rp.raid_id = r.id and rp.damage > 0 and not p.banned
             and not exists (select 1 from public.admins a where a.user_id = p.id)
           order by rp.damage desc limit 10) t;

  return jsonb_build_object(
    'raid', case when r.id is null then null else jsonb_build_object(
      'id', r.id, 'boss', r.boss, 'max_hp', r.max_hp, 'hp', r.hp,
      'ends_in_ms', greatest(0, (extract(epoch from (r.ends_at - now())) * 1000)::bigint),
      'last_hit', (select nickname from public.profiles where id = r.last_hit_by)) end,
    'next_in_ms', (extract(epoch from (v_next - now())) * 1000)::bigint,
    'next_boss', private.raid_next_boss(),
    'my_damage', coalesce(v_mine, 0),
    'my_rank', v_rank,
    'ranking', v_top);
end;
$$;

-- 예전의 매일 반복 일정은 쓰지 않는다
drop table if exists public.raid_schedule;
