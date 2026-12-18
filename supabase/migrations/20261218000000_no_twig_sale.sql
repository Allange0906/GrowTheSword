-- 나뭇가지(+0~+2)는 감정 판매도, 장터 등록도 할 수 없다.
-- 판매·등록 거절, 지원금 조건 수정, 보관함에 쌓이지 않게 장착 교체 때 +0은 버린다.
alter table public.game_config add column if not exists sell_min_step int not null default 3;

-- 이미 올라가 있는 나뭇가지 매물은 내려서 주인의 보관함으로 돌려준다
update public.swords w set is_listed = false
  from public.listings l, public.game_config c
 where l.sword_id = w.id and l.status = 'open' and c.id = 1 and w.step < c.sell_min_step;
delete from public.listings l using public.swords w, public.game_config c
 where l.sword_id = w.id and l.status = 'open' and c.id = 1 and w.step < c.sell_min_step;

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

  if s.step < (select sell_min_step from public.game_config where id = 1) then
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

  if s.step < (select sell_min_step from public.game_config where id = 1) then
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
    -- 팔 수 없는 +0 나뭇가지는 보관함에 쌓지 않는다
    delete from public.swords where owner_id = v_uid and is_equipped and step = 0;
    update public.swords set is_equipped = false where owner_id = v_uid and is_equipped;
    update public.swords set is_equipped = true  where id = s.id;
  end if;
  return jsonb_build_object('ok', true, 'sword_id', s.id, 'step', s.step);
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
                and (is_listed or step >= c.sell_min_step)) then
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
