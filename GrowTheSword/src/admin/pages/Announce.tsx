import { useEffect, useState } from 'react';
import { api } from '../adminApi';
import { LEVEL_LABEL, type Announcement, type Level } from '../types';
import { ActionDialog, Field, Loading, useLoad, when } from '../ui';

/** <input type="datetime-local"> 값(기기 시간대)과 ISO 문자열을 서로 바꾼다 */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const toIso = (v: string) => (v ? new Date(v).toISOString() : null);

/** 지금 학생에게 보이는 공지인지 (켜짐 + 기간 안) */
const live = (n: Announcement) => {
  const now = Date.now();
  return n.active && (!n.starts_at || Date.parse(n.starts_at) <= now) && (!n.ends_at || Date.parse(n.ends_at) > now);
};

type Dlg = { t: 'edit'; init: Partial<Announcement> } | { t: 'toggle'; n: Announcement } | { t: 'delete'; n: Announcement };

export default function Announce() {
  const list = useLoad(() => api.listAnnouncements(), []);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const close = () => setDlg(null);
  const done = () => void list.reload();

  return (
    <>
      <h1>공지·점검</h1>
      <Maintenance />

      <h2>전체 공지 <button className="ad-btn small primary" onClick={() => setDlg({ t: 'edit', init: { level: 'info', active: true } })}>새 공지</button></h2>
      <p className="ad-muted">켜져 있고 노출 기간 안인 공지가 모든 접속자에게 보입니다. 기간을 비우면 바로 시작하고 끝나지 않습니다.</p>
      <Loading s={list} />
      <table className="ad-table">
        <thead><tr><th>상태</th><th>등급</th><th>제목</th><th>기간</th><th /></tr></thead>
        <tbody>
          {list.data?.rows.map((n) => (
            <tr key={n.id}>
              <td>{live(n) ? <span className="ad-tag warn">노출 중</span> : <span className="ad-tag">{n.active ? '대기/만료' : '꺼짐'}</span>}</td>
              <td><span className={`ad-tag lv-${n.level}`}>{LEVEL_LABEL[n.level]}</span></td>
              <td><b>{n.title}</b><div className="ad-muted ad-small">{n.body}</div></td>
              <td className="ad-small">{n.starts_at ? when(n.starts_at) : '즉시'} ~ {n.ends_at ? when(n.ends_at) : '계속'}</td>
              <td className="r">
                <button className="ad-btn small" onClick={() => setDlg({ t: 'edit', init: n })}>수정</button>{' '}
                <button className="ad-btn small" onClick={() => setDlg({ t: 'toggle', n })}>{n.active ? '끄기' : '켜기'}</button>{' '}
                <button className="ad-btn small danger" onClick={() => setDlg({ t: 'delete', n })}>삭제</button>
              </td>
            </tr>
          ))}
          {list.data && !list.data.rows.length && <tr><td colSpan={5} className="ad-muted">공지가 없습니다.</td></tr>}
        </tbody>
      </table>

      {dlg?.t === 'edit' && <EditDialog init={dlg.init} onClose={close} onDone={done} />}
      {dlg?.t === 'toggle' && (
        <ActionDialog title={dlg.n.active ? '공지 끄기' : '공지 켜기'} confirmText={dlg.n.active ? '끄기' : '켜기'} onClose={close} onDone={done}
          run={(r) => api.setAnnouncementActive(dlg.n.id, !dlg.n.active, r)}><p>「{dlg.n.title}」</p></ActionDialog>
      )}
      {dlg?.t === 'delete' && (
        <ActionDialog title="공지 삭제" confirmText="삭제" danger onClose={close} onDone={done} run={(r) => api.deleteAnnouncement(dlg.n.id, r)}>
          <p>「{dlg.n.title}」을(를) 삭제합니다. 다시 쓸 수도 있다면 삭제 대신 '끄기'를 쓰세요.</p>
        </ActionDialog>
      )}
    </>
  );
}

function EditDialog({ init, onClose, onDone }: { init: Partial<Announcement>; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState(init.title ?? '');
  const [body, setBody] = useState(init.body ?? '');
  const [level, setLevel] = useState<Level>(init.level ?? 'info');
  const [active, setActive] = useState(init.active ?? true);
  const [from, setFrom] = useState(toLocal(init.starts_at ?? null));
  const [to, setTo] = useState(toLocal(init.ends_at ?? null));
  const badRange = !!from && !!to && new Date(to) <= new Date(from);
  return (
    <ActionDialog title={init.id ? '공지 수정' : '새 공지'} confirmText="저장" canSubmit={title.trim() !== '' && !badRange} onClose={onClose} onDone={onDone}
      run={(reason) => api.saveAnnouncement({ id: init.id, title, body, level, active, starts_at: toIso(from), ends_at: toIso(to) }, reason)}>
      <Field label="제목 (40자)"><input maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></Field>
      <Field label="내용 (500자)"><textarea maxLength={500} rows={4} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      <Field label="등급" hint="긴급은 게임 화면 맨 위에 눈에 띄게 표시하도록 쓰입니다.">
        <select value={level} onChange={(e) => setLevel(e.target.value as Level)}>
          {(Object.keys(LEVEL_LABEL) as Level[]).map((k) => <option key={k} value={k}>{LEVEL_LABEL[k]}</option>)}
        </select>
      </Field>
      <Field label="노출 시작 (비우면 즉시)"><input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
      <Field label="노출 끝 (비우면 계속)"><input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      {badRange && <p className="ad-err">끝나는 시각이 시작보다 늦어야 합니다.</p>}
      <label className="ad-row"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> 저장하면 바로 켜기</label>
    </ActionDialog>
  );
}

function Maintenance() {
  const s = useLoad(() => api.getStatus(), []);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const st = s.data?.status;
  useEffect(() => { if (st) setMsg(st.message); }, [st]);
  return (
    <div className={`ad-stat wide ${st?.maintenance ? 'alert' : ''}`}>
      <div className="ad-stat-l">점검 모드</div>
      <Loading s={s} />
      {st && (
        <>
          <div className="ad-stat-v">{st.maintenance ? '🔧 점검 중 (학생 접속 차단)' : '정상 운영'}</div>
          {st.maintenance && st.message && <div className="ad-muted">안내 문구: {st.message}</div>}
          <button className={`ad-btn small ${st.maintenance ? 'primary' : 'danger'}`} onClick={() => setOpen(true)}>
            {st.maintenance ? '점검 끝내기' : '점검 시작'}
          </button>
          {open && (
            <ActionDialog title={st.maintenance ? '점검 끝내기' : '점검 시작'} confirmText={st.maintenance ? '해제' : '점검 시작'}
              danger={!st.maintenance} onClose={() => setOpen(false)} onDone={() => void s.reload()}
              run={(reason) => api.setMaintenance(!st.maintenance, msg, reason)}>
              {!st.maintenance && <p className="ad-err">시작하면 학생이 게임에 들어올 수 없고 이미 접속한 학생도 안내 화면을 보게 됩니다. 관리자 페이지는 계속 쓸 수 있습니다.</p>}
              <Field label="학생에게 보일 안내 문구 (200자)"><input maxLength={200} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="예: 12시까지 서버 점검 중입니다." /></Field>
            </ActionDialog>
          )}
        </>
      )}
    </div>
  );
}
