// 밸런스 시뮬레이션: node sim/sim.mjs [플레이어 수] [일수] [시드 수]
// 게임과 같은 표(src/game/balance.js)를 쓴다.
// BAL=파일URL 로 시험용 밸런스 표를 넣을 수 있다
const B = await import(process.env.BAL || '../src/game/balance.js');

export const seedRng = v => { seed = v; };
const N = +(process.argv[2] || 500), DAYS = +(process.argv[3] || 3.5), SEEDS = +(process.argv[4] || 4);
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.sqrt(.5); };

// 화로 상태: [가중치, 성공, 파괴, 비용, 판매, 대성공, 망치 시간(초)]. 정각 5분 청염 포함
const ST = {
  ember: [.15, .75, .5, .5, 1.32, 1, .5], steady: [.33, 1, 1, 1, 1.12, 1, .48], blaze: [.25, 1.12, 1, 1.3, 1, 1, .45],
  overheat: [.12, 1.25, 2, 1, .85, 1, .4], blue: [.11, 1.4, 1, 2, 1.3, 1.5, .4], black: [.04, .85, .5, 1, 1, 3, .48],
};
const SK = Object.keys(ST), SW = SK.map(k => ST[k][0]);
const drawSt = () => { let r = rnd(), a = 0; for (let i = 0; i < SK.length; i++) { a += SW[i]; if (r < a) return ST[SK[i]]; } return ST.steady; };
const pickJump = () => { let r = rnd(), a = 0; for (const [j, p] of B.JUMPS) { a += p; if (r < a) return j; } return 2; };
const GAP = 0.7; // 사람이 다시 누르기까지 (초)
const LIST = 1.1; // 판매 배율 (감정 ×1.03 안팎 + 낮은 열기 보너스, 시장 등록 섞어서)
const LO0 = B.KSTART[4], HI0 = B.KSTART[14], K20 = B.KSTART[19];

// marks: 이 시각(초)마다 {최고 단계, 순자산(GOLD + 장착 검 원가)}을 기록한다. reachT[s] = 처음 s에 닿은 시각
// 플레이어는 값어치가 있으면 필요한 장수만큼 방지권·부적을 사 두고, 재료 검은 직접 만든다 (거래는 골드가 옮겨 갈 뿐이라 따로 넣지 않는다)
export function play(hours, farmT, marks = []) {
  let t = 0, T = hours * 3600, gold = B.START_GOLD, main = 0, best = 0, reached = false, ticket = 0, cLo = 0, cHi = 0, attempts = 0, farmA = 0, reachAt = -1;
  let nDes = 0, nCL = 0, nCH = 0, nTk = 0;const reachT = new Array(B.MAXS + 1).fill(-1), snaps = [];let mi = 0;
  reachT[0] = 0;
  const mats = new Set();   // 만들어 둔 재료 (올라갈 단계)
  const mark = () => { while (mi < marks.length && t >= marks[mi]) { snaps.push({ best, worth: gold + B.price(main) }); mi++; } };
  const lack = (need, own, unit) => Math.max(0, need - own) * unit;
  // 검 하나를 한 번 친다. 결과 단계(-1 = 파괴, null = 돈 없음)
  function hit(s, isMain) {
    const c0 = B.cost(s), hi = s >= HI0;
    // 지키는 값이 다시 만드는 값보다 싸고 여유가 있으면 모자란 만큼 산다
    const tn = B.TICKET_NEED(s), tc = lack(tn, ticket, B.TICKET(s));
    if (s >= 30 && tc > 0 && tn * B.TICKET(s) < B.BUILD[s] && gold > tc + 30 * c0) { gold -= tc; nTk += tn - ticket; ticket = tn; t += 2; }
    if (B.DROP(s) > 0 && s >= 20) {
      const cn = B.CHARM_NEED(s), unit = hi ? B.CHARM_HI(s) : B.CHARM_LO(s), own = hi ? cHi : cLo, cc = lack(cn, own, unit);
      if (cc > 0 && cn * unit < B.BUILD[s] - B.BUILD[s - 1] && gold > cc + 30 * c0) { gold -= cc; if (hi) { nCH += cn - own; cHi = cn; } else { nCL += cn - own; cLo = cn; } t += 2; }
    }
    const st = drawSt(); const c = Math.max(1, Math.round(c0 * st[3]));
    if (gold < c) return null;
    gold -= c; t += st[6] + GAP; attempts++; if (!isMain) farmA++;
    if (rnd() < Math.min(.99, B.P[s] * st[1])) {
      let up = 1; const cr = Math.min(1, B.CRIT(s) * st[5]);
      if (cr > 0 && rnd() < cr) { const to = Math.min(B.CRIT_CAP, s + pickJump()); if (to - s >= 2) up = to - s; }
      return Math.min(B.MAXS, s + up);
    }
    if (B.DRATE(s) > 0 && rnd() < B.DRATE(s) * st[2]) { if (ticket >= tn) { ticket -= tn; return s; } return -1; }
    if (B.DROP(s) > 0 && rnd() < B.DROP(s)) {
      const cn = B.CHARM_NEED(s);
      if (!hi && cLo >= cn) { cLo -= cn; return s; }
      if (hi && cHi >= cn) { cHi -= cn; return s; }
      return s - 1;
    }
    return s;
  }
  const sellList = s => { gold += B.price(s) * LIST; t += 2; };
  const quick = s => { if (s < B.QUICK_TO && reached && gold >= B.QUICK_FEE) { gold -= B.QUICK_FEE; t += 2; return B.QUICK_TO; } return s; };
  // 부업 검을 farmT까지 만들어 팔아 need만큼 모은다. 부업 검도 재료 규칙을 똑같이 따른다
  const farmMats = new Set(), wip = new Map();
  function earn(need) {
    let f = 0, guard = 0;
    while (gold < need && t < T && guard++ < 200000) {
      const q = step(f, 'farm');
      if (q === null) { if (f <= 0) { gold += 50; t += 1.5; continue; } sellList(f); f = 0; continue; }
      f = q;
      if (f >= farmT) { sellList(f); f = 0; }
    }
  }
  const budget = s => 150 * B.cost(s) + (s >= 30 ? B.TICKET_NEED(s) * B.TICKET(s) : 0);
  // 검 s를 한 번 올려 본다. 다음 검으로 넘어가는 자리면 재료부터 만든다. 부업 중 돈이 없으면 null
  function step(s, kind) {
    s = quick(s);
    const set = kind === 'main' ? mats : farmMats;
    if (B.EVOLVES.includes(s + 1) && !set.has(s + 1)) {
      const got = build(s - 4, kind);
      if (got) { set.add(s + 1); return s; }
      if (kind === 'main') { if (t < T) earn(budget(s)); return s; }
      return null;
    }
    const r = hit(s, kind === 'main');
    if (r === null) {
      if (kind !== 'main') return null;
      if (s < 18) { if (s <= 0) { gold += 50; t += 1.5; return s; } sellList(s); return 0; }
      earn(budget(s)); return s;
    }
    if (r < 0) { nDes++; return 0; }
    if (B.EVOLVES.includes(r)) set.delete(r);
    return r;
  }
  // 재료 검 만들기 (재료는 종류마다 따로 챙긴다)
  function build(target, kind) {
    const key = kind + target;          // 돈이 떨어져도 만들던 재료 검은 남는다
    let s = wip.get(key) || 0;
    while (s < target && t < T) {
      const n = step(s, kind === 'main' ? 'mat' : kind);
      if (n === null) { wip.set(key, s); return false; }
      s = n;
    }
    wip.delete(key);
    return s >= target;
  }
  while (t < T) {
    mark();
    main = step(main, 'main'); if (main >= B.QUICK_TO) reached = true;
    if (main > best) { for (let k = best + 1; k <= main; k++) if (reachT[k] < 0) reachT[k] = t; best = main; }
    if (main >= B.MAXS) { reachAt = t; break; }
  }
  while (mi < marks.length) { snaps.push({ best, worth: gold + B.price(main) }); mi++; }
  return { best, reachAt, attempts, farmA, gold, nDes, nCL, nCH, nTk, reachT, snaps };
}

if (import.meta.url.endsWith('/sim.mjs') && process.argv[1] && process.argv[1].endsWith('sim.mjs')) {
// 플레이 시간: 하루 접속 시간이 사람마다 다르다 (로그정규, 중앙 40분/일, 상위 1%는 하루 6~7시간)
const MED = +(process.env.MED || 2);   // 하루 접속 시간 중앙값 (시간)
function cohort(farmT) {
  const out = [];
  for (let i = 0; i < N; i++) { const perDay = Math.min(10, MED * Math.exp(.7 * gauss())); out.push({ h: perDay * DAYS, ...play(perDay * DAYS, farmT) }); }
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
