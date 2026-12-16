-- 판매 속도 제한: 스크립트로 +0 검을 초당 수십 번 팔아 골드를 찍어내는 것을 막는다.
-- sell_equipped()와 sell_stored()에 최소 간격을 둔다. 사람이 누르는 속도에는 영향이 없다.
-- 20261216000700_sync_and_furnace.sql의 두 함수를 대체한다. 여러 번 실행해도 안전하다.
--
-- 간격은 game_config.sell_cd_ms(기본 1000ms)로 바꿀 수 있다:
--   update game_config set sell_cd_ms = 700 where id = 1;
-- 간격 안에 다시 부르면 { ok: false, error: 'too_fast' }를 돌려주고, 판매 시각은 갱신하지 않는다.

alter table game_config add column if not exists sell_cd_ms int not null default 1000;
alter table profiles    add column if not exists sell_at timestamptz;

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

revoke execute on function public.sell_equipped()   from public, anon;
revoke execute on function public.sell_stored(uuid) from public, anon;
grant  execute on function public.sell_equipped()   to authenticated;
grant  execute on function public.sell_stored(uuid) to authenticated;
