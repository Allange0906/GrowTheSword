-- 새벽 1시~7시(한국 시간)에는 거래와 판매를 막는다. 강화·상점·장착·잡일·레이드는 그대로 된다.
-- 시간을 바꾸려면 trade_closed의 숫자만 고친다. 끄려면: ... select false; 로 바꿔 다시 실행
create or replace function private.trade_closed() returns boolean
language sql stable set search_path = ''
as $$
  select extract(hour from now() at time zone 'Asia/Seoul') >= 1
     and extract(hour from now() at time zone 'Asia/Seoul') < 7
$$;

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
  if private.trade_closed() then
    return jsonb_build_object('ok', false, 'error', 'night');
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
  if s.step < (select sell_min_step from public.game_config where id = 1) then
    return jsonb_build_object('ok', false, 'error', 'not_sellable');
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
  if private.trade_closed() then
    return jsonb_build_object('ok', false, 'error', 'night');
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
  if private.trade_closed() then
    return jsonb_build_object('ok', false, 'error', 'night');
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
  if private.trade_closed() then
    return jsonb_build_object('ok', false, 'error', 'night');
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
  if private.trade_closed() then
    return jsonb_build_object('ok', false, 'error', 'night');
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
