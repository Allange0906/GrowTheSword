-- 프런트 최신 변경(커밋 7941c32, 0a3c43e)에 맞춘 수정 + 화로 계산(tick), 화로 조작, 지원금
-- 여러 번 실행해도 안전하다. 이 파일을 적용한 뒤 supabase/seed/balance.sql을 다시 실행한다(밸런스 숫자가 바뀌었다).
--
-- 바뀐 점
--  1. 강화 시간: 0.4~0.5초 (과열·청염 0.4초, 잔불 0.5초, 그 밖에는 열기에 따라)
--  2. 판매가 배율: 청염 x1.3, 과열 x0.85, 그 밖에는 열기가 낮을수록 높다 (열기 50 이상 x1, 0이면 x1.4)
--  3. 파괴 방지권: 모든 단계(+1부터)에서 듣는다. 값은 강화비 x60 (+42 미만 검이면 +42 기준)
--  4. 새 기능: 화로 조작(풀무질, 장작, 물), 지원금
--
-- 반환: jsonb. 정상이면 { ok: true, ... }, 막힌 경우는 { ok: false, error: '...' }.

-- ===== 설정 칸과 화로 칸 추가 =====
alter table game_config add column if not exists top_tier_step   smallint not null default 67;      -- 마지막 검(무형검)이 시작되는 단계. 처음 도달하면 서버 소식
alter table game_config add column if not exists golden_hour     boolean  not null default true;    -- 매 시 0~4분은 청염
alter table game_config add column if not exists log_cd_ms       int      not null default 30000;
alter table game_config add column if not exists water_cd_ms     int      not null default 180000;
alter table game_config add column if not exists bellows_cd_ms   int      not null default 60000;
alter table game_config add column if not exists aid_amount      bigint   not null default 1000;    -- 지원금으로 채워 주는 골드
alter table game_config add column if not exists aid_cd_sec      int      not null default 180;

alter table profiles add column if not exists aid_at timestamptz;

alter table furnace add column if not exists pending_event text;        -- 곧 시작될 이벤트 (blue, black)
alter table furnace add column if not exists pending_at    timestamptz; -- 시작 시각
alter table furnace add column if not exists over_since    timestamptz; -- 열기가 과열 구간에 들어온 시각
alter table furnace add column if not exists over_tried    boolean not null default false;

-- 잔불은 판매가 배율이 없어졌다 (판매 배율은 아래 sell_mult()가 정한다)
update furnace_states set sell = 1.00 where state = 'ember';

-- ===== 강화 시간(ms): 잔불 500, 과열·청염 400, 그 밖에는 열기 20~80에서 500 -> 400 =====
create or replace function private.swing_ms(p_state text, p_heat real) returns int
language sql immutable set search_path = ''
as $$
  select case
    when p_state in ('overheat', 'blue') then 400
    when p_state = 'ember' then 500
    else (round((500 - (greatest(20::numeric, least(80::numeric, p_heat::numeric)) - 20) / 60 * 100) / 10) * 10)::int
  end
$$;

-- ===== 판매가 배율 =====
create or replace function private.sell_mult(p_state text, p_heat real) returns numeric
language sql immutable set search_path = ''
as $$
  select case
    when p_state = 'blue' then 1.3
    when p_state = 'overheat' then 0.85
    else round(case when p_heat >= 50 then 1::numeric
                    else 1 + (50 - greatest(0::numeric, p_heat::numeric)) * 0.008 end, 2)
  end
$$;

-- ===== 강화 (20261216000400의 enhance를 대체: 파괴 방지권 범위, 마지막 검 도달 소식) =====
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

-- ===== 감정 판매 (20261216000500의 sell_equipped를 대체: 판매가 배율) =====
create or replace function public.sell_equipped() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  s      public.swords%rowtype;
  f      public.furnace%rowtype;
  v_price bigint;
  v_base bigint;
  a      record;
  v_got  bigint;
  v_gold bigint;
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

  select * into f from public.furnace where id = 1;
  select price into v_price from public.balance_steps where step = s.step;
  if v_price is null then
    raise exception 'balance_steps is empty (run supabase/seed/balance.sql)';
  end if;
  v_base := round(v_price * private.sell_mult(f.state, f.heat));

  select * into a from private.appraise();
  v_got := greatest(1, round(v_base * a.mult));

  update public.profiles set gold = gold + v_got where id = v_uid returning gold into v_gold;
  update public.swords set step = 0, engraved_name = null where id = s.id;

  return jsonb_build_object('ok', true, 'result', 'sold', 'step', s.step, 'base', v_base,
                            'kind', a.kind, 'mult', round(a.mult::numeric, 3), 'got', v_got, 'gold', v_gold);
end;
$$;

-- ===== 보관함 검 판매 (20261216000600의 sell_stored를 대체: 판매가 배율) =====
create or replace function public.sell_stored(p_sword_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  s      public.swords%rowtype;
  f      public.furnace%rowtype;
  v_price bigint;
  v_base bigint;
  a      record;
  v_got  bigint;
  v_gold bigint;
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

  select * into s from public.swords
   where id = p_sword_id and owner_id = v_uid and not is_equipped and not is_listed for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;

  select * into f from public.furnace where id = 1;
  select price into v_price from public.balance_steps where step = s.step;
  if v_price is null then
    raise exception 'balance_steps is empty (run supabase/seed/balance.sql)';
  end if;
  v_base := round(v_price * private.sell_mult(f.state, f.heat));

  select * into a from private.appraise();
  v_got := greatest(1, round(v_base * a.mult));

  update public.profiles set gold = gold + v_got where id = v_uid returning gold into v_gold;
  delete from public.swords where id = s.id;

  return jsonb_build_object('ok', true, 'result', 'sold', 'step', s.step, 'base', v_base,
                            'kind', a.kind, 'mult', round(a.mult::numeric, 3), 'got', v_got, 'gold', v_gold);
end;
$$;

-- ===== 상점 (20261216000500의 shop_buy를 대체: 파괴 방지권 값) =====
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
  elsif p_item in ('engrave', 'mega') then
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
  else  -- mega
    v_price := c.mega_price;
    if v_text is null or char_length(v_text) not between 1 and 30 then
      return jsonb_build_object('ok', false, 'error', 'bad_text');
    end if;
    if exists (select 1 from public.feed where kind = 'mega' and created_at > now() - interval '30 seconds') then
      return jsonb_build_object('ok', false, 'error', 'busy');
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
  elsif p_item = 'mega' then
    insert into public.feed (kind, message, user_id)
    values ('mega', p.nickname || ': ' || v_text, v_uid);
  end if;

  return jsonb_build_object('ok', true, 'item', p_item, 'price', v_price, 'gold', p.gold,
                            'charm_lo', p.charm_lo, 'charm_hi', p.charm_hi, 'ticket', p.ticket);
end;
$$;

-- ===== 화로 계산: 2초마다 Cron이 부른다 (20261216000800_cron.sql) =====
-- engine.ts의 stepFurnace()와 같은 규칙이다.
--  연료는 초당 0.05 줄고, 열기는 연료 쪽으로 천천히 끌려가며 조금씩 흔들린다.
--  15~25분마다 NPC가 장작을 넣는다(연료 +30~60).
--  열기가 과열 구간에 3분 이상 머물면 25% 확률로 청염(60~90초). 매 시 0~4분은 청염.
--  시간당 평균 1.5번 흑염(90초). 둘 다 시작 10초 전에 서버 소식으로 알린다.
-- 가짜 플레이어(fakeAction)는 서버에 두지 않는다. 열기와 연료는 진짜 플레이어와 NPC 장작으로만 움직인다.
create or replace function private.furnace_tick() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  f       public.furnace%rowtype;
  c       public.game_config%rowtype;
  dt      double precision;
  v_fuel  real;
  v_heat  real;
  v_band  text;
  v_state text;
  v_event text;
  v_ends  timestamptz;
  v_pend  text;
  v_pend_at timestamptz;
  v_over  timestamptz;
  v_tried boolean;
  v_npc   timestamptz;
  v_add   int;
  v_name  text;
  v_dur   double precision;
begin
  select * into f from public.furnace where id = 1 for update;
  if not found then
    return;
  end if;
  select * into c from public.game_config where id = 1;

  dt := least(30, greatest(0, extract(epoch from (now() - f.updated_at))));
  if dt < 0.5 then
    return;
  end if;

  v_fuel := greatest(0, f.fuel - 0.05 * dt);
  v_heat := f.heat + (v_fuel - f.heat) * 0.012 * dt + (random() - 0.5) * 0.6 * sqrt(dt);
  v_heat := greatest(0, least(100, v_heat));

  v_npc := f.next_npc_at;
  if v_npc is null or now() >= v_npc then
    v_add := 30 + floor(random() * 31)::int;
    v_fuel := least(100, v_fuel + v_add);
    v_npc := now() + make_interval(secs => 900 + random() * 600);
    insert into public.feed (kind, message) values ('sys', format('NPC가 장작을 넣었습니다 (연료 +%s)', v_add));
  end if;

  v_event := f.event; v_ends := f.event_ends_at;
  v_pend := f.pending_event; v_pend_at := f.pending_at;
  v_over := f.over_since; v_tried := f.over_tried;

  if v_event is not null and now() > v_ends then
    v_event := null;
  end if;
  if v_pend is not null and now() >= v_pend_at then
    v_event := v_pend;            -- 끝나는 시각(v_ends)은 알릴 때 이미 정해 두었다
    v_pend := null;
    v_pend_at := null;
  end if;

  v_band := case when v_heat < 20 then 'ember' when v_heat < 50 then 'steady'
                 when v_heat < 80 then 'blaze' else 'overheat' end;

  if v_band = 'overheat' then
    if v_over is null then
      v_over := now(); v_tried := false;
    end if;
    if not v_tried and now() - v_over > interval '180 seconds' then
      v_tried := true;
      if v_event is null and v_pend is null and random() < 0.25 then
        v_dur := 60 + random() * 30;
        v_pend := 'blue'; v_pend_at := now() + interval '10 seconds';
        v_ends := v_pend_at + make_interval(secs => v_dur);
        insert into public.feed (kind, message) values ('sys', '잠시 뒤 청염이 시작됩니다');
      end if;
    end if;
  else
    v_over := null;
  end if;

  if v_event is null and v_pend is null and random() < dt * 1.5 / 3600 then
    v_pend := 'black'; v_pend_at := now() + interval '10 seconds';
    v_ends := v_pend_at + interval '90 seconds';
    insert into public.feed (kind, message) values ('sys', '잠시 뒤 흑염이 시작됩니다');
  end if;

  if c.golden_hour and extract(minute from (now() at time zone 'Asia/Seoul')) < 5 then
    v_state := 'blue';
  elsif v_event is not null then
    v_state := v_event;
  else
    v_state := v_band;
  end if;

  if v_state <> f.state then
    select name into v_name from public.furnace_states where state = v_state;
    insert into public.feed (kind, message) values ('sys', format('화로가 %s 상태가 되었습니다', v_name));
  end if;

  update public.furnace
     set heat = v_heat, fuel = v_fuel, state = v_state,
         event = v_event, event_ends_at = v_ends,
         pending_event = v_pend, pending_at = v_pend_at,
         over_since = v_over, over_tried = v_tried,
         next_npc_at = v_npc, updated_at = now()
   where id = 1;

  -- 접속한 모두에게 알린다 (Realtime 방송). 방송이 안 되어도 화로 계산은 계속한다.
  begin
    perform realtime.send(
      jsonb_build_object('heat', round(v_heat::numeric, 1), 'fuel', round(v_fuel::numeric, 1),
                         'state', v_state, 'event', v_event, 'pending', v_pend),
      'tick', 'furnace', false);
  exception when others then
    null;
  end;
end;
$$;

-- ===== 화로 조작: 풀무질(무료), 장작(2,000G), 물(1,000G) =====
-- 풀무질 열기 +0.3 (쿨다운 60초), 장작 연료 +3 (30초), 물 열기 -5 (3분).
-- 장작과 물을 사고 나서도 강화비가 남아 있어야 한다: 남길 골드 = max(500, 빠른 단조 수수료, 지금 강화비 x5)
create or replace function public.furnace_action(p_kind text) returns jsonb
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
  v_price bigint := 0;
  v_cd    int;
  v_last  timestamptz;
  v_left  int;
  v_reserve bigint;
  v_effcost bigint := 0;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_kind not in ('bellows', 'log', 'water') then
    return jsonb_build_object('ok', false, 'error', 'unknown_action');
  end if;

  select * into p from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'no profile' using errcode = '28000';
  end if;
  if p.banned then
    return jsonb_build_object('ok', false, 'error', 'banned');
  end if;
  select * into c from public.game_config where id = 1;

  v_cd   := case p_kind when 'bellows' then c.bellows_cd_ms when 'log' then c.log_cd_ms else c.water_cd_ms end;
  v_last := case p_kind when 'bellows' then p.bellows_at   when 'log' then p.log_at    else p.water_at   end;
  if v_last is not null and now() - v_last < make_interval(secs => v_cd / 1000.0) then
    v_left := ceil(v_cd - extract(epoch from (now() - v_last)) * 1000)::int;
    return jsonb_build_object('ok', false, 'error', 'cooldown', 'left_ms', v_left);
  end if;

  if p_kind <> 'bellows' then
    v_price := case p_kind when 'log' then c.log_price else c.water_price end;
    select * into s from public.swords where owner_id = v_uid and is_equipped;
    select * into f  from public.furnace where id = 1;
    select * into fs from public.furnace_states where state = f.state;
    if found and s.step < c.max_step then
      select * into b from public.balance_steps where step = s.step;
      v_effcost := greatest(1, round(b.cost * fs.cost));
    end if;
    v_reserve := greatest(500,
                          case when p.reached5 and s.step < c.quick_to then c.quick_fee else 0 end,
                          v_effcost * 5);
    if p.gold < v_price then
      return jsonb_build_object('ok', false, 'error', 'no_gold');
    end if;
    if p.gold - v_price < v_reserve then
      return jsonb_build_object('ok', false, 'error', 'keep_reserve', 'reserve', v_reserve);
    end if;
  end if;

  update public.profiles set
    gold       = gold - v_price,
    bellows_at = case when p_kind = 'bellows' then now() else bellows_at end,
    log_at     = case when p_kind = 'log'     then now() else log_at end,
    water_at   = case when p_kind = 'water'   then now() else water_at end
  where id = v_uid
  returning gold into p.gold;

  update public.furnace set
    heat = case p_kind when 'bellows' then least(100, heat + 0.3)
                       when 'water'   then greatest(0, heat - 5) else heat end,
    fuel = case p_kind when 'log' then least(100, fuel + 3) else fuel end
  where id = 1
  returning heat, fuel, state into f.heat, f.fuel, f.state;

  return jsonb_build_object('ok', true, 'kind', p_kind, 'gold', p.gold,
                            'heat', round(f.heat::numeric, 1), 'fuel', round(f.fuel::numeric, 1), 'state', f.state);
end;
$$;

-- ===== 지원금: 검도 골드도 없어 강화를 못 하게 된 사람을 골드 aid_amount까지 채워 준다 =====
-- 조건은 프런트 checkAid()와 같다: 장착한 검 말고 가진 검과 매물이 없고, 강화비(또는 빠른 단조 수수료)가 모자라며,
-- 장착한 검을 팔아도 모자랄 때. 3분에 한 번.
create or replace function public.claim_aid() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  s      public.swords%rowtype;
  b      public.balance_steps%rowtype;
  f      public.furnace%rowtype;
  fs     public.furnace_states%rowtype;
  c      public.game_config%rowtype;
  v_need bigint;
  v_sell bigint;
  v_add  bigint;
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
  select * into c from public.game_config where id = 1;

  if p.aid_at is not null and now() - p.aid_at < make_interval(secs => c.aid_cd_sec) then
    return jsonb_build_object('ok', false, 'error', 'cooldown');
  end if;
  if exists (select 1 from public.swords where owner_id = v_uid and not is_equipped) then
    return jsonb_build_object('ok', false, 'error', 'not_needed');
  end if;

  select * into s from public.swords where owner_id = v_uid and is_equipped;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;
  select * into f  from public.furnace where id = 1;
  select * into fs from public.furnace_states where state = f.state;
  select * into b  from public.balance_steps where step = s.step;

  if p.reached5 and s.step < c.quick_to then
    v_need := c.quick_fee;
  else
    v_need := greatest(1, round(b.cost * fs.cost));
  end if;
  if p.gold >= v_need then
    return jsonb_build_object('ok', false, 'error', 'not_needed');
  end if;
  v_sell := round(b.price * private.sell_mult(f.state, f.heat));
  if s.step > 0 and v_sell + p.gold >= v_need then
    return jsonb_build_object('ok', false, 'error', 'not_needed');
  end if;

  v_add := greatest(0, c.aid_amount - p.gold);
  update public.profiles set gold = gold + v_add, aid_at = now() where id = v_uid returning gold into p.gold;
  insert into public.feed (kind, message, user_id)
  values ('sys', format('GOLD가 부족해 지원금 %sG를 받았습니다', v_add), v_uid);

  return jsonb_build_object('ok', true, 'added', v_add, 'gold', p.gold);
end;
$$;

-- ===== 실행 권한 =====
revoke execute on function public.enhance()                    from public, anon;
revoke execute on function public.sell_equipped()              from public, anon;
revoke execute on function public.sell_stored(uuid)            from public, anon;
revoke execute on function public.shop_buy(text, text)         from public, anon;
revoke execute on function public.furnace_action(text)         from public, anon;
revoke execute on function public.claim_aid()                  from public, anon;
grant  execute on function public.enhance()                    to authenticated;
grant  execute on function public.sell_equipped()              to authenticated;
grant  execute on function public.sell_stored(uuid)            to authenticated;
grant  execute on function public.shop_buy(text, text)         to authenticated;
grant  execute on function public.furnace_action(text)         to authenticated;
grant  execute on function public.claim_aid()                  to authenticated;
