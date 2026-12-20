import { useEffect, useState } from 'react';
import { supabase } from '../server/client';

/** 관리자 페이지의 전체 공지·점검 상태와 내 계정의 밴 여부를 30초마다 읽는다 */
interface Notice { id: string; title: string; body: string; level: 'info' | 'warn' | 'urgent' }
const HIDDEN_KEY = 'forge-hidden-notices';
const readHidden = (): string[] => {
  try { return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]'); } catch { return []; }
};

export function useNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [maintenance, setMaintenance] = useState<string | null>(null);   // null = 점검 아님
  const [hidden, setHidden] = useState<string[]>(readHidden);
  const [ban, setBan] = useState<string | null>(null);                   // null = 밴 아님, 값 = 사유

  useEffect(() => {
    let alive = true;
    const read = async () => {
      if (document.hidden) return;
      // 읽기에 실패하면(로그인 전, 통신 오류) 보이던 것을 그대로 둔다
      const uid = (await supabase.auth.getSession()).data.session?.user.id;
      const [a, s, me] = await Promise.all([
        supabase.from('announcements').select('id,title,body,level').order('created_at', { ascending: false }).limit(3),
        supabase.from('app_status').select('maintenance,message').limit(1),
        uid ? supabase.from('profiles').select('banned,ban_reason').eq('id', uid).maybeSingle() : null,
      ]);
      if (!alive) return;
      if (me?.data) setBan(me.data.banned ? String(me.data.ban_reason ?? '') : null);
      if (a.data) setNotices(a.data as Notice[]);
      if (s.data?.[0]) setMaintenance(s.data[0].maintenance ? String(s.data[0].message) : null);
    };
    void read();
    const timer = setInterval(() => void read(), 30000);
    const onShow = () => void read();
    document.addEventListener('visibilitychange', onShow);
    const { data } = supabase.auth.onAuthStateChange(() => { setTimeout(() => void read(), 0); });
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
      data.subscription.unsubscribe();
    };
  }, []);

  const hide = (id: string) => {
    const next = [...hidden, id].slice(-50);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    setHidden(next);
  };
  // 긴급 공지와 밴 안내는 닫을 수 없다
  const shown = notices.filter((n) => n.level === 'urgent' || !hidden.includes(n.id));
  if (ban !== null) shown.unshift({ id: 'ban', title: '이용이 제한된 계정입니다', body: ban && `사유: ${ban}`, level: 'urgent' });
  return { notices: shown, maintenance, hide };
}

export function NoticeBanners({ notices, onHide }: { notices: Notice[]; onHide: (id: string) => void }) {
  return (
    <>
      {notices.map((n) => (
        <div key={n.id} className={`px notice ${n.level}`} role={n.level === 'urgent' ? 'alert' : 'status'}>
          <div><b>{n.title}</b>{n.body && <p>{n.body}</p>}</div>
          {n.level !== 'urgent' && <button className="btn sm" type="button" onClick={() => onHide(n.id)}>닫기</button>}
        </div>
      ))}
    </>
  );
}

export function MaintenanceScreen({ message }: { message: string }) {
  return (
    <div className="signup maintenance" role="alert">
      <div className="px supanel">
        <h1>점검 중입니다</h1>
        <p>{message || '잠시 후 다시 이용해 주세요.'}</p>
      </div>
    </div>
  );
}
