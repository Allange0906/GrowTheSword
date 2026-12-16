-- 랭킹: 10초마다 한 번 계산해 표에 저장해 두고, 사람들은 그 표를 읽는다.
-- 750명이 동시에 열어도 계산은 10초에 한 번이다.
-- 여러 번 실행해도 안전하다. pg_cron이 켜져 있어야 한다 (20261216000800_cron.sql).
--
-- 두 가지 순위
--   step: 최고 강화 단계 순 (같으면 골드 순)
--   gold: 보유 골드 순 (같으면 최고 단계 순)
-- 최고 단계는 장착한 검과 보관함 검 중 가장 높은 것이다 (판매 등록 중인 검은 뺀다).
-- 정지된 계정과 관리자는 랭킹에 나오지 않는다.

create table if not exists ranking_snapshot (
  user_id       uuid primary key references profiles on delete cascade,
  nickname      text not null,
  best_step     smallint not null,
  engraved_name text,
  gold          bigint not null,
  rank_step     int not null,
  rank_gold     int not null,
  updated_at    timestamptz not null
);
create index if not exists ranking_snapshot_step on ranking_snapshot (rank_step);
create index if not exists ranking_snapshot_gold on ranking_snapshot (rank_gold);

-- 직접 읽을 수 없다. get_ranking()으로만 읽는다.
alter table ranking_snapshot enable row level security;

-- 예전 뷰는 요청마다 전체를 계산하고 모두에게 열려 있어 없앤다.
drop view if exists rankings;

create or replace function private.refresh_ranking() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  with base as (
    select p.id, p.nickname, p.gold, coalesce(b.step, 0)::smallint as step, b.engraved_name
    from public.profiles p
    left join lateral (
      select s.step, s.engraved_name
      from public.swords s
      where s.owner_id = p.id and not s.is_listed
      order by s.step desc
      limit 1
    ) b on true
    where not p.banned
      and not exists (select 1 from public.admins a where a.user_id = p.id)
  ), ranked as (
    select *,
           row_number() over (order by step desc, gold desc, nickname) as rs,
           row_number() over (order by gold desc, step desc, nickname) as rg
    from base
  )
  insert into public.ranking_snapshot (user_id, nickname, best_step, engraved_name, gold, rank_step, rank_gold, updated_at)
  select id, nickname, step, engraved_name, gold, rs, rg, now() from ranked
  on conflict (user_id) do update set
    nickname = excluded.nickname, best_step = excluded.best_step, engraved_name = excluded.engraved_name,
    gold = excluded.gold, rank_step = excluded.rank_step, rank_gold = excluded.rank_gold,
    updated_at = excluded.updated_at;

  -- 이번에 갱신되지 않은 줄(정지, 삭제된 계정, 관리자)은 지운다
  delete from public.ranking_snapshot where updated_at < now();
end;
$$;

-- p_mode: 'step'(강화) 또는 'gold'(골드). p_limit: 위에서 몇 명 (1~100, 기본 50)
-- 반환: { mode, total, updated_at, top: [{rank, nickname, step, gold, engraved_name, me}], me: {...} 또는 null }
--   me는 내 순위 줄이다. 가입한 지 10초가 안 지났으면 아직 null일 수 있다.
create or replace function public.get_ranking(p_mode text default 'step', p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_mode  text := case when p_mode = 'gold' then 'gold' else 'step' end;
  v_limit int  := greatest(1, least(coalesce(p_limit, 50), 100));
  v_top   jsonb;
  v_me    jsonb;
  v_total int;
  v_at    timestamptz;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', t.r, 'nickname', t.nickname, 'step', t.best_step, 'gold', t.gold,
           'engraved_name', t.engraved_name, 'me', t.user_id = v_uid) order by t.r), '[]'::jsonb)
    into v_top
    from (
      select case when v_mode = 'gold' then rank_gold else rank_step end as r,
             user_id, nickname, best_step, gold, engraved_name
        from public.ranking_snapshot
       order by 1
       limit v_limit
    ) t;

  select jsonb_build_object(
           'rank', case when v_mode = 'gold' then rank_gold else rank_step end,
           'nickname', nickname, 'step', best_step, 'gold', gold,
           'engraved_name', engraved_name, 'me', true)
    into v_me
    from public.ranking_snapshot where user_id = v_uid;

  select count(*), max(updated_at) into v_total, v_at from public.ranking_snapshot;

  return jsonb_build_object('mode', v_mode, 'total', v_total, 'updated_at', v_at, 'top', v_top, 'me', v_me);
end;
$$;

revoke execute on function public.get_ranking(text, int) from public, anon;
grant  execute on function public.get_ranking(text, int) to authenticated;

-- 처음 한 번 채우고, 10초마다 갱신한다
select private.refresh_ranking();
select cron.schedule('ranking-refresh', '10 seconds', $$select private.refresh_ranking()$$);
