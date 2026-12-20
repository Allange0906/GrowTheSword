-- 대성공 확률을 30% 낮춘다 (balance.js CRIT과 같은 값). 다음 강화부터 적용된다.
update public.balance_steps set p_crit = case when step < 27 then 0.07 else 0.035 end where p_crit > 0;
