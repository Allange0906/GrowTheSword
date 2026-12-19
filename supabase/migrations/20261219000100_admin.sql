-- 관리자 서버 함수. 이름과 입출력은 GrowTheSword/docs/admin-contract.md
-- 앞선 migration을 모두 적용한 뒤 실행한다. 여러 번 실행해도 된다.
--
-- 첫 관리자 만들기 (사람이 SQL Editor와 대시보드에서 직접 한다)
--   1) insert into private.admin_emails values ('관리자이메일');
--   2) Authentication > Users > Add user 에서 그 이메일과 긴 비밀번호로 계정 생성 (Auto Confirm 켜기)
--   3) insert into public.admins select id from auth.users where email = '관리자이메일';
--   4) 관리자 페이지에 로그인해 인증 앱(2단계 인증)을 등록한다

-- ===== 1. 관리자 계정은 학생 프로필이 없다 =====
create table if not exists private.admin_emails (email text primary key);
revoke all on private.admin_emails from public, anon, authenticated;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_login text := split_part(new.email, '@', 1);
  v_nick  text := btrim(new.raw_user_meta_data ->> 'nickname');
begin
  -- 미리 적어 둔 관리자 이메일은 게임 프로필을 만들지 않는다
  if exists (select 1 from private.admin_emails a where lower(a.email) = lower(new.email)) then
    return new;
  end if;
  if not private.nickname_ok(v_nick) then
    raise exception 'invalid nickname' using errcode = '22023';
  end if;
  insert into public.profiles (id, login_id, nickname) values (new.id, v_login, v_nick);
  insert into public.swords (owner_id, step, is_equipped) values (new.id, 0, true);
  return new;
end;
$$;

alter table public.admins    drop constraint if exists admins_user_id_fkey;
alter table public.admins    add  constraint admins_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.admin_log drop constraint if exists admin_log_admin_id_fkey;
alter table public.grants    drop constraint if exists grants_staff_id_fkey;

-- 계정을 지워도 지급 내역은 남긴다
alter table public.grants drop constraint if exists grants_student_id_fkey;
alter table public.grants alter column student_id drop not null;
alter table public.grants add  constraint grants_student_id_fkey foreign key (student_id) references public.profiles(id) on delete set null;

-- 지급 종류, 회수(음수), 밴 사유
alter table public.grants   add column if not exists kind text not null default 'gold';
alter table public.grants   drop constraint if exists grants_amount_check;
alter table public.grants   add  constraint grants_amount_check check (amount <> 0);
alter table public.profiles add column if not exists ban_reason text;

-- 같은 지급 요청이 두 번 와도 한 번만 적용한다
create table if not exists private.admin_requests (request_id uuid primary key, result jsonb);
revoke all on private.admin_requests from public, anon, authenticated;

-- ===== 2. 관리자 확인: 명단에 있고 2단계 인증을 마친 로그인만 =====
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;

create or replace function private.admin_fail(p_error text) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('ok', false, 'error', p_error) $$;

-- 관리자인지와 사유를 함께 검사한다. 문제없으면 null
create or replace function private.admin_check(p_reason text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not private.is_admin() then private.admin_fail('not_admin')
              when char_length(btrim(coalesce(p_reason, ''))) < 2 then private.admin_fail('bad_reason') end
$$;

create or replace function private.admin_write_log(p_action text, p_target uuid, p_detail jsonb) returns void
language sql security definer set search_path = ''
as $$ insert into public.admin_log (admin_id, action, target_id, detail) values (auth.uid(), p_action, p_target, p_detail) $$;

create or replace function private.grant_json(g public.grants) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select to_jsonb(g) - 'request_id' || jsonb_build_object('student_name',
    coalesce((select p.nickname || ' (' || p.login_id || ')' from public.profiles p where p.id = g.student_id), '삭제된 계정'))
$$;

-- ===== 3. 공지와 점검 =====
create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 40),
  body       text not null default '' check (char_length(body) <= 500),
  level      text not null default 'info' check (level in ('info', 'warn', 'urgent')),
  active     boolean not null default true,
  starts_at  timestamptz,
  ends_at    timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create table if not exists public.app_status (
  id          smallint primary key default 1 check (id = 1),
  maintenance boolean not null default false,
  message     text not null default ''
);
insert into public.app_status (id) values (1) on conflict do nothing;

alter table public.announcements enable row level security;
alter table public.app_status    enable row level security;
drop policy if exists announcements_select_live on public.announcements;
create policy announcements_select_live on public.announcements for select to authenticated
  using (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
drop policy if exists app_status_select_all on public.app_status;
create policy app_status_select_all on public.app_status for select to authenticated using (true);
revoke all on public.announcements, public.app_status from anon, authenticated;
grant select (id, title, body, level, active, starts_at, ends_at, created_at) on public.announcements to authenticated;
grant select on public.app_status to authenticated;

-- 점검 중에는 학생의 요청으로 값이 바뀌지 않게 막는다 (함수를 하나하나 고치지 않고 표에서 막는다)
create or replace function private.block_in_maintenance() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null
     and (select maintenance from public.app_status where id = 1)
     and not exists (select 1 from public.admins where user_id = auth.uid()) then
    raise exception 'maintenance';
  end if;
  return coalesce(new, old);
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['profiles', 'swords', 'listings', 'raid_players'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists block_in_maintenance on public.%I', t);
      execute format('create trigger block_in_maintenance before insert or update or delete on public.%I
                      for each row execute function private.block_in_maintenance()', t);
    end if;
  end loop;
end;
$$;

-- ===== 4. 읽기 =====
create or replace function public.admin_me() returns jsonb
language sql stable security definer set search_path = ''
as $$ select jsonb_build_object('ok', true, 'is_admin', private.is_admin()) $$;

create or replace function public.admin_dashboard() returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return (
    select jsonb_build_object('ok', true,
      'players', count(*), 'banned', count(*) filter (where banned),
      'gold_total', coalesce(sum(gold), 0), 'gold_avg', coalesce(round(avg(gold)), 0),
      'ticket_total', coalesce(sum(ticket), 0), 'charm_lo_total', coalesce(sum(charm_lo), 0),
      'charm_hi_total', coalesce(sum(charm_hi), 0),
      'listings', (select count(*) from public.listings where status = 'open'),
      'trades_24h', (select count(*) from public.trades where created_at > now() - interval '24 hours'),
      'furnace', (select jsonb_build_object('state', state, 'heat', round(heat::numeric, 1), 'fuel', round(fuel::numeric, 1))
                    from public.furnace where id = 1),
      'steps', (select coalesce(jsonb_agg(jsonb_build_object('step', step, 'count', n) order by step), '[]'::jsonb)
                  from (select step, count(*) as n from public.swords group by step) s))
    from public.profiles);
end;
$$;

create or replace function public.admin_find_players(p_q text, p_limit int default 30) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_q text := lower(btrim(coalesce(p_q, '')));
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'rows', (
    select coalesce(jsonb_agg(to_jsonb(t) order by t.login_id), '[]'::jsonb)
      from (select id, login_id, nickname, gold, banned, created_at from public.profiles
             where v_q = '' or position(v_q in login_id) > 0 or position(v_q in lower(nickname)) > 0
             order by login_id limit least(greatest(p_limit, 1), 100)) t));
end;
$$;

create or replace function public.admin_player(p_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare p public.profiles%rowtype;
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  select * into p from public.profiles where id = p_id;
  if not found then return private.admin_fail('no_player'); end if;
  return jsonb_build_object('ok', true,
    'profile', to_jsonb(p),
    'swords', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'step', step, 'engraved_name', engraved_name,
                        'is_equipped', is_equipped, 'is_listed', is_listed) order by is_equipped desc, step desc), '[]'::jsonb)
                 from public.swords where owner_id = p_id),
    'grants', (select coalesce(jsonb_agg(private.grant_json(g) order by g.created_at desc), '[]'::jsonb)
                 from public.grants g
                where g.id in (select id from public.grants where student_id = p_id order by created_at desc limit 20)),
    'trades', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'created_at', t.created_at,
                        'text', format('검 +%s %s %sG', t.step, case when t.seller_id = p_id then '판매' else '구매' end, t.price))
                        order by t.created_at desc), '[]'::jsonb)
                 from (select * from public.trades where seller_id = p_id or buyer_id = p_id
                        order by created_at desc limit 20) t));
end;
$$;

create or replace function public.admin_list_grants() returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'rows', (
    select coalesce(jsonb_agg(private.grant_json(g) order by g.created_at desc), '[]'::jsonb)
      from public.grants g
     where g.id in (select id from public.grants order by created_at desc limit 200)));
end;
$$;

create or replace function public.admin_list_log(p_action text default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'rows', (
    select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'created_at', l.created_at,
             'admin', coalesce(u.email, '삭제된 관리자'), 'action', l.action,
             'target', (select p.nickname || ' (' || p.login_id || ')' from public.profiles p where p.id = l.target_id),
             'detail', l.detail) order by l.id desc), '[]'::jsonb)
      from (select * from public.admin_log where p_action is null or action = p_action order by id desc limit 200) l
      left join auth.users u on u.id = l.admin_id));
end;
$$;

-- ===== 5. 지급과 회수 =====
create or replace function public.admin_grant(
  p_request_id uuid, p_player uuid, p_kind text, p_amount bigint, p_reason text, p_booth int default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err   jsonb := private.admin_check(p_reason);
  p       public.profiles%rowtype;
  b       public.booths%rowtype;
  v_has   bigint;
  v_after bigint;
  v_res   jsonb;
begin
  if v_err is not null then return v_err; end if;
  insert into private.admin_requests (request_id) values (p_request_id) on conflict do nothing;
  if not found then
    return coalesce((select result from private.admin_requests where request_id = p_request_id), private.admin_fail('already'));
  end if;

  select * into p from public.profiles where id = p_player for update;
  if p.id is null then
    v_err := private.admin_fail('no_player');
  elsif p_kind not in ('gold', 'ticket', 'charm_lo', 'charm_hi') then
    v_err := private.admin_fail('bad_item');
  elsif p_amount is null or p_amount = 0 or abs(p_amount) > 100000000 then
    v_err := private.admin_fail('bad_amount');
  elsif p.banned then
    v_err := private.admin_fail('banned');
  elsif p_booth is not null then
    select * into b from public.booths where id = p_booth;
    if b.id is null then
      v_err := private.admin_fail('no_booth');
    elsif p_amount < 0 or p_amount > coalesce(b.max_amount, p_amount) then
      v_err := private.admin_fail('cap_amount');
    elsif (select count(*) from public.grants where booth_id = p_booth and student_id = p_player and voided_at is null)
          >= coalesce(b.max_per_student, 2147483647) then
      v_err := private.admin_fail('cap_per_student');
    end if;
  end if;
  if v_err is null then
    v_has := case p_kind when 'gold' then p.gold when 'ticket' then p.ticket
                         when 'charm_lo' then p.charm_lo else p.charm_hi end;
    v_after := v_has + p_amount;
    if v_after < 0 then v_err := private.admin_fail('bad_amount'); end if;
  end if;
  if v_err is not null then
    delete from private.admin_requests where request_id = p_request_id;   -- 고쳐서 다시 보낼 수 있게
    return v_err;
  end if;

  update public.profiles set
    gold     = case when p_kind = 'gold'     then v_after else gold end,
    ticket   = case when p_kind = 'ticket'   then v_after::int else ticket end,
    charm_lo = case when p_kind = 'charm_lo' then v_after::int else charm_lo end,
    charm_hi = case when p_kind = 'charm_hi' then v_after::int else charm_hi end
  where id = p_player;
  insert into public.grants (request_id, booth_id, staff_id, student_id, kind, amount, reason)
  values (p_request_id, p_booth, auth.uid(), p_player, p_kind, p_amount, btrim(p_reason));
  perform private.admin_write_log('grant', p_player,
    jsonb_build_object('kind', p_kind, 'amount', p_amount, 'before', v_has, 'after', v_after, 'reason', btrim(p_reason)));

  v_res := jsonb_build_object('ok', true, 'kind', p_kind, 'amount', p_amount, 'after', v_after);
  update private.admin_requests set result = v_res where request_id = p_request_id;
  return v_res;
end;
$$;

create or replace function public.admin_void_grant(p_grant uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err   jsonb := private.admin_check(p_reason);
  g       public.grants%rowtype;
  p       public.profiles%rowtype;
  v_has   bigint;
  v_after bigint;
  v_short bigint := 0;
begin
  if v_err is not null then return v_err; end if;
  select * into g from public.grants where id = p_grant for update;
  if not found then return private.admin_fail('no_player'); end if;
  if g.voided_at is not null then return private.admin_fail('already'); end if;

  select * into p from public.profiles where id = g.student_id for update;
  if found then
    v_has := case g.kind when 'gold' then p.gold when 'ticket' then p.ticket
                         when 'charm_lo' then p.charm_lo else p.charm_hi end;
    v_after := greatest(0, v_has - g.amount);        -- 이미 써서 모자라면 가능한 만큼만
    v_short := greatest(0, g.amount - v_has);
    update public.profiles set
      gold     = case when g.kind = 'gold'     then v_after else gold end,
      ticket   = case when g.kind = 'ticket'   then v_after::int else ticket end,
      charm_lo = case when g.kind = 'charm_lo' then v_after::int else charm_lo end,
      charm_hi = case when g.kind = 'charm_hi' then v_after::int else charm_hi end
    where id = p.id;
  end if;
  update public.grants set voided_at = now() where id = p_grant;
  perform private.admin_write_log('void_grant', g.student_id,
    jsonb_build_object('grant', p_grant, 'kind', g.kind, 'amount', g.amount, 'short', v_short, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true, 'short', v_short);
end;
$$;

create or replace function public.admin_give_sword(p_request_id uuid, p_player uuid, p_step int, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err jsonb := private.admin_check(p_reason);
  v_id  uuid;
  v_res jsonb;
begin
  if v_err is not null then return v_err; end if;
  insert into private.admin_requests (request_id) values (p_request_id) on conflict do nothing;
  if not found then
    return coalesce((select result from private.admin_requests where request_id = p_request_id), private.admin_fail('already'));
  end if;

  perform 1 from public.profiles where id = p_player for update;
  if not found then
    v_err := private.admin_fail('no_player');
  elsif p_step is null or p_step not between 0 and 116 then
    v_err := private.admin_fail('bad_value');
  elsif private.slot_count(p_player) >= 5 then
    v_err := private.admin_fail('slots_full');
  end if;
  if v_err is not null then
    delete from private.admin_requests where request_id = p_request_id;
    return v_err;
  end if;

  insert into public.swords (owner_id, step, is_equipped) values (p_player, p_step, false) returning id into v_id;
  perform private.admin_write_log('give_sword', p_player,
    jsonb_build_object('sword', v_id, 'step', p_step, 'reason', btrim(p_reason)));
  v_res := jsonb_build_object('ok', true, 'sword_id', v_id);
  update private.admin_requests set result = v_res where request_id = p_request_id;
  return v_res;
end;
$$;

create or replace function public.admin_remove_sword(p_sword uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err jsonb := private.admin_check(p_reason);
  s     public.swords%rowtype;
begin
  if v_err is not null then return v_err; end if;
  select * into s from public.swords where id = p_sword;
  if not found then return private.admin_fail('no_sword'); end if;
  perform 1 from public.profiles where id = s.owner_id for update;   -- 학생의 요청과 겹치지 않게
  delete from public.swords where id = p_sword returning * into s;    -- 매물은 함께 지워진다
  if not found then return private.admin_fail('no_sword'); end if;
  if s.is_equipped then                                              -- 게임은 장착한 검이 늘 있어야 한다
    insert into public.swords (owner_id, step, is_equipped) values (s.owner_id, 0, true);
  end if;
  perform private.admin_write_log('remove_sword', s.owner_id,
    jsonb_build_object('sword', p_sword, 'step', s.step, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_set_sword_step(p_sword uuid, p_step int, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err jsonb := private.admin_check(p_reason);
  s     public.swords%rowtype;
begin
  if v_err is not null then return v_err; end if;
  if p_step is null or p_step not between 0 and 116 then return private.admin_fail('bad_value'); end if;
  select * into s from public.swords where id = p_sword;
  if not found then return private.admin_fail('no_sword'); end if;
  perform 1 from public.profiles where id = s.owner_id for update;
  select * into s from public.swords where id = p_sword for update;
  if not found then return private.admin_fail('no_sword'); end if;
  update public.swords set step = p_step where id = p_sword;
  perform private.admin_write_log('set_sword_step', s.owner_id,
    jsonb_build_object('sword', p_sword, 'from', s.step, 'to', p_step, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

-- ===== 6. 계정 =====
create or replace function public.admin_ban(p_player uuid, p_banned boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_err jsonb := private.admin_check(p_reason);
begin
  if v_err is not null then return v_err; end if;
  if exists (select 1 from public.admins where user_id = p_player) then return private.admin_fail('self'); end if;
  update public.profiles set banned = p_banned, ban_reason = case when p_banned then btrim(p_reason) end where id = p_player;
  if not found then return private.admin_fail('no_player'); end if;
  perform private.admin_write_log(case when p_banned then 'ban' else 'unban' end, p_player,
    jsonb_build_object('reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_set_nickname(p_player uuid, p_nick text, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err  jsonb := private.admin_check(p_reason);
  v_nick text := btrim(p_nick);
  v_old  text;
begin
  if v_err is not null then return v_err; end if;
  if not private.nickname_ok(v_nick) then return private.admin_fail('bad_nick'); end if;
  select nickname into v_old from public.profiles where id = p_player for update;
  if not found then return private.admin_fail('no_player'); end if;
  begin
    update public.profiles set nickname = v_nick where id = p_player;
  exception when unique_violation then
    return private.admin_fail('nick_taken');
  end;
  perform private.admin_write_log('set_nickname', p_player,
    jsonb_build_object('from', v_old, 'to', v_nick, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

-- ===== 7. 수치 =====
create or replace function public.admin_get_config() returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'config', (select to_jsonb(c) from public.game_config c where id = 1));
end;
$$;

create or replace function public.admin_set_config(p_changes jsonb, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err  jsonb := private.admin_check(p_reason);
  v_old  jsonb;
  v_diff jsonb := '{}'::jsonb;
  k      text;
  v      jsonb;
  n      numeric;
begin
  if v_err is not null then return v_err; end if;
  select to_jsonb(c) into v_old from public.game_config c where id = 1 for update;
  for k, v in select * from jsonb_each(coalesce(p_changes, '{}'::jsonb)) loop
    if k not in ('engrave_price', 'mega_price', 'log_price', 'water_price', 'quick_fee', 'charm_rate')
       or jsonb_typeof(v) <> 'number' then
      return private.admin_fail('bad_value');
    end if;
    n := (v #>> '{}')::numeric;
    if n < 0 or n > (case when k = 'charm_rate' then 1 else 10000000 end) then
      return private.admin_fail('bad_value');
    end if;
    n := case when k = 'charm_rate' then round(n, 2) else round(n) end;
    if (v_old ->> k)::numeric is distinct from n then
      v_diff := v_diff || jsonb_build_object(k, jsonb_build_array((v_old ->> k)::numeric, n));
    end if;
  end loop;
  if v_diff = '{}'::jsonb then return private.admin_fail('already'); end if;

  update public.game_config set
    engrave_price = coalesce((v_diff -> 'engrave_price' ->> 1)::bigint, engrave_price),
    mega_price    = coalesce((v_diff -> 'mega_price'    ->> 1)::bigint, mega_price),
    log_price     = coalesce((v_diff -> 'log_price'     ->> 1)::bigint, log_price),
    water_price   = coalesce((v_diff -> 'water_price'   ->> 1)::bigint, water_price),
    quick_fee     = coalesce((v_diff -> 'quick_fee'     ->> 1)::bigint, quick_fee),
    charm_rate    = coalesce((v_diff -> 'charm_rate'    ->> 1)::numeric, charm_rate)
  where id = 1;
  perform private.admin_write_log('set_config', null, jsonb_build_object('changes', v_diff, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_config_history(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'rows', (
    select coalesce(jsonb_agg(jsonb_build_object('at', l.created_at, 'admin', coalesce(u.email, '삭제된 관리자'),
             'reason', l.detail ->> 'reason', 'changes', l.detail -> 'changes') order by l.id desc), '[]'::jsonb)
      from (select * from public.admin_log where action = 'set_config' order by id desc
             limit least(greatest(p_limit, 1), 200)) l
      left join auth.users u on u.id = l.admin_id));
end;
$$;

-- ===== 8. 부스 =====
create or replace function public.admin_upsert_booth(
  p_id int, p_name text, p_presets bigint[], p_max_per_student int, p_max_amount bigint, p_reason text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err jsonb := private.admin_check(p_reason);
  v_id  int := p_id;
begin
  if v_err is not null then return v_err; end if;
  if char_length(btrim(coalesce(p_name, ''))) = 0 or coalesce(p_max_per_student, 0) < 0 or coalesce(p_max_amount, 0) < 0 then
    return private.admin_fail('bad_value');
  end if;
  if v_id is null then
    insert into public.booths (name, presets, max_per_student, max_amount)
    values (btrim(p_name), to_jsonb(coalesce(p_presets, '{}')), p_max_per_student, p_max_amount)
    returning id into v_id;
  else
    update public.booths set name = btrim(p_name), presets = to_jsonb(coalesce(p_presets, '{}')),
           max_per_student = p_max_per_student, max_amount = p_max_amount
     where id = v_id;
    if not found then return private.admin_fail('no_booth'); end if;
  end if;
  perform private.admin_write_log('upsert_booth', null, jsonb_build_object('booth', v_id, 'name', btrim(p_name),
    'presets', p_presets, 'max_per_student', p_max_per_student, 'max_amount', p_max_amount, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ===== 9. 공지·점검·거래소 =====
create or replace function public.admin_list_announcements() returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'rows', (
    select coalesce(jsonb_agg(to_jsonb(a) - 'created_by' || jsonb_build_object('admin', coalesce(u.email, ''))
             order by a.created_at desc), '[]'::jsonb)
      from public.announcements a left join auth.users u on u.id = a.created_by));
end;
$$;

create or replace function public.admin_save_announcement(
  p_id uuid, p_title text, p_body text, p_level text, p_active boolean,
  p_starts_at timestamptz, p_ends_at timestamptz, p_reason text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err   jsonb := private.admin_check(p_reason);
  v_title text := btrim(coalesce(p_title, ''));
  v_body  text := btrim(coalesce(p_body, ''));
  v_id    uuid := p_id;
begin
  if v_err is not null then return v_err; end if;
  if char_length(v_title) not between 1 and 40 or char_length(v_body) > 500
     or p_level is null or p_level not in ('info', 'warn', 'urgent') or p_ends_at <= p_starts_at then
    return private.admin_fail('bad_value');
  end if;
  if v_id is null then
    insert into public.announcements (title, body, level, active, starts_at, ends_at, created_by)
    values (v_title, v_body, p_level, coalesce(p_active, true), p_starts_at, p_ends_at, auth.uid())
    returning id into v_id;
  else
    update public.announcements set title = v_title, body = v_body, level = p_level, active = coalesce(p_active, true),
           starts_at = p_starts_at, ends_at = p_ends_at
     where id = v_id;
    if not found then return private.admin_fail('no_player'); end if;
  end if;
  perform private.admin_write_log('save_announcement', null,
    jsonb_build_object('id', v_id, 'title', v_title, 'level', p_level, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function public.admin_set_announcement_active(p_id uuid, p_active boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_err jsonb := private.admin_check(p_reason);
begin
  if v_err is not null then return v_err; end if;
  update public.announcements set active = p_active where id = p_id;
  if not found then return private.admin_fail('no_player'); end if;
  perform private.admin_write_log('announcement_active', null,
    jsonb_build_object('id', p_id, 'active', p_active, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_delete_announcement(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err   jsonb := private.admin_check(p_reason);
  v_title text;
begin
  if v_err is not null then return v_err; end if;
  delete from public.announcements where id = p_id returning title into v_title;
  if not found then return private.admin_fail('no_player'); end if;
  perform private.admin_write_log('delete_announcement', null,
    jsonb_build_object('id', p_id, 'title', v_title, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_get_status() returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'status',
    (select jsonb_build_object('maintenance', maintenance, 'message', message) from public.app_status where id = 1));
end;
$$;

create or replace function public.admin_set_maintenance(p_on boolean, p_message text, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err jsonb := private.admin_check(p_reason);
  v_msg text := btrim(coalesce(p_message, ''));
begin
  if v_err is not null then return v_err; end if;
  if p_on is null or char_length(v_msg) > 200 then return private.admin_fail('bad_value'); end if;
  update public.app_status set maintenance = p_on, message = v_msg where id = 1;
  perform private.admin_write_log('set_maintenance', null,
    jsonb_build_object('on', p_on, 'message', v_msg, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_list_listings() returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'rows', (
    select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'created_at', l.created_at,
             'seller', p.nickname || ' (' || p.login_id || ')', 'step', s.step, 'price', l.price)
             order by l.created_at desc), '[]'::jsonb)
      from public.listings l
      join public.swords s on s.id = l.sword_id
      join public.profiles p on p.id = l.seller_id
     where l.status = 'open'));
end;
$$;

create or replace function public.admin_cancel_listing(p_listing uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err    jsonb := private.admin_check(p_reason);
  l        public.listings%rowtype;
  v_seller uuid;
begin
  if v_err is not null then return v_err; end if;
  select seller_id into v_seller from public.listings where id = p_listing;
  if not found then return private.admin_fail('no_sword'); end if;
  perform 1 from public.profiles where id = v_seller for update;
  select * into l from public.listings where id = p_listing and status = 'open' for update;
  if not found then return private.admin_fail('already'); end if;
  if private.slot_count(v_seller) >= 5 then return private.admin_fail('slots_full'); end if;
  update public.swords set is_listed = false where id = l.sword_id;
  delete from public.listings where id = l.id;
  perform private.admin_write_log('cancel_listing', v_seller,
    jsonb_build_object('listing', p_listing, 'price', l.price, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

-- ===== 10. 실행 권한: admin_* 함수는 로그인한 사용자만 부를 수 있고, 안에서 관리자인지 검사한다 =====
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%' loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'private'::regnamespace
              and p.proname in ('admin_fail', 'admin_check', 'admin_write_log', 'grant_json', 'block_in_maintenance') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;
