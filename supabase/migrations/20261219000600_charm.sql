-- 하락 방지 부적도 값을 고정하고(초급 +12, 고급 +42 기준), 하락을 막을 때 드는 개수가 단계에 따라 늘어난다.
-- 20261219000500_ticket.sql 다음에 실행한 뒤 supabase/seed/balance.sql도 다시 실행한다.

create or replace function public.enhance() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_cneed int;   -- 이 단계에서 하락을 막는 데 필요한 부적 개수
  v_need  int;   -- 이 단계에서 파괴를 막는 데 필요한 방지권 장수
  v_mat   uuid;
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
  select greatest(1, round(
           (select cost from public.balance_steps where step = greatest(c.crit_cap, n))::numeric
           / (select cost from public.balance_steps where step = c.crit_cap)))::int
    into v_need;
  select greatest(1, round(
           (select cost from public.balance_steps where step = n)::numeric
           / (select cost from public.balance_steps
               where step = case when n < c.crit_cap then c.quick_to else c.crit_cap end)))::int
    into v_cneed;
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

  -- 새 종류의 검으로 넘어가려면 직전 종류 검 한 자루가 재료로 있어야 한다 (장착·판매 등록 중인 검은 제외, 낮은 것부터)
  if n = c.evolve_step - 1 then
    select id into v_mat from public.swords
     where owner_id = v_uid and not is_equipped and not is_listed
       and step between c.material_min and c.evolve_step - 1
     order by step, (engraved_name is not null), id limit 1 for update;
    if v_mat is null then
      return jsonb_build_object('ok', false, 'error', 'no_material');
    end if;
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
    if v_mat is not null then
      delete from public.swords where id = v_mat;   -- 성공했을 때만 사라진다
    end if;
    if v_crit_hit then p.crit := p.crit + 1; end if;

  elsif v_destroy > 0 and random() < v_destroy then
    if n >= c.ticket_from and n <= c.ticket_to and p.ticket >= v_need then
      v_res := 'saved';
      p.ticket := p.ticket - v_need;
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
    v_has := (v_ckey = 'lo' and p.charm_lo >= v_cneed) or (v_ckey = 'hi' and p.charm_hi >= v_cneed);
    if v_has and random() < c.charm_rate then
      v_res := 'charm';
      if v_ckey = 'lo' then p.charm_lo := p.charm_lo - v_cneed; else p.charm_hi := p.charm_hi - v_cneed; end if;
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
    'ok', true, 'material_id', case when v_res = 'up' then v_mat end, 'result', v_res, 'from', n, 'to', v_to,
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
    v_step := c.quick_to;                            -- 값은 하나. 높은 검일수록 여러 개가 든다
  elsif p_item = 'charmHi' then
    v_step := c.crit_cap;
  elsif p_item = 'ticket' then
    v_step := c.crit_cap;                            -- 값은 하나. 높은 검일수록 여러 장이 든다 (enhance)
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
