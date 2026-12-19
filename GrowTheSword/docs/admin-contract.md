# 관리자 페이지 계약서 (admin-contract)

관리자 페이지(`/admin/`)가 서버(Supabase)에 요구하는 함수 목록입니다.
**프론트는 이 문서의 이름·입출력대로 부릅니다. 백엔드는 이대로 만들어 주세요.**
설계 근거는 `backend-design.md` 11장입니다. 이 문서는 그 11장을 구체화한 것입니다.

## 0. 공통 규칙 (모든 admin 함수)

1. `security definer`, `set search_path = ''`. 첫 줄에서 `private.is_admin()`을 검사하고, 아니면 `{ok:false,error:'not_admin'}`.
2. 브라우저(`authenticated`)에게만 `execute`를 준다. `anon`, `public`은 막는다.
3. **값을 바꾸는 함수는 반드시 `admin_log`에 한 줄 쓴다.** (`admin_id`, `action`, `target_id`, `detail` = 바꾸기 전/후 값과 사유). 로그를 못 쓰면 변경도 취소(같은 트랜잭션).
4. 값을 바꾸는 함수는 `p_reason text`(사유, 2자 이상)를 받는다. 읽기 함수는 안 받는다.
5. 돈·아이템을 주는 함수는 `p_request_id uuid`를 받는다. 같은 값이 다시 오면 **다시 적용하지 않고 처음 결과를 돌려준다** (더블클릭, 새로고침 대비). `grants.request_id`가 이미 unique다.
6. 반환은 기존 규칙과 같다. 실패는 예외 대신 `{ok:false, error:'...'}`.
7. 프론트(관리자 페이지)에는 `service_role` 키를 **절대** 넣지 않는다. 비밀 키가 필요한 일(계정 삭제, PIN 재설정)은 Edge Function으로 한다.
8. 대상 플레이어는 `profiles.id`(uuid)로 지정한다. 학번은 `admin_find_players`로 찾는다.

### 오류 코드
`not_admin` `bad_reason` `bad_amount` `no_player` `no_sword` `no_booth` `cap_per_student` `cap_amount` `banned` `bad_item` `bad_value` `bad_nick` `nick_taken` `already` `busy`

## 1. 읽기

| 함수 | 인자 | 반환 |
|---|---|---|
| `admin_me()` | - | `{ok, is_admin}`. 관리자가 아니어도 `ok:true, is_admin:false` (인게임의 관리자 버튼용) |
| `admin_dashboard()` | - | `{players, banned, gold_total, gold_avg, ticket_total, charm_lo_total, charm_hi_total, listings, trades_24h, furnace:{state,heat,fuel}, steps:[{step,count}] (단계별 보유 검 수)}` |
| `admin_find_players(p_q text, p_limit int=30)` | 학번 일부 또는 닉네임 일부 | `{ok, rows:[{id, login_id, nickname, gold, banned, created_at}]}` |
| `admin_player(p_id uuid)` | 플레이어 id | `{ok, profile:{...profiles 전체 열}, swords:[{id,step,engraved_name,is_equipped,is_listed}], grants:[최근 20], trades:[최근 20]}` |

표를 직접 SELECT해도 되지만(관리자 RLS가 이미 있음), 한 번에 묶어 주는 위 함수를 쓴다.
| `admin_list_grants()` | - | 최근 200건 `{rows:[{id,created_at,student_id,student_name("닉네임 (학번)"),staff_id,booth_id,kind,amount,reason,voided_at}]}` |
| `admin_list_log(p_action text default null)` | 동작 이름으로 거르기 | 최근 200건 `{rows:[{id,created_at,admin(이메일),action,target,detail}]}` |

`booths`는 프론트가 직접 SELECT한다 (이미 허용됨).

**⚠️ 스키마 변경 필요:** `grants` 표에는 종류 열이 없다(골드만 가정). `kind text not null default 'gold'` 열을 추가해 주세요 (`gold`/`ticket`/`charm_lo`/`charm_hi`). 또 `profiles`에 `ban_reason text` 열이 필요하다 (밴 사유 표시용).

## 2. 지급·회수

| 함수 | 인자 | 설명 |
|---|---|---|
| `admin_grant(p_request_id uuid, p_player uuid, p_kind text, p_amount bigint, p_reason text, p_booth uuid default null)` | `p_kind`: `gold` `ticket` `charm_lo` `charm_hi` | 플레이어에게 준다. **음수는 회수**. 회수로 0 미만이 되면 `bad_amount`. 밴된 계정은 `banned`. 부스 지급이면 `p_booth`를 넣고 부스의 `max_per_student`(횟수), `max_amount`(건당 한도)를 검사 → `cap_per_student`/`cap_amount`. `grants`에 한 줄 + `admin_log`. 반환 `{ok, kind, amount, after}` |
| `admin_void_grant(p_grant uuid, p_reason text)` | 지급 id | 지급을 취소한다(`voided_at` 기록, 준 만큼 회수. 이미 써서 모자라면 가능한 만큼만 회수하고 `short`를 돌려줌). 이미 취소됐으면 `already` |
| `admin_give_sword(p_request_id uuid, p_player uuid, p_step int, p_reason text)` | 단계 0~116 | 검을 한 자루 준다. 보관함이 가득 차면 `slots_full` |
| `admin_remove_sword(p_sword uuid, p_reason text)` | 검 id | 검을 지운다. 매물로 올라간 검이면 매물도 같이 취소 |
| `admin_set_sword_step(p_sword uuid, p_step int, p_reason text)` | | 검 단계를 바꾼다 |

`admin_grant`의 학생별 총 지급 상한은 `sim/sim.mjs`로 먼저 확인한다 (설계서 11장).

## 3. 계정

| 함수 | 인자 | 설명 |
|---|---|---|
| `admin_ban(p_player uuid, p_banned bool, p_reason text)` | | 밴/해제. 밴된 계정은 기존 함수들이 이미 `banned`를 돌려주는 구조. 관리자 자신은 밴 불가 |
| `admin_set_nickname(p_player uuid, p_nick text, p_reason text)` | | 닉네임 규칙(`private.nickname_ok`)과 중복 검사 후 변경 |
| `admin_reset_pin` | (Edge Function) `POST /functions/v1/admin-reset-pin {player, new_pin, reason}` | Auth 비밀번호를 바꾼다. 함수 안에서 호출자가 관리자인지 확인하고 `admin_log` 기록 |
| `admin_delete_account` | (Edge Function) `{player, reason, confirm_login_id}` | 계정 삭제. 학번을 한 번 더 입력받아 일치할 때만. **되돌릴 수 없음** |

## 4. 수치 변경 (1단계 범위: 상점 가격 + 게임 상수)

| 함수 | 인자 | 설명 |
|---|---|---|
| `admin_get_config()` | - | `game_config` 한 줄 전체 |
| `admin_set_config(p_changes jsonb, p_reason text)` | 예: `{"log_price":2500,"quick_fee":8000}` | 허용된 열만 바꾼다. 허용 목록과 범위는 아래 표. 범위를 벗어나거나 모르는 열이면 `bad_value`. `admin_log.detail`에 열별 `[전, 후]` 기록 |
| `admin_config_history(p_limit int=50)` | | 수치 변경 기록만 모아서 보여 줌 |

허용 열과 범위:

| 열 | 의미 | 범위 |
|---|---|---|
| `engrave_price` | 각인 가격 | 0 ~ 10,000,000 |
| `mega_price` | 확성기 가격 | 0 ~ 10,000,000 |
| `log_price` | 장작 가격 | 0 ~ 10,000,000 |
| `water_price` | 물 가격 | 0 ~ 10,000,000 |
| `quick_fee` | 빠른 단조 수수료 | 0 ~ 10,000,000 |
| `charm_rate` | 부적이 하락을 막을 확률 | 0.00 ~ 1.00 |

`max_step` `quick_to` `crit_cap` `ticket_from` `ticket_to` `jumps`는 **1단계에서 바꾸지 않는다** (잘못 바꾸면 강화 구조가 깨지거나 `balance_steps`와 어긋남). 확률표(`balance_steps`)와 화로 배율(`furnace_states`)은 2단계.

### ⚠️ 수치의 기준 문제 (동규님·팀 결정 필요)
- 지금 **인게임 화면은 가격·확률을 `src/game/balance.js`로 계산해 보여 준다.** 관리자가 DB 값을 바꾸면 서버는 새 값으로 결제하는데 화면은 옛 값을 보여 줘 어긋난다.
- 해결: 인게임이 접속할 때 `game_config`를 읽어 화면 표시에 쓰게 `engine.ts`를 고친다 (별도 작업, 별도 PR).
- `supabase/scripts/gen-balance-sql.mjs`를 다시 돌리면 관리자가 바꾼 값이 `balance.js` 값으로 덮어써진다. 운영 시작 후에는 **"DB가 기준"** 이라고 정하고, 스크립트는 처음 한 번만 쓰도록 문서에 적어 두자.

## 5. 부스

| 함수 | 인자 | 설명 |
|---|---|---|
| `admin_upsert_booth(p_id uuid null, p_name text, p_presets bigint[], p_max_per_student int, p_max_amount bigint, p_reason text)` | | 부스 만들기/고치기 |

부스 삭제는 하지 않는다 (`grants`가 참조). 안 쓰는 부스는 `max_per_student = 0`으로 막는다.

## 5-2. 전체 공지·점검·거래소 (추가)

### 새 표 (동규님이 만들어 주세요)
```sql
create table announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 40),
  body       text not null default '' check (char_length(body) <= 500),
  level      text not null default 'info' check (level in ('info','warn','urgent')),
  active     boolean not null default true,
  starts_at  timestamptz,            -- null = 즉시
  ends_at    timestamptz,            -- null = 계속
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create table app_status (            -- 딱 한 줄
  id smallint primary key default 1 check (id = 1),
  maintenance boolean not null default false,
  message text not null default ''
);
```
- **학생(모든 로그인 사용자)은 SELECT만 허용**: `announcements`는 `active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())`인 줄만 보이게 RLS. `app_status`는 전체 읽기. 쓰기는 아래 admin 함수로만.
- 인게임은 접속할 때와 1~2분마다 두 표를 읽어 배너/점검 화면을 띄운다(인게임 쪽 작업은 별도 제안). Supabase Realtime을 쓰면 즉시 반영도 가능.
- **점검 모드는 화면 가림만으로는 막히지 않는다.** 학생용 함수(`enhance`, `shop_buy` 등)가 시작에 `app_status.maintenance`를 보고 `{ok:false,error:'maintenance'}`를 돌려줘야 진짜 차단. 관리자 함수와 `admin_me`는 점검 중에도 동작.

| 함수 | 인자 | 설명 |
|---|---|---|
| `admin_list_announcements()` | - | 전체(꺼진 것·만료 포함) 최근순 `{rows:[{id,title,body,level,active,starts_at,ends_at,created_at,admin(이메일)}]}` |
| `admin_save_announcement(p_id uuid null, p_title, p_body, p_level, p_active, p_starts_at, p_ends_at, p_reason)` | | 만들기/수정. 제목 1~40자, 내용 500자 이하, `ends_at > starts_at`, 아니면 `bad_value` |
| `admin_set_announcement_active(p_id, p_active, p_reason)` | | 켜기/끄기 |
| `admin_delete_announcement(p_id, p_reason)` | | 삭제 |
| `admin_get_status()` | | `{ok, status:{maintenance, message}}` |
| `admin_set_maintenance(p_on bool, p_message text, p_reason)` | 안내 문구 200자 이하 | 점검 켜기/끄기 |
| `admin_list_listings()` | | 매물 `{rows:[{id,created_at,seller("닉네임 (학번)"),step,price}]}` |
| `admin_cancel_listing(p_listing uuid, p_reason)` | | 매물을 내리고 검을 판매자에게 돌려줌 (`cancel_listing`과 같은 처리, 관리자용) |

`admin_log.action` 값: `save_announcement` `announcement_active` `delete_announcement` `set_maintenance` `cancel_listing`

## 6. 관리자 로그인

- 관리자는 **학번 계정이 아니라 별도 이메일 + 긴 비밀번호 + 2단계 인증(TOTP)**.
- Supabase Auth의 MFA를 켠다. 관리자 함수는 `auth.jwt()->>'aal' = 'aal2'`일 때만 통과시키는 것을 권장 (`private.is_admin()` 안에서 같이 검사).
- `admins`에 넣는 일은 SQL Editor에서 사람이 직접 한다 (화면으로는 못 함). 첫 관리자는 반드시 이 방법.

## 7. 프론트 쪽 약속

- 모든 호출은 `src/admin/adminApi.ts` 한 곳을 거친다. 서버 함수가 아직 없는 동안은 같은 인터페이스의 모의(mock) 구현이 돌아간다. 서버가 준비되면 `VITE_ADMIN_MOCK=0`으로 바꾼다.
- 지급·회수·밴·삭제는 확인 창 + 사유 입력을 거친다. `p_request_id`는 화면에서 만든 uuid를 쓰고, 같은 확인 창이 열려 있는 동안은 재사용한다.

## 8. 서버 구현 (2026-12-19)

- SQL: `supabase/migrations/20261219000100_admin.sql`, Edge Function: `supabase/functions/admin-reset-pin`, `admin-delete-account`.
- 계약과 다른 점: 부스 id는 `uuid`가 아니라 정수입니다(`booths.id`가 serial). 관리자 계정은 게임 프로필이 없습니다.
- 점검 모드는 표의 트리거가 학생의 쓰기를 막습니다. 게임은 지금 일반 오류로 보여 주며, `maintenance` 안내 화면과 공지 배너는 인게임에 아직 없습니다.
- 관리자 로그인은 게임과 다른 저장 칸(`forge-admin-auth`)을 씁니다.
