-- 레이드 보상: 막타는 특수검, 골드는 기여도(데미지) 비율대로, 방지권·고급 부적은 참가자 모두에게 10장씩 주고 데미지 비율대로 더 나눈다. 보스를 잡았을 때만 준다.
-- 이전 보상 함수(1~5등 지급)를 덮어쓴다. 20261221000100_reward_60 대신 이 파일 하나만 실행하면 된다.
create or replace function private.raid_reward() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_no    int;
  v_sp    int;
  v_step  int;
  v_name  text;
  w       record;
  -- 골드는 총량을 데미지 비율대로 나누고, 방지권·부적은 참가자 모두에게 10장씩 준 뒤 총량 300장을 데미지 비율대로 더 나눈다 (바꾸려면 여기 숫자만 고치고 다시 실행)
  c_gold   constant bigint := 50000000; -- 골드 총량
  c_ticket constant int    := 10;       -- 파괴 방지권: 참가자 1인당 (기여도와 무관)
  c_charm  constant int    := 10;       -- 고급 하락 방지 부적: 참가자 1인당
  c_ticket_pool constant int := 300;    -- 파괴 방지권 총량: 데미지 비율대로 더 나눈다
  c_charm_pool  constant int := 300;    -- 고급 하락 방지 부적 총량: 데미지 비율대로 더 나눈다
  v_total  bigint;
  v_g      bigint;
  v_t      int;
  v_c      int;
begin
  select least(5, count(*))::int into v_no from public.raids where starts_at <= new.starts_at;
  v_step := (array[50, 60, 70, 80, 90])[v_no];
  -- 레이드 순서별 특수검 번호(1 효자손 2 뿅망치 3 대검 4 전기톱 5 도끼): 3번째는 전기톱, 4번째는 대검
  v_sp   := (array[1, 2, 4, 3, 5])[v_no];
  v_name := (array['만년 효자손', '천둥 뿅망치', 'rm -rf 대검', '굉음의 전기톱', '종말의 도끼'])[v_sp];

  for w in
    select p.id, p.nickname from public.profiles p
     where p.id = new.last_hit_by and not p.banned
       and not exists (select 1 from public.admins a where a.user_id = p.id)
  loop
    insert into public.swords (owner_id, step, is_equipped, special) values (w.id, v_step, false, v_sp);
    insert into public.feed (kind, message, user_id)
    values ('pin', format('%s님이 레이드 보상 「%s」(+%s)을 받았습니다', w.nickname, v_name, v_step), w.id);
  end loop;

  -- 보상 총량을 데미지 비율대로 참가자 모두에게 나눈다 (기여도 0이면 제외)
  select coalesce(sum(rp.damage), 0) into v_total
    from public.raid_players rp join public.profiles p on p.id = rp.user_id
   where rp.raid_id = new.id and rp.damage > 0 and not p.banned
     and not exists (select 1 from public.admins a where a.user_id = p.id);

  if v_total > 0 then
    for w in
      select p.id, p.nickname, rp.damage::numeric / v_total as share,
             row_number() over (order by rp.damage desc, p.id) as no
        from public.raid_players rp join public.profiles p on p.id = rp.user_id
       where rp.raid_id = new.id and rp.damage > 0 and not p.banned
         and not exists (select 1 from public.admins a where a.user_id = p.id)
       order by rp.damage desc, p.id
    loop
      v_g := floor(c_gold   * w.share)::bigint;
      v_t := c_ticket + round(c_ticket_pool * w.share)::int;
      v_c := c_charm  + round(c_charm_pool  * w.share)::int;
      update public.profiles
         set gold = gold + v_g, ticket = ticket + v_t, charm_hi = charm_hi + v_c
       where id = w.id;
      if w.no <= 20 then  -- 공지는 상위 20명만 (전원이면 피드가 넘친다)
        insert into public.feed (kind, message, user_id)
        values ('pin', format('%s님이 레이드 기여도 %s%%로 %sG, 방지권 %s장, 고급 부적 %s장을 받았습니다',
                              w.nickname, round(w.share * 100, 1), v_g, v_t, v_c), w.id);
      end if;
    end loop;
  end if;
  return null;
end;
$$;
revoke execute on function private.raid_reward() from public, anon, authenticated;
