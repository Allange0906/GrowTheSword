import { BOSSES } from './bosses';
import { MOCK_NICKS, RAID } from './config';
import { myNick } from './inventory';
import type { HitResult, RaidSnapshot, RankEntry } from './types';

/**
 * 레이드 API 경계. 지금은 **목(mock) 구현**이라 이 브라우저 안에서만 돈다.
 * 백엔드가 생기면 아래 세 함수의 안쪽만 supabase 호출로 바꾸면 화면은 그대로 쓴다.
 *   getSnapshot()      현재 보스·다른 플레이어·랭킹을 읽는다
 *   hit(swordLvl)      내 타격을 보낸다. 피해는 서버가 계산해 돌려준다 (프론트 계산은 목 전용)
 */

const KEY = 'raid-mock-v2';

interface MockState {
  /** BOSSES에서 지금 보스의 자리 (0~3) */
  idx: number;
  /** 보스가 끝난(처치·시간종료) 시각. 진행 중이면 0 */
  overAt: number;
  endAt: number;
  hp: number;
  myDamage: number;
  others: { nick: string; damage: number }[];
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const ri = (a: number, b: number) => Math.floor(rnd(a, b + 1));

function fresh(idx: number): MockState {
  const b = BOSSES[idx];
  return {
    idx,
    overAt: 0,
    endAt: Date.now() + b.durationMs,
    hp: b.maxHp,
    myDamage: 0,
    others: MOCK_NICKS.slice(0, 9).map((nick) => ({ nick, damage: ri(500, 4000) })),
  };
}

function load(): MockState {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null') as MockState | null;
    if (o && BOSSES[o.idx]) return o;
  } catch { /* 새로 시작 */ }
  return fresh(0);
}

let st: MockState = load();
const bossOf = () => BOSSES[st.idx];
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* 무시 */ } };

// 다른 플레이어가 치는 모습: 호출될 때마다 지난 시간만큼 HP를 깎는다 (타이머를 따로 두지 않는다)
let lastTick = Date.now();
/** 끝난 보스를 정리하고, 쉬는 시간이 지나면 다음 보스로 넘긴다 */
function rotate(now: number) {
  if (!st.overAt && (st.hp <= 0 || now >= st.endAt)) { st.overAt = now; persist(); }
  if (st.overAt && now - st.overAt >= RAID.intermissionMs) {
    st = fresh((st.idx + 1) % BOSSES.length);
    lastTick = now;
    persist();
  }
}

function advanceOthers() {
  const now = Date.now();
  rotate(now);
  if (st.overAt) return;
  const n = Math.floor((now - lastTick) / RAID.others.tickMs);
  if (n <= 0) return;
  lastTick += n * RAID.others.tickMs;
  for (let i = 0; i < Math.min(n, 40) && st.hp > 0; i++) {
    const o = st.others[ri(0, st.others.length - 1)];
    const d = Math.min(st.hp, ri(RAID.others.dmgMin, RAID.others.dmgMax));
    o.damage += d;
    st.hp -= d;
  }
  persist();
}

function ranking(): RankEntry[] {
  const all: RankEntry[] = [
    ...st.others.map((o) => ({ nick: o.nick, damage: o.damage })),
    { nick: myNick(), damage: st.myDamage, me: true },
  ];
  return all.sort((a, b) => b.damage - a.damage);
}

export function getSnapshot(): RaidSnapshot {
  advanceOthers();
  const b = bossOf();
  return {
    boss: { id: b.id, name: b.name, img: b.img, glow: b.glow, maxHp: b.maxHp, hp: st.hp, endAt: st.endAt },
    nextIn: st.overAt ? Math.max(0, RAID.intermissionMs - (Date.now() - st.overAt)) : 0,
    myDamage: st.myDamage,
    ranking: ranking(),
  };
}

export function hit(swordLvl: number): HitResult {
  advanceOthers();
  if (st.overAt) return { damage: 0, crit: false, snapshot: getSnapshot() };
  const d = RAID.damage;
  const crit = Math.random() < d.critRate;
  let damage = Math.round((d.base + swordLvl * d.perStep) * rnd(1 - d.spread, 1 + d.spread) * (crit ? d.critMul : 1));
  damage = Math.max(0, Math.min(st.hp, damage));
  st.hp -= damage;
  st.myDamage += damage;
  rotate(Date.now());
  persist();
  return { damage, crit, snapshot: getSnapshot() };
}

/** 테스트용: 보스를 처음(1번)부터 새로 시작한다 */
export function resetMock(): RaidSnapshot {
  st = fresh(0);
  lastTick = Date.now();
  persist();
  return getSnapshot();
}
