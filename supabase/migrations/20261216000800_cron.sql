-- 화로 계산을 2초마다 실행하고, 오래된 서버 소식을 지운다.
-- 먼저 20261216000700_sync_and_furnace.sql을 적용한다.
--
-- pg_cron 확장이 꺼져 있으면 아래 첫 줄에서 막힐 수 있다. 그때는 대시보드의
-- Database > Extensions에서 pg_cron을 켠 뒤 이 파일을 다시 실행한다.
-- 여러 번 실행해도 안전하다 (같은 이름의 작업은 덮어쓴다).
--
-- 끄려면: select cron.unschedule('furnace-tick');

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('furnace-tick', '2 seconds', $$select private.furnace_tick()$$);
select cron.schedule('feed-cleanup', '7 * * * *',
                     $$delete from public.feed where created_at < now() - interval '1 day'$$);
