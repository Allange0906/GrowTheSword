-- 화로 계산·방송 간격을 2초에서 5초로 늘린다 (Realtime 메시지 절약). 계산은 지난 시간만큼 반영하므로 속도는 같다.
-- 되돌리려면 '5 seconds'를 '2 seconds'로 바꿔 다시 실행한다.
select cron.schedule('furnace-tick', '5 seconds', $$select private.furnace_tick()$$);
