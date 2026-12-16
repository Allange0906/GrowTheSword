// 밸런스 보고서: node sim/report.mjs
// 하루 플레이 시간별로 플레이어 300명씩 돌려, 며칠째에 어디까지 가는지와 돈이 느는지 보여 준다.
// 숫자를 바꾼 뒤 이것만 돌려 보면 직접 오래 플레이하지 않아도 밸런스를 가늠할 수 있다.
import * as B from '../src/game/balance.js';
import { play, seedRng } from './sim.mjs';

const RUNS = 300, DAYS = 4, TYPES = [['하루 20분', 1 / 3], ['하루 1시간', 1], ['하루 3시간', 3], ['하루 6시간', 6]];
const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; };
const sword = s => `+${s}(${B.kangOf(s)}번 검)`;
const fmtG = n => n >= 1e8 ? (n / 1e8).toFixed(1) + '억' : n >= 1e4 ? Math.round(n / 1e4).toLocaleString() + '만' : Math.round(n).toLocaleString();
console.log(`# 밸런스 보고서 (플레이어 ${RUNS}명씩, 강화 한 번 약 1.2초)\n`);
console.log('## 며칠째에 어디까지 가나 (최고 단계 중앙값, 괄호는 하위 10% ~ 상위 10%)\n');
console.log('| 플레이 시간 | 1일째 | 2일째 | 3일째 | 4일째 | 4일 순자산 중앙값 |');
console.log('|---|---|---|---|---|---|');
const MS = [12, 27, 42, 67, 90, 116], hoursTo = {};
for (const [name, h] of TYPES) {
  seedRng(4242);
  const marks = Array.from({ length: DAYS }, (_, d) => (d + 1) * h * 3600);
  const runs = Array.from({ length: RUNS }, () => play(h * DAYS, B.KSTART[14], marks));
  const cells = marks.map((_, d) => { const v = runs.map(r => r.snaps[d].best); return `+${q(v, .5)} (+${q(v, .1)}~+${q(v, .9)})`; });
  console.log(`| ${name} | ${cells.join(' | ')} | ${fmtG(q(runs.map(r => r.snaps[DAYS - 1].worth), .5))}G |`);
  hoursTo[name] = MS.map(s => { const v = runs.map(r => r.reachT[s]).filter(x => x >= 0); return v.length >= RUNS / 2 ? (q(v, .5) / 3600).toFixed(1) + '시간' : v.length ? `${Math.round(v.length / RUNS * 100)}%만 도달` : '-'; });
}
console.log('\n## 처음 도달하기까지 걸리는 플레이 시간 (중앙값, 절반 넘게 도달한 경우)\n');
console.log(`| 플레이 시간 | ${MS.map(sword).join(' | ')} |`);
console.log(`|---|${MS.map(() => '---').join('|')}|`);
for (const [name] of TYPES) console.log(`| ${name} | ${hoursTo[name].join(' | ')} |`);
console.log('\n## 검을 만들어 바로 팔면 (안정 화로, 감정 평균 ×1.03)\n');
console.log('| 단계 | 만드는 평균 강화비 | 원가 | 평균 손익 |');
console.log('|---|---|---|---|');
for (const s of [12, 15, 20, 27, 35, 42, 55, 67, 80, 100]) { const e = B.BUILD[s], p = B.price(s) * 1.035; console.log(`| ${sword(s)} | ${fmtG(e)}G | ${fmtG(B.price(s))}G | ${p >= e ? '+' : ''}${fmtG(p - e)}G |`); }
