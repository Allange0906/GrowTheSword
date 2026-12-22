import { supabase } from '../server/client';
import { getRaidState, raidHit, subscribeRaid, type RaidState } from '../server/api';
import { BOSSES } from './bosses';
import { RAID } from './config';
import type { HitResult, RaidSnapshot, RankEntry } from './types';

/**
 * 레이드 서버 연결. 보스 체력과 랭킹은 서버 것이고, 타격은 모아서 3초쯤마다 한 번에 보낸다.
 *   getSnapshot()  마지막으로 받은 상태
 *   hit()          타격 한 번을 모은다 (돌려주는 숫자는 연출용)
 *   connect()      레이드 탭을 보는 동안 서버와 맞춘다. 돌려주는 함수로 끊는다
 */
let st: RaidState | null = null;
let gotAt = 0;
let pending = 0;
let swordId = '';
let sending = false;

export function getSnapshot(): RaidSnapshot {
  const passed = Date.now() - gotAt;
  const r = st?.raid ?? null;
  const open = !!r && r.hp > 0 && r.ends_in_ms - passed > 0;
  const defeated = !!r && r.hp <= 0;
  // 닫혀 있으면 방금 끝난 보스, 아직 한 번도 안 열렸으면 다음 보스를 보여 준다
  const b = BOSSES[((r?.boss ?? st?.next_boss ?? 1) - 1) % BOSSES.length];
  const ranking: RankEntry[] = (st?.ranking ?? []).map((x) => ({ nick: x.nickname, damage: x.damage, me: x.me }));
  if (st?.my_rank && !ranking.some((x) => x.me)) {
    ranking.push({ nick: '내 순위', damage: st.my_damage, me: true, rank: st.my_rank });
  }
  return {
    boss: {
      id: b.id, name: b.name, img: b.img, glow: b.glow,
      maxHp: r?.max_hp ?? 0, hp: r?.hp ?? 0, endAt: r ? gotAt + r.ends_in_ms : 0,
    },
    open,
    defeated,
    lastHit: r?.last_hit ?? null,
    nextIn: st?.next_in_ms ? Math.max(0, st.next_in_ms - passed) : 0,
    myDamage: st?.my_damage ?? 0,
    ranking,
  };
}

// 데미지 이벤트 배수: 실제 계산은 서버(raid_hit)가 하고, 여기서는 화면에 뜨는 피해 숫자를 맞추려고 읽는다
let boost: { mul: number; from: number; until: number } | null = null;
async function refreshBoost() {
  const { data } = await supabase.from('game_config').select('raid_boost_mul,raid_boost_from,raid_boost_until').eq('id', 1).maybeSingle();
  boost = data?.raid_boost_from && data.raid_boost_until
    ? { mul: Number(data.raid_boost_mul), from: Date.parse(data.raid_boost_from), until: Date.parse(data.raid_boost_until) }
    : null;
}
const boostMul = () => (boost && Date.now() >= boost.from && Date.now() < boost.until ? boost.mul : 1);

async function refresh() {
  void refreshBoost();
  try {
    st = await getRaidState();
    gotAt = Date.now();
  } catch { /* 로그인 전이거나 연결이 끊김: 다음에 다시 */ }
}

async function flush() {
  if (sending || !pending || !swordId) return;
  sending = true;
  const n = Math.min(pending, 10);
  pending -= n;
  const r = await raidHit(swordId, n);
  sending = false;
  if (r.ok && st?.raid) {
    st.my_damage = r.my_damage;
    st.raid.hp = Math.min(st.raid.hp, r.hp);
    if (r.hp <= 0) void refresh();
  } else if (!r.ok) {
    pending = 0;
    if (r.error === 'raid_closed') void refresh();
  }
}

export function hit(id: string, swordLvl: number): HitResult {
  if (id !== swordId) { swordId = id; pending = 0; }
  pending += 1;
  const d = RAID.damage;
  const crit = Math.random() < d.critRate;
  const damage = Math.round((d.base + swordLvl * d.perStep) * (1 - d.spread + Math.random() * d.spread * 2) * (crit ? d.critMul : 1) * boostMul());
  return { damage, crit };
}

let watching = false;
let listening = false;
/** 방송 채널은 한 번만 연다. 탭을 오갈 때마다 닫고 열면, 닫히는 중인 채널이 다시 쓰여 끊길 수 있다 */
function listen() {
  if (listening) return;
  listening = true;
  let reloading = false;
  subscribeRaid((t) => {
    if (st?.raid?.id === t.id) {
      st.raid.hp = t.hp;
      if (watching && t.hp <= 0 && !st.raid.last_hit) void refresh();
    } else if (watching && !reloading) { // 새 레이드가 열렸다
      reloading = true;
      window.setTimeout(() => { reloading = false; void refresh(); }, Math.random() * 3000);
    }
  });
}

export function connect(): () => void {
  const jitter = () => 0.8 + Math.random() * 0.4; // 모두가 같은 순간에 보내지 않게
  watching = true;
  listen();
  void refresh();
  const send = window.setInterval(() => void flush(), RAID.flushMs * jitter());
  const poll = window.setInterval(() => void refresh(), RAID.refreshMs * jitter());
  return () => {
    watching = false;
    window.clearInterval(send);
    window.clearInterval(poll);
    void flush();
  };
}
