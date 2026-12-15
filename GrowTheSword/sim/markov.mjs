// 단계별 기대 시도 수 (화로 평균 성공 배율 SM 적용, 대성공·부적·방지권 무시): node sim/markov.mjs
import * as B from '../src/game/balance.js';
const SM = +(process.env.SM || 1.06);
// A[s] = 빠른 단조 지점(+5 I)에서 s까지 평균 시도 수. 파괴되면 +5 I로 돌아간다. +20은 +20 I 아래로 안 떨어진다.
const A = new Array(B.MAXS + 1).fill(0), D = new Array(B.MAXS + 1).fill(0);
for (let s = B.QUICK_TO; s < B.MAXS; s++) {
  const p = Math.min(.99, B.P[s] * SM), q = 1 - p, pd = q * B.DRATE(s), pdrop = (q - pd) * B.DROP(s);
  D[s] = (1 + pd * A[s] + pdrop * (s > B.QUICK_TO ? D[s - 1] : 0)) / p; A[s + 1] = A[s] + D[s];
}
const lab = s => `+${B.kangOf(s)} ${B.roman(B.gradeOf(s))}`;
for (const k of [6, 8, 10, 12, 14, 15, 16, 17, 18, 19, 20]) { const s = B.stepOf(k); console.log(lab(s).padEnd(8), 'P', B.P[s], '누적 시도', Math.round(A[s]).toLocaleString(), '누적 강화비', Math.round(B.BUILD[s]).toLocaleString(), '원가', B.price(s).toLocaleString()); }
for (const g of [10, 20, 30, 40, 50]) { const s = B.stepOf(20, g); console.log(lab(s).padEnd(8), 'P', B.P[s] || '-', '누적 시도', Math.round(A[s]).toLocaleString(), '누적 강화비', Math.round(B.BUILD[s]).toLocaleString(), '원가', B.price(s).toLocaleString()); }
// 부업 효율: +5 I에서 만들어 시장에 ×1.3에 팔 때 시도당 남는 GOLD
const y = []; for (let s = B.QUICK_TO + 1; s < B.KSTART[19]; s++) y.push([s, (1.3 * B.price(s) - B.BUILD[s]) / A[s]]);
y.sort((a, b) => b[1] - a[1]); console.log('부업 효율 상위:', y.slice(0, 5).map(([s, v]) => `${lab(s)} ${Math.round(v)}G/시도`).join(', '));
