import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, MOCK } from './adminApi';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Players from './pages/Players';
import PlayerPage from './pages/PlayerPage';
import Grants from './pages/Grants';
import ConfigPage from './pages/ConfigPage';
import LogPage from './pages/LogPage';
import Announce from './pages/Announce';
import Market from './pages/Market';
import Booth from './pages/Booth';
import BoothShop from './pages/BoothShop';

type Me = { signedIn: boolean; isAdmin: boolean; email: string | null };

export default function AdminApp() {
  const [me, setMe] = useState<Me | null>(null);
  const refresh = () => api.me().then((r) => setMe(r.ok ? r : { signedIn: false, isAdmin: false, email: null }));
  useEffect(() => { void refresh(); }, []);

  if (!me) return <p className="ad-muted" style={{ padding: 24 }}>불러오는 중…</p>;
  if (!me.signedIn) return <Login onDone={refresh} />;
  if (!me.isAdmin)
    return (
      <div className="ad-center">
        <div className="ad-card">
          <h2>관리자 권한이 없습니다</h2>
          <p className="ad-muted">{me.email} 계정은 관리자 명단에 없습니다.</p>
          <button className="ad-btn" onClick={() => api.signOut().then(refresh)}>로그아웃</button>
        </div>
      </div>
    );

  return (
    <div className="ad-shell">
      <nav className="ad-nav">
        <div className="ad-brand">🔥 관리자</div>
        {([['/', '대시보드'], ['/players', '플레이어'], ['/grants', '부스·지급'], ['/booth', '특수 강화 화면'], ['/booth-shop', '부스 상점'], ['/market', '거래소'], ['/announce', '공지·점검'], ['/config', '수치 관리'], ['/log', '관리 기록']] as const).map(([to, t]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>{t}</NavLink>
        ))}
        <div className="ad-grow" />
        <a className="ad-navlink" href="../">← 게임으로</a>
        <div className="ad-muted ad-small">{me.email}</div>
        <button className="ad-btn small" onClick={() => api.signOut().then(refresh)}>로그아웃</button>
      </nav>
      <main className="ad-main">
        {MOCK && <div className="ad-mock">모의 서버 모드입니다. 실제 데이터가 아니며 이 브라우저에만 저장됩니다.</div>}
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/players" element={<Players />} />
          <Route path="/players/:id" element={<PlayerPage />} />
          <Route path="/grants" element={<Grants />} />
          <Route path="/booth" element={<Booth />} />
          <Route path="/booth-shop" element={<BoothShop />} />
          <Route path="/market" element={<Market />} />
          <Route path="/announce" element={<Announce />} />
          <Route path="/config" element={<ConfigPage />} />
          <Route path="/log" element={<LogPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
