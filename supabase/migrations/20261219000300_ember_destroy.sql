-- 잔불에서도 파괴가 생긴다 (배율 0 → 0.5). 화면의 값은 src/game/engine.ts의 ST.
-- 단계별 파괴 확률은 supabase/seed/balance.sql을 다시 실행해야 적용된다.
update public.furnace_states set destroy = 0.50 where state = 'ember';
