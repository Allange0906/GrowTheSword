// balance.js는 타입 선언이 없는 JS(시뮬레이션과 공용)라 타입 검사를 건너뛴다
// @ts-ignore
import { kangOf, MAXS } from '../game/balance.js';

/**
 * 검 이름 20종. engine.ts의 SWORDS와 같은 순서·이름이다 (엔진은 내보내지 않아 여기 한 번 더 적음).
 * 엔진 쪽 이름이 바뀌면 여기도 같이 고쳐야 한다 — 엔진이 SWORDS를 export하게 되면 이 목록은 지운다.
 */
export const SWORD_NAMES = [
  '나뭇가지', '목검', '꽃무늬 과도', '철검', '강철 대검', '청옥검', '화염검', '서리검', '붉은 광선검', '무지개검',
  '숲의 거목검', '서리 황금검', '폭풍의 검', '청룡검', '홍련 초승검', '태양의 창', '용암 대검', '성운 수정검', '심연의 검', '태초의 별빛',
];

/** 등급 스텝 → 검 종류 번호 1~20 */
export const kangFor = (lvl: number): number => kangOf(Math.max(0, Math.min(MAXS, lvl))) as number;
const SPECIAL_NAMES = ['만년 효자손', '천둥 뿅망치', 'rm -rf 대검', '굉음의 전기톱', '종말의 도끼'];
export const swordName = (lvl: number, sp?: number | null): string => (sp ? SPECIAL_NAMES[sp - 1] : SWORD_NAMES[kangFor(lvl) - 1]);
/** 그림 번호: 특수검은 21~25 (타격 연출은 kangFor를 그대로 쓴다) */
export const artFor = (lvl: number, sp?: number | null): number => (sp ? 20 + sp : kangFor(lvl));
/** 이미지 경로 (vite base './' 기준 상대 경로 — 엔진과 같은 방식) */
export const swordImg = (kang: number): string => `img/sword_${kang}.png`;
