/*
 * 밸런스 표 (게임 엔진과 sim/sim.mjs가 같이 쓴다).
 *
 * 강화 단계는 0부터 시작하는 "스텝" 하나로 센다.
 *   +1 ~ +14 : 강마다 I~III 등급 (3스텝)   → 스텝 0~41
 *   +15 ~ +19: 강마다 I~V 등급  (5스텝)   → 스텝 42~66
 *   +20      : I~L(50) 등급   (50스텝)  → 스텝 67~116
 * 성공하면 한 등급(스텝) 오르고, 등급을 다 채우면 다음 강의 I등급이 된다.
 */
export const GR = [3,3,3,3,3,3,3,3,3,3,3,3,3,3,5,5,5,5,5,50];
export const KSTART = []; { let a = 0; for (const g of GR) { KSTART.push(a); a += g; } }
export const MAXS = KSTART[19] + 49; // 116 = +20 L
export const kangOf = s => { for (let k = 19; k >= 0; k--) if (s >= KSTART[k]) return k + 1; return 1; };
export const gradeOf = s => s - KSTART[kangOf(s) - 1] + 1;
export const stepOf = (k, g = 1) => KSTART[k - 1] + g - 1;

const RN = [[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
export const roman = n => { let o = ''; for (const [v, r] of RN) while (n >= v) { o += r; n -= v; } return o; };

/* ---- 성공률: 강마다 [I등급, 마지막 등급] 사이를 고르게 ----
 * 수치는 sim/sim.mjs로 맞췄다: 500명이 3.5~4일 플레이하면 +20 L이 평균 1~2명 (2.5일에는 거의 0명),
 * 중앙값 플레이어(하루 40분)는 +15 안팎, 상위 10%는 +18 안팎. */
const PK = [
  [.95,.92],
  [.92,.89],
  [.89,.86],
  [.86,.83],
  [.68,.60],
  [.57,.52],
  [.50,.46],
  [.44,.41],
  [.40,.38],
  [.34,.32],
  [.31,.30],
  [.29,.28],
  [.27,.26],
  [.25,.24],
  [.29,.28],
  [.28,.27],
  [.27,.26],
  [.26,.25],
  [.25,.24],
  [.24,.18],
];
export const P = Array.from({ length: MAXS + 1 }, (_, s) => {
  if (s >= MAXS) return 0;
  const k = kangOf(s), g = gradeOf(s), n = GR[k - 1], [a, b] = PK[k - 1];
  return Math.round((a + (b - a) * (n > 1 ? (g - 1) / (n - 1) : 0)) * 1000) / 1000;
});

/* ---- 실패했을 때 ----
 * 파괴: 실패 중 이만큼 (+1~4 없음, +5~9 1.2%, +10~14 3%, +15~19 1%, +20 없음) — 파괴되면 +1 I부터
 * 하락(한 등급): 파괴가 아니면 이만큼 (+5~9 40%, +10~14 55%, +15~19 40%, +20 22%→16%) — 나머지는 유지
 * +20은 파괴되지 않고, +20 I 아래로는 떨어지지 않는다. 등급이 많은 구간은 등급마다 위험에 다시 노출되므로 파괴율을 낮게 둔다.
 */
export const DRATE = s => { const k = kangOf(s); return k < 5 ? 0 : k < 10 ? 0.012 : k < 15 ? 0.03 : k < 20 ? 0.01 : 0; };
export const DROP = s => { const k = kangOf(s); if (k < 5) return 0; if (k < 10) return .40; if (k < 15) return .55; if (k < 20) return .40;
  return s > KSTART[19] ? .22 - .06 * (gradeOf(s) - 1) / 49 : 0; }; // +20은 등급이 오를수록 하락이 조금 줄어든다

/* ---- 대성공: +1~9 성공의 10%, +10~14 5%. 2~5등급을 한 번에 오르고, +15 I까지만 ---- */
export const CRIT_CAP = KSTART[14];
export const CRIT = s => s >= CRIT_CAP - 1 ? 0 : kangOf(s) < 10 ? .10 : .05;
export const JUMPS = [[2,.6],[3,.25],[4,.1],[5,.05]];

/* ---- 강화비: 강 I등급 기준값 사이를 등비로 채운 표 (검 값과 따로 정한다) ----
 * +20부터는 한 번에 4만~24만 G. +20 L까지의 마지막 오르막은 확률보다 GOLD(부업 검을 만들어 팔기)가 시간을 정한다. */
const CA = [10, 15, 20, 30, 50, 70, 100, 140, 190, 250, 330, 430, 550, 700, 850, 1000, 1150, 1300, 1450, 40000];
const CEND = 240000;
const r2 = v => { const d = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / d) * d; };
export const COST = Array.from({ length: MAXS + 1 }, (_, s) => {
  const k = kangOf(s), g = gradeOf(s), n = GR[k - 1], a = CA[k - 1], b = k < 20 ? CA[k] : CEND;
  return r2(a * Math.pow(b / a, (g - 1) / n));
});
export const cost = s => COST[Math.max(0, Math.min(MAXS, s))];

/* ---- 빠른 단조: 한 번 +5 I에 닿은 뒤로는 그 아래 검을 곧장 +5 I로 (수수료 600G — +5 I 원가 400G보다 비싸서 되팔아 돈을 벌 수 없다) ---- */
export const QUICK_TO = KSTART[4];
export const QUICK_FEE = 600;

/* ---- 검 원가 = (빠른 단조 지점에서 그 단계까지 만드는 데 드는 평균 강화비) × 웃돈 ----
 * 평균 강화비는 안정 화로 기준 마르코프 계산: D(s) = s→s+1 비용 = (c + 파괴확률·F(s) + 하락확률·D(s-1)) / 성공확률
 * 웃돈은 +5에서 1.7배 → +20 I에서 1.1배로 줄어든다. 그래서 검은 만든 값보다 비싸게 팔리고(부업이 된다),
 * 높이 갈수록 남는 게 적어 진짜 목표는 돈이 아니라 단계가 된다.
 */
const F = new Array(MAXS + 1).fill(0);
{ const D = new Array(MAXS + 1).fill(0);
  for (let s = QUICK_TO; s < MAXS; s++) {
    const p = P[s], q = 1 - p, pd = q * DRATE(s), pdrop = (q - pd) * DROP(s);
    D[s] = (COST[s] + pd * F[s] + pdrop * (s > QUICK_TO ? D[s - 1] : 0)) / p;
    F[s + 1] = F[s] + D[s];
  } }
export const BUILD = F;
const BASE5 = 400;
export const PRICE = [];
const r3 = v => { const d = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 2)); return Math.round(v / d) * d; };
for (let s = 0; s <= MAXS; s++) PRICE.push((() => {
  if (s < QUICK_TO) return r2(100 * Math.pow(BASE5 / 100, s / QUICK_TO));
  // +20은 I등급 값에서 L까지 등비로 3배 (기대 비용이 대부분 +20 I까지 오는 데 들기 때문)
  if (s > KSTART[19]) return r3(PRICE[KSTART[19]] * Math.pow(3, (s - KSTART[19]) / 49));
  const m = 1.7 - .6 * (s - QUICK_TO) / (KSTART[19] - QUICK_TO);
  // 웃돈이 줄어드는 구간에서도 값은 늘 오르게 (한 등급마다 최소 1%)
  return r3(Math.max(BASE5 + F[s] * m, s ? PRICE[s - 1] * 1.01 : 0));
})());
export const price = s => PRICE[Math.max(0, Math.min(MAXS, s))];

/* ---- 화로 개입 · 상점 가격 (예전: 장작 1,000 · 물 500 · 각인 5,000 · 확성기 3,000) ---- */
export const LOG_PRICE = 5000, WATER_PRICE = 2500;
export const LOG_CD = 30000, WATER_CD = 180000, BELLOWS_CD = 60000;
/** 하락 방지 부적: 한 등급 값(원가 차이)의 60%와 강화비 25배(초급)/60배(고급) 중 큰 쪽 (+20에서는 강화비 40배).
 *  초급 = +5~14, 고급 = +15~20에서 하락을 1회 막는다. */
const gradeGap = s => price(s) - price(Math.max(0, s - 1));
export const CHARM_LO = s => { s = Math.max(KSTART[4], Math.min(KSTART[14] - 1, s)); return r2(Math.max(cost(s) * 25, gradeGap(s) * .6)); };
export const CHARM_HI = s => { s = Math.max(KSTART[14], s); return r2(s >= KSTART[19] ? cost(s) * 40 : Math.max(cost(s) * 60, gradeGap(s) * .6)); };
export const CHARM_MAX = 3;
/** 파괴 방지권(+15~19 파괴 1회 막음) = 그 단계 원가의 80% */
export const TICKET = s => { const v = price(Math.max(KSTART[14], Math.min(KSTART[19] - 1, s))) * .8; const d = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / d) * d; };
export const ENGRAVE_PRICE = 80000, MEGA_PRICE = 40000;
export const START_GOLD = 3000;
