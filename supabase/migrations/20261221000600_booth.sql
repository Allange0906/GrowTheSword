-- 부스 화면용: 특수 강화(성공 확률 배수 강화)와 실물 상점(재고·판매).
-- 관리자 페이지의 "부스 화면"이 쓴다. 모두 관리자(2단계 인증)만 부를 수 있다.

-- ===== 실물 상점 =====
create table if not exists public.booth_items (
  id          uuid primary key default gen_random_uuid(),
  name        text   not null check (char_length(btrim(name)) between 1 and 40),
  price       bigint not null check (price >= 0),                 -- 골드
  stock       int    not null default 0 check (stock >= 0),       -- 남은 수량
  give_kind   text   check (give_kind in ('ticket', 'charm_lo', 'charm_hi')),  -- 사면 게임 안 아이템도 준다 (할인 파방권 등)
  give_amount int    not null default 0 check (give_amount >= 0), -- 1개당 주는 개수
  active      boolean not null default true,
  sort        int    not null default 0,
  created_at  timestamptz not null default now()
);
create table if not exists public.booth_sales (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  item_id    uuid references public.booth_items on delete set null,
  item_name  text   not null,
  player_id  uuid   references public.profiles on delete set null,
  qty        int    not null,
  total      bigint not null,
  admin_id   uuid
);
-- 판매 방식(일반=골드로 바로 구매, 경매=마감 때 최고가), 열리는 차수(1~3차 상점), 무제한 여부
alter table public.booth_items
  add column if not exists kind      text    not null default 'normal' check (kind in ('normal', 'auction')),
  add column if not exists round     int     not null default 1 check (round between 1 and 3),
  add column if not exists unlimited boolean not null default false;
-- 종류에 'prize'(강화 랭킹 상품, 팔지 않고 보여주기만 함)를 더하고, 상품 사진과 공개 여부를 둔다
alter table public.booth_items drop constraint if exists booth_items_kind_check;
alter table public.booth_items add constraint booth_items_kind_check check (kind in ('normal', 'auction', 'prize'));
alter table public.booth_items
  add column if not exists image      text check (image ~ '^[A-Za-z0-9_.-]{1,60}$'),   -- public/img/booth/ 안의 파일 이름
  add column if not exists prize_rank int  check (prize_rank between 1 and 3),
  add column if not exists revealed   boolean not null default false;                  -- 상품(prize)을 게임 화면에 공개했는가
alter table public.booth_items add column if not exists bidding boolean not null default false;   -- 경매 입찰을 받는 중인가 (관리자가 시작·마감)
-- 경매 입찰: 상품 하나에 사람마다 한 건. 다시 입찰하면 금액을 덮어쓴다. 골드는 입찰 때 빼지 않고, 낙찰 처리할 때 받는다
create table if not exists public.booth_bids (
  id         bigserial primary key,
  item_id    uuid   not null references public.booth_items on delete cascade,
  player_id  uuid   not null references public.profiles on delete cascade,
  amount     bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (item_id, player_id)
);
alter table public.booth_bids enable row level security;
revoke all on public.booth_bids from anon, authenticated;
revoke all on sequence public.booth_bids_id_seq from anon, authenticated;
alter table public.booth_items enable row level security;
alter table public.booth_sales enable row level security;
revoke all on public.booth_items, public.booth_sales from anon, authenticated;
revoke all on sequence public.booth_sales_id_seq from anon, authenticated;

create or replace function public.admin_shop_list() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object(
    'ok', true,
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
                'id', i.id, 'name', i.name, 'price', i.price, 'stock', i.stock,
                'give_kind', i.give_kind, 'give_amount', i.give_amount, 'active', i.active,
                'kind', i.kind, 'round', i.round, 'unlimited', i.unlimited,
                'image', i.image, 'prize_rank', i.prize_rank, 'revealed', i.revealed, 'bidding', i.bidding,
                'bids', (select count(*) from public.booth_bids b where b.item_id = i.id))
              order by (i.kind = 'prize'), i.round, i.sort, i.created_at) from public.booth_items i), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(q.x) from (
                select jsonb_build_object('id', s.id, 'created_at', s.created_at, 'item_name', s.item_name,
                                          'qty', s.qty, 'total', s.total, 'nickname', coalesce(p.nickname, '-')) as x
                  from public.booth_sales s left join public.profiles p on p.id = s.player_id
                 order by s.id desc) q), '[]'::jsonb));
end;
$$;

-- 상품 추가·수정 (p_id가 null이면 추가)
drop function if exists public.admin_shop_save(uuid, text, bigint, int, text, int, boolean, text);
drop function if exists public.admin_shop_save(uuid, text, bigint, int, text, int, boolean, text, text, int, boolean);
create or replace function public.admin_shop_save(
  p_id uuid, p_name text, p_price bigint, p_stock int, p_give_kind text, p_give_amount int, p_active boolean, p_reason text,
  p_kind text default 'normal', p_round int default 1, p_unlimited boolean default false,
  p_image text default null, p_prize_rank int default null, p_revealed boolean default false
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err jsonb := private.admin_check(p_reason);
  v_id  uuid := p_id;
begin
  if v_err is not null then return v_err; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 40
     or p_price is null or p_price < 0 or p_price > 1000000000
     or p_stock is null or p_stock < 0 or p_stock > 100000
     or coalesce(p_give_amount, 0) < 0 or coalesce(p_give_amount, 0) > 100000
     or (p_give_kind is not null and p_give_kind not in ('ticket', 'charm_lo', 'charm_hi'))
     or coalesce(p_kind, 'normal') not in ('normal', 'auction', 'prize') or coalesce(p_round, 1) not between 1 and 3
     or (p_image is not null and p_image !~ '^[A-Za-z0-9_.-]{1,60}$')
     or (p_prize_rank is not null and p_prize_rank not between 1 and 3) then
    return private.admin_fail('bad_value');
  end if;
  if v_id is null then
    insert into public.booth_items (name, price, stock, give_kind, give_amount, active, kind, round, unlimited, image, prize_rank, revealed)
    values (btrim(p_name), p_price, p_stock, p_give_kind, coalesce(p_give_amount, 0), coalesce(p_active, true),
            coalesce(p_kind, 'normal'), coalesce(p_round, 1), coalesce(p_unlimited, false),
            nullif(btrim(p_image), ''), p_prize_rank, coalesce(p_revealed, false))
    returning id into v_id;
  else
    update public.booth_items
       set name = btrim(p_name), price = p_price, stock = p_stock, give_kind = p_give_kind,
           give_amount = coalesce(p_give_amount, 0), active = coalesce(p_active, true),
           kind = coalesce(p_kind, 'normal'), round = coalesce(p_round, 1), unlimited = coalesce(p_unlimited, false),
           image = nullif(btrim(p_image), ''), prize_rank = p_prize_rank, revealed = coalesce(p_revealed, false)
     where id = v_id;
    if not found then return private.admin_fail('bad_item'); end if;
  end if;
  perform private.admin_write_log('shop_save', null,
    jsonb_build_object('item', v_id, 'name', btrim(p_name), 'price', p_price, 'stock', p_stock,
                       'active', coalesce(p_active, true), 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- 학생에게 상품을 판다: 골드를 받고 재고를 줄인다 (상품에 게임 아이템이 붙어 있으면 함께 준다)
drop function if exists public.admin_shop_sell(uuid, uuid, uuid, int, text);
create or replace function public.admin_shop_sell(
  p_request_id uuid, p_player uuid, p_item uuid, p_qty int, p_reason text,
  p_price bigint default null          -- 경매 낙찰가처럼 정가와 다를 때 개당 가격. 비우면 상품 가격
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err   jsonb := private.admin_check(p_reason);
  v_res   jsonb;
  p       public.profiles%rowtype;
  i       public.booth_items%rowtype;
  v_total bigint;
begin
  if v_err is not null then return v_err; end if;
  insert into private.admin_requests (request_id) values (p_request_id) on conflict do nothing;
  if not found then
    return coalesce((select result from private.admin_requests where request_id = p_request_id), private.admin_fail('already'));
  end if;

  select * into p from public.profiles where id = p_player for update;
  if not found then
    v_err := private.admin_fail('no_player');
  elsif p.banned then
    v_err := private.admin_fail('banned');
  elsif p_qty is null or p_qty < 1 or p_qty > 10000 then
    v_err := private.admin_fail('bad_value');
  end if;
  if v_err is null then
    select * into i from public.booth_items where id = p_item for update;
    if not found or not i.active or i.kind = 'prize' then
      v_err := private.admin_fail('bad_item');
    elsif not i.unlimited and i.stock < p_qty then
      v_err := private.admin_fail('sold_out');
    elsif p_price is not null and (p_price < 0 or p_price > 1000000000) then
      v_err := private.admin_fail('bad_value');
    else
      v_total := coalesce(p_price, i.price) * p_qty;
      if p.gold < v_total then v_err := private.admin_fail('no_gold'); end if;
    end if;
  end if;
  if v_err is not null then
    delete from private.admin_requests where request_id = p_request_id;
    return v_err;
  end if;

  update public.profiles
     set gold     = gold - v_total,
         ticket   = ticket   + case when i.give_kind = 'ticket'   then i.give_amount * p_qty else 0 end,
         charm_lo = charm_lo + case when i.give_kind = 'charm_lo' then i.give_amount * p_qty else 0 end,
         charm_hi = charm_hi + case when i.give_kind = 'charm_hi' then i.give_amount * p_qty else 0 end
   where id = p_player;
  if not i.unlimited then
    update public.booth_items set stock = stock - p_qty where id = p_item;
  end if;
  if i.kind = 'auction' and not i.unlimited and i.stock - p_qty <= 0 then
    update public.booth_items set bidding = false where id = p_item;   -- 낙찰되면 입찰을 닫는다
  end if;
  insert into public.booth_sales (item_id, item_name, player_id, qty, total, admin_id)
  values (i.id, i.name, p_player, p_qty, v_total, auth.uid());
  perform private.admin_write_log('shop_sell', p_player,
    jsonb_build_object('item', i.id, 'name', i.name, 'qty', p_qty, 'total', v_total, 'reason', btrim(p_reason)));

  v_res := jsonb_build_object('ok', true, 'gold', p.gold - v_total, 'stock', case when i.unlimited then i.stock else i.stock - p_qty end, 'total', v_total);
  update private.admin_requests set result = v_res where request_id = p_request_id;
  return v_res;
end;
$$;

-- 게임 화면의 "부스 상점 가격표"가 읽는다 (로그인한 누구나). 숨긴 상품은 빼고 가격·남은 수량만 준다
create or replace function public.booth_shop_public() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'name', i.name, 'price', i.price, 'stock', i.stock, 'unlimited', i.unlimited,
           'kind', i.kind, 'round', i.round, 'image', i.image, 'prize_rank', i.prize_rank, 'bidding', i.bidding,
           -- 경매 현재 최고가: 금액만 보낸다 (누가 불렀는지는 알 수 없다)
           'top_bid', case when i.kind = 'auction' then (select max(b.amount) from public.booth_bids b where b.item_id = i.id) end)
         order by (i.kind = 'prize'), i.prize_rank, i.round, i.sort, i.created_at), '[]'::jsonb)
    from public.booth_items i
   where i.active and (i.kind <> 'prize' or i.revealed);     -- 공개하지 않은 랭킹 상품은 내려보내지 않는다
$$;

-- 내 골드와 내 입찰 (게임의 부스 상점 입찰 창이 쓴다)
create or replace function public.booth_my_bids() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'gold', coalesce((select gold from public.profiles where id = auth.uid()), 0),
    'bids', coalesce((select jsonb_agg(jsonb_build_object('item_id', b.item_id, 'amount', b.amount))
                        from public.booth_bids b where b.player_id = auth.uid()), '[]'::jsonb));
$$;

-- 경매 입찰: 지금 가진 골드까지만 부를 수 있다. 같은 상품에 다시 입찰하면 금액이 바뀐다
create or replace function public.booth_bid(p_item uuid, p_amount bigint) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  i      public.booth_items%rowtype;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into p from public.profiles where id = v_uid;
  if not found then raise exception 'no profile' using errcode = '28000'; end if;
  if p.banned then return jsonb_build_object('ok', false, 'error', 'banned'); end if;
  select * into i from public.booth_items where id = p_item;
  if not found or not i.active or i.kind <> 'auction' or not i.bidding or i.stock <= 0 then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000000 then
    return jsonb_build_object('ok', false, 'error', 'bad_amount');
  end if;
  if p_amount > p.gold then
    return jsonb_build_object('ok', false, 'error', 'no_gold', 'gold', p.gold);
  end if;
  insert into public.booth_bids (item_id, player_id, amount) values (p_item, v_uid, p_amount)
  on conflict (item_id, player_id) do update set amount = excluded.amount, created_at = now();
  return jsonb_build_object('ok', true, 'amount', p_amount, 'gold', p.gold);
end;
$$;

-- 관리자: 경매 입찰 현황 (높은 금액 순). 학번을 함께 준다
create or replace function public.admin_shop_bids(p_item uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  return jsonb_build_object('ok', true, 'rows', coalesce((select jsonb_agg(x.j order by x.amount desc, x.at) from (
    select b.amount, b.created_at as at,
           jsonb_build_object('player', p.id, 'login_id', p.login_id, 'nickname', p.nickname, 'amount', b.amount,
                              'gold', p.gold, 'created_at', b.created_at) as j
      from public.booth_bids b join public.profiles p on p.id = b.player_id
     where b.item_id = p_item) x), '[]'::jsonb));
end;
$$;

-- 관리자: 경매 입찰 받기 시작 / 마감
create or replace function public.admin_shop_bidding(p_item uuid, p_on boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_err jsonb := private.admin_check(p_reason);
begin
  if v_err is not null then return v_err; end if;
  update public.booth_items set bidding = coalesce(p_on, false) where id = p_item and kind = 'auction';
  if not found then return private.admin_fail('bad_item'); end if;
  perform private.admin_write_log('shop_bidding', null,
    jsonb_build_object('item', p_item, 'on', coalesce(p_on, false), 'reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end;
$$;

-- 상품 목록 (이미 있으면 가격·이름·사진만 맞추고, 없는 상품만 새로 넣는다)
update public.booth_items set name = '마우스' where name = '마우스(경매)';
update public.booth_items set name = '앨범(프미나)' where name = '앨범(프미나, 경매)';
insert into public.booth_items (name, price, stock, kind, round, unlimited, sort, image)
select v.* from (values
  ('랜덤박스',     1000000::bigint, 5,   'normal',  1, false, 10, null),
  ('포토카드',     100000::bigint,  170, 'normal',  1, false, 20, null),
  ('마이쮸',       10000::bigint,   410, 'normal',  1, false, 30, null),
  ('반값 파방권',  50000::bigint,   0,   'normal',  1, true,  40, null),
  ('빅엔터키',     0::bigint,       1,   'normal',  1, false, 45, 'bigenter.jpg'),
  ('마우스',       0::bigint,       1,   'auction', 2, false, 50, 'mouse.jpg'),
  ('앨범(프미나)', 0::bigint,       1,   'auction', 3, false, 60, 'fromis.jpg')
) v(name, price, stock, kind, round, unlimited, sort, image)
where not exists (select 1 from public.booth_items x where x.name = v.name);
update public.booth_items set price = 1000000 where name = '랜덤박스'    and price = 0;
update public.booth_items set price = 100000  where name = '포토카드'    and price = 0;
update public.booth_items set price = 10000   where name = '마이쮸'      and price = 0;
update public.booth_items set price = 50000   where name = '반값 파방권' and price = 0;
update public.booth_items set image = 'mouse.jpg'    where name = '마우스'       and image is null;
update public.booth_items set image = 'fromis.jpg'   where name = '앨범(프미나)' and image is null;
update public.booth_items set image = 'bigenter.jpg' where name = '빅엔터키'     and image is null;

-- 강화 랭킹 1·2·3등 상품: 공개하기 전에는 게임에 나오지 않는다. 관리자 "부스 상점"에서 공개한다
insert into public.booth_items (name, price, stock, kind, prize_rank, revealed, sort, image)
select v.* from (values
  ('모형 검',      0::bigint, 0, 'prize', 1, false, 100, 'model-sword.png'),
  ('앨범(에스파)', 0::bigint, 0, 'prize', 2, false, 110, 'aespa.jpg'),
  ('키보드',       0::bigint, 0, 'prize', 3, false, 120, 'keyboard.jpg')
) v(name, price, stock, kind, prize_rank, revealed, sort, image)
where not exists (select 1 from public.booth_items x where x.kind = 'prize' and x.prize_rank = v.prize_rank);

-- ===== 특수 강화: 장착한 검을 성공 확률 p_mult배로 한 번 강화 =====
-- public.enhance()와 같은 규칙(화로 상태, 파괴·하락, 방지권·부적, 재료)이고 다른 점만 있다:
--   성공 확률 = 단계표의 확률 × p_mult (최대 99%). 화로 상태(불꽃)의 배율은 쓰지 않고 표의 값 그대로(성공·파괴·대성공·강화비 모두).
--   연타 제한 없음. 재료·방지권·부적은 게임과 똑같이 쓴다.
create or replace function public.admin_boost_enhance(
  p_request_id uuid, p_player uuid, p_mult numeric, p_reason text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_err   jsonb := private.admin_check(p_reason);
  v_res_j jsonb;
  v_cneed int;
  v_need  int;
  v_mat   uuid;
  p       public.profiles%rowtype;
  s       public.swords%rowtype;
  b       public.balance_steps%rowtype;
  f       public.furnace%rowtype;
  fs      public.furnace_states%rowtype;
  c       public.game_config%rowtype;
  n       int;
  v_succ  numeric;
  v_destroy numeric;
  v_drop  numeric;
  v_crit  numeric;
  v_cost  bigint;
  v_res   text;
  v_to    int;
  v_up    int := 1;
  v_crit_hit boolean := false;
  v_ckey  text;
  v_has   boolean := false;
  v_miss  boolean := false;
  v_r     numeric;
  v_acc   numeric := 0;
  v_jump  int := 2;
  v_el    jsonb;
begin
  if v_err is not null then return v_err; end if;
  if p_mult is null or p_mult < 1 or p_mult > 5 then return private.admin_fail('bad_value'); end if;
  insert into private.admin_requests (request_id) values (p_request_id) on conflict do nothing;
  if not found then
    return coalesce((select result from private.admin_requests where request_id = p_request_id), private.admin_fail('already'));
  end if;

  select * into p from public.profiles where id = p_player for update;
  if not found then
    v_err := private.admin_fail('no_player');
  elsif p.banned then
    v_err := private.admin_fail('banned');
  end if;
  if v_err is null then
    select * into s from public.swords where owner_id = p_player and is_equipped for update;
    if not found then v_err := private.admin_fail('no_sword'); end if;
  end if;
  if v_err is null then
    select * into c  from public.game_config where id = 1;
    select * into f  from public.furnace where id = 1;
    select * into fs from public.furnace_states where state = f.state;
    n := s.step;
    if s.special is not null then c.max_step := 120; end if;
    if n >= c.max_step then
      v_err := private.admin_fail('max');
    elsif p.reached5 and n < c.quick_to then
      v_err := private.admin_fail('use_quick_forge');
    end if;
  end if;
  if v_err is null then
    select * into b from public.balance_steps where step = n;
    if not found then v_err := private.admin_fail('bad_value'); end if;
  end if;
  if v_err is null then
    select greatest(1, round(
             (select cost from public.balance_steps where step = greatest(c.crit_cap, n))::numeric
             / (select cost from public.balance_steps where step = c.crit_cap)))::int into v_need;
    select greatest(1, round(
             (select cost from public.balance_steps where step = n)::numeric
             / (select cost from public.balance_steps
                 where step = case when n < c.crit_cap then c.quick_to else c.crit_cap end)))::int into v_cneed;
    v_cost := greatest(1, b.cost);
    if p.gold < v_cost then
      v_err := private.admin_fail('no_gold');
    elsif n in (46, 51, 56, 61, 66) and s.special is null then
      select id into v_mat from public.swords
       where owner_id = p_player and not is_equipped and not is_listed and special is null
         and step between n - 4 and n
       order by step, (engraved_name is not null), id limit 1 for update;
      if v_mat is null then v_err := private.admin_fail('no_material'); end if;
    end if;
  end if;
  if v_err is not null then
    delete from private.admin_requests where request_id = p_request_id;
    return v_err;
  end if;

  v_succ    := least(0.99, coalesce(b.p_success, 0) * p_mult);
  v_destroy := least(1, coalesce(b.p_destroy, 0));
  v_drop    := coalesce(b.p_drop, 0);
  v_crit    := least(1, coalesce(b.p_crit, 0));
  if s.special is not null then v_destroy := 0; v_drop := 0; end if;

  p.gold  := p.gold - v_cost;
  p.tries := p.tries + 1;

  if random() < v_succ then
    v_res := 'up';
    if v_crit > 0 and random() < v_crit then
      v_r := random();
      for v_el in select value from jsonb_array_elements(c.jumps) loop
        v_acc := v_acc + (v_el ->> 1)::numeric;
        if v_r < v_acc then v_jump := (v_el ->> 0)::int; exit; end if;
      end loop;
      v_to := least(c.crit_cap, n + v_jump);
      if v_to - n >= 2 then v_up := v_to - n; v_crit_hit := true; end if;
    end if;
    v_to := least(c.max_step, n + v_up);
    s.step := v_to;
    p.succ := p.succ + 1;
    if v_mat is not null then delete from public.swords where id = v_mat; end if;
    if v_crit_hit then p.crit := p.crit + 1; end if;
  elsif v_destroy > 0 and random() < v_destroy then
    if n >= c.ticket_from and n <= c.ticket_to and p.ticket >= v_need then
      v_res := 'saved'; p.ticket := p.ticket - v_need; v_to := n;
    else
      v_res := 'destroy'; p.destroyed := p.destroyed + 1; s.step := 0; s.engraved_name := null; v_to := 0;
    end if;
  elsif v_drop > 0 and random() < v_drop then
    v_ckey := case when n < c.quick_to then null when n < c.crit_cap then 'lo' else 'hi' end;
    v_has := (v_ckey = 'lo' and p.charm_lo >= v_cneed) or (v_ckey = 'hi' and p.charm_hi >= v_cneed);
    if v_has and random() < c.charm_rate then
      v_res := 'charm';
      if v_ckey = 'lo' then p.charm_lo := p.charm_lo - v_cneed; else p.charm_hi := p.charm_hi - v_cneed; end if;
      v_to := n;
    else
      v_res := 'down'; v_miss := v_has; s.step := n - 1; v_to := n - 1;
    end if;
  else
    v_res := 'stay'; v_to := n;
  end if;

  if s.step >= c.quick_to then p.reached5 := true; end if;

  update public.profiles
     set gold = p.gold, ticket = p.ticket, charm_lo = p.charm_lo, charm_hi = p.charm_hi,
         reached5 = p.reached5, tries = p.tries, succ = p.succ, crit = p.crit, destroyed = p.destroyed
   where id = p_player;
  update public.swords set step = s.step, engraved_name = s.engraved_name where id = s.id;

  if v_res = 'destroy' and n >= c.condole_min_step then
    insert into public.broken_swords (victim_id, step) values (p_player, n);
    insert into public.feed (kind, message, user_id)
    values ('broke', format('%s님의 +%s 검이 깨졌습니다', p.nickname, n), p_player);
  end if;
  if v_res = 'up' and v_to >= c.top_tier_step and n < c.top_tier_step then
    insert into public.feed (kind, message, user_id)
    values ('pin', format('%s님이 +%s에 도달했습니다', p.nickname, v_to), p_player);
  end if;

  perform private.admin_write_log('boost_enhance', p_player,
    jsonb_build_object('mult', p_mult, 'result', v_res, 'from', n, 'to', v_to, 'reason', btrim(p_reason)));

  v_res_j := jsonb_build_object(
    'ok', true, 'result', v_res, 'from', n, 'to', v_to, 'up', case when v_res = 'up' then v_to - n else 0 end,
    'crit', v_crit_hit, 'cost', v_cost, 'gold', p.gold, 'nickname', p.nickname,
    'special', s.special is not null, 'miss', v_miss, 'charm_key', v_ckey,
    'ticket', p.ticket, 'charm_lo', p.charm_lo, 'charm_hi', p.charm_hi, 'state', f.state,
    'material_id', case when v_res = 'up' then v_mat end, 'swing_ms', private.swing_ms(f.state, f.heat));
  update private.admin_requests set result = v_res_j where request_id = p_request_id;
  return v_res_j;
end;
$$;

-- 특수 강화 화면에 보여 줄 정보: 플레이어, 장착한 검, 이 검을 p_mult배로 강화할 때의 확률·비용·필요한 방지권/부적/재료
create or replace function public.admin_boost_view(p_player uuid, p_mult numeric default 2) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  p  public.profiles%rowtype;
  s  public.swords%rowtype;
  b  public.balance_steps%rowtype;
  f  public.furnace%rowtype;
  fs public.furnace_states%rowtype;
  c  public.game_config%rowtype;
  n  int;
  v_need  int;
  v_cneed int;
  v_needmat boolean := false;
  v_havemat boolean := false;
  v_succ numeric; v_destroy numeric; v_drop numeric; v_crit numeric;
begin
  if not private.is_admin() then return private.admin_fail('not_admin'); end if;
  if p_mult is null or p_mult < 1 or p_mult > 5 then return private.admin_fail('bad_value'); end if;
  select * into p from public.profiles where id = p_player;
  if not found then return private.admin_fail('no_player'); end if;
  select * into s from public.swords where owner_id = p_player and is_equipped;
  if not found then return private.admin_fail('no_sword'); end if;
  select * into c  from public.game_config where id = 1;
  select * into f  from public.furnace where id = 1;
  select * into fs from public.furnace_states where state = f.state;
  n := s.step;
  if s.special is not null then c.max_step := 120; end if;
  select * into b from public.balance_steps where step = least(n, 140);
  select greatest(1, round(
           (select cost from public.balance_steps where step = greatest(c.crit_cap, n))::numeric
           / (select cost from public.balance_steps where step = c.crit_cap)))::int into v_need;
  select greatest(1, round(
           (select cost from public.balance_steps where step = n)::numeric
           / (select cost from public.balance_steps
               where step = case when n < c.crit_cap then c.quick_to else c.crit_cap end)))::int into v_cneed;
  v_succ    := least(0.99, coalesce(b.p_success, 0) * p_mult);
  v_destroy := least(1, coalesce(b.p_destroy, 0));
  v_drop    := coalesce(b.p_drop, 0);
  v_crit    := least(1, coalesce(b.p_crit, 0));
  if s.special is not null then v_destroy := 0; v_drop := 0; end if;
  if n in (46, 51, 56, 61, 66) and s.special is null then
    v_needmat := true;
    v_havemat := exists (select 1 from public.swords
                          where owner_id = p_player and not is_equipped and not is_listed and special is null
                            and step between n - 4 and n);
  end if;
  return jsonb_build_object(
    'ok', true, 'nickname', p.nickname, 'banned', p.banned, 'gold', p.gold,
    'ticket', p.ticket, 'charm_lo', p.charm_lo, 'charm_hi', p.charm_hi,
    'step', n, 'special', s.special, 'engraved', s.engraved_name, 'max_step', c.max_step,
    'maxed', n >= c.max_step, 'quick', p.reached5 and n < c.quick_to,
    'state', f.state, 'state_name', fs.name,
    'succ', v_succ, 'succ_base', least(0.99, coalesce(b.p_success, 0)),
    'destroy', v_destroy, 'drop', v_drop, 'crit', v_crit,
    'cost', greatest(1, b.cost),
    'need_ticket', v_need, 'need_charm', v_cneed,
    'charm_kind', case when n < c.quick_to then null when n < c.crit_cap then 'lo' else 'hi' end,
    'charm_rate', c.charm_rate, 'ticket_from', c.ticket_from, 'ticket_to', c.ticket_to,
    'mat_needed', v_needmat, 'mat_have', v_havemat,
    -- 게임 화면(iframe)이 쓰는 값: 화로, 전적, 보유 검 전체
    'heat', f.heat, 'fuel', f.fuel, 'event', f.event, 'reached5', p.reached5,
    'tries', p.tries, 'wins', p.succ, 'crit_n', p.crit, 'destroyed', p.destroyed, 'sword_id', s.id,
    'swords', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', w.id, 'step', w.step, 'engraved', w.engraved_name, 'special', w.special,
                  'equipped', w.is_equipped, 'listed', w.is_listed) order by w.id)
                from public.swords w where w.owner_id = p_player), '[]'::jsonb));
end;
$$;

revoke execute on function public.booth_shop_public(), public.booth_my_bids(), public.booth_bid(uuid, bigint) from public, anon;
grant execute on function public.booth_shop_public(), public.booth_my_bids(), public.booth_bid(uuid, bigint) to authenticated;
revoke execute on function public.admin_shop_bids(uuid), public.admin_shop_bidding(uuid, boolean, text) from public, anon;
grant execute on function public.admin_shop_bids(uuid), public.admin_shop_bidding(uuid, boolean, text) to authenticated;
revoke execute on function public.admin_shop_list(), public.admin_shop_save(uuid, text, bigint, int, text, int, boolean, text, text, int, boolean, text, int, boolean),
  public.admin_shop_sell(uuid, uuid, uuid, int, text, bigint), public.admin_boost_enhance(uuid, uuid, numeric, text), public.admin_boost_view(uuid, numeric)
  from public, anon;
grant execute on function public.admin_shop_list(), public.admin_shop_save(uuid, text, bigint, int, text, int, boolean, text, text, int, boolean, text, int, boolean),
  public.admin_shop_sell(uuid, uuid, uuid, int, text, bigint), public.admin_boost_enhance(uuid, uuid, numeric, text), public.admin_boost_view(uuid, numeric)
  to authenticated;
