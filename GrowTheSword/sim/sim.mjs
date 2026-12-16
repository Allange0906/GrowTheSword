// 밸런스 시뮬레이션: node sim/sim.mjs [플레이어 수] [일수] [시드 수]
// 게임과 같은 표(src/game/balance.js)를 쓴다.
import * as B from '../src/game/balance.js';

export const seedRng = v => { seed = v; };
const N = +(process.argv[2] || 500), DAYS = +(process.argv[3] || 3.5), SEEDS = +(process.argv[4] || 4);
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.sqrt(.5); };

// 화로 상태: [가중치, 성공, 파괴, 비용, 판매, 대성공, 망치 시간(초)]. 정각 5분 청염 포함
const ST = {
  ember: [.15, .75, 0, .5, 1.32, 1, .5], steady: [.33, 1, 1, 1, 1.12, 1, .48], blaze: [.25, 1.12, 1, 1.3, 1, 1, .45],
  overheat: [.12, 1.25, 2, 1, .85, 1, .4], blue: [.11, 1.4, 1, 2, 1.3, 1.5, .4], black: [.04, .85, .5, 1, 1, 3, .48],
};
const SK = Object.keys(ST), SW = SK.map(k => ST[k][0]);
const drawSt = () => { let r = rnd(), a = 0; for (let i = 0; i < SK.length; i++) { a += SW[i]; if (r < a) return ST[SK[i]]; } return ST.steady; };
const pickJump = () => { let r = rnd(), a = 0; for (const [j, p] of B.JUMPS) { a += p; if (r < a) return j; } return 2; };
const GAP = 0.7; // 사람이 다시 누르기까지 (초)
const LIST = 1.1; // 판매 배율 (감정 ×1.03 안팎 + 낮은 열기 보너스, 시장 등록 섞어서)
const LO0 = B.KSTART[4], HI0 = B.KSTART[14], K20 = B.KSTART[19];

// marks: 이 시각(초)마다 {최고 단계, 순자산(GOLD + 장착 검 원가)}을 기록한다. reachT[s] = 처음 s에 닿은 시각
export function play(hours, farmT, marks = []) {
  let t = 0, T = hours * 3600, gold = B.START_GOLD, main = 0, best = 0, reached = false, ticket = 0, cLo = 0, cHi = 0, attempts = 0, farmA = 0, reachAt = -1;
  let nDes = 0, nCL = 0, nCH = 0, nTk = 0;const reachT = new Array(B.MAXS + 1).fill(-1), snaps = [];let mi = 0;
  reachT[0] = 0;
  const mark = () => { while (mi < marks.length && t >= marks[mi]) { snaps.push({ best, worth: gold + B.price(main) }); mi++; } };
  // 검 하나를 한 번 친다. 결과 단계(-1 = 파괴, null = 돈 없음)
  function hit(s, isMain) {
    const st = drawSt(); const c = Math.max(1, Math.round(B.cost(s) * st[3]));
    if (gold < c) return null;
    gold -= c; t += st[6] + GAP; attempts++; if (!isMain) farmA++;
    if (rnd() < Math.min(.99, B.P[s] * st[1])) {
      let up = 1; const cr = Math.min(1, B.CRIT(s) * st[5]);
      if (cr > 0 && rnd() < cr) { const to = Math.min(B.CRIT_CAP, s + pickJump()); if (to - s >= 2) up = to - s; }
      return Math.min(B.MAXS, s + up);
    }
    if (B.DRATE(s) > 0 && rnd() < B.DRATE(s) * st[2]) { if (isMain && ticket) { ticket--; return s; } return -1; }
    if (B.DROP(s) > 0 && rnd() < B.DROP(s)) {
      // 부적: 75% 확률로 막고 사라진다. 막지 못하면 남는다
      if (isMain && s < HI0 && cLo && rnd() < B.CHARM_RATE) { cLo--; return s; }
      if (isMain && s >= HI0 && cHi && rnd() < B.CHARM_RATE) { cHi--; return s; }
      return s - 1;
    }
    return s;
  }
  const sellList = s => { gold += B.price(s) * LIST; t += 2; };
  while (t < T) {
    if (main < B.QUICK_TO && reached && gold >= B.QUICK_FEE) { gold -= B.QUICK_FEE; main = B.QUICK_TO; t += 2; }
    // 보험: 여유가 있으면 방지권 1장, 부적 2개를 들고 간다 (개수 제한 없음)
    const c = B.cost(main);
    if (main >= HI0 && !ticket && gold > B.TICKET(main) + 60 * c) { gold -= B.TICKET(main); ticket = 1; nTk++; }
    if (main >= 30 && main < HI0 && cLo < 2 && gold > B.CHARM_LO(main) + 60 * c) { gold -= B.CHARM_LO(main); cLo++; nCL++; }
    if (main >= HI0 && cHi < 2 && gold > B.CHARM_HI(main) + 80 * c) { gold -= B.CHARM_HI(main); cHi++; nCH++; }
    mark();
    const r = hit(main, true);
    if (r === null) {
      // 돈이 없다: 낮은 검이면 팔고 새로, 높은 검이면 보관해 두고 부업 검을 만들어 판다
      if (main < farmT + 6) { if (main <= 0) { gold += 50; t += 1.5; continue; } sellList(main); main = 0; continue; }
      const need = 120 * c * 1.3;
      let f = 0, guard = 0;
      while (gold < need && t < T && guard++ < 200000) {
        if (f < B.QUICK_TO && reached && gold >= B.QUICK_FEE) { gold -= B.QUICK_FEE; f = B.QUICK_TO; t += 2; }
        const q = hit(f, false);
        if (q === null) { if (f <= 0) { gold += 50; t += 1.5; continue; } sellList(f); f = 0; continue; }
        f = q < 0 ? 0 : q;
        if (f >= farmT) { sellList(f); f = 0; }
      }
      continue;
    }
    if (r < 0) { nDes++; main = 0; continue; }
    main = r; if (main >= B.QUICK_TO) reached = true;
    if (main > best) { for (let k = best + 1; k <= main; k++) if (reachT[k] < 0) reachT[k] = t; best = main; }
    if (main >= B.MAXS) { reachAt = t; break; }
  }
  while (mi < marks.length) { snaps.push({ best, worth: gold + B.price(main) }); mi++; }
  return { best, reachAt, attempts, farmA, gold, nDes, nCL, nCH, nTk, reachT, snaps };
}

if (import.meta.url.endsWith('/sim.mjs') && process.argv[1] && process.argv[1].endsWith('sim.mjs')) {
// 플레이 시간: 하루 접속 시간이 사람마다 다르다 (로그정규, 중앙 40분/일, 상위 1%는 하루 6~7시간)
function cohort(farmT) {
  const out = [];
  for (let i = 0; i < N; i++) { const perDay = Math.min(10, (40 / 60) * Math.exp(.95 * gauss())); out.push({ h: perDay * DAYS, ...play(perDay * DAYS, farmT) }); }
  return out;
}
const farmT = +(process.env.FARM || B.KSTART[14]); // 부업 검은 +42까지 만들어 판다
const res = [];
for (let sd = 0; sd < SEEDS; sd++) { seed = 1000 + sd * 7919; res.push(cohort(farmT)); }
const all = res.flat();
const reach = res.map(r => r.filter(x => x.best >= B.MAXS).length);
const pct = q => { const b = all.map(x => x.best).sort((a, b) => a - b); return b[Math.floor(b.length * q)]; };
const cnt = s => (all.filter(x => x.best >= s).length / SEEDS).toFixed(1);
console.log(`${N}명 · ${DAYS}일 · 시드 ${SEEDS}개 · 부업 +${farmT}`);
console.log(`+${B.MAXS} 도달 (시드별): ${reach.join(', ')}  평균 ${(reach.reduce((a, b) => a + b, 0) / SEEDS).toFixed(2)}명`);
console.log(`최고 단계: 중앙 +${pct(.5)} / 상위 10% +${pct(.9)} / 상위 1% +${pct(.99)}`);
console.log(`도달 인원(평균): +27 ${cnt(27)} · +42 ${cnt(42)} · +67 ${cnt(67)} · +90 ${cnt(90)}`);
const winners = all.filter(x => x.reachAt >= 0).map(x => `${(x.reachAt / 3600).toFixed(1)}h (시도 ${x.attempts}, 부업 ${x.farmA}, 부적 ${x.nCL}/${x.nCH}, 방지권 ${x.nTk}, 파괴 ${x.nDes})`);
console.log('도달자:', winners.slice(0, 6).join(' | ') || '없음');
}
