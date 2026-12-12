/**
 * main.js — 시작점. 이벤트를 받아 game → storage → ui 순서로 연결합니다.
 */
(function () {
  const { Game, Storage, UI, CONFIG } = GTS;
  const fmt = (n) => n.toLocaleString('ko-KR');

  let state = Storage.load() || Game.createInitialState();
  let busy = false;            // 강화 연출 중 중복 조작 방지
  let pendingSellId = null;    // 판매 2번 탭 확인용
  let pendingTimer = null;
  let resetArmed = false;

  function commit(next, opts) {
    state = next;
    Storage.save(state);
    UI.render(state, { pendingSellId, ...opts });
  }

  function select(id) {
    if (busy || id == null || id === state.selectedId) return;
    commit(Game.selectSword(state, id));
  }

  /* ---------- 탭 이동 ---------- */
  document.querySelector('.tabbar').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) UI.showTab(tab.dataset.tab);
  });

  /* ---------- 검 선택 (선택 줄 / 캐러셀 / 보관함 공통) ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-select]');
    if (!el || busy) return;
    select(Number(el.dataset.select));
    if (el.dataset.goto) UI.showTab(el.dataset.goto);
  });

  /* ---------- 캐러셀 넘기기: 화살표 + 좌우 스와이프 ---------- */
  function rotate(dir) {
    select(UI.getNeighborId(state, dir));
  }
  document.getElementById('car-prev').addEventListener('click', (e) => { e.stopPropagation(); rotate(-1); });
  document.getElementById('car-next').addEventListener('click', (e) => { e.stopPropagation(); rotate(1); });

  const stage = document.getElementById('stage');
  let swipeX = null;
  stage.addEventListener('pointerdown', (e) => { swipeX = e.clientX; });
  stage.addEventListener('pointerup', (e) => {
    if (swipeX === null) return;
    const dx = e.clientX - swipeX;
    swipeX = null;
    if (Math.abs(dx) > 40) rotate(dx < 0 ? 1 : -1); // 왼쪽으로 밀면 다음 검
  });
  stage.addEventListener('pointercancel', () => { swipeX = null; });

  /* ---------- 강화 ---------- */
  document.getElementById('btn-enhance').addEventListener('click', (e) => {
    if (busy) return;
    if (e.currentTarget.dataset.mode === 'goShop') {
      UI.showTab('shop');
      return;
    }

    const before = Game.getSelectedSword(state);
    if (!before) return;
    const oldImg = Game.getSword(before.level).img;

    const { state: next, result } = Game.enhance(state, before.id);
    if (result.type === 'error') {
      UI.setResultLine(result.reason, 'error');
      return;
    }

    busy = true;
    // 비용은 즉시 차감해서 보여주고, 결과는 연출 뒤에 공개
    document.getElementById('gold').textContent = fmt(next.gold);
    UI.startForging();

    setTimeout(() => {
      // 파괴 시에는 부서지는 연출이 끝난 뒤 무대를 다시 그림
      commit(next, { keepStage: result.type === 'destroy' });
      UI.playResult(result, oldImg, next, () => { busy = false; });
    }, CONFIG.ENHANCE_DELAY_MS);
  });

  /* ---------- 상점: 나뭇가지 무료 ---------- */
  document.getElementById('btn-free-stick').addEventListener('click', () => {
    const { state: next, result } = Game.claimFreeStick(state);
    if (result.type === 'error') {
      UI.setHint('shop-msg', result.reason);
      return;
    }
    commit(next);
    UI.setHint('shop-msg', `나뭇가지를 받았다! (보관함 ${next.swords.length}/${CONFIG.MAX_SWORDS})`);
  });

  /* ---------- 보관함: 도감 감상 ---------- */
  document.getElementById('codex-grid').addEventListener('click', (e) => {
    const cell = e.target.closest('[data-view]');
    if (cell) UI.openViewer(Number(cell.dataset.view));
  });
  document.getElementById('viewer').addEventListener('click', (e) => {
    // 바깥 어두운 부분이나 ✕를 누르면 닫힘
    if (e.target.id === 'viewer' || e.target.closest('#viewer-close')) UI.closeViewer();
  });

  /* ---------- 판매소: 판매 ---------- */
  document.getElementById('sell-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sell]');
    if (!btn || busy) return;
    const id = Number(btn.dataset.sell);
    const sword = Game.findSword(state, id);
    if (!sword) return;

    // 높은 단계는 실수 방지를 위해 두 번 눌러야 판매
    if (sword.level >= CONFIG.SELL_CONFIRM_LEVEL && pendingSellId !== id) {
      pendingSellId = id;
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => {
        pendingSellId = null;
        UI.render(state, { pendingSellId });
      }, 2500);
      UI.render(state, { pendingSellId });
      return;
    }

    pendingSellId = null;
    clearTimeout(pendingTimer);
    const { state: next, result } = Game.sellSword(state, id);
    commit(next);
    UI.bumpGold();
    UI.setHint('sell-msg', `${Game.josa(Game.getSwordLabel(result.level), '을', '를')} ${fmt(result.price)}G에 팔았다!`);
  });

  /* ---------- 기록 초기화 ---------- */
  document.getElementById('btn-reset').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (!resetArmed) {
      resetArmed = true;
      btn.textContent = '한 번 더 누르면 초기화';
      setTimeout(() => { resetArmed = false; btn.textContent = '기록 초기화'; }, 2500);
      return;
    }
    resetArmed = false;
    btn.textContent = '기록 초기화';
    Storage.clear();
    commit(Game.createInitialState());
    UI.showTab('forge');
    UI.setResultLine('새로운 모험을 시작합니다!', null);
  });

  /* ---------- 시작 ---------- */
  UI.render(state, {});
  UI.setResultLine(UI.IDLE_TEXT, null);
  UI.showTab('forge');
})();
