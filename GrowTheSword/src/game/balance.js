/*
 * 밸런스 표. 게임 엔진과 sim/sim.mjs가 같이 쓴다.
 *
 * 강화 단계 s는 0부터 116까지이고, 화면에는 그대로 +0 ~ +116강으로 보인다.
 * 검은 20종이고, 강이 오르면서 정해진 구간마다 다음 검으로 바뀐다.
 *   검 1~14: 3강씩, 검 15~19: 5강씩, 검 20(무형검): 50강 (+67 ~ +116)
 * 같은 검 안에서 몇 번째인지는 검 이름 옆에 로마자(I, II, III ...)로 보인다.
 */
export const GR = [3,3,3,3,3,3,3,3,3,3,3,3,3,3,5,5,5,5,5,50];
export const KSTART = []; { let a = 0; for (const g of GR) { KSTART.push(a); a += g; } }
export const MAXS = KSTART[19] + 49; // 116
/** 지금 단계의 검 번호 (1~20) */
export const kangOf = s => { for (let k = 19; k >= 0; k--) if (s >= KSTART[k]) return k + 1; return 1; };
/** 같은 검 안에서 몇 번째 단계인지 (1부터) */
export const gradeOf = s => s - KSTART[kangOf(s) - 1] + 1;
/** 검 번호와 그 안의 등급으로 단계 */
export const stepOf = (k, g = 1) => KSTART[k - 1] + g - 1;

const RN = [[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
export const roman = n => { let o = ''; for (const [v, r] of RN) while (n >= v) { o += r; n -= v; } return o; };

// 기준점 사이를 잇는다 (lin: 직선, geo: 등비)
const lin = (pts, s) => { for (let i = 1; i < pts.length; i++) if (s <= pts[i][0]) { const [a, va] = pts[i - 1], [b, vb] = pts[i]; return va + (vb - va) * (s - a) / (b - a); } return pts[pts.length - 1][1]; };
const geo = (pts, s) => { for (let i = 1; i < pts.length; i++) if (s <= pts[i][0]) { const [a, va] = pts[i - 1], [b, vb] = pts[i]; return va * Math.pow(vb / va, (s - a) / (b - a)); } return pts[pts.length - 1][1]; };
const r2 = v => { const d = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / d) * d; };
const r3 = v => { const d = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 2)); return Math.round(v / d) * d; };

/* ---- 성공률 (안정 화로 기준) ----
 * 수치는 sim/sim.mjs로 맞췄다. 결과는 파일 맨 아래 주석 참고. */
const PP = [[0, .95], [12, .85], [27, .65], [42, .5], [66, .4], [67, .42], [116, .11]];
export const P = Array.from({ length: MAXS + 1 }, (_, s) => s >= MAXS ? 0 : Math.round(lin(PP, s) * 1000) / 1000);

/* ---- 실패했을 때 ----
 * 파괴: 한 번 강화할 때의 확률(안정 화로 기준)이 단계가 높을수록 커진다. +1~11 0.3%, +12~26 0.7%, +27~41 1.2%, +42~66 1.8%, +67~89 2.5%, +90부터 3%. 실패했을 때의 비율로 바꿔 둔다. 파괴되면 +0으로.
 * 하락(1강): 파괴가 아니면 이 비율 (+0~11 없음, +12~26 22%, +27~41 30%, +42~66 32%, +68부터 22%). 나머지는 유지.
 * +67(무형검) 아래로는 떨어지지 않는다.
 */
export const DESTROY_PER_TRY = s => s < 12 ? .003 : s < 27 ? .007 : s < 42 ? .012 : s < KSTART[19] ? .018 : s < 90 ? .025 : .03;
export const DRATE = s => s < 1 || s >= MAXS ? 0 : Math.min(1, DESTROY_PER_TRY(s) / (1 - P[s]));
// 16번째 검부터는 직전 검 한 자루를 재료로 써서 올라간다. 올라선 첫 단계에서는 아래로 떨어지지 않는다
export const EVOLVES = KSTART.slice(15, 20);
export const DROP = s => s < 12 || EVOLVES.includes(s) ? 0 : s < 27 ? .22 : s < 42 ? .30 : s < KSTART[19] ? .32 : s > KSTART[19] ? .22 : 0;

/* ---- 대성공: +0~26은 성공의 10%, +27~41은 5%. 2~5강을 한 번에 오르고, +42까지만 ---- */
export const CRIT_CAP = KSTART[14];
export const CRIT = s => s >= CRIT_CAP - 1 ? 0 : s < 27 ? .10 : .05;
export const JUMPS = [[2,.6],[3,.25],[4,.1],[5,.05]];

/* ---- 강화비: 기준점 사이를 등비로 ---- */
const CP = [[0, 15], [12, 90], [27, 450], [42, 1800], [66, 7000], [116, 150000]];
export const COST = Array.from({ length: MAXS + 1 }, (_, s) => r2(geo(CP, s)));
export const cost = s => COST[Math.max(0, Math.min(MAXS, s))];
/* 부적도 값은 하나이고, 한 번 막는 데 드는 개수가 단계에 따라 늘어난다 (서버 enhance와 같은 식) */
export const CHARM_NEED = s => Math.max(1, Math.round(cost(s) / cost(s < KSTART[14] ? KSTART[4] : KSTART[14])));
/* 파괴 방지권: 값은 하나(+42 강화비 x60)이고, 한 번 막는 데 드는 장수가 단계에 따라 늘어난다 (서버 enhance와 같은 식) */
export const TICKET_NEED = s => Math.max(1, Math.round(cost(Math.max(KSTART[14], s)) / cost(KSTART[14])));

/* ---- 검 원가 = 100 + (+0에서 그 단계까지 만드는 데 드는 평균 강화비) × 웃돈 ----
 * 평균 강화비는 안정 화로 기준으로 계산한다. 파괴되면 +0부터 다시 만드는 비용까지 들어간다.
 *   D(s) = s에서 s+1까지 = (강화비 + 파괴확률·E(s) + 하락확률·D(s-1)) / 성공확률,  E(s+1) = E(s) + D(s)
 * 웃돈: +12까지 ×0.7 (처음 검은 만든 값보다 싸게 팔린다) → +20 ×1.6 → +67 ×1.35 → +116 ×1.3.
 * 그래서 +20부터는 어느 단계에서 팔아도 평균적으로 남는다.
 */
const E = [0];
{ const D = [];
  for (let s = 0; s < MAXS; s++) {
    const p = P[s], q = 1 - p, pd = q * DRATE(s), pdrop = (q - pd) * DROP(s);
    // 깨질 때 잃는 값: 처음부터 다시 만드는 값과 방지권 값 중 싼 쪽. 방지권을 쓰는 사람이 판매로 골드를 불리지 못하게 한다.
    // 하락할 때 잃는 값: 다시 올리는 값과 부적 값(필요한 개수만큼) 중 싼 쪽
    // 방지권 값은 (+42 강화비 x60) x 그 단계에 필요한 장수
    D[s] = (COST[s] + pd * Math.min(E[s], 60 * COST[KSTART[14]] * TICKET_NEED(s)) + pdrop * (s > 0 ? Math.min(D[s - 1], s < KSTART[4] ? Infinity : s < KSTART[14] ? 8 * COST[KSTART[4]] * CHARM_NEED(s) : 10 * COST[KSTART[14]] * CHARM_NEED(s)) : 0)) / p;
    E[s + 1] = E[s] + D[s] + (EVOLVES.includes(s + 1) ? E[KSTART[KSTART.indexOf(s + 1) - 1]] : 0);   // 재료 검을 만드는 값
  } }
export const BUILD = E;
const MARGIN = [[0, .7], [12, .7], [20, 1.6], [67, 1.35], [116, 1.3]];
export const PRICE = E.map((e, s) => r3(100 + e * lin(MARGIN, s)));
export const price = s => PRICE[Math.max(0, Math.min(MAXS, s))];

/* ---- 빠른 단조: 한 번 +12에 닿은 뒤로는 그 아래 검을 곧장 +12로.
 * 수수료는 +12 원가의 1.6배: 빠른 단조로 만든 검을 바로 팔면(감정·시장 최고 ×1.4) 손해라 돈 복사가 안 된다. ---- */
export const QUICK_TO = KSTART[4];
export const QUICK_FEE = r2(PRICE[QUICK_TO] * 1.6);

/* ---- 화로 ----
 * 열기가 낮을수록 판매가가 오른다: 열기 50 이상 ×1, 50 아래로 1 내려갈 때마다 +0.8% (열기 0이면 ×1.4) */
export const heatSell = h => h >= 50 ? 1 : 1 + (50 - Math.max(0, h)) * .008;
export const LOG_PRICE = 2000, WATER_PRICE = 1000;
export const LOG_CD = 30000, WATER_CD = 180000, BELLOWS_CD = 60000;

/* ---- 상점 ----
 * 하락 방지 부적: 하락에 걸리면 반드시 막고 1개가 사라진다.
 *   초급은 +12~41, 고급은 +42부터 쓰인다. 값은 장착한 검의 강화비 × 8 (초급) / × 10 (고급).
 * 파괴 방지권: 파괴를 1번 막는다 (모든 단계). 값은 강화비 × 60 (+42 미만 검이면 +42 기준).
 * 개수 제한은 없다. 값이 강화비를 따라가서 단계가 올라도 갑자기 비싸지지 않는다.
 */
export const CHARM_RATE = 1;
export const CHARM_LO = () => r2(cost(KSTART[4]) * 8);
export const CHARM_HI = () => r2(cost(KSTART[14]) * 10);
export const TICKET = () => r2(cost(KSTART[14]) * 60);
export const ENGRAVE_PRICE = 30000, MEGA_PRICE = 15000;
export const START_GOLD = 3000;

/* ---- 시뮬레이션 결과 (node sim/sim.mjs 500 <일수> 8) ----
 * 500명, 하루 접속 시간은 사람마다 다름(중앙 40분, 상위 1%는 하루 6~7시간), 강화 한 번 0.4~0.5초 + 다시 누르기 0.7초,
 * 돈이 모자라면 검을 팔거나(원가 ×1.1) 부업 검을 만들어 판다.
 *   +116 도달: 2.5일 평균 0.3명, 3.5일 1.9명, 4일 2.8명
 *   3.5일 기준 최고 단계: 중앙 +87, 상위 10% +104, 상위 1% +113
 * 성공률은 중반(+27~+66)을 크게 올렸다(48~22% → 65~40%). 대신 무형검 끝(+116 직전 11%)이 속도를 정한다.
 */
