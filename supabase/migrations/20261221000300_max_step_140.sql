-- 최고 단계를 116에서 140으로 올린다. 이 파일을 먼저, 그다음 supabase/seed/balance.sql을 실행한다.
-- 단계 범위 제약(검, 단계표)을 넓히고 관리자 함수의 상한을 140으로 바꾼다.
do $$
declare c record;
begin
  for c in
    select conrelid::regclass as tbl, conname
      from pg_constraint
     where contype = 'c'
       and conrelid in ('public.swords'::regclass, 'public.balance_steps'::regclass)
       and pg_get_constraintdef(oid) like '%step%116%'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end $$;
alter table public.swords add constraint swords_step_check check (step between 0 and 140);
alter table public.balance_steps add constraint balance_steps_step_check check (step between 0 and 140);

create or replace function public.admin_give_sword(p_request_id uuid, p_player uuid, p_step int, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err jsonb := private.admin_check(p_reason);
  v_id  uuid;
  v_res jsonb;
begin
  if v_err is not null then return v_err; end if;
  insert into private.admin_requests (request_id) values (p_request_id) on conflict do nothing;
  if not found then
    return coalesce((select result from private.admin_requests where request_id = p_request_id), private.admin_fail('already'));
  end if;

  perform 1 from public.profiles where id = p_player for update;
  if not found then
    v_err := private.admin_fail('no_player');
  elsif p_step is null or p_step not between 0 and 140 then
    v_err := private.admin_fail('bad_value');
  elsif private.slot_count(p_player) >= 5 then
    v_err := private.admin_fail('slots_full');
  end if;
  if v_err is not null then
    delete from private.admin_requests where request_id = p_request_id;
    return v_err;
  end if;

  insert into public.swords (owner_id, step, is_equipped) values (p_player, p_step, false) returning id into v_id;
  perform private.admin_write_log('give_sword', p_player,
    jsonb_build_object('sword', v_id, 'step', p_step, 'reason', btrim(p_reason)));
  v_res := jsonb_build_object('ok', true, 'sword_id', v_id);
  update private.admin_requests set result = v_res where request_id = p_request_id;
  return v_res;
end;
$$;

create or replace function public.admin_set_sword_step(p_sword uuid, p_step int, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err jsonb := private.admin_check(p_reason);
  s     public.swords%rowtype;
begin
  if v_err is not null then return v_err; end if;
  if p_step is null or p_step not between 0 and 140 then return private.admin_fail('bad_value'); end if;
  select * into s from public.swords where id = p_sword;
  if not found then return private.admin_fail('no_sword'); end if;
  perform 1 from public.profiles where id = s.owner_id for update;
  select * into s from public.swords where id = p_sword for update;
  if not found then return private.admin_fail('no_sword'); end if;
  update public.swords set step = p_step where id = p_sword;
  perform private.admin_write_log('set_sword_step', s.owner_id,
    jsonb_build_object('sword', p_sword, 'from', s.step, 'to', p_step, 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;
