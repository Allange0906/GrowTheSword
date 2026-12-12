/**
 * ui.js — 화면 그리기와 연출
 * ------------------------------------------------------------
 * state를 받아서 DOM에 반영만 합니다. 게임 규칙은 game.js에 있습니다.
 */
window.GTS = window.GTS || {};

GTS.UI = (function () {
  const G = GTS.Game;
  const C = GTS.CONFIG;
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString('ko-KR');
  const josa = (w, a, b) => G.josa(w, a, b);

  const IDLE_TEXT = '검을 두드려 강화해 보세요!';
  let currentTab = 'forge';

  /* =========================================================
     탭
     ========================================================= */
  function showTab(tab) {
    if (tab !== currentTab) resetTransient();
    currentTab = tab;
    document.querySelectorAll('.screen').forEach((el) => {
      el.hidden = el.dataset.screen !== tab;
    });
    document.querySelectorAll('.tab').forEach((el) => {
      const on = el.dataset.tab === tab;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on);
    });
    document.querySelector('.screens').scrollTop = 0;
  }

  function getCurrentTab() {
    return currentTab;
  }

  /** 탭을 옮길 때 지난 결과 문구·연출을 지움 */
  function resetTransient() {
    setResultLine(IDLE_TEXT, null);
    ['shop-msg', 'sell-msg'].forEach((id) => setHint(id, ''));
    $('stage').classList.remove('is-success', 'is-down');
    $('float-text').classList.remove('show');
    $('fx-layer').innerHTML = '';
    closeViewer();
  }

  /* =========================================================
     전체 렌더
     ========================================================= */
  function render(state, opts = {}) {
    $('gold').textContent = fmt(state.gold);
    renderPicker(state);
    if (!opts.keepStage) renderStage(state);
    renderStorage(state);
    renderCodex(state);
    renderSell(state, opts.pendingSellId);
    $('best').textContent = '+' + state.stats.best;
    $('tries').textContent = fmt(state.stats.tries);
    $('btn-free-stick').disabled = state.swords.length >= C.MAX_SWORDS;
  }

  const countText = (state) => `${state.swords.length}/${C.MAX_SWORDS}`;

  /* ---------- 대장간: 강화할 검 고르기 줄 ---------- */
  function renderPicker(state) {
    const strip = $('picker-strip');
    const list = G.getSortedSwords(state);
    $('picker-count').textContent = countText(state);

    if (list.length === 0) {
      strip.innerHTML = '<span class="picker-empty">보유한 검이 없어요</span>';
      return;
    }
    strip.innerHTML = list.map((s) => {
      const sw = G.getSword(s.level);
      const sel = s.id === state.selectedId ? ' is-selected' : '';
      return `
        <button class="pick px-box${sel}" data-select="${s.id}" aria-label="${G.getSwordLabel(s.level)}">
          <img class="px" src="${sw.img}" alt="" />
          <span style="color:${sw.color}">+${s.level}</span>
        </button>`;
    }).join('');

    // 선택된 검이 보이도록 가로 스크롤만 조정 (페이지 세로 스크롤은 건드리지 않음)
    const selEl = strip.querySelector('.is-selected');
    if (selEl) {
      const target = selEl.offsetLeft - strip.clientWidth / 2 + selEl.clientWidth / 2;
      strip.scrollLeft = Math.max(0, target);
    }
  }

  /* ---------- 대장간: 무대(캐러셀) ---------- */

  /**
   * 무대에 올릴 검 목록: TOP 3 + (선택한 검이 TOP 3 밖이면 임시 칸 1개)
   * @returns {{ slides: [{sword, badge, extra}], center: number }}
   */
  function getStageSlides(state) {
    const sorted = G.getSortedSwords(state);
    const slides = sorted.slice(0, 3).map((sword, i) => ({ sword, badge: `${i + 1}위` }));
    const sel = G.getSelectedSword(state);
    if (sel && !slides.some((sl) => sl.sword.id === sel.id)) {
      const rank = sorted.findIndex((s) => s.id === sel.id) + 1;
      slides.push({ sword: sel, badge: `${rank}위`, extra: true });
    }
    const center = Math.max(0, slides.findIndex((sl) => sl.sword.id === state.selectedId));
    return { slides, center };
  }

  function renderCarousel(state) {
    const car = $('carousel');
    const { slides, center } = getStageSlides(state);
    const n = slides.length;

    // 기존 칸은 재사용(→ 회전이 애니메이션됨), 없는 칸은 새로 만들고, 사라진 칸은 제거
    const existing = new Map([...car.children].map((el) => [Number(el.dataset.id), el]));
    const keep = new Set();

    slides.forEach((sl, i) => {
      const id = sl.sword.id;
      keep.add(id);
      let el = existing.get(id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'slide';
        el.dataset.id = id;
        el.innerHTML = '<div class="slide-inner"><span class="slide-badge"></span><img class="px" alt="" /></div>';
        car.appendChild(el);
      }
      const sw = G.getSword(sl.sword.level);
      const img = el.querySelector('img');
      if (img.getAttribute('src') !== sw.img) img.src = sw.img;
      img.alt = sw.name;
      img.style.visibility = '';
      el.querySelector('.slide-badge').textContent = sl.extra ? `선택 · ${sl.badge}` : sl.badge;

      // 가운데 기준 상대 위치: -1(왼쪽) 0(가운데) +1(오른쪽), 그 밖은 뒤로 숨김
      let off = (((i - center) % n) + n) % n;
      if (off > n / 2) off -= n;
      el.style.setProperty('--off', off);
      el.classList.toggle('is-center', off === 0);
      el.classList.toggle('is-side', Math.abs(off) === 1);
      el.classList.toggle('is-back', Math.abs(off) >= 2);
      el.dataset.select = id;
    });

    existing.forEach((el, id) => { if (!keep.has(id)) el.remove(); });

    $('car-prev').hidden = n < 2;
    $('car-next').hidden = n < 2;
  }

  /** 캐러셀을 왼쪽(-1)/오른쪽(+1)으로 넘길 때 가운데로 올 검 id */
  function getNeighborId(state, dir) {
    const { slides, center } = getStageSlides(state);
    if (slides.length < 2) return null;
    return slides[(center + dir + slides.length) % slides.length].sword.id;
  }

  function renderStage(state) {
    renderCarousel(state);
    const sword = G.getSelectedSword(state);
    const btn = $('btn-enhance');
    $('stage-empty').hidden = !!sword;

    if (!sword) {
      setTierColor('#555');
      $('stage-name').textContent = '검이 없어요';
      $('stage-sell').textContent = '상점에서 나뭇가지를 무료로 받으세요';
      setOdds(0, 0, 0);
      $('enhance-label').textContent = '상점으로';
      $('enhance-cost').textContent = '나뭇가지 받기';
      btn.disabled = false;
      btn.dataset.mode = 'goShop';
      return;
    }

    const sw = G.getSword(sword.level);
    const info = G.getEnhanceInfo(sword.level);
    setTierColor(sw.color);
    $('stage-name').textContent = G.getSwordLabel(sword.level);
    $('stage-sell').textContent = '판매가 ' + fmt(sw.sell) + 'G';

    btn.dataset.mode = 'enhance';
    if (info.isMax) {
      setOdds(0, 0, 0);
      $('enhance-label').textContent = 'MAX';
      $('enhance-cost').textContent = '최고 단계 달성!';
      btn.disabled = true;
    } else {
      setOdds(info.success, info.down, info.destroy);
      $('enhance-label').textContent = '강화하기';
      $('enhance-cost').textContent = fmt(info.cost) + 'G';
      btn.disabled = state.gold < info.cost;
    }
  }

  function setTierColor(color) {
    document.documentElement.style.setProperty('--tier', color);
  }

  function setOdds(s, d, x) {
    $('seg-success').style.width = s + '%';
    $('seg-down').style.width = d + '%';
    $('seg-destroy').style.width = x + '%';
    $('p-success').textContent = s;
    $('p-down').textContent = d;
    $('p-destroy').textContent = x;
  }

  /* ---------- 보관함 ---------- */
  function oddsText(level) {
    const info = G.getEnhanceInfo(level);
    if (info.isMax) return '최고 단계';
    return `<span class="c-success">성공 ${info.success}%</span> <span class="c-down">하락 ${info.down}%</span> <span class="c-destroy">파괴 ${info.destroy}%</span>`;
  }

  function renderStorage(state) {
    const list = G.getSortedSwords(state);
    $('storage-count').textContent = countText(state);
    if (list.length === 0) {
      $('storage-list').innerHTML = '<li class="list-empty">보관 중인 검이 없어요.</li>';
      return;
    }
    $('storage-list').innerHTML = list.map((s) => {
      const sw = G.getSword(s.level);
      const sel = s.id === state.selectedId;
      return `
        <li class="list-card px-box${sel ? ' is-selected' : ''}">
          <img class="px" src="${sw.img}" alt="${sw.name}" />
          <div class="lc-info">
            <div class="lc-name" style="color:${sw.color}">${G.getSwordLabel(s.level)}</div>
            <div class="lc-sub">판매가 ${fmt(sw.sell)}G</div>
            <div class="lc-odds">${oddsText(s.level)}</div>
          </div>
          <button class="btn btn-gold btn-small" data-select="${s.id}" data-goto="forge">강화하기</button>
        </li>`;
    }).join('');
  }

  function renderCodex(state) {
    let found = 0;
    $('codex-grid').innerHTML = C.SWORDS.map((_, level) => {
      const sw = G.getSword(level);
      if (!G.isDiscovered(state, level)) {
        return `
          <div class="codex-cell px-box is-locked">
            <img class="px" src="${sw.img}" alt="" />
            <span>+${level} ???</span>
          </div>`;
      }
      found++;
      return `
        <button class="codex-cell px-box" data-view="${level}">
          <img class="px" src="${sw.img}" alt="${sw.name}" />
          <span style="color:${sw.color}">+${level} ${sw.name}</span>
        </button>`;
    }).join('');
    $('codex-count').textContent = `${found}/${C.SWORDS.length}`;
  }

  /* ---------- 감상 창 (추후 검 전용 이펙트를 여기에 입힘) ---------- */
  function openViewer(level) {
    const sw = G.getSword(level);
    const info = G.getEnhanceInfo(level);
    $('viewer-img').src = sw.img;
    $('viewer-img').alt = sw.name;
    $('viewer-name').textContent = G.getSwordLabel(level);
    $('viewer-name').style.color = sw.color;
    $('viewer-desc').textContent = sw.desc || '';
    $('viewer-stats').innerHTML = `
      <div><dt>판매가</dt><dd>${fmt(sw.sell)}G</dd></div>
      <div><dt>강화 성공률</dt><dd>${info.isMax ? '최고 단계' : info.success + '%'}</dd></div>`;
    $('viewer').style.setProperty('--vcolor', sw.color);
    $('viewer').hidden = false;
  }

  function closeViewer() {
    $('viewer').hidden = true;
  }

  /* ---------- 판매소 ---------- */
  function renderSell(state, pendingSellId) {
    const list = G.getSortedSwords(state);
    $('sell-count').textContent = countText(state);
    if (list.length === 0) {
      $('sell-list').innerHTML = '<li class="list-empty">팔 수 있는 검이 없어요.</li>';
      return;
    }
    $('sell-list').innerHTML = list.map((s) => {
      const sw = G.getSword(s.level);
      const confirming = s.id === pendingSellId;
      return `
        <li class="list-card px-box">
          <img class="px" src="${sw.img}" alt="${sw.name}" />
          <div class="lc-info">
            <div class="lc-name" style="color:${sw.color}">${G.getSwordLabel(s.level)}</div>
            <div class="lc-price">${fmt(sw.sell)}G</div>
          </div>
          <button class="btn ${confirming ? 'btn-red' : 'btn-gold'} btn-small" data-sell="${s.id}">${confirming ? '정말?' : '판매'}</button>
        </li>`;
    }).join('');
  }

  /* =========================================================
     메시지
     ========================================================= */
  function setResultLine(text, kind) {
    const el = $('result-line');
    el.textContent = text;
    el.className = 'result-line' + (kind ? ' r-' + kind : '');
  }

  function setHint(id, text) {
    $(id).textContent = text;
  }

  function bumpGold() {
    restart(document.querySelector('.gold'), 'bump');
  }

  /* =========================================================
     강화 연출
     ========================================================= */
  function startForging() {
    const stage = $('stage');
    stage.classList.remove('is-success', 'is-down');
    stage.classList.add('is-forging');
    $('btn-enhance').disabled = true;
    $('enhance-label').textContent = '두드리는 중…';
  }

  function restart(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth; // 같은 애니메이션을 다시 재생하기 위한 트릭
    el.classList.add(cls);
  }

  function flash(kind) {
    const el = $('screen-flash');
    el.className = 'screen-flash';
    void el.offsetWidth;
    el.classList.add('f-' + kind);
  }

  function floatText(text, color) {
    const el = $('float-text');
    el.textContent = text;
    el.style.color = color;
    restart(el, 'show');
  }

  function sparks(count, color) {
    const layer = $('fx-layer');
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const dist = 60 + Math.random() * 50;
      p.className = 'spark';
      p.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
      p.style.setProperty('--dy', Math.round(Math.sin(ang) * dist) + 'px');
      p.style.setProperty('--c', color);
      layer.appendChild(p);
      setTimeout(() => p.remove(), 800);
    }
  }

  function shatter(imgSrc) {
    const layer = $('fx-layer');
    ['left', 'right'].forEach((side) => {
      const s = document.createElement('span');
      s.className = 'shard ' + side;
      s.style.backgroundImage = `url(${imgSrc})`;
      s.style.setProperty('--dx', side === 'left' ? '-70px' : '70px');
      s.style.setProperty('--rot', side === 'left' ? '-35deg' : '35deg');
      layer.appendChild(s);
      setTimeout(() => s.remove(), 1000);
    });
  }

  /**
   * 강화 결과 연출
   * @param result    game.enhance()의 result
   * @param oldImg    강화 전 검 이미지 (파괴 연출용)
   * @param newState  강화 후 state
   * @param onDone    연출이 끝나 다음 조작이 가능해질 때 호출
   */
  function playResult(result, oldImg, newState, onDone) {
    const stage = $('stage');
    stage.classList.remove('is-forging');
    const fromLabel = G.getSwordLabel(result.from);
    const toLabel = G.getSwordLabel(result.to);

    switch (result.type) {
      case 'success': {
        const sw = G.getSword(result.to);
        const isMax = result.to >= C.MAX_LEVEL;
        restart(stage, 'is-success');
        flash('success');
        sparks(isMax ? 32 : 18, sw.color);
        floatText(isMax ? '전설 완성!!' : '진화!', sw.color);
        setResultLine(`${josa(fromLabel, '이', '가')} ${josa(toLabel, '으로', '로')} 진화했다!`, 'success');
        break;
      }
      case 'down':
        restart(stage, 'is-down');
        flash('down');
        floatText('하락…', '#9aa0b0');
        setResultLine(`강화 실패… ${josa(toLabel, '으로', '로')} 되돌아갔다`, 'down');
        break;
      case 'keep':
        restart(stage, 'is-down');
        floatText('실패', '#9aa0b0');
        setResultLine('강화 실패! (더 내려갈 단계가 없어 유지)', 'keep');
        break;
      case 'destroy': {
        const centerImg = document.querySelector('.slide.is-center img');
        if (centerImg) centerImg.style.visibility = 'hidden';
        shatter(oldImg);
        flash('destroy');
        restart($('app'), 'is-shaking');
        floatText('파괴!!', '#ff4d4d');
        setResultLine(`${josa(fromLabel, '이', '가')} 산산조각 났다…`, 'destroy');
        setTimeout(() => {
          renderStage(newState);
          if (onDone) onDone();
        }, 900);
        return;
      }
    }
    if (onDone) onDone();
  }

  return {
    showTab,
    getCurrentTab,
    render,
    renderStage,
    getNeighborId,
    openViewer,
    closeViewer,
    setResultLine,
    setHint,
    bumpGold,
    startForging,
    playResult,
    IDLE_TEXT,
  };
})();
