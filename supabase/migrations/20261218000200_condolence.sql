-- 확성기를 없애고, +80 이상 검이 깨지면 전체 공지를 띄워 다른 사람이 1G를 보내 위로할 수 있게 한다.
alter table public.game_config add column if not exists condole_min_step int not null default 80;

create table if not exists public.broken_swords (
  id         bigint generated always as identity primary key,
  victim_id  uuid not null references public.profiles(id) on delete cascade,
  step       int not null,
  comforts   int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.condolences (
  broken_id bigint not null references public.broken_swords(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  primary key (broken_id, sender_id)
);
-- 정책을 만들지 않는다: 브라우저는 아래 함수로만 읽고 쓴다
alter table public.broken_swords enable row level security;
alter table public.condolences   enable row level security;
revoke all on public.broken_swords, public.condolences from anon, authenticated;

create or replace function public.enhance() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  p       public.profiles%rowtype;
  s       public.swords%rowtype;
  b       public.balance_steps%rowtype;
  f       public.furnace%rowtype;
  fs      public.furnace_states%rowtype;
  c       public.game_config%rowtype;
  n       int;
  v_swing int;
  v_succ  numeric;
  v_destroy numeric;
  v_drop  numeric;
  v_crit  numeric;
  v_cost  bigint;
  v_res   text;
  v_to    int;
  v_up    int := 1;
  v_crit_hit boolean := false;
  v_ckey  text;
  v_has   boolean := false;
  v_miss  boolean := false;
  v_r     numeric;
  v_acc   numeric := 0;
  v_jump  int := 2;
  v_el    jsonb;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into p from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'no profile' using errcode = '28000';
  end if;
  if p.banned then
    return jsonb_build_object('ok', false, 'error', 'banned');
  end if;

  select * into s from public.swords where owner_id = v_uid and is_equipped for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;

  select * into c  from public.game_config where id = 1;
  select * into f  from public.furnace where id = 1;
  select * into fs from public.furnace_states where state = f.state;
  n := s.step;

  if n >= c.max_step then
    return jsonb_build_object('ok', false, 'error', 'max');
  end if;
  if p.reached5 and n < c.quick_to then
    return jsonb_build_object('ok', false, 'error', 'use_quick_forge');
  end if;

  -- 너무 빠른 연타 막기: 강화 시간의 70%보다 짧은 간격은 거절 (통신 지연 여유)
  v_swing := private.swing_ms(f.state, f.heat);
  if p.last_enhance_at is not null
     and now() - p.last_enhance_at < make_interval(secs => (v_swing * 0.7 / 1000.0)::double precision) then
    return jsonb_build_object('ok', false, 'error', 'too_fast');
  end if;

  select * into b from public.balance_steps where step = n;
  if not found then
    raise exception 'balance_steps is empty (run supabase/seed/balance.sql)';
  end if;

  v_succ    := least(0.99, coalesce(b.p_success, 0) * fs.succ);
  v_destroy := least(1, coalesce(b.p_destroy, 0) * fs.destroy);
  v_drop    := coalesce(b.p_drop, 0);
  v_crit    := least(1, coalesce(b.p_crit, 0) * fs.crit);
  v_cost    := greatest(1, round(b.cost * fs.cost));

  if p.gold < v_cost then
    return jsonb_build_object('ok', false, 'error', 'no_gold');
  end if;

  p.gold  := p.gold - v_cost;
  p.tries := p.tries + 1;

  -- ===== 판정 =====
  if random() < v_succ then
    v_res := 'up';
    if v_crit > 0 and random() < v_crit then
      v_r := random();
      for v_el in select value from jsonb_array_elements(c.jumps) loop
        v_acc := v_acc + (v_el ->> 1)::numeric;
        if v_r < v_acc then
          v_jump := (v_el ->> 0)::int;
          exit;
        end if;
      end loop;
      v_to := least(c.crit_cap, n + v_jump);
      if v_to - n >= 2 then
        v_up := v_to - n;
        v_crit_hit := true;
      end if;
    end if;
    v_to := least(c.max_step, n + v_up);
    s.step := v_to;
    p.succ := p.succ + 1;
    if v_crit_hit then p.crit := p.crit + 1; end if;

  elsif v_destroy > 0 and random() < v_destroy then
    if n >= c.ticket_from and n <= c.ticket_to and p.ticket > 0 then
      v_res := 'saved';
      p.ticket := p.ticket - 1;
      v_to := n;
    else
      v_res := 'destroy';
      p.destroyed := p.destroyed + 1;
      s.step := 0;
      s.engraved_name := null;
      v_to := 0;
    end if;

  elsif v_drop > 0 and random() < v_drop then
    v_ckey := case when n < c.quick_to then null
                   when n < c.crit_cap then 'lo'
                   else 'hi' end;
    v_has := (v_ckey = 'lo' and p.charm_lo > 0) or (v_ckey = 'hi' and p.charm_hi > 0);
    if v_has and random() < c.charm_rate then
      v_res := 'charm';
      if v_ckey = 'lo' then p.charm_lo := p.charm_lo - 1; else p.charm_hi := p.charm_hi - 1; end if;
      v_to := n;
    else
      v_res := 'down';
      v_miss := v_has;
      s.step := n - 1;
      v_to := n - 1;
    end if;

  else
    v_res := 'stay';
    v_to := n;
  end if;

  if s.step >= c.quick_to then
    p.reached5 := true;
  end if;

  update public.profiles
     set gold = p.gold, ticket = p.ticket, charm_lo = p.charm_lo, charm_hi = p.charm_hi,
         reached5 = p.reached5, tries = p.tries, succ = p.succ, crit = p.crit,
         destroyed = p.destroyed, last_enhance_at = now()
   where id = v_uid;
  update public.swords set step = s.step, engraved_name = s.engraved_name where id = s.id;

  -- ===== 서버 소식: 큰 일만 =====
  if v_res = 'destroy' and n >= c.condole_min_step then
    insert into public.broken_swords (victim_id, step) values (v_uid, n);
    insert into public.feed (kind, message, user_id)
    values ('broke', format('%s님의 +%s 검이 깨졌습니다', p.nickname, n), v_uid);
  end if;
  if v_res = 'up' then
    if v_crit_hit and v_up >= 4 then
      insert into public.feed (kind, message, user_id)
      values ('pin', format('%s님 대성공 +%s → +%s (%s)', p.nickname, n, v_to, fs.name), v_uid);
    end if;
    if v_to >= c.top_tier_step and n < c.top_tier_step then
      insert into public.feed (kind, message, user_id)
      values ('pin', format('%s님이 +%s에 도달했습니다', p.nickname, v_to), v_uid);
    end if;
    if v_to >= c.max_step then
      insert into public.feed (kind, message, user_id)
      values ('pin', format('%s님이 +%s을 완성했습니다', p.nickname, c.max_step), v_uid);
    end if;
  end if;

  return jsonb_build_object(
    'ok', true, 'result', v_res, 'from', n, 'to', v_to,
    'up', case when v_res = 'up' then v_to - n else 0 end,
    'crit', v_crit_hit, 'cost', v_cost, 'gold', p.gold,
    'state', f.state, 'swing_ms', v_swing,
    'charm_key', v_ckey, 'miss', v_miss,
    'ticket', p.ticket, 'charm_lo', p.charm_lo, 'charm_hi', p.charm_hi);
end;
$$;

create or replace function public.shop_buy(p_item text, p_text text default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  s      public.swords%rowtype;
  c      public.game_config%rowtype;
  v_price bigint;
  v_text text := btrim(p_text);
  v_step int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into p from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'no profile' using errcode = '28000';
  end if;
  if p.banned then
    return jsonb_build_object('ok', false, 'error', 'banned');
  end if;

  select * into s from public.swords where owner_id = v_uid and is_equipped for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;
  select * into c from public.game_config where id = 1;

  if p_item = 'charmLo' then
    v_step := greatest(c.quick_to, least(c.crit_cap - 1, s.step));
  elsif p_item = 'charmHi' then
    v_step := greatest(c.crit_cap, s.step);
  elsif p_item = 'ticket' then
    v_step := greatest(c.crit_cap, s.step);          -- 모든 단계에서 듣는다. +42 미만 검이면 +42 기준 값
  elsif p_item = 'engrave' then
    v_step := null;
  else
    return jsonb_build_object('ok', false, 'error', 'unknown_item');
  end if;

  if p_item = 'charmLo' or p_item = 'charmHi' or p_item = 'ticket' then
    select private.r2(cost * case p_item when 'charmLo' then 8 when 'charmHi' then 10 else 60 end)
      into v_price from public.balance_steps where step = v_step;
    if v_price is null then
      raise exception 'balance_steps is empty (run supabase/seed/balance.sql)';
    end if;
  elsif p_item = 'engrave' then
    v_price := c.engrave_price;
    if s.step < c.engrave_min_step then
      return jsonb_build_object('ok', false, 'error', 'step_too_low');
    end if;
    if v_text is null or char_length(v_text) not between 1 and 8 then
      return jsonb_build_object('ok', false, 'error', 'bad_text');
    end if;
  end if;

  if p.gold < v_price then
    return jsonb_build_object('ok', false, 'error', 'no_gold');
  end if;

  p.gold := p.gold - v_price;
  update public.profiles set
    gold     = p.gold,
    charm_lo = charm_lo + (p_item = 'charmLo')::int,
    charm_hi = charm_hi + (p_item = 'charmHi')::int,
    ticket   = ticket   + (p_item = 'ticket')::int
  where id = v_uid
  returning charm_lo, charm_hi, ticket into p.charm_lo, p.charm_hi, p.ticket;

  if p_item = 'engrave' then
    update public.swords set engraved_name = v_text where id = s.id;
    insert into public.feed (kind, message, user_id)
    values ('engrave', format('%s님이 +%s 검에 「%s」을 새겼습니다', p.nickname, s.step, v_text), v_uid);
  end if;

  return jsonb_build_object('ok', true, 'item', p_item, 'price', v_price, 'gold', p.gold,
                            'charm_lo', p.charm_lo, 'charm_hi', p.charm_hi, 'ticket', p.ticket);
end;
$$;

-- 최근 10분 안에 깨진 검 (전체 공지용)
create or replace function public.get_breaks() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'nickname', p.nickname, 'step', b.step, 'comforts', b.comforts,
           'age_ms', (extract(epoch from (now() - b.created_at)) * 1000)::bigint,
           'mine', b.victim_id = auth.uid(),
           'sent', exists (select 1 from public.condolences c where c.broken_id = b.id and c.sender_id = auth.uid())
         ) order by b.id desc), '[]'::jsonb)
    from public.broken_swords b
    join public.profiles p on p.id = b.victim_id
   where b.created_at > now() - interval '10 minutes' and not p.banned;
$$;

-- 1G를 보내 위로한다. 깨진 검 하나에 한 사람당 한 번.
create or replace function public.condole(p_broken_id bigint) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  b      public.broken_swords%rowtype;
  v_gold bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into b from public.broken_swords where id = p_broken_id and created_at > now() - interval '10 minutes';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'gone');
  end if;
  if b.victim_id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'own_break');
  end if;
  -- 두 사람의 줄을 항상 같은 순서로 잠근다
  perform 1 from public.profiles where id in (v_uid, b.victim_id) order by id for update;
  select * into p from public.profiles where id = v_uid;
  if not found then
    raise exception 'no profile' using errcode = '28000';
  end if;
  if p.banned then
    return jsonb_build_object('ok', false, 'error', 'banned');
  end if;
  if p.gold < 1 then
    return jsonb_build_object('ok', false, 'error', 'no_gold');
  end if;
  insert into public.condolences (broken_id, sender_id) values (b.id, v_uid) on conflict do nothing;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'already_sent');
  end if;
  update public.profiles set gold = gold - 1 where id = v_uid returning gold into v_gold;
  update public.profiles set gold = gold + 1 where id = b.victim_id;
  update public.broken_swords set comforts = comforts + 1 where id = b.id;
  return jsonb_build_object('ok', true, 'gold', v_gold);
end;
$$;
revoke execute on function public.get_breaks()    from public, anon;
revoke execute on function public.condole(bigint) from public, anon;
grant  execute on function public.get_breaks()    to authenticated;
grant  execute on function public.condole(bigint) to authenticated;
