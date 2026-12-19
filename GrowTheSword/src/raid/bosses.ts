/** 보스 5종 (임시 이름·수치). 이 표 하나만 고치면 이름·그림·체력·제한 시간이 바뀐다. 처치되거나 시간이 끝나면 위에서부터 차례로 나온다. */
export interface BossDef { id: number; name: string; img: string; maxHp: number; durationMs: number; glow: string }

export const BOSSES: BossDef[] = [
  { id: 1, name: '광휘의 손', img: 'img/boss_1.png', maxHp: 200000, durationMs: 60 * 60 * 1000, glow: '#b9a6e8' },
  { id: 2, name: '적염룡', img: 'img/boss_2.png', maxHp: 200000, durationMs: 60 * 60 * 1000, glow: '#ff6655' },
  { id: 3, name: '미믹', img: 'img/boss_3.png', maxHp: 200000, durationMs: 60 * 60 * 1000, glow: '#ffe17d' },
  { id: 4, name: '청람룡', img: 'img/boss_4.png', maxHp: 200000, durationMs: 60 * 60 * 1000, glow: '#5b8cff' },
  { id: 5, name: '망령 사신', img: 'img/boss_5.png', maxHp: 200000, durationMs: 60 * 60 * 1000, glow: '#4fd6c4' },
];
