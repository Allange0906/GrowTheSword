-- 지금 검에 필요한 만큼 한 번에 살 수 있게 한도를 100개로 늘린다. 다 살 수 없으면 하나도 사지 않는다.
create or replace function public.shop_buy_many(p_item text, p_count int) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_res jsonb;
begin
  if p_item is null or p_item not in ('charmLo', 'charmHi', 'ticket') or p_count is null or p_count not between 1 and 100 then
    return jsonb_build_object('ok', false, 'error', 'unknown_item');
  end if;
  begin
    for i in 1..p_count loop
      v_res := public.shop_buy(p_item, null);       -- 값과 검사는 1개 살 때와 같다
      if not (v_res ->> 'ok')::boolean then
        raise exception using errcode = 'P0001';    -- 앞서 산 것까지 되돌린다
      end if;
    end loop;
  exception when raise_exception then
    return v_res;
  end;
  return v_res;
end;
$$;
revoke execute on function public.shop_buy_many(text, int) from public, anon;
grant  execute on function public.shop_buy_many(text, int) to authenticated;
