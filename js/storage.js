/**
 * storage.js — 저장/불러오기 (localStorage)
 * ------------------------------------------------------------
 * ⚠ localStorage는 브라우저(기기)마다 따로 저장되고,
 *   개발자도구로 값을 고칠 수 있습니다. 랭킹 등을 넣을 때는 서버 저장으로 교체하세요.
 *   교체할 때는 이 파일의 load/save만 바꾸면 되도록 분리해 두었습니다.
 */
window.GTS = window.GTS || {};

GTS.Storage = (function () {
  const KEY = GTS.CONFIG.SAVE_KEY;

  function isValid(s) {
    return (
      s && typeof s === 'object' &&
      typeof s.gold === 'number' && s.gold >= 0 &&
      Array.isArray(s.swords) &&
      s.swords.every((w) => Number.isInteger(w.id) && Number.isInteger(w.level) && w.level >= 0) &&
      Number.isInteger(s.nextId) &&
      s.stats && typeof s.stats === 'object'
    );
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!isValid(parsed)) return null;
      // 예전 저장본에 없는 통계 항목이 있으면 채워 넣기
      const base = GTS.Game.createInitialState().stats;
      parsed.stats = { ...base, ...parsed.stats };
      // 최대 단계가 줄어든 경우(예: 검 목록 변경) 넘치는 단계를 최대 단계로 맞춤
      const max = GTS.CONFIG.MAX_LEVEL;
      parsed.swords = parsed.swords.map((w) => ({ ...w, level: Math.min(w.level, max) }));
      parsed.stats.best = Math.min(parsed.stats.best, max);
      return parsed;
    } catch (e) {
      console.warn('[GTS] 저장 데이터를 불러오지 못했어요:', e);
      return null;
    }
  }

  function save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      // 사생활 보호 모드 등에서는 저장이 막힐 수 있음 → 게임은 계속 진행
      console.warn('[GTS] 저장 실패:', e);
    }
  }

  function clear() {
    try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ }
  }

  return { load, save, clear };
})();
