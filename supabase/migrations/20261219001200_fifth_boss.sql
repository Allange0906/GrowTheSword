-- 보스 5종. 순서: 미믹(3) → 적염룡(2) → 청람룡(4) → 망령 사신(5) → 광휘의 손(1), 번호는 src/raid/bosses.ts의 id
create or replace function private.raid_next_boss() returns int
language sql stable security definer set search_path = ''
as $$ select (array[3, 2, 4, 5, 1])[(count(*) % 5)::int + 1] from public.raids $$;
