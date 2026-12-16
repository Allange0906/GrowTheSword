-- 불꽃 대장간 초기 테이블 (초안)
-- 설계: GrowTheSword/docs/backend-design.md
--
-- 주의: 이 파일은 테이블만 만든다. 모든 테이블에 RLS를 켜 두었고 정책(policy)은 아직 없으므로,
-- 정책과 DB 함수를 추가하기 전에는 브라우저에서 아무것도 읽거나 쓸 수 없다. (의도된 상태)

-- ===== 플레이어 (auth.users와 1:1) =====
create table profiles (
  id              uuid primary key references auth.users on delete cascade,
  login_id        text unique not null
                    check (login_id ~ '^[1-3](0[1-9]|[1-9][0-9])(0[1-9]|[1-9][0-9])$'),  -- 학번 5자리: 학년 1 + 반 2 + 번호 2
  nickname        text unique not null check (char_length(nickname) between 2 and 10),
  gold            bigint not null default 3000 check (gold >= 0),
  ticket          int not null default 0 check (ticket >= 0),    -- 파괴 방지권
  charm_lo        int not null default 0 check (charm_lo >= 0),  -- 초급 하락 방지 부적
  charm_hi        int not null default 0 check (charm_hi >= 0),  -- 고급 하락 방지 부적
  reached5        boolean not null default false,                -- +12에 닿은 적 있음 (빠른 단조 사용 가능)
  tut_done        boolean not null default false,
  banned          boolean not null default false,
  last_enhance_at timestamptz,
  bellows_at      timestamptz,                                   -- 화로 조작 쿨다운
  log_at          timestamptz,
  water_at        timestamptz,
  tries           int not null default 0,
  succ            int not null default 0,
  crit            int not null default 0,
  destroyed       int not null default 0,
  created_at      timestamptz not null default now()
);

-- ===== 검 (장착 1 + 보관 4 = 최대 5자루. 개수 제한은 DB 함수에서 검사) =====
create table swords (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references profiles on delete cascade,
  step          smallint not null default 0 check (step between 0 and 116),  -- 화면의 +0 ~ +116강
  engraved_name text,
  is_equipped   boolean not null default false,
  is_listed     boolean not null default false  -- 판매 등록 중이면 칸 수에 넣지 않는다
);
create unique index swords_one_equipped on swords (owner_id) where is_equipped;  -- 장착은 한 자루만
create index swords_owner on swords (owner_id);

-- ===== 거래 =====
create table listings (
  id         uuid primary key default gen_random_uuid(),
  sword_id   uuid unique not null references swords on delete cascade,
  seller_id  uuid not null references profiles on delete cascade,
  price      bigint not null check (price > 0),
  mult       numeric(3,2) not null check (mult between 1.10 and 1.40),
  status     text not null default 'open' check (status in ('open', 'sold', 'cancelled')),
  created_at timestamptz not null default now()
);
create index listings_open on listings (status, created_at desc);

create table trades (
  id         uuid primary key default gen_random_uuid(),
  step       smallint not null,
  price      bigint not null,
  seller_id  uuid references profiles on delete set null,
  buyer_id   uuid references profiles on delete set null,
  created_at timestamptz not null default now()
);

-- ===== 공용 화로 (딱 한 줄) =====
create table furnace (
  id            smallint primary key default 1 check (id = 1),
  heat          real not null,
  fuel          real not null,
  state         text not null,
  event         text,
  event_ends_at timestamptz,
  next_npc_at   timestamptz,
  updated_at    timestamptz not null default now()
);

-- ===== 서버 소식 =====
create table feed (
  id         bigserial primary key,
  kind       text not null,
  message    text not null,
  user_id    uuid references profiles on delete set null,
  created_at timestamptz not null default now()
);
create index feed_recent on feed (created_at desc);

-- ===== 밸런스 표 (src/game/balance.js에서 스크립트로 채운다, 117줄) =====
create table balance_steps (
  step      smallint primary key check (step between 0 and 116),
  p_success numeric(5, 4),
  p_destroy numeric(5, 4),
  p_drop    numeric(5, 4),
  p_crit    numeric(5, 4),
  cost      bigint not null,
  price     bigint not null
);

-- ===== 관리자와 부스 지급 =====
create table admins (
  user_id uuid primary key references profiles on delete cascade
);

create table booths (
  id              serial primary key,
  name            text not null,
  presets         jsonb not null default '[]',  -- 지급 버튼 금액 목록, 예: [500, 1000]
  max_per_student int,                          -- 학생 1인당 지급 횟수 상한
  max_amount      bigint                        -- 학생 1인당 총 지급액 상한
);

create table grants (
  id         uuid primary key default gen_random_uuid(),
  request_id uuid unique not null,              -- 같은 요청이 두 번 와도 한 번만 지급 (연타 방지)
  booth_id   int references booths,
  staff_id   uuid not null references profiles,
  student_id uuid not null references profiles,
  amount     bigint not null check (amount > 0),
  reason     text,
  voided_at  timestamptz,                       -- 취소된 지급
  created_at timestamptz not null default now()
);
create index grants_student on grants (student_id);

create table admin_log (
  id         bigserial primary key,
  admin_id   uuid not null references profiles,
  action     text not null,
  target_id  uuid,
  detail     jsonb,
  created_at timestamptz not null default now()
);

-- ===== RLS: 일단 전부 잠근다 (정책은 다음 단계에서 추가) =====
alter table profiles      enable row level security;
alter table swords        enable row level security;
alter table listings      enable row level security;
alter table trades        enable row level security;
alter table furnace       enable row level security;
alter table feed          enable row level security;
alter table balance_steps enable row level security;
alter table admins        enable row level security;
alter table booths        enable row level security;
alter table grants        enable row level security;
alter table admin_log     enable row level security;
