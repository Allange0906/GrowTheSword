-- 레이드 특수검은 막타를 친 사람에게만 준다 (데미지 1등 지급은 없앰). 트리거는 그대로 쓴다.
create or replace function private.raid_reward() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_no    int;
  v_step  int;
  v_name  text;
  w       record;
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
  return null;
end;
$$;
revoke execute on function private.raid_reward() from public, anon, authenticated;
