-- 강화와 빠른 단조 (서버가 판정한다)
-- 규칙은 src/game/engine.ts의 eff(), enhance(), applyResult(), quickForge()와 같다.
-- 확률표는 balance_steps, 화로 배율은 furnace_states, 나머지 상수는 game_config에서 읽는다.
--
-- 반환: jsonb. 정상이면 { ok: true, result: ..., ... }, 막힌 경우는 { ok: false, error: '...' }.
--   error 값: banned, no_sword, max, use_quick_forge, too_fast, no_gold, not_available
--   result 값: up, stay, charm, down, saved, destroy (빠른 단조는 quick)
-- 로그인하지 않은 호출은 예외(28000)로 막는다.

-- 강화 시간(ms): 기본 1.5초, 불이 거셀수록 짧아져 과열과 청염에서 0.5초. engine.ts의 swingMs()와 같다.
create or replace function private.swing_ms(p_state text, p_heat real) returns int
language sql immutable set search_path = ''
as $$
  select case
    when p_state in ('overheat', 'blue') then 500
    when p_state = 'ember' then 1500
    else (round((1500 - (greatest(20::numeric, least(80::numeric, p_heat::numeric)) - 20) / 60 * 1000) / 50) * 50)::int
  end
$$;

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

  -- 같은 사람의 동시 호출은 여기서 줄을 선다. (이중 차감, 이중 판정 방지)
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
  -- 빠른 단조가 가능한 낮은 검은 quick_forge()로 올린다.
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

  -- 화로 상태를 반영한 확률과 비용
  v_succ    := least(0.99, coalesce(b.p_success, 0) * fs.succ);
  v_destroy := least(1, coalesce(b.p_destroy, 0) * fs.destroy);
  v_drop    := coalesce(b.p_drop, 0);
  v_crit    := least(1, coalesce(b.p_crit, 0) * fs.crit);   -- 성공했을 때 대성공일 확률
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
      -- 대성공: 점프 칸수를 확률대로 고른다. crit_cap까지만 오른다.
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
      v_res := 'saved';                       -- 파괴 방지권이 막음
      p.ticket := p.ticket - 1;
      v_to := n;
    else
      v_res := 'destroy';                     -- 검이 부서지고 새 +0 검이 된다
      p.destroyed := p.destroyed + 1;
      s.step := 0;
      s.engraved_name := null;
      v_to := 0;
    end if;

  elsif v_drop > 0 and random() < v_drop then
    -- 하락: 부적이 있으면 charm_rate 확률로 막는다 (막으면 1개 소모, 못 막으면 그대로 남음)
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
    p.reached5 := true;                       -- 빠른 단조를 쓸 수 있게 된다
  end if;

  -- ===== 저장 =====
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
    if v_to >= c.ticket_to + 1 and n < c.ticket_to + 1 then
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

-- 빠른 단조: 한 번 quick_to에 닿은 뒤로는 수수료를 내고 낮은 검을 곧장 quick_to로 올린다.
create or replace function public.quick_forge() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  p     public.profiles%rowtype;
  s     public.swords%rowtype;
  c     public.game_config%rowtype;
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
  select * into c from public.game_config where id = 1;

  if not p.reached5 or s.step >= c.quick_to then
    return jsonb_build_object('ok', false, 'error', 'not_available');
  end if;
  if p.gold < c.quick_fee then
    return jsonb_build_object('ok', false, 'error', 'no_gold');
  end if;

  v_gold := p.gold - c.quick_fee;
  update public.profiles set gold = v_gold where id = v_uid;
  update public.swords set step = c.quick_to where id = s.id;

  return jsonb_build_object('ok', true, 'result', 'quick', 'from', s.step, 'to', c.quick_to,
                            'cost', c.quick_fee, 'gold', v_gold);
end;
$$;

-- ===== 실행 권한: 로그인한 사용자만 =====
revoke execute on function public.enhance()     from public, anon;
revoke execute on function public.quick_forge() from public, anon;
grant  execute on function public.enhance()     to authenticated;
grant  execute on function public.quick_forge() to authenticated;
