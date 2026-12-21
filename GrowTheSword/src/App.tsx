import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { DEFAULT_PAGE, PAGES, isPageId, type PageId } from './routes';
import { startGame, type GameHandle } from './game/engine';
import Hud from './components/Hud';
import ForgePage from './pages/ForgePage';
import TradePage from './pages/TradePage';
import ShopPage from './pages/ShopPage';
import RankPage from './pages/RankPage';
import RaidPage from './pages/RaidPage';
import Dock from './components/Dock';
import FocusOverlay from './components/FocusOverlay';
import Modal from './components/Modal';
import Tutorial from './components/Tutorial';
import { useNotices, NoticeBanners, MaintenanceScreen } from './components/Notices';
import Signup, { ACCOUNT_KEY } from './components/Signup';
import { signOutThisDevice } from './server/auth';
import { loadServerState } from './server/load';
import { BOOTH } from './server/booth';

// 페이지 내용은 게임 엔진이 id로 찾아 직접 갱신한다. 그래서 다섯 페이지는 늘 DOM에 두고
// (강화 페이지의 캔버스·3D 장면이 탭을 옮겨도 살아 있어야 함) 지금 라우트의 페이지만 보이게 한다 — 원본과 같은 방식.
const PAGE_VIEWS: Record<PageId, () => ReactNode> = {
  forge: ForgePage,
  trade: TradePage,
  shop: ShopPage,
  rank: RankPage,
  raid: RaidPage,
};

/** 페이지 한 장의 겉 틀. 안쪽 내용은 다시 그리지 않도록 memo */
const PageSection = memo(function PageSection({ id, active }: { id: PageId; active: boolean }) {
  const View = PAGE_VIEWS[id];
  return (
    <section className={'page' + (active ? ' on' : '')} id={`page-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`}>
      <View />
    </section>
  );
});

function Shell() {
  const { page: param } = useParams();
  const valid = isPageId(param);
  const page: PageId = valid ? param : DEFAULT_PAGE;
  const navigate = useNavigate();
  const game = useRef<GameHandle | null>(null);
  const { notices, maintenance, hide } = useNotices();
  // 서버의 내 상태를 읽기 전에는 덮개를 띄운다 (게임은 뒤에서 이미 돌고 있다)
  const [status, setStatus] = useState<'loading' | 'out' | 'in' | 'error'>('loading');

  /** 로그인이 남아 있으면 서버 상태를 게임에 넣고 시작한다. 없으면 가입 화면. */
  const enter = useCallback(async () => {
    setStatus('loading');
    try {
      const state = await loadServerState();
      if (!state) {
        await signOutThisDevice();
        setStatus('out');
        return;
      }
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ sid: state.sid, nick: state.nick }));
      game.current?.applyServer(state);
      game.current?.accountReady();
      setStatus('in');
    } catch (e) {
      console.error(e);
      setStatus('error');
    }
  }, []);

  // 화면이 모두 그려진 뒤 엔진 시작 (한 번만)
  useEffect(() => {
    game.current = startGame(page);
    void enter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 부스 모드: 부모(관리자 페이지)가 플레이어를 바꾸면 그 사람의 상태를 다시 받아 화면에 넣는다
  useEffect(() => {
    if (!BOOTH) return;
    const on = () => { void loadServerState().then((s) => { if (s) game.current?.applyServer(s); }); };
    window.addEventListener('booth-player', on);
    return () => window.removeEventListener('booth-player', on);
  }, []);

  // 라우트가 바뀌면 엔진에 알린다 (스크롤 맨 위로 + 해당 페이지 렌더)
  useEffect(() => {
    game.current?.setPage(page);
  }, [page]);

  return (
    <>
      {/* 없는 경로는 기본 페이지로. 레이아웃은 그대로 두어 엔진이 잡은 DOM이 사라지지 않게 한다 */}
      {!valid && <Navigate to={'/' + DEFAULT_PAGE} replace />}
      <div className="wrap">
        <Hud />
        {!BOOTH && <NoticeBanners notices={notices} onHide={hide} />}
        {PAGES.map((p) => (
          <PageSection key={p.id} id={p.id} active={p.id === page} />
        ))}
      </div>
      <Dock page={page} onSelect={(id) => navigate('/' + id)} />
      <FocusOverlay />
      <div id="toasts" aria-live="polite"></div>
      <div id="bursts" aria-hidden="true"></div>
      <Modal />
      <Tutorial />
      {status === 'out' && <Signup onDone={() => void enter()} />}
      {(status === 'loading' || status === 'error') && (
        <div className="signup" role="status">
          <div className="px supanel">
            <h1>{status === 'loading' ? '불러오는 중…' : '서버에 연결하지 못했습니다'}</h1>
            {status === 'error' && <button className="btn hot big" type="button" onClick={() => void enter()}>다시 시도</button>}
          </div>
        </div>
      )}
      {!BOOTH && maintenance !== null && <MaintenanceScreen message={maintenance} />}
    </>
  );
}

// 경로 하나(/:page)에 같은 Shell을 두어, 탭을 옮겨도 Shell이 다시 마운트되지 않는다
export default function App() {
  return (
    <Routes>
      <Route path="/:page" element={<Shell />} />
      <Route path="*" element={<Navigate to={'/' + DEFAULT_PAGE} replace />} />
    </Routes>
  );
}
