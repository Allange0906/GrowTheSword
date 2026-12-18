/**
 * 검마다 다른 휘두르기 동작. 이름은 raid.css의 .rd-blade.<이름>과 같다.
 * hit = 동작이 시작하고 칼날이 보스에 닿기까지 걸리는 시간(초). 이펙트·피해 숫자·보스 흔들림이 이때 터진다.
 */
export type Move =
  | 'chop' | 'rise' | 'thrust' | 'combo' | 'spin' | 'eight' | 'prop' | 'iai' | 'stab3' | 'heave' | 'blink' | 'arc' | 'drag';

export const HIT_AT: Record<Move, number> = {
  chop: 0.18, rise: 0.18, thrust: 0.14, combo: 0.14, spin: 0.22, eight: 0.26, prop: 0.24, iai: 0.36,
  stab3: 0.2, heave: 0.38, blink: 0.24, arc: 0.24, drag: 0.22,
};

/** 검 번호(1~20) → 평소 동작 후보, 치명타 동작 */
export const MOVES: { pool: Move[]; crit: Move }[] = [
  { pool: ['chop'], crit: 'spin' },                 // 1 나뭇가지
  { pool: ['chop', 'rise'], crit: 'heave' },        // 2 목검
  { pool: ['rise', 'chop'], crit: 'spin' },         // 3 꽃무늬 과도
  { pool: ['combo', 'chop'], crit: 'combo' },       // 4 철검
  { pool: ['heave'], crit: 'heave' },               // 5 강철 대검
  { pool: ['eight'], crit: 'eight' },               // 6 청옥검
  { pool: ['combo', 'chop'], crit: 'combo' },       // 7 화염검
  { pool: ['iai'], crit: 'iai' },                   // 8 파란 장검
  { pool: ['prop', 'combo'], crit: 'prop' },        // 9 붉은 광선검
  { pool: ['arc', 'chop'], crit: 'arc' },           // 10 무지개검
  { pool: ['heave'], crit: 'heave' },               // 11 숲의 거목검
  { pool: ['stab3'], crit: 'stab3' },               // 12 서리 황금검
  { pool: ['spin'], crit: 'spin' },                 // 13 회오리검
  { pool: ['eight', 'rise'], crit: 'eight' },       // 14 청룡검
  { pool: ['rise', 'chop'], crit: 'arc' },          // 15 홍련 초승검
  { pool: ['thrust', 'chop'], crit: 'rise' },       // 16 태양의 창
  { pool: ['drag', 'heave'], crit: 'heave' },       // 17 용암 대검
  { pool: ['spin', 'stab3'], crit: 'spin' },        // 18 성운 수정검
  { pool: ['blink'], crit: 'blink' },               // 19 심연의 검
  { pool: ['chop', 'rise', 'combo', 'spin', 'eight', 'prop', 'stab3', 'arc'], crit: 'spin' }, // 20 무형검
];

/** 직전과 다른 동작을 고른다 */
export function pickMove(kang: number, crit: boolean, prev: Move | null): Move {
  const m = MOVES[kang - 1];
  if (crit) return m.crit;
  const pool = m.pool.length > 1 ? m.pool.filter((x) => x !== prev) : m.pool;
  return pool[Math.floor(Math.random() * pool.length)];
}
