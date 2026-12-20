-- 검 칸을 5칸 → 10칸(장착 1 + 보관 9)으로 늘린다. 재료를 만들다 보면 검이 연달아 필요해 5칸으로는 막힌다.
-- 다른 함수들은 모두 'slot_count(...) >= 5'면 가득 찬 것으로 보므로, 5칸을 뺀 값을 돌려줘 한 곳만 바꾼다.
create or replace function private.slot_count(p_uid uuid) returns int
language sql stable set search_path = ''
as $$
  select count(*)::int - 5 from public.swords where owner_id = p_uid and not is_listed
$$;
