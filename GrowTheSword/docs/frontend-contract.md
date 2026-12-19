# 프런트 연결 명세 (가입 화면 규칙과 서버 함수)

프런트는 DB를 **읽기만** 하고, 골드·검·아이템을 바꾸는 일은 모두 아래 함수(`supabase.rpc`)로 요청합니다. 결과 판정(확률, 감정가)은 서버가 하고, 프런트는 돌려받은 값으로 연출만 합니다.

> 아래 호출은 이미 `src/server/`에 함수로 만들어 두었습니다. `engine.ts`에서는 `supabase`를 직접 부르지 말고 `src/server/api.ts`의 함수(`enhance()`, `sellEquipped()`, `getProfile()`, `subscribeFurnace()` 등)를, 가입 화면은 `src/server/auth.ts`를 쓰세요. 이 문서의 코드 예시는 각 함수가 안에서 하는 일입니다. `src/server`를 import하면 `.env`가 없을 때 오류가 납니다(`.env.example` 참고).

## 1. 설정

```
npm i @supabase/supabase-js
```

`.env`(저장소에 올리지 않음)에는 이 두 줄만 넣습니다. `secret`, `service_role` 키는 절대 넣지 않습니다.

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

```ts
import { createClient } from '@supabase/supabase-js'
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true } }  // 세션을 기기에 저장, 로그아웃 버튼 없음
)
```

## 2. 가입 화면 규칙

입력은 **학번, PIN, 닉네임** 세 가지입니다. 이름(실명) 칸은 없앱니다.

| 항목 | 규칙 |
|---|---|
| 학번 | 숫자 5자리. 학년(1~3) + 반(2자리, 01~99) + 번호(2자리, 01~99). 예: 20306. 서버가 같은 형식을 검사한다 |
| PIN | 숫자 6자리. 111111, 123456 같은 쉬운 값은 화면에서 막는다 |
| 닉네임 | 2~10자. 중복 불가. `나`, `관리자`, `운영자`, `admin`은 쓸 수 없다 |

가입:

```ts
const { data, error } = await supabase.auth.signUp({
  email: `${studentId}@forge.local`,   // 학번을 이메일 모양으로 바꾼 내부 계정. 화면에는 보이지 않는다
  password: pin,
  options: { data: { nickname } },
})
```

로그인(앱을 열 때 세션이 있으면 자동 로그인이라 따로 부를 일이 거의 없음):

```ts
await supabase.auth.signInWithPassword({ email: `${studentId}@forge.local`, password: pin })
```

- 가입 전에 닉네임 확인: `supabase.rpc('nickname_available', { nick })` → `true`/`false`. 로그인 전에도 부를 수 있다.
- 가입에 성공하면 프로필(골드 3000)과 +0 검 한 자루가 서버에서 자동으로 만들어진다.
- 오류: 이미 쓰는 학번이면 `User already registered`, 닉네임이 겹치거나 규칙에 어긋나면 `Database error saving new user`로 온다. 일반 오류 문구로 바꿔 보여 준다.

## 3. 읽기

로그인한 뒤 본인 데이터만 읽을 수 있습니다.

```ts
supabase.from('profiles').select('*').single()                         // 골드, 아이템, 통계
supabase.from('swords').select('*').eq('is_equipped', true).single()   // 장착한 검 (step 0~116)
supabase.from('furnace').select('*').single()                          // 공용 화로
supabase.from('feed').select('id,kind,message,created_at').order('id', { ascending: false }).limit(30)
supabase.from('balance_steps').select('*')                              // 확률·비용·판매가 표 (화면 표시용)
supabase.from('game_config').select('*').single()
supabase.from('furnace_states').select('*')
```

쓰기(`insert`, `update`, `delete`)는 모두 거절됩니다.

## 4. 함수

모두 `const { data, error } = await supabase.rpc('이름', 인자)` 형태입니다. 규칙에 막힌 경우는 `error`가 아니라 `data.ok === false`와 `data.error`로 옵니다. `error`는 로그인이 풀렸거나 서버 문제일 때만 옵니다.

| 함수 | 인자 | 성공 시 `data` |
|---|---|---|
| `enhance()` | 없음 | `result`(`up`, `stay`, `charm`, `down`, `saved`, `destroy`), `from`, `to`, `up`, `crit`, `cost`, `gold`, `swing_ms`, `charm_key`, `miss`, `ticket`, `charm_lo`, `charm_hi` |
| `quick_forge()` | 없음 | `from`, `to`, `cost`, `gold` |
| `sell_equipped()` | 없음 | `step`, `base`(기준가), `kind`(`jackpot`, `cheap`, `normal`), `mult`, `got`, `gold` |
| `job()` | 없음 | `pay`, `gold` |
| `shop_buy(p_item, p_text)` | `p_item`: `charmLo`, `charmHi`, `ticket`, `engrave`. `p_text`: 각인 이름(8자 이내) 또는 확성기 메시지(30자 이내), 나머지는 생략 | `item`, `price`, `gold`, `charm_lo`, `charm_hi`, `ticket` |
| `finish_tutorial()` | 없음 | `ok` |
| `furnace_action(p_kind)` | `bellows`(풀무질, 무료, 60초), `log`(장작, 2,000G, 30초), `water`(물, 1,000G, 3분) | `kind`, `gold`, `heat`, `fuel`, `state` |
| `claim_aid()` | 없음 | `added`, `gold` (지원금. 조건은 `checkAid()`와 같음) |
| `sell_stored(p_sword_id)` | 보관함 검의 id | `sell_equipped`와 같음 (검은 사라짐) |
| `equip(p_sword_id)` | 보관함 검의 id | `sword_id`, `step` |
| `list_sword(p_sword_id, p_mult)` | 검 id, 배율 1.10~1.40 | `listing_id`, `step`, `price`, `mult` (장착한 검을 올리면 새 +0 검이 장착됨) |
| `cancel_listing(p_listing_id)` | 매물 id | `sword_id` |
| `buy_listing(p_listing_id)` | 매물 id | `sword_id`, `step`, `engraved_name`, `price`, `seller`, `gold` |
| `nickname_available(nick)` | 닉네임 | `true`/`false` |

`data.error` 값:

| 값 | 뜻 |
|---|---|
| `banned` | 정지된 계정 |
| `no_sword` | 장착한 검이 없음 |
| `no_gold` | 골드 부족 |
| `too_fast` | 너무 빠른 연타 (강화는 강화 시간의 70% 미만, 알바와 판매는 1초 미만). 판매(`sell_equipped`, `sell_stored`)는 마지막 판매로부터 1초 안에 다시 부르면 이 오류가 온다. 화면에서는 판매 버튼을 누른 뒤 1초 동안 잠가 두면 된다 |
| `max` | 최고 단계 |
| `use_quick_forge` | 낮은 검은 빠른 단조로 올려야 함 |
| `not_available` | 빠른 단조를 쓸 수 없음 |
| `step_too_low` | 각인은 +27 이상 검만 |
| `bad_text` | 각인 글자 수 오류 |
| `unknown_item` | 모르는 상품 |
| `cooldown` | 쿨다운 중. 화로 조작은 `left_ms`(남은 밀리초)도 온다 |
| `keep_reserve` | 장작·물을 사면 강화비가 모자라짐. `reserve`(남겨야 할 골드)가 같이 온다 |
| `unknown_action` | 모르는 화로 조작 |
| `not_needed` | 지원금 조건이 아님 |
| `listed` | 판매 등록 중인 검 |
| `bad_mult` | 배율이 1.10~1.40이 아님 |
| `too_many` | 매물이 이미 5개 |
| `slots_full` | 칸이 가득 참 (장착 1 + 보관 4). 구매와 취소 때 |
| `gone` | 매물이 이미 팔렸거나 취소됨 |
| `own_listing` | 내 매물은 살 수 없음 |

장터 읽기: 매물 목록은 `market_listings` 뷰(`id`, `step`, `engraved_name`, `price`, `mult`, `seller_nickname`, `created_at`), 최근 체결은 `recent_trades` 뷰, 내 매물은 `listings`, 내 검 전체는 `swords`(`is_listed`가 true면 등록 중)입니다. 매물이 팔렸는지는 목록을 주기적으로(예: 몇 초마다) 다시 읽어서 알아내며, 지금은 푸시 알림이 없습니다. 예전 프런트의 "가짜 구매자가 30~90초 뒤에 사 감"은 없어졌고, 다른 플레이어가 살 때만 팔립니다.

연출 메모:

- `enhance()`는 결과를 이미 정해서 돌려줍니다. 망치질 애니메이션을 돌린 뒤 `to`, `result`대로 보여 주면 됩니다. 응답을 기다리는 동안 버튼을 잠급니다.
- 서버의 `gold`, `ticket`, `charm_lo`, `charm_hi`가 항상 정답입니다. 화면의 값을 이 값으로 덮어씁니다.
- 판매 확인 창(+21 이상)은 프런트에서 띄우고, 확인하면 `sell_equipped()`를 부릅니다.

## 5. 아직 없는 것

레이드는 서버 함수가 아직 없어서 지금 방식으로 둡니다.

## 랭킹

`supabase.rpc('get_ranking', { p_mode: 'step' | 'gold', p_limit: 50 })`

- `p_mode`: `step`(최고 강화 단계 순, 같으면 골드 순), `gold`(골드 순, 같으면 단계 순). 기본 `step`, `p_limit`은 1~100(기본 50)입니다.
- 반환: `{ mode, total, updated_at, top: [{ rank, nickname, step, gold, engraved_name, me }], me: { rank, nickname, step, gold, engraved_name } }`
- `total`은 전체 인원, `me`는 내 순위 줄입니다(순위가 `top` 밖이어도 옵니다). `step`은 +0~+116 단계입니다.
- 서버가 10초마다 계산하므로 `updated_at`이 최대 10초 전일 수 있습니다. 랭킹 탭을 열 때와 탭을 바꿀 때만 부르고, 그 이상 자주 부를 필요는 없습니다.
- 가입한 지 10초가 안 되면 `me`가 `null`입니다.
- 이전 `rankings` 뷰는 없어졌습니다. 직접 읽지 마세요.

## 6. 화로 (서버가 계산)

화로는 서버가 2초마다 계산합니다. 프런트의 `stepFurnace()`, `startEvent()`, `fakeAction()`(가짜 플레이어)은 쓰지 않고 서버 값을 보여 주기만 합니다.

- 처음 읽기: `supabase.from('furnace').select('*').single()` → `heat`, `fuel`, `state`, `event`, `pending_event`
- 실시간 갱신: Realtime **Broadcast** 채널 `furnace`, 이벤트 `tick`을 구독합니다. 2초마다 `{ heat, fuel, state, event, pending }`이 옵니다.

```ts
supabase.channel('furnace').on('broadcast', { event: 'tick' }, ({ payload }) => { /* heat, fuel, state 반영 */ }).subscribe()
```

- 열기와 연료 사이의 보간(화면 색 등)은 프런트에서 계속하되, 목표값은 서버 값입니다.
- 화로 상태 소식(`화로가 ○○ 상태가 되었습니다`, `잠시 뒤 청염이 시작됩니다`, NPC 장작)은 `feed`에 `kind = 'sys'`로 들어옵니다.
- 매 시 0~4분은 청염(`golden_hour`)입니다. 시간은 한국 시간 기준입니다.
- 강화 시간은 `enhance()`가 돌려주는 `swing_ms`(0.4~0.5초)를 따르세요. 판매가 배율은 청염 ×1.3, 과열 ×0.85, 그 밖에는 열기가 낮을수록 높습니다(`sell_equipped`의 `base`가 이미 반영된 값).
- 파괴 방지권은 모든 단계에서 듣습니다.

## 나뭇가지 판매 금지

+0~+2(`game_config.sell_min_step` 미만)는 `sell_equipped`, `sell_stored`, `list_sword`가 `not_sellable`로 거절합니다. `equip`은 교체할 때 장착돼 있던 +0 검을 버립니다.

## 위로 공지

확성기는 없앴습니다. +80 이상 검이 깨지면 `feed`에 `kind = 'broke'` 줄이 생깁니다. `get_breaks()`로 최근 10분 목록을 읽고, `condole(p_broken_id)`로 1G를 보냅니다(한 검에 한 사람당 한 번, 오류 `already_sent`, `own_break`, `gone`, `no_gold`).

## 레이드

`raid_state()`로 상태를 읽고 `raid_hit(p_sword_id, p_count)`로 모은 타격을 보냅니다(오류 `raid_closed`, `no_sword`, `banned`). 체력 방송은 Realtime `raid` 채널의 `tick` 이벤트입니다. 연결 코드는 `src/raid/raidApi.ts`에 있습니다.
