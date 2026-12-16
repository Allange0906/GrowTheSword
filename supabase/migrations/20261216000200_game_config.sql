-- 게임 설정 테이블, 화로 상태 표, 화로 첫 줄, 닉네임 확인 함수
-- 설계: GrowTheSword/docs/backend-design.md
--
-- game_config와 balance_steps는 src/game/balance.js에서 뽑아 채운다 (supabase/scripts/gen-balance-sql.mjs).
-- furnace_states는 src/game/engine.ts의 화로 상태 표(ST)와 같은 값이다. 한쪽을 고치면 다른 쪽도 고친다.

-- ===== 게임 설정 (딱 한 줄) =====
create table if not exists game_config (
  id          smallint primary key default 1 check (id = 1),
  max_step    smallint not null,   -- 최고 단계 (116)
  quick_to    smallint not null,   -- 빠른 단조 목표 단계 (12)
  quick_fee   bigint   not null,   -- 빠른 단조 수수료
  crit_cap    smallint not null,   -- 대성공으로 오를 수 있는 한계 단계. 하락 방지 부적이 초급에서 고급으로 바뀌는 단계이기도 함
  ticket_from smallint not null,   -- 파괴 방지권이 듣는 구간의 처음
  ticket_to   smallint not null,   -- 파괴 방지권이 듣는 구간의 끝. 그 다음 단계부터는 파괴되지 않음
  charm_rate  numeric(3, 2) not null,  -- 부적이 하락을 막을 확률
  jumps       jsonb not null       -- 대성공 점프 [[칸수, 확률], ...]
);

-- ===== 화로 상태별 배율 =====
create table if not exists furnace_states (
  state   text primary key,
  name    text not null,
  succ    numeric(4, 2) not null,  -- 성공률 배율
  destroy numeric(4, 2) not null,  -- 파괴 확률 배율
  cost    numeric(4, 2) not null,  -- 강화비 배율
  sell    numeric(4, 2) not null,  -- 판매가 배율
  crit    numeric(4, 2) not null   -- 대성공 확률 배율
);
insert into furnace_states (state, name, succ, destroy, cost, sell, crit) values
  ('ember',    '잔불', 0.75, 0.00, 0.50, 1.20, 1.0),
  ('steady',   '안정', 1.00, 1.00, 1.00, 1.00, 1.0),
  ('blaze',    '맹렬', 1.12, 1.00, 1.30, 1.00, 1.0),
  ('overheat', '과열', 1.25, 2.00, 1.00, 0.85, 1.0),
  ('blue',     '청염', 1.40, 1.00, 2.00, 1.30, 1.5),
  ('black',    '흑염', 0.85, 0.50, 1.00, 1.00, 3.0)
on conflict (state) do update set
  name = excluded.name, succ = excluded.succ, destroy = excluded.destroy,
  cost = excluded.cost, sell = excluded.sell, crit = excluded.crit;

-- ===== 공용 화로 첫 줄 (열기 46, 연료 58로 시작) =====
insert into furnace (id, heat, fuel, state, next_npc_at)
values (1, 46, 58, 'steady', now() + interval '20 minutes')
on conflict (id) do nothing;

-- ===== RLS: 로그인한 모두가 읽기만 =====
alter table game_config    enable row level security;
alter table furnace_states enable row level security;
drop policy if exists game_config_select_all    on game_config;
drop policy if exists furnace_states_select_all on furnace_states;
create policy game_config_select_all    on game_config    for select to authenticated using (true);
create policy furnace_states_select_all on furnace_states for select to authenticated using (true);
grant select on game_config, furnace_states to authenticated;

-- ===== 닉네임 규칙과 중복 확인 =====
create or replace function private.nickname_ok(n text) returns boolean
language sql immutable set search_path = ''
as $$
  select n is not null
     and char_length(n) between 2 and 10
     and lower(n) not in ('나', '관리자', '운영자', 'admin')
$$;

-- 가입 화면이 가입 전에 닉네임이 쓸 수 있는지 미리 묻는다. 로그인 전이라 anon에게도 연다.
-- (닉네임은 랭킹에 공개되는 정보라 노출돼도 괜찮다. 학번은 묻지 않는다.)
create or replace function public.nickname_available(nick text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.nickname_ok(btrim(nick))
     and not exists (select 1 from public.profiles where nickname = btrim(nick))
$$;
revoke execute on function public.nickname_available(text) from public;
grant  execute on function public.nickname_available(text) to anon, authenticated;
