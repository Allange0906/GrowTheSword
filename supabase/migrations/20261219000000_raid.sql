-- 레이드 서버: 모두가 같은 보스를 치고, 정해진 시각에 하루 두 번 1시간씩 열린다.
-- 화면은 타격을 3초쯤 모아 raid_hit 한 번으로 보내고, 피해는 여기서 검 단계로 계산한다.
-- 앞선 migration을 모두 적용한 뒤 실행한다. 여러 번 실행해도 된다.
--
-- 여는 시각 바꾸기 (한국 시각):
--   delete from public.raid_schedule where true;
--   insert into public.raid_schedule values ('12:30'), ('18:00');
-- 지금 바로 10분 열기(시험용): select private.raid_open_now(10);

-- 아래 두 값과 시각은 임시값이다
alter table public.game_config add column if not exists raid_max_hp bigint not null default 10000000;
alter table public.game_config add column if not exists raid_duration_min int not null default 60;

create table if not exists public.raid_schedule (starts time primary key);
insert into public.raid_schedule
  select v from (values (time '12:30'), (time '18:00')) t(v)
   where not exists (select 1 from public.raid_schedule);

create table if not exists public.raids (
  id          bigint generated always as identity primary key,
  starts_at   timestamptz not null unique,
  ends_at     timestamptz not null,
  boss        int not null,                 -- 1~4, src/raid/bosses.ts의 id
  max_hp      bigint not null,
  hp          bigint not null check (hp >= 0),
  killed_at   timestamptz,
  last_hit_by uuid references public.profiles(id) on delete set null
);
create table if not exists public.raid_players (
  raid_id bigint not null references public.raids(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  damage  bigint not null default 0,
  last_at timestamptz not null,             -- 연타 제한용: 여기까지의 시간은 이미 타격에 썼다
  primary key (raid_id, user_id)
);
create index if not exists raid_players_rank on public.raid_players (raid_id, damage desc);

-- 정책을 만들지 않는다: 브라우저는 아래 함수로만 읽고 쓴다
alter table public.raid_schedule enable row level security;
alter table public.raids         enable row level security;
alter table public.raid_players  enable row level security;
revoke all on public.raid_schedule, public.raids, public.raid_players from anon, authenticated;

-- 다음에 열릴 보스. 순서: 미믹(3) → 적염룡(2) → 청람룡(4) → 광휘의 손(1), 번호는 src/raid/bosses.ts의 id
create or replace function private.raid_next_boss() returns int
language sql stable security definer set search_path = ''
as $$ select (array[3, 2, 4, 1])[(count(*) % 4)::int + 1] from public.raids $$;

-- 지금 열려 있어야 하는 레이드의 id. 시간이 됐는데 아직 없으면 만든다. 닫혀 있으면 null.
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
  -- 어제 것도 보는 이유: 자정을 넘겨 이어지는 시간대
  select (d.day + s.starts) at time zone 'Asia/Seoul' into v_at
    from public.raid_schedule s
    cross join (values ((now() at time zone 'Asia/Seoul')::date),
                       ((now() at time zone 'Asia/Seoul')::date - 1)) d(day)
   where now() >= (d.day + s.starts) at time zone 'Asia/Seoul'
     and now() <  (d.day + s.starts) at time zone 'Asia/Seoul' + make_interval(mins => c.raid_duration_min)
   limit 1;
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

-- 시험용: 지금부터 p_minutes분 동안 새 레이드를 연다 (SQL Editor에서만 부를 수 있다)
create or replace function private.raid_open_now(p_minutes int default 10) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  c    public.game_config%rowtype;
  v_id bigint;
begin
  select * into c from public.game_config where id = 1;
  update public.raids set ends_at = now() where ends_at > now();
  insert into public.raids (starts_at, ends_at, boss, max_hp, hp)
  select now(), now() + make_interval(mins => p_minutes),
         private.raid_next_boss(), c.raid_max_hp, c.raid_max_hp
  returning id into v_id;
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

  select min((d.day + s.starts) at time zone 'Asia/Seoul') into v_next
    from public.raid_schedule s
    cross join (values ((now() at time zone 'Asia/Seoul')::date),
                       ((now() at time zone 'Asia/Seoul')::date + 1)) d(day)
   where (d.day + s.starts) at time zone 'Asia/Seoul' > now();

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

-- 모아 둔 타격 p_count번을 보낸다. 0.45초에 한 번까지만 인정한다.
create or replace function public.raid_hit(p_sword_id uuid, p_count int) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_raid bigint;
  v_step int;
  v_last timestamptz;
  v_n    int;
  v_dmg  bigint;
  v_hp   bigint;
  v_mine bigint;
  v_nick text;
  v_ban  boolean;
  c_gap  constant interval := interval '450 milliseconds';
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select nickname, banned into v_nick, v_ban from public.profiles where id = v_uid;
  if not found then
    raise exception 'no profile' using errcode = '28000';
  end if;
  if v_ban then
    return jsonb_build_object('ok', false, 'error', 'banned');
  end if;
  select step into v_step from public.swords where id = p_sword_id and owner_id = v_uid and not is_listed;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;
  v_raid := private.raid_current();
  if v_raid is null then
    return jsonb_build_object('ok', false, 'error', 'raid_closed');
  end if;

  insert into public.raid_players (raid_id, user_id, last_at)
  values (v_raid, v_uid, now() - interval '5 seconds') on conflict do nothing;
  select greatest(last_at, now() - interval '5 seconds') into v_last
    from public.raid_players where raid_id = v_raid and user_id = v_uid for update;

  v_n := greatest(0, least(coalesce(p_count, 0), 10,
                           floor(extract(epoch from (now() - v_last)) / extract(epoch from c_gap))::int));

  -- 타격 하나: (20 + 단계×6) ±15%, 10% 확률로 2배. src/raid/config.ts와 같은 식
  select coalesce(sum(round((20 + v_step * 6) * (0.85 + random() * 0.3)
                            * case when random() < 0.1 then 2 else 1 end)), 0)::bigint
    into v_dmg from generate_series(1, v_n);

  -- 모두가 함께 쓰는 보스 줄은 마지막에 잠깐만 잠근다
  select hp into v_hp from public.raids where id = v_raid for update;
  if v_hp <= 0 then
    return jsonb_build_object('ok', false, 'error', 'raid_closed');
  end if;
  v_dmg := least(v_dmg, v_hp);
  update public.raids
     set hp = v_hp - v_dmg,
         killed_at   = case when v_dmg = v_hp then now() end,
         last_hit_by = case when v_dmg = v_hp then v_uid end
   where id = v_raid;

  update public.raid_players
     set damage = damage + v_dmg, last_at = v_last + v_n * c_gap
   where raid_id = v_raid and user_id = v_uid
  returning damage into v_mine;

  if v_dmg = v_hp then
    insert into public.feed (kind, message, user_id)
    values ('pin', format('%s님의 막타로 레이드 보스가 쓰러졌습니다', v_nick), v_uid);
  end if;

  return jsonb_build_object('ok', true, 'damage', v_dmg, 'hp', v_hp - v_dmg, 'my_damage', v_mine);
end;
$$;

-- 2초마다: 시간이 되면 레이드를 만들고, 보스 체력을 접속한 모두에게 알린다
create or replace function private.raid_tick() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r    public.raids%rowtype;
  v_id bigint;
begin
  v_id := private.raid_current();
  select * into r from public.raids where id = v_id;
  if r.id is null or (r.hp = 0 and r.killed_at < now() - interval '10 seconds') then
    return;
  end if;
  begin
    perform realtime.send(jsonb_build_object('id', r.id, 'hp', r.hp), 'tick', 'raid', false);
  exception when others then
    null;
  end;
end;
$$;

revoke execute on function private.raid_current(), private.raid_open_now(int), private.raid_tick(), private.raid_next_boss()
  from public, anon, authenticated;
revoke execute on function public.raid_state()           from public, anon;
revoke execute on function public.raid_hit(uuid, int)    from public, anon;
grant  execute on function public.raid_state()           to authenticated;
grant  execute on function public.raid_hit(uuid, int)    to authenticated;

select cron.schedule('raid-tick', '2 seconds', $$select private.raid_tick()$$);
