// 밸런스 시뮬레이션: node sim/sim.mjs [players] [days] [seeds]
// 게임과 같은 표(src/game/balance.js)를 쓴다. 목표: 500명, 3~4일에 +20 L 1~2명.
import * as B from '../src/game/balance.js';

const N = +(process.argv[2] || 500), DAYS = +(process.argv[3] || 3.5), SEEDS = +(process.argv[4] || 4);
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.sqrt(.5); };

// 화로 상태: [가중치, 성공, 파괴, 비용, 판매, 대성공, 망치 시간(초)] — 정각 5분 청염 포함
const ST = {
  ember: [.15, .75, 0, .5, 1.2, 1, 1.5], steady: [.33, 1, 1, 1, 1, 1, 1.2], blaze: [.25, 1.12, 1, 1.3, 1, 1, .8],
  overheat: [.12, 1.25, 2, 1, .85, 1, .5], blue: [.11, 1.4, 1, 2, 1.3, 1.5, .5], black: [.04, .85, .5, 1, 1, 3, 1.2],
};
const SK = Object.keys(ST), SW = SK.map(k => ST[k][0]);
const drawSt = () => { let r = rnd(), a = 0; for (let i = 0; i < SK.length; i++) { a += SW[i]; if (r < a) return ST[SK[i]]; } return ST.steady; };
const pickJump = () => { let r = rnd(), a = 0; for (const [j, p] of B.JUMPS) { a += p; if (r < a) return j; } return 2; };
const GAP = 0.9; // 사람이 다시 누르기까지 (초)
const LIST = 1.3; // 시장 등록 배율 (빨리 팔리게 1.3 안팎)

function play(hours, farmT) {
  const band = [0,0,0,0,0];let nDes=0,nSell=0,nBroke=0,nCH=0,nCL=0,nTk=0,nCrit=0;let t = 0, T = hours * 3600, gold = B.START_GOLD, main = 0, best = 0, reached5 = false, ticket = 0, cLo = 0, cHi = 0, attempts = 0, farmA = 0, reachAt = -1;
  const k20 = B.KSTART[19];
  // 검 하나를 한 번 친다. 결과 스텝(-1 = 파괴)
  function hit(s, isMain) {
    const st = drawSt(); const c = Math.max(1, Math.round(B.cost(s) * st[3]));
    if (gold < c) return null;
    gold -= c; t += st[6] + GAP; attempts++; if (!isMain) farmA++; else band[Math.min(4,Math.floor((B.kangOf(s)-1)/5)+(B.kangOf(s)>=20?1:0))]++;
    const p = Math.min(.99, B.P[s] * st[1]);
    if (rnd() < p) {
      let up = 1; const cr = Math.min(1, B.CRIT(s) * st[5]);
      if (cr > 0 && rnd() < cr) { const to = Math.min(B.CRIT_CAP, s + pickJump()); if (to - s >= 2) { up = to - s; if (isMain) nCrit++; } }
      return Math.min(B.MAXS, s + up);
    }
    if (rnd() < B.DRATE(s) * st[2]) { if (isMain && ticket && B.kangOf(s) >= 15) { ticket--; return s; } return -1; }
    if (rnd() < B.DROP(s)) {
      const k = B.kangOf(s);
      if (isMain && k >= 5 && k < 15 && cLo) { cLo--; return s; }
      if (isMain && k >= 15 && cHi) { cHi--; return s; }
      return s - 1;
    }
    return s;
  }
  const sellList = s => { gold += B.price(s) * LIST; t += 2; };
  while (t < T) {
    if (main < B.QUICK_TO && reached5 && gold >= B.QUICK_FEE) { gold -= B.QUICK_FEE; main = B.QUICK_TO; t += 2; }
    const k = B.kangOf(main);
    // 보험 구매
    if (k >= 15 && k < 20 && !ticket && gold > B.TICKET(main) + 40 * B.cost(main)) { gold -= B.TICKET(main); ticket = 1; nTk++; }
    if ((k === 19 || (k === 20 && B.gradeOf(main) >= 25)) && cHi < 1 && gold > B.CHARM_HI(main) + 150 * B.cost(main)) { gold -= B.CHARM_HI(main); cHi++; nCH++; }
    if (k >= 13 && k < 15 && cLo < 1 && gold > B.CHARM_LO(main) + 150 * B.cost(main)) { gold -= B.CHARM_LO(main); cLo++; nCL++; }
    const r = hit(main, true);
    if (r === null) {
      // 돈이 없다: 낮은 검이면 팔고 새로, 높은 검이면 보관해 두고 부업 검으로 돈을 번다
      if (main < farmT + 3) { nBroke++; if (main <= 0) { gold += 50; t += 1.5; continue; } sellList(main); main = 0; continue; }
      const need = 120 * B.cost(main) * 1.3;
      let f = 0, guard = 0;
      while (gold < need && t < T && guard++ < 200000) {
        if (f < B.QUICK_TO && reached5 && gold >= B.QUICK_FEE) { gold -= B.QUICK_FEE; f = B.QUICK_TO; t += 2; }
        const q = hit(f, false);
        if (q === null) { if (f <= 0) { gold += 50; t += 1.5; continue; } sellList(f); f = 0; continue; }
        f = q < 0 ? 0 : q;
        if (f >= farmT) { sellList(f); f = 0; }
      }
      continue;
    }
    if (r < 0) { nDes++; main = 0; continue; }
    main = r; if (main >= B.QUICK_TO) reached5 = true;
    if (main > best) best = main;
    if (main >= B.MAXS) { reachAt = t; break; }
  }
  return { best, reachAt, attempts, farmA, gold, band, nDes, nBroke, nCH, nCL, nTk, nCrit };
}

// 플레이 시간: 하루 평균 접속 시간이 사람마다 다르다 (로그정규, 중앙 40분/일, 상위 1%는 하루 6~7시간)
function cohort(farmT) {
  const out = [];
  for (let i = 0; i < N; i++) { const perDay = Math.min(10, (40 / 60) * Math.exp(.95 * gauss())); out.push({ h: perDay * DAYS, ...play(perDay * DAYS, farmT) }); }
  return out;
}
const farmT = +(process.env.FARM || B.stepOf(15, 1)); // 부업 검은 +15 I까지 만들어 판다
const res = [];
for (let sd = 0; sd < SEEDS; sd++) { seed = 1000 + sd * 7919; res.push(cohort(farmT)); }
const all = res.flat();
const reach = res.map(r => r.filter(x => x.best >= B.MAXS).length);
const pct = q => { const b = all.map(x => x.best).sort((a, b) => a - b); return b[Math.floor(b.length * q)]; };
const lab = s => `+${B.kangOf(s)} ${B.roman(B.gradeOf(s))}`;
console.log(`players=${N} days=${DAYS} seeds=${SEEDS} farm→${lab(farmT)}`);
console.log('+20 L 도달 수 (시드별):', reach.join(', '), ' 평균', (reach.reduce((a, b) => a + b, 0) / SEEDS).toFixed(2));
console.log('최고 단계 분포: 중앙', lab(pct(.5)), '/ 상위10%', lab(pct(.9)), '/ 상위1%', lab(pct(.99)), '/ 최고', lab(Math.max(...all.map(x => x.best))));
const k20 = all.filter(x => x.best >= B.KSTART[19]).length / SEEDS, k15 = all.filter(x => x.best >= B.KSTART[14]).length / SEEDS, k10 = all.filter(x => x.best >= B.KSTART[9]).length / SEEDS;
console.log(`+10 도달 ${k10.toFixed(1)}명 · +15 도달 ${k15.toFixed(1)}명 · +20 도달 ${k20.toFixed(1)}명 (평균, ${N}명 중)`);
const winners = all.filter(x => x.reachAt >= 0).map(x => `${(x.reachAt / 3600).toFixed(1)}h/${x.h.toFixed(1)}h (시도 ${x.attempts}, 부업 ${x.farmA}, 부적 ${x.nCL}/${x.nCH}, 방지권 ${x.nTk}, 파괴 ${x.nDes}, 대성공 ${x.nCrit}, band ${x.band})`);
console.log('도달자:', winners.slice(0, 10).join(' | ') || '없음');
const top = all.sort((a, b) => b.h - a.h).slice(0, 8).map(x => `${x.h.toFixed(0)}h→${lab(x.best)}`);
console.log('가장 오래 한 사람들:', top.join(', '));

const tp=all.slice(0,20);const avg=i=>Math.round(tp.reduce((a,x)=>a+x.band[i],0)/tp.length);
console.log('상위 20명 평균 시도: +1~5',avg(0),'+6~10',avg(1),'+11~15',avg(2),'+16~19',avg(3),'+20',avg(4),'부업',Math.round(tp.reduce((a,x)=>a+x.farmA,0)/tp.length));
console.log('상위20 파괴',Math.round(tp.reduce((a,x)=>a+x.nDes,0)/20),'돈없음',Math.round(tp.reduce((a,x)=>a+x.nBroke,0)/20));
if (process.env.DBG) { const m = all.slice().sort((a, b) => a.h - b.h)[Math.floor(all.length / 2)]; console.log('중앙 플레이어', m.h.toFixed(1) + 'h', JSON.stringify(m)); }
