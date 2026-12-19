-- 레이드 특수검. 보스를 잡으면 데미지 1등과 막타에게 한 자루씩 준다 (같은 사람이면 한 자루).
-- 번호 1~5(레이드 순서): 효자손 +50, 뿅망치 +60, rm -rf +70, 전기톱 +80, 도끼 +90.
-- 강화해도 파괴·하락이 없고 +100까지. 재료로 쓰이지 않고, 감정 판매 불가, 장터 거래 가능, 랭킹에서는 뺀다.
alter table public.swords add column if not exists special smallint check (special between 1 and 5);
alter table public.trades add column if not exists special smallint;

create or replace view public.market_listings as
select l.id, s.step, s.engraved_name, l.price, l.mult, p.nickname as seller_nickname, l.created_at, s.special
from public.listings l
join public.swords   s on s.id = l.sword_id
join public.profiles p on p.id = l.seller_id
where l.status = 'open' and not p.banned;

create or replace view public.recent_trades as
select t.step, t.price, ps.nickname as seller_nickname, pb.nickname as buyer_nickname, t.created_at, t.special
from public.trades t
left join public.profiles ps on ps.id = t.seller_id
left join public.profiles pb on pb.id = t.buyer_id
order by t.created_at desc
limit 30;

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
  if s.special is not null then
    c.max_step := 100;                 -- 특수검은 +100까지
  end if;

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
  if n in (46, 51, 56, 61, 66) and s.special is null then      -- +47, +52, +57, +62, +67로 넘어갈 때 (balance.js EVOLVES와 같은 값)
    select id into v_mat from public.swords
     where owner_id = v_uid and not is_equipped and not is_listed and special is null
       and step between n - 4 and n     -- 직전 종류 검
     order by step, (engraved_name is not null), id limit 1 for update;
    if v_mat is null then
      return jsonb_build_object('ok', false, 'error', 'no_material');
    end if;
  end if;

  if s.special is not null then       -- 특수검은 파괴·하락이 없다
    v_destroy := 0;
    v_drop := 0;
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

create or replace function public.sell_equipped() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  s      public.swords%rowtype;
  f      public.furnace%rowtype;
  c      public.game_config%rowtype;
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

  select * into c from public.game_config where id = 1;
  if p.sell_at is not null and now() - p.sell_at < make_interval(secs => c.sell_cd_ms / 1000.0) then
    return jsonb_build_object('ok', false, 'error', 'too_fast');
  end if;

  select * into s from public.swords where owner_id = v_uid and is_equipped for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;

  if s.special is not null or s.step < (select sell_min_step from public.game_config where id = 1) then
    return jsonb_build_object('ok', false, 'error', 'not_sellable');
  end if;

  select * into f from public.furnace where id = 1;
  select price into v_price from public.balance_steps where step = s.step;
  if v_price is null then
    raise exception 'balance_steps is empty (run supabase/seed/balance.sql)';
  end if;
  v_base := round(v_price * private.sell_mult(f.state, f.heat));

  select * into a from private.appraise();
  v_got := greatest(1, round(v_base * a.mult));

  update public.profiles set gold = gold + v_got, sell_at = now() where id = v_uid returning gold into v_gold;
  update public.swords set step = 0, engraved_name = null where id = s.id;

  return jsonb_build_object('ok', true, 'result', 'sold', 'step', s.step, 'base', v_base,
                            'kind', a.kind, 'mult', round(a.mult::numeric, 3), 'got', v_got, 'gold', v_gold);
end;
$$;

create or replace function public.sell_stored(p_sword_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  s      public.swords%rowtype;
  f      public.furnace%rowtype;
  c      public.game_config%rowtype;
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

  select * into c from public.game_config where id = 1;
  if p.sell_at is not null and now() - p.sell_at < make_interval(secs => c.sell_cd_ms / 1000.0) then
    return jsonb_build_object('ok', false, 'error', 'too_fast');
  end if;

  select * into s from public.swords
   where id = p_sword_id and owner_id = v_uid and not is_equipped and not is_listed for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;

  if s.special is not null or s.step < (select sell_min_step from public.game_config where id = 1) then
    return jsonb_build_object('ok', false, 'error', 'not_sellable');
  end if;

  select * into f from public.furnace where id = 1;
  select price into v_price from public.balance_steps where step = s.step;
  if v_price is null then
    raise exception 'balance_steps is empty (run supabase/seed/balance.sql)';
  end if;
  v_base := round(v_price * private.sell_mult(f.state, f.heat));

  select * into a from private.appraise();
  v_got := greatest(1, round(v_base * a.mult));

  update public.profiles set gold = gold + v_got, sell_at = now() where id = v_uid returning gold into v_gold;
  delete from public.swords where id = s.id;

  return jsonb_build_object('ok', true, 'result', 'sold', 'step', s.step, 'base', v_base,
                            'kind', a.kind, 'mult', round(a.mult::numeric, 3), 'got', v_got, 'gold', v_gold);
end;
$$;

create or replace function public.buy_listing(p_listing_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  b      public.profiles%rowtype;   -- 구매자
  sp     public.profiles%rowtype;   -- 판매자
  l      public.listings%rowtype;
  s      public.swords%rowtype;
  v_gold bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into l from public.listings where id = p_listing_id and status = 'open';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'gone');
  end if;
  if l.seller_id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'own_listing');
  end if;

  -- 두 사람의 프로필을 id 순서로 잠근다 (서로 사고팔아도 교착하지 않게)
  perform 1 from public.profiles where id in (v_uid, l.seller_id) order by id for update;
  select * into b from public.profiles where id = v_uid;
  if not found then
    raise exception 'no profile' using errcode = '28000';
  end if;
  if b.banned then
    return jsonb_build_object('ok', false, 'error', 'banned');
  end if;

  -- 잠금을 기다리는 사이 다른 사람이 샀을 수 있어 다시 확인한다
  select * into l from public.listings where id = p_listing_id and status = 'open' for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'gone');
  end if;
  select * into sp from public.profiles where id = l.seller_id;
  if sp.banned then
    return jsonb_build_object('ok', false, 'error', 'gone');
  end if;

  if b.gold < l.price then
    return jsonb_build_object('ok', false, 'error', 'no_gold');
  end if;
  if private.slot_count(v_uid) >= 5 then
    return jsonb_build_object('ok', false, 'error', 'slots_full');
  end if;

  select * into s from public.swords where id = l.sword_id for update;

  update public.profiles set gold = gold - l.price where id = v_uid returning gold into v_gold;
  update public.profiles set gold = gold + l.price where id = l.seller_id;
  update public.swords set owner_id = v_uid, is_listed = false, is_equipped = false where id = s.id;
  delete from public.listings where id = l.id;
  insert into public.trades (step, price, seller_id, buyer_id, special) values (s.step, l.price, l.seller_id, v_uid, s.special);

  if s.step >= 27 then
    insert into public.feed (kind, message, user_id)
    values ('trade', format('%s님이 %s님의 +%s 검을 %sG에 샀습니다', b.nickname, sp.nickname, s.step, l.price), v_uid);
  end if;

  return jsonb_build_object('ok', true, 'sword_id', s.id, 'step', s.step, 'engraved_name', s.engraved_name,
                            'price', l.price, 'seller', sp.nickname, 'gold', v_gold);
end;
$$;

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
  if exists (select 1 from public.swords where owner_id = v_uid and not is_equipped
                and (is_listed or (step >= c.sell_min_step and special is null))) then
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
  if s.step >= c.sell_min_step and v_sell + p.gold >= v_need then
    return jsonb_build_object('ok', false, 'error', 'not_needed');
  end if;

  v_add := greatest(0, c.aid_amount - p.gold);
  update public.profiles set gold = gold + v_add, aid_at = now() where id = v_uid returning gold into p.gold;
  insert into public.feed (kind, message, user_id)
  values ('sys', format('GOLD가 부족해 지원금 %sG를 받았습니다', v_add), v_uid);

  return jsonb_build_object('ok', true, 'added', v_add, 'gold', p.gold);
end;
$$;

create or replace function private.refresh_ranking() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  with base as (
    select p.id, p.nickname, p.gold, coalesce(b.step, 0)::smallint as step, b.engraved_name
    from public.profiles p
    left join lateral (
      select s.step, s.engraved_name
      from public.swords s
      where s.owner_id = p.id and not s.is_listed and s.special is null
      order by s.step desc
      limit 1
    ) b on true
    where not p.banned
      and not exists (select 1 from public.admins a where a.user_id = p.id)
  ), ranked as (
    select *,
           row_number() over (order by step desc, gold desc, nickname) as rs,
           row_number() over (order by gold desc, step desc, nickname) as rg
    from base
  )
  insert into public.ranking_snapshot (user_id, nickname, best_step, engraved_name, gold, rank_step, rank_gold, updated_at)
  select id, nickname, step, engraved_name, gold, rs, rg, now() from ranked
  on conflict (user_id) do update set
    nickname = excluded.nickname, best_step = excluded.best_step, engraved_name = excluded.engraved_name,
    gold = excluded.gold, rank_step = excluded.rank_step, rank_gold = excluded.rank_gold,
    updated_at = excluded.updated_at;

  -- 이번에 갱신되지 않은 줄(정지, 삭제된 계정, 관리자)은 지운다
  delete from public.ranking_snapshot where updated_at < now();
end;
$$;

-- ===== 보상 지급: 보스가 쓰러진 거래가 끝날 때 (마지막 타격의 데미지까지 반영된 뒤) =====
create or replace function private.raid_reward() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_no    int;
  v_step  int;
  v_name  text;
  v_top   uuid;
  w       record;
begin
  select least(5, count(*))::int into v_no from public.raids where starts_at <= new.starts_at;
  v_step := (array[50, 60, 70, 80, 90])[v_no];
  v_name := (array['만년 효자손', '천둥 뿅망치', 'rm -rf 대검', '굉음의 전기톱', '종말의 도끼'])[v_no];

  select rp.user_id into v_top
    from public.raid_players rp join public.profiles p on p.id = rp.user_id
   where rp.raid_id = new.id and rp.damage > 0 and not p.banned
     and not exists (select 1 from public.admins a where a.user_id = p.id)
   order by rp.damage desc limit 1;

  for w in
    select p.id, p.nickname from public.profiles p
     where p.id in (v_top, new.last_hit_by) and not p.banned
       and not exists (select 1 from public.admins a where a.user_id = p.id)
  loop
    insert into public.swords (owner_id, step, is_equipped, special) values (w.id, v_step, false, v_no);
    insert into public.feed (kind, message, user_id)
    values ('pin', format('%s님이 레이드 보상 「%s」(+%s)을 받았습니다', w.nickname, v_name, v_step), w.id);
  end loop;
  return null;
end;
$$;
revoke execute on function private.raid_reward() from public, anon, authenticated;

drop trigger if exists raid_reward on public.raids;
create constraint trigger raid_reward after update of killed_at on public.raids
  deferrable initially deferred
  for each row when (old.killed_at is null and new.killed_at is not null)
  execute function private.raid_reward();
