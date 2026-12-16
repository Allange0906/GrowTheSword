-- 장터와 보관함: 장착 교체, 매물 등록·취소, 구매, 보관함 검 판매
-- 규칙은 src/game/engine.ts의 거래 탭(listBtn, data-buy, data-cancel, data-eq, data-sellst)과 같다.
-- 여러 번 실행해도 안전하다.
--
-- 칸 수: 장착 1자루 + 보관 4자루 = 5칸. 판매 등록 중인 검은 칸에 넣지 않는다(swords.is_listed).
-- 매물 한 건은 listings에 한 줄. 팔리거나 취소되면 그 줄은 지운다(sword_id가 unique라 다시 등록할 수 있게).
-- 체결 기록은 trades에 남는다.
--
-- 반환: jsonb. 정상이면 { ok: true, ... }, 막힌 경우는 { ok: false, error: '...' }.
--   error 값: banned, no_sword, listed, bad_mult, too_many, slots_full, gone, own_listing, no_gold

-- 지금 가진 칸 수 (판매 등록 중인 검 제외)
create or replace function private.slot_count(p_uid uuid) returns int
language sql stable set search_path = ''
as $$
  select count(*)::int from public.swords where owner_id = p_uid and not is_listed
$$;

-- 감정: 5% 대박(x2~3), 8% 헐값(x0.4~0.6), 나머지는 x0.7~1.4 안팎. engine.ts의 appraise()와 같다.
create or replace function private.appraise(out kind text, out mult double precision)
language plpgsql volatile set search_path = ''
as $$
declare
  r double precision := random();
  g double precision := 0;
begin
  if r < 0.05 then
    kind := 'jackpot'; mult := 2 + random();
  elsif r < 0.13 then
    kind := 'cheap';   mult := 0.4 + random() * 0.2;
  else
    kind := 'normal';
    for i in 1..6 loop g := g + random(); end loop;
    g := (g - 3) / sqrt(0.5);
    mult := exp(-0.0162 + 0.18 * g);
  end if;
end;
$$;

-- ===== 장착 교체: 보관함의 검과 자리를 바꾼다 =====
create or replace function public.equip(p_sword_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  p     public.profiles%rowtype;
  s     public.swords%rowtype;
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

  select * into s from public.swords where id = p_sword_id and owner_id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;
  if s.is_listed then
    return jsonb_build_object('ok', false, 'error', 'listed');
  end if;

  if not s.is_equipped then
    update public.swords set is_equipped = false where owner_id = v_uid and is_equipped;
    update public.swords set is_equipped = true  where id = s.id;
  end if;
  return jsonb_build_object('ok', true, 'sword_id', s.id, 'step', s.step);
end;
$$;

-- ===== 매물 등록 =====
-- p_mult: 기준가에 곱하는 배율 1.10~1.40. 기준가는 balance_steps.price (화로 판매 배율은 적용하지 않는다).
-- 장착한 검을 올리면 그 자리에 새 +0 검이 장착된다.
create or replace function public.list_sword(p_sword_id uuid, p_mult numeric) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  p       public.profiles%rowtype;
  s       public.swords%rowtype;
  v_mult  numeric := round(p_mult, 2);
  v_base  bigint;
  v_price bigint;
  v_id    uuid;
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
  if v_mult is null or v_mult < 1.10 or v_mult > 1.40 then
    return jsonb_build_object('ok', false, 'error', 'bad_mult');
  end if;

  select * into s from public.swords where id = p_sword_id and owner_id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;
  if s.is_listed then
    return jsonb_build_object('ok', false, 'error', 'listed');
  end if;
  -- 매물은 동시에 5개까지
  if (select count(*) from public.listings where seller_id = v_uid and status = 'open') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  select price into v_base from public.balance_steps where step = s.step;
  if v_base is null then
    raise exception 'balance_steps is empty (run supabase/seed/balance.sql)';
  end if;
  v_price := greatest(1, round(v_base * v_mult));

  update public.swords set is_listed = true, is_equipped = false where id = s.id;
  insert into public.listings (sword_id, seller_id, price, mult)
  values (s.id, v_uid, v_price, v_mult) returning id into v_id;

  -- 장착한 검을 올렸다면 빈 자리를 새 +0 검으로 채운다
  if s.is_equipped then
    insert into public.swords (owner_id, step, is_equipped) values (v_uid, 0, true);
  end if;

  return jsonb_build_object('ok', true, 'listing_id', v_id, 'step', s.step, 'price', v_price, 'mult', v_mult);
end;
$$;

-- ===== 매물 취소: 칸이 비어 있어야 돌려받는다 =====
create or replace function public.cancel_listing(p_listing_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  p     public.profiles%rowtype;
  l     public.listings%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into p from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'no profile' using errcode = '28000';
  end if;

  select * into l from public.listings
   where id = p_listing_id and seller_id = v_uid and status = 'open' for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'gone');      -- 이미 팔렸거나 없음
  end if;
  if private.slot_count(v_uid) >= 5 then
    return jsonb_build_object('ok', false, 'error', 'slots_full');
  end if;

  update public.swords set is_listed = false where id = l.sword_id;
  delete from public.listings where id = l.id;
  return jsonb_build_object('ok', true, 'sword_id', l.sword_id);
end;
$$;

-- ===== 구매: 칸이 비어 있어야 하고, 본인 매물은 못 산다 =====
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
  insert into public.trades (step, price, seller_id, buyer_id) values (s.step, l.price, l.seller_id, v_uid);

  if s.step >= 27 then
    insert into public.feed (kind, message, user_id)
    values ('trade', format('%s님이 %s님의 +%s 검을 %sG에 샀습니다', b.nickname, sp.nickname, s.step, l.price), v_uid);
  end if;

  return jsonb_build_object('ok', true, 'sword_id', s.id, 'step', s.step, 'engraved_name', s.engraved_name,
                            'price', l.price, 'seller', sp.nickname, 'gold', v_gold);
end;
$$;

-- ===== 보관함 검을 감정사에게 판매 (검은 사라진다) =====
create or replace function public.sell_stored(p_sword_id uuid) returns jsonb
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

  -- 장착한 검은 sell_equipped(), 매물로 올린 검은 먼저 취소해야 한다
  select * into s from public.swords
   where id = p_sword_id and owner_id = v_uid and not is_equipped and not is_listed for update;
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

  select * into a from private.appraise();
  v_got := greatest(1, round(v_base * a.mult));

  update public.profiles set gold = gold + v_got where id = v_uid returning gold into v_gold;
  delete from public.swords where id = s.id;

  return jsonb_build_object('ok', true, 'result', 'sold', 'step', s.step, 'base', v_base,
                            'kind', a.kind, 'mult', round(a.mult::numeric, 3), 'got', v_got, 'gold', v_gold);
end;
$$;

-- ===== 실행 권한: 로그인한 사용자만 =====
revoke execute on function public.equip(uuid)               from public, anon;
revoke execute on function public.list_sword(uuid, numeric) from public, anon;
revoke execute on function public.cancel_listing(uuid)      from public, anon;
revoke execute on function public.buy_listing(uuid)         from public, anon;
revoke execute on function public.sell_stored(uuid)         from public, anon;
grant  execute on function public.equip(uuid)               to authenticated;
grant  execute on function public.list_sword(uuid, numeric) to authenticated;
grant  execute on function public.cancel_listing(uuid)      to authenticated;
grant  execute on function public.buy_listing(uuid)         to authenticated;
grant  execute on function public.sell_stored(uuid)         to authenticated;
