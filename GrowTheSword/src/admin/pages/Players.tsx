import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../adminApi';
import type { PlayerRow } from '../types';
import { errText } from '../types';
import { fmt, when } from '../ui';

export default function Players() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<PlayerRow[]>([]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  // 입력을 멈추고 0.3초 뒤에 찾는다. 늦게 온 옛 응답이 새 결과를 덮지 않게 한다.
  useEffect(() => {
    let dead = false;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await api.findPlayers(q);
      if (dead) return;
      setLoading(false);
      if (r.ok) { setRows(r.rows); setErr(''); } else setErr(errText(r));
    }, 300);
    return () => { dead = true; clearTimeout(t); };
  }, [q]);

  return (
    <>
      <h1>플레이어</h1>
      <input className="ad-search" placeholder="학번 또는 닉네임" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      {err && <p className="ad-err">{err}</p>}
      <table className="ad-table">
        <thead><tr><th>학번</th><th>닉네임</th><th className="r">골드</th><th>가입</th><th>상태</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className="click" onClick={() => nav(`/players/${p.id}`)}>
              <td>{p.login_id}</td><td>{p.nickname}</td><td className="r">{fmt(p.gold)}</td><td>{when(p.created_at)}</td>
              <td>{p.banned ? <span className="ad-tag bad">밴</span> : ''}</td>
            </tr>
          ))}
          {!rows.length && !loading && <tr><td colSpan={5} className="ad-muted">검색 결과가 없습니다.</td></tr>}
        </tbody>
      </table>
      <p className="ad-muted ad-small">최대 30명까지 보여 줍니다. 학번은 개인정보이니 화면을 공유할 때 주의하세요.</p>
    </>
  );
}
