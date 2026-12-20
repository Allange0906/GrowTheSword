import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../adminApi';
import type { PlayerRow } from '../types';
import { errText, PAGE_SIZE } from '../types';
import { fmt, when } from '../ui';

export default function Players() {
  const nav = useNavigate();
  // 검색어와 페이지를 주소에 둔다. 플레이어를 보고 뒤로 가면 보던 페이지로 돌아온다
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const page = Math.max(0, (Number(params.get('p')) || 1) - 1);
  const go = (nextQ: string, nextPage: number) => setParams(
    { ...(nextQ && { q: nextQ }), ...(nextPage > 0 && { p: String(nextPage + 1) }) }, { replace: true });
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<PlayerRow[]>([]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  // 입력을 멈추고 0.3초 뒤에 찾는다. 늦게 온 옛 응답이 새 결과를 덮지 않게 한다.
  useEffect(() => {
    let dead = false;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await api.findPlayers(q, page);
      if (dead) return;
      setLoading(false);
      if (!r.ok) { setErr(errText(r)); return; }
      setRows(r.rows); setTotal(r.total ?? r.rows.length); setErr('');
    }, 300);
    return () => { dead = true; clearTimeout(t); };
  }, [q, page]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <h1>플레이어</h1>
      <input className="ad-search" placeholder="학번 또는 닉네임" value={q} onChange={(e) => go(e.target.value, 0)} autoFocus />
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
      <div className="ad-pager">
        <button className="ad-btn" disabled={loading || page === 0} onClick={() => go(q, page - 1)}>이전</button>
        <span>{page + 1} / {pages} 페이지 · 전체 {fmt(total)}명</span>
        <button className="ad-btn" disabled={loading || page + 1 >= pages} onClick={() => go(q, page + 1)}>다음</button>
      </div>
      <p className="ad-muted ad-small">학번은 개인정보이니 화면을 공유할 때 주의하세요.</p>
    </>
  );
}
