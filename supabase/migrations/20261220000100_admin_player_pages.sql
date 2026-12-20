-- 관리자 플레이어 목록을 페이지로 나눠 본다. p_offset부터 p_limit명, total = 검색에 걸린 전체 인원
drop function if exists public.admin_find_players(text, int);

create or replace function public.admin_find_players(p_q text, p_limit int default 30, p_offset int default 0) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_q text := lower(btrim(coalesce(p_q, '')));
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true,
    'total', (select count(*) from public.profiles
               where v_q = '' or position(v_q in login_id) > 0 or position(v_q in lower(nickname)) > 0),
    'rows', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.login_id), '[]'::jsonb)
        from (select id, login_id, nickname, gold, banned, created_at from public.profiles
               where v_q = '' or position(v_q in login_id) > 0 or position(v_q in lower(nickname)) > 0
               order by login_id
               limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) t));
end;
$$;
revoke execute on function public.admin_find_players(text, int, int) from public, anon;
grant  execute on function public.admin_find_players(text, int, int) to authenticated;
