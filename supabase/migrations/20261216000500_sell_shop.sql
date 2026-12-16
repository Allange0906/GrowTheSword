-- 판매(감정), 상점, 알바, 튜토리얼 완료
-- 규칙은 src/game/engine.ts의 appraise(), sellEquipped(), job(), buy()와 같다.
-- 여러 번 실행해도 안전하다.
--
-- 반환: jsonb. 정상이면 { ok: true, ... }, 막힌 경우는 { ok: false, error: '...' }.

-- ===== 설정 칸 추가 (이미 있는 한 줄에는 기본값이 들어간다) =====
alter table game_config add column if not exists engrave_price    bigint   not null default 30000;
alter table game_config add column if not exists mega_price       bigint   not null default 15000;
alter table game_config add column if not exists engrave_min_step smallint not null default 27;
alter table game_config add column if not exists log_price        bigint   not null default 2000;
alter table game_config add column if not exists water_price      bigint   not null default 1000;
alter table game_config add column if not exists job_pay          bigint   not null default 50;

-- 알바 쿨다운용
alter table profiles add column if not exists job_at timestamptz;

-- 유효숫자 2자리로 반올림. balance.js의 r2()와 같다.
create or replace function private.r2(v numeric) returns numeric
language plpgsql immutable set search_path = ''
as $$
declare d numeric;
begin
  if v <= 0 then return 0; end if;
  d := power(10::numeric, greatest(0, floor(log(v)) - 1));
  return round(v / d) * d;
end;
$$;

-- ===== 감정 판매: 장착한 검을 팔고 새 +0 검을 받는다 =====
create or replace function public.sell_equipped() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  s      public.swords%rowtype;
  f      public.furnace%rowtype;
  fs     public.furnace_states%rowtype;
  v_price bigint;
  v_base bigint;
  v_kind text;
  v_mult double precision;
  v_r    double precision := random();
  v_g    double precision := 0;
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

  select * into f  from public.furnace where id = 1;
  select * into fs from public.furnace_states where state = f.state;
  select price into v_price from public.balance_steps where step = s.step;
  if v_price is null then
    raise exception 'balance_steps is empty (run supabase/seed/balance.sql)';
  end if;

  v_base := round(v_price * fs.sell);

  -- 감정: 5% 대박(x2~3), 8% 헐값(x0.4~0.6), 나머지는 x0.7~1.4 안팎
  if v_r < 0.05 then
    v_kind := 'jackpot'; v_mult := 2 + random();
  elsif v_r < 0.13 then
    v_kind := 'cheap';   v_mult := 0.4 + random() * 0.2;
  else
    v_kind := 'normal';
    for i in 1..6 loop v_g := v_g + random(); end loop;
    v_g := (v_g - 3) / sqrt(0.5);
    v_mult := exp(-0.0162 + 0.18 * v_g);
  end if;

  v_got := greatest(1, round(v_base * v_mult));

  update public.profiles set gold = gold + v_got where id = v_uid returning gold into v_gold;
  update public.swords set step = 0, engraved_name = null where id = s.id;

  return jsonb_build_object(
    'ok', true, 'result', 'sold', 'step', s.step, 'base', v_base,
    'kind', v_kind, 'mult', round(v_mult::numeric, 3), 'got', v_got, 'gold', v_gold);
end;
$$;

-- ===== 알바: 쿨다운마다 골드를 번다 =====
create or replace function public.job() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  c      public.game_config%rowtype;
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
  select * into c from public.game_config where id = 1;

  -- 프런트 쿨다운은 1.5초. 통신 지연 여유를 두고 1초 미만 간격만 거절한다.
  if p.job_at is not null and now() - p.job_at < interval '1 second' then
    return jsonb_build_object('ok', false, 'error', 'too_fast');
  end if;

  update public.profiles set gold = gold + c.job_pay, job_at = now()
   where id = v_uid returning gold into v_gold;

  return jsonb_build_object('ok', true, 'pay', c.job_pay, 'gold', v_gold);
end;
$$;

-- ===== 상점 =====
-- item: charmLo(초급 부적), charmHi(고급 부적), ticket(파괴 방지권), engrave(검 각인), mega(확성기)
-- p_text: 각인은 새길 이름(8자 이내), 확성기는 메시지(30자 이내). 나머지는 비워 둔다.
-- 부적과 방지권 값은 장착한 검의 단계로 정해진다.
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
    v_step := greatest(c.crit_cap, least(c.ticket_to, s.step));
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
    -- 확성기는 30초 동안 한 명만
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

-- ===== 튜토리얼 완료 =====
create or replace function public.finish_tutorial() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  update public.profiles set tut_done = true where id = v_uid;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===== 실행 권한: 로그인한 사용자만 =====
revoke execute on function public.sell_equipped()            from public, anon;
revoke execute on function public.job()                      from public, anon;
revoke execute on function public.shop_buy(text, text)       from public, anon;
revoke execute on function public.finish_tutorial()          from public, anon;
grant  execute on function public.sell_equipped()            to authenticated;
grant  execute on function public.job()                      to authenticated;
grant  execute on function public.shop_buy(text, text)       to authenticated;
grant  execute on function public.finish_tutorial()          to authenticated;
