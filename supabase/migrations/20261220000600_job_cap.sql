-- 잡일: 검과 상관없이 보유 6,000G까지 벌 수 있고, 그 이상은 서버가 거절한다.
create or replace function public.job() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  c      public.game_config%rowtype;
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

  -- 프런트 쿨다운은 1.5초. 통신 지연 여유를 두고 1초 미만 간격만 거절한다.
  if p.job_at is not null and now() - p.job_at < interval '1 second' then
    return jsonb_build_object('ok', false, 'error', 'too_fast');
  end if;

  -- 잡일로는 6,000G까지만 번다 (engine.ts의 JOB_CAP과 같은 값)
  if p.gold >= 6000 then
    return jsonb_build_object('ok', false, 'error', 'job_cap');
  end if;

  update public.profiles set gold = least(6000, gold + c.job_pay), job_at = now()
   where id = v_uid returning gold into v_gold;

  return jsonb_build_object('ok', true, 'pay', v_gold - p.gold, 'gold', v_gold);
end;
$$;
