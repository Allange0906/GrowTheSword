// src/game/balance.js의 밸런스 표를 읽어 DB에 넣는 SQL(supabase/seed/balance.sql)을 만든다.
// 밸런스를 고칠 때마다 다시 실행해서 SQL Editor에 붙여 넣는다.
//
//   node supabase/scripts/gen-balance-sql.mjs
//
// 저장소 맨 위 폴더에서 실행한다. 화로 상태 배율(furnace_states)은 이 파일이 아니라
// supabase/migrations/20261216000200_game_config.sql에 있다.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const B = await import(pathToFileURL(join(root, 'GrowTheSword', 'src', 'game', 'balance.js')).href);

const rows = [];
for (let s = 0; s <= B.MAXS; s++) {
  const p = B.P[s], d = B.DRATE(s), dr = B.DROP(s), c = B.CRIT(s);
  for (const [k, v] of Object.entries({ p, d, dr, c })) {
    if (!Number.isFinite(v)) throw new Error(`step ${s}: ${k} is not finite`);
  }
  const cost = B.COST[s], price = B.PRICE[s];
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(price)) throw new Error(`step ${s}: cost/price too large`);
  rows.push(`  (${s}, ${p}, ${d}, ${dr}, ${c}, ${cost}, ${price})`);
}

const K20 = B.KSTART[19];
const sql = `-- balance.js에서 자동으로 만든 파일입니다. 직접 고치지 마세요.
-- 다시 만들려면: node supabase/scripts/gen-balance-sql.mjs
-- 먼저 migrations를 모두 적용한 뒤 SQL Editor에서 실행합니다. 여러 번 실행해도 됩니다.

insert into balance_steps (step, p_success, p_destroy, p_drop, p_crit, cost, price) values
${rows.join(',\n')}
on conflict (step) do update set
  p_success = excluded.p_success, p_destroy = excluded.p_destroy, p_drop = excluded.p_drop,
  p_crit = excluded.p_crit, cost = excluded.cost, price = excluded.price;

-- 판매·상점·화로 설정 칸(engrave_price, top_tier_step 등)은 20261216000500, 20261216000700 마이그레이션을 적용한 뒤에 있다.
-- 파괴 방지권은 모든 단계(+1부터 최고 단계까지)에서 듣는다.
insert into game_config (id, max_step, quick_to, quick_fee, crit_cap, ticket_from, ticket_to, charm_rate, jumps,
                         engrave_price, mega_price, log_price, water_price,
                         top_tier_step, log_cd_ms, water_cd_ms, bellows_cd_ms) values
  (1, ${B.MAXS}, ${B.QUICK_TO}, ${B.QUICK_FEE}, ${B.CRIT_CAP}, 1, ${B.MAXS}, ${B.CHARM_RATE}, '${JSON.stringify(B.JUMPS)}',
   ${B.ENGRAVE_PRICE}, ${B.MEGA_PRICE}, ${B.LOG_PRICE}, ${B.WATER_PRICE},
   ${K20}, ${B.LOG_CD}, ${B.WATER_CD}, ${B.BELLOWS_CD})
on conflict (id) do update set
  max_step = excluded.max_step, quick_to = excluded.quick_to, quick_fee = excluded.quick_fee,
  crit_cap = excluded.crit_cap, ticket_from = excluded.ticket_from, ticket_to = excluded.ticket_to,
  charm_rate = excluded.charm_rate, jumps = excluded.jumps,
  engrave_price = excluded.engrave_price, mega_price = excluded.mega_price,
  log_price = excluded.log_price, water_price = excluded.water_price,
  top_tier_step = excluded.top_tier_step, log_cd_ms = excluded.log_cd_ms,
  water_cd_ms = excluded.water_cd_ms, bellows_cd_ms = excluded.bellows_cd_ms;
`;

const out = join(root, 'supabase', 'seed');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'balance.sql'), sql);
console.log(`balance_steps ${rows.length}줄, game_config 1줄 -> supabase/seed/balance.sql`);
