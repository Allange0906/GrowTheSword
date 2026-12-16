-- 불꽃 대장간 RLS 정책과 권한 (초안)
-- 설계: GrowTheSword/docs/backend-design.md
--
-- 원칙
--  1. 브라우저(로그인한 사용자)는 읽기만 한다. 값을 바꾸는 일은 전부 DB 함수(다음 단계)가 한다.
--     그래서 INSERT / UPDATE / DELETE 권한과 정책은 일부러 하나도 만들지 않는다.
--  2. 로그인하지 않은 사용자(anon)에게는 아무것도 열지 않는다.
--  3. 남의 학번(profiles.login_id)은 랭킹, 거래, 소식 어디에도 나가지 않는다. 남에게 보여 줄 정보는 아래 뷰로만 나간다.

-- ===== 0. 기본 권한을 닫는다 =====
-- 앞으로 만드는 테이블과 함수가 자동으로 열리지 않게 한다. (대시보드의 "Grant API access to new tables automatically"를 끈 것과 같은 효과)
alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- 함수는 만들면 PUBLIC에 실행 권한이 기본으로 붙는다. 스키마 한정이 아닌 기본값이라 따로 끈다.
alter default privileges for role postgres revoke execute on functions from public;

-- 이미 열려 있을 수 있는 권한도 걷어낸다.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- ===== 1. 관리자 확인 함수 =====
-- private 스키마는 API로 노출되지 않는다. 정책 안에서만 쓴다.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
revoke execute on function private.is_admin() from public;
grant  execute on function private.is_admin() to authenticated;

-- ===== 2. 읽기 정책 =====

-- profiles: 본인 행만. 관리자는 전체.
create policy profiles_select_own   on profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_select_admin on profiles for select to authenticated using ((select private.is_admin()));

-- swords: 내 검만. 관리자는 전체. (남의 검은 아래 market_listings, rankings 뷰로만 보인다)
create policy swords_select_own   on swords for select to authenticated using (owner_id = (select auth.uid()));
create policy swords_select_admin on swords for select to authenticated using ((select private.is_admin()));

-- listings: 내가 올린 매물만. 관리자는 전체. (시장 목록은 market_listings 뷰)
create policy listings_select_own   on listings for select to authenticated using (seller_id = (select auth.uid()));
create policy listings_select_admin on listings for select to authenticated using ((select private.is_admin()));

-- trades: 관리자만. (최근 체결 목록은 recent_trades 뷰)
create policy trades_select_admin on trades for select to authenticated using ((select private.is_admin()));

-- 공용 정보: 로그인한 모두가 읽는다.
create policy furnace_select_all       on furnace       for select to authenticated using (true);
create policy feed_select_all          on feed          for select to authenticated using (true);
create policy balance_steps_select_all on balance_steps for select to authenticated using (true);

-- 부스와 관리 기록: 관리자만. 지급 내역은 받은 학생 본인도 볼 수 있다.
create policy booths_select_admin    on booths    for select to authenticated using ((select private.is_admin()));
create policy grants_select_own      on grants    for select to authenticated using (student_id = (select auth.uid()));
create policy grants_select_admin    on grants    for select to authenticated using ((select private.is_admin()));
create policy admin_log_select_admin on admin_log for select to authenticated using ((select private.is_admin()));

-- admins: 정책 없음 = 아무도 직접 못 읽는다. 관리자 여부는 DB 함수로만 확인한다.

-- ===== 3. 테이블 권한 (읽기만) =====
grant select on profiles, swords, listings, trades, furnace, balance_steps, booths, grants, admin_log to authenticated;
-- feed는 user_id를 뺀 칸만 읽게 한다.
grant select (id, kind, message, created_at) on feed to authenticated;
-- admins는 아무 권한도 주지 않는다.

-- ===== 4. 남에게 보여 주는 정보는 뷰로만 =====
-- 뷰는 소유자 권한으로 실행되어 RLS를 건너뛴다. 그래서 칸을 직접 골라 학번과 내부 id가 나가지 않게 한다.

-- 시장 매물 (열린 매물만)
create view market_listings as
select l.id, s.step, s.engraved_name, l.price, l.mult, p.nickname as seller_nickname, l.created_at
from listings l
join swords   s on s.id = l.sword_id
join profiles p on p.id = l.seller_id
where l.status = 'open' and not p.banned;

-- 최근 체결 30건
create view recent_trades as
select t.step, t.price, ps.nickname as seller_nickname, pb.nickname as buyer_nickname, t.created_at
from trades t
left join profiles ps on ps.id = t.seller_id
left join profiles pb on pb.id = t.buyer_id
order by t.created_at desc
limit 30;

-- 랭킹: 닉네임, 골드, 가진 검(판매 등록 중 제외) 중 최고 단계. 정렬은 화면에서 한다.
create view rankings as
select p.nickname, p.gold, b.step as best_step, b.engraved_name
from profiles p
left join lateral (
  select s.step, s.engraved_name
  from swords s
  where s.owner_id = p.id and not s.is_listed
  order by s.step desc
  limit 1
) b on true
where not p.banned;

grant select on market_listings, recent_trades, rankings to authenticated;
