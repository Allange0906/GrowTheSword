/**
 * game.js — 게임 규칙 (화면과 무관한 순수 로직)
 * ------------------------------------------------------------
 * 모든 함수는 state를 직접 바꾸지 않고 "새 state"를 돌려줍니다(불변 업데이트).
 * → 나중에 React로 옮길 때 이 파일은 거의 그대로 재사용할 수 있습니다.
 *
 * state 구조
 * {
 *   version: 1,
 *   gold: number,
 *   swords: [{ id: number, level: number }],
 *   selectedId: number | null,
 *   nextId: number,
 *   stats: { tries, success, down, keep, destroy, best, earned }
 * }
 */
window.GTS = window.GTS || {};

GTS.Game = (function () {
  const C = GTS.CONFIG;

  /* ---------- 생성 ---------- */
  function createInitialState() {
    return {
      version: 1,
      gold: C.START_GOLD,
      swords: [{ id: 1, level: 0 }],
      selectedId: 1,
      nextId: 2,
      stats: { tries: 0, success: 0, down: 0, keep: 0, destroy: 0, best: 0, earned: 0 },
    };
  }

  /* ---------- 조회 ---------- */

  /** config에 수치가 빠진 검을 위한 기본 공식 (새 검을 추가하고 숫자를 아직 안 정했을 때) */
  function getFallbackRates(level) {
    return {
      success: Math.max(15, 90 - level * 10),
      destroy: Math.min(30, Math.max(0, (level - 1) * 5)),
      cost: Math.round(10 * Math.pow(2.5, level)),
      sell: level === 0 ? 0 : Math.round(15 * Math.pow(4.5, level - 1)),
    };
  }

  /** 단계에 해당하는 검 데이터 (단계 = SWORDS의 index) */
  function getSword(level) {
    const idx = Math.max(0, Math.min(level, C.MAX_LEVEL));
    return { level: idx, ...getFallbackRates(idx), ...C.SWORDS[idx] };
  }

  function getSwordLabel(level) {
    return '+' + level + ' ' + getSword(level).name;
  }

  /** 한글 조사 자동 선택: josa('철검', '이', '가') → '철검이' */
  function josa(word, withBatchim, withoutBatchim) {
    const code = word.charCodeAt(word.length - 1) - 0xac00;
    const has = code >= 0 && code <= 11171 && code % 28 !== 0;
    return word + (has ? withBatchim : withoutBatchim);
  }

  function getSellPrice(level) {
    return getSword(level).sell || 0;
  }

  /** 현재 단계에서 강화할 때의 확률·비용 */
  function getEnhanceInfo(level) {
    if (level >= C.MAX_LEVEL) {
      return { isMax: true, success: 0, down: 0, destroy: 0, cost: 0 };
    }
    const { success, destroy, cost } = getSword(level);
    return { isMax: false, success, destroy, down: 100 - success - destroy, cost };
  }

  /** 도감: 한 번이라도 도달한 단계인지 (단계는 한 칸씩만 오르므로 최고 기록 이하면 모두 발견) */
  function isDiscovered(state, level) {
    return level <= state.stats.best;
  }

  /** 강한 순(단계 내림차순, 같으면 먼저 얻은 순) 정렬 */
  function getSortedSwords(state) {
    return [...state.swords].sort((a, b) => b.level - a.level || a.id - b.id);
  }

  function findSword(state, id) {
    return state.swords.find((s) => s.id === id) || null;
  }

  function getSelectedSword(state) {
    return findSword(state, state.selectedId);
  }

  /** 선택된 검이 없어졌을 때 가장 강한 검을 자동 선택 */
  function withValidSelection(state) {
    if (findSword(state, state.selectedId)) return state;
    const top = getSortedSwords(state)[0];
    return { ...state, selectedId: top ? top.id : null };
  }

  /* ---------- 행동 ---------- */

  /**
   * 강화 시도
   * @returns {{ state, result }}
   *   result.type: 'success' | 'down' | 'keep' | 'destroy' | 'error'
   *   'keep' = +0에서 하락이 나온 경우(더 내려갈 곳이 없어 유지)
   */
  function enhance(state, swordId, rng = Math.random) {
    const sword = findSword(state, swordId);
    if (!sword) return { state, result: { type: 'error', reason: '검을 찾을 수 없어요.' } };

    const info = getEnhanceInfo(sword.level);
    if (info.isMax) return { state, result: { type: 'error', reason: '이미 최고 단계예요!' } };
    if (state.gold < info.cost) return { state, result: { type: 'error', reason: '골드가 부족해요.' } };

    const roll = rng() * 100; // 0 ~ 99.999
    let type;
    if (roll < info.success) type = 'success';
    else if (roll < info.success + info.destroy) type = 'destroy';
    else type = sword.level === 0 ? 'keep' : 'down';

    const from = sword.level;
    let to = from;
    if (type === 'success') to = from + 1;
    if (type === 'down') to = from - 1;

    let swords;
    if (type === 'destroy') swords = state.swords.filter((s) => s.id !== swordId);
    else swords = state.swords.map((s) => (s.id === swordId ? { ...s, level: to } : s));

    const stats = {
      ...state.stats,
      tries: state.stats.tries + 1,
      [type]: state.stats[type] + 1,
      best: Math.max(state.stats.best, to),
    };

    const next = withValidSelection({ ...state, gold: state.gold - info.cost, swords, stats });
    return { state: next, result: { type, from, to, cost: info.cost, swordId } };
  }

  /** 상점: 나뭇가지 무료 지급 */
  function claimFreeStick(state) {
    if (state.swords.length >= C.MAX_SWORDS) {
      return { state, result: { type: 'error', reason: '보관함이 가득 찼어요. 검을 팔아주세요.' } };
    }
    const sword = { id: state.nextId, level: 0 };
    const next = {
      ...state,
      swords: [...state.swords, sword],
      nextId: state.nextId + 1,
      selectedId: state.selectedId ?? sword.id,
    };
    return { state: next, result: { type: 'ok', sword } };
  }

  /** 거래소: 검 판매 */
  function sellSword(state, swordId) {
    const sword = findSword(state, swordId);
    if (!sword) return { state, result: { type: 'error', reason: '검을 찾을 수 없어요.' } };
    const price = getSellPrice(sword.level);
    const next = withValidSelection({
      ...state,
      gold: state.gold + price,
      swords: state.swords.filter((s) => s.id !== swordId),
      stats: { ...state.stats, earned: state.stats.earned + price },
    });
    return { state: next, result: { type: 'ok', price, level: sword.level } };
  }

  function selectSword(state, swordId) {
    if (!findSword(state, swordId)) return state;
    return { ...state, selectedId: swordId };
  }

  return {
    createInitialState,
    getSword,
    getSwordLabel,
    josa,
    getSellPrice,
    getEnhanceInfo,
    isDiscovered,
    getSortedSwords,
    getSelectedSword,
    findSword,
    enhance,
    claimFreeStick,
    sellSword,
    selectSword,
  };
})();
