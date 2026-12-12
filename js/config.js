/**
 * config.js — 게임 밸런스·데이터 설정
 * ------------------------------------------------------------
 * ★ 강화 단계 = SWORDS 배열의 index 입니다.
 *   SWORDS[0] = +0 검, SWORDS[1] = +1 검 ...
 *   최대 단계 = SWORDS.length - 1 (자동 계산)
 *
 * 새 검(에셋)을 추가하는 법
 *   1) assets/swords/ 에 그림 넣기 (64×64 PNG 권장)
 *   2) 아래 SWORDS 배열 끝에 항목 하나 추가
 *   → 최대 단계가 자동으로 1 늘어납니다.
 *
 * 각 항목의 강화 수치는 "이 검에서 다음 검으로 강화할 때" 기준입니다.
 *   success : 성공 확률(%)
 *   destroy : 파괴 확률(%)   (하락 확률 = 100 - success - destroy)
 *   cost    : 강화 비용(G)
 *   sell    : 이 검의 판매가(G)
 * 마지막 검(최대 단계)은 강화가 없으므로 success/destroy/cost를 비워도 됩니다.
 * 수치를 빼먹으면 game.js의 기본 공식(getFallbackRates)이 대신 채웁니다.
 *
 * vfx: 검 전용 이펙트용 자리 (추후 개발). 지금은 null.
 */
window.GTS = window.GTS || {};

GTS.CONFIG = {
  SAVE_KEY: 'gts_save_v1', // localStorage 키 (저장 구조가 바뀌면 버전 올리기)
  START_GOLD: 500,         // 시작 자금
  MAX_SWORDS: 10,          // 보관 가능한 검 수
  ENHANCE_DELAY_MS: 650,   // 강화 연출 대기 시간 (긴장감용)
  SELL_CONFIRM_LEVEL: 3,   // 이 단계 이상은 판매할 때 두 번 눌러야 함

  SWORDS: [
    {
      name: '나뭇가지', img: 'assets/swords/sword_0.png', color: '#8b6b4a',
      desc: '숲에서 주운 평범한 나뭇가지. 모든 전설은 여기서 시작된다.',
      success: 90, destroy: 0, cost: 10, sell: 0, vfx: null,
    },
    {
      name: '목검', img: 'assets/swords/sword_1.png', color: '#b07a4f',
      desc: '단단한 참나무를 깎아 만든 수련용 검.',
      success: 80, destroy: 0, cost: 30, sell: 15, vfx: null,
    },
    {
      name: '철검', img: 'assets/swords/sword_2.png', color: '#b9c2cc',
      desc: '마을 대장간에서 갓 나온 철검. 이제야 검다운 검.',
      success: 65, destroy: 5, cost: 80, sell: 75, vfx: null,
    },
    {
      name: '강철 대검', img: 'assets/swords/sword_3.png', color: '#e1e6ec',
      desc: '수백 번 접어 두드린 강철로 만든 긴 검.',
      success: 50, destroy: 10, cost: 200, sell: 320, vfx: null,
    },
    {
      name: '청옥검', img: 'assets/swords/sword_4.png', color: '#4fd6ff',
      desc: '푸른 보석의 힘이 깃든 검. 칼날에서 냉기가 흐른다.',
      success: 40, destroy: 15, cost: 500, sell: 1400, vfx: null,
    },
    {
      name: '염화검', img: 'assets/swords/sword_5.png', color: '#ff8a2a',
      desc: '용암 속에서 벼려낸 검. 휘두를 때마다 불꽃이 인다.',
      success: 30, destroy: 20, cost: 1200, sell: 6500, vfx: null,
    },
    {
      name: '심연의 검', img: 'assets/swords/sword_6.png', color: '#e05cff',
      desc: '심연 깊은 곳에서 깨어난 검. 그 끝을 본 자는 없다.',
      sell: 31000, vfx: null,
    },
  ],
};

// 자동 계산: 최대 단계
GTS.CONFIG.MAX_LEVEL = GTS.CONFIG.SWORDS.length - 1;
