-- 레이드 보상(+60 기준으로 조정): 막타는 특수검, 데미지 1~5등은 골드·방지권·고급 부적. 보스를 잡았을 때만 준다.
-- 이전 보상 함수를 덮어쓴다. 방지권·부적은 +60에서 한 번에 3장씩 드니, 같은 횟수(10·8·6·4·2번)분으로 늘렸다.
create or replace function private.raid_reward() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_no    int;
  v_step  int;
  v_name  text;
  w       record;
  -- 데미지 1등~5등 보상 (바꾸려면 여기 숫자만 고치고 다시 실행)
  v_gold   bigint[] := array[500000, 300000, 200000, 150000, 100000];  -- 골드
  v_ticket int[]    := array[30, 24, 18, 12, 6];    -- 파괴 방지권 (+60은 한 번 막는 데 3장: 10·8·6·4·2번분)
  v_charm  int[]    := array[30, 24, 18, 12, 6];    -- 고급 하락 방지 부적 (+60 기준 같은 횟수분)
begin
  select least(5, count(*))::int into v_no from public.raids where starts_at <= new.starts_at;
  v_step := (array[50, 60, 70, 80, 90])[v_no];
  v_name := (array['만년 효자손', '천둥 뿅망치', 'rm -rf 대검', '굉음의 전기톱', '종말의 도끼'])[v_no];

  for w in
    select p.id, p.nickname from public.profiles p
     where p.id = new.last_hit_by and not p.banned
       and not exists (select 1 from public.admins a where a.user_id = p.id)
  loop
    insert into public.swords (owner_id, step, is_equipped, special) values (w.id, v_step, false, v_no);
    insert into public.feed (kind, message, user_id)
    values ('pin', format('%s님이 레이드 보상 「%s」(+%s)을 받았습니다', w.nickname, v_name, v_step), w.id);
  end loop;

  for w in
    select p.id, p.nickname, row_number() over (order by rp.damage desc, p.id) as no
      from public.raid_players rp join public.profiles p on p.id = rp.user_id
     where rp.raid_id = new.id and rp.damage > 0 and not p.banned
       and not exists (select 1 from public.admins a where a.user_id = p.id)
     order by rp.damage desc, p.id
     limit 5
  loop
    update public.profiles
       set gold = gold + v_gold[w.no], ticket = ticket + v_ticket[w.no], charm_hi = charm_hi + v_charm[w.no]
     where id = w.id;
    insert into public.feed (kind, message, user_id)
    values ('pin', format('%s님이 레이드 보상(데미지 %s등)으로 %sG, 방지권 %s장, 고급 부적 %s장을 받았습니다',
                          w.nickname, w.no, v_gold[w.no], v_ticket[w.no], v_charm[w.no]), w.id);
  end loop;
  return null;
end;
$$;
revoke execute on function private.raid_reward() from public, anon, authenticated;
