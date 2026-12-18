-- 지금 검을 보관함에 넣고 새 +0 나뭇가지를 장착한다. 무료이고, 보관함에 빈 칸이 있어야 한다.
create or replace function public.new_sword() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  p     public.profiles%rowtype;
  s     public.swords%rowtype;
  v_id  uuid;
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
  if s.step = 0 then
    return jsonb_build_object('ok', false, 'error', 'not_needed');   -- 이미 새 나뭇가지
  end if;
  if private.slot_count(v_uid) >= 5 then
    return jsonb_build_object('ok', false, 'error', 'slots_full');
  end if;

  update public.swords set is_equipped = false where id = s.id;
  insert into public.swords (owner_id, step, is_equipped) values (v_uid, 0, true) returning id into v_id;
  return jsonb_build_object('ok', true, 'sword_id', v_id);
end;
$$;
revoke execute on function public.new_sword() from public, anon;
grant  execute on function public.new_sword() to authenticated;
