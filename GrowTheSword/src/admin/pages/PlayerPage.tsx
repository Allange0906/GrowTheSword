import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, newRequestId } from '../adminApi';
import { KIND_LABEL, type Kind, type SwordRow } from '../types';
import { ActionDialog, Field, fmt, Loading, useLoad, when } from '../ui';

type Dlg =
  | { t: 'grant'; kind: Kind }
  | { t: 'give' }
  | { t: 'step'; sword: SwordRow }
  | { t: 'remove'; sword: SwordRow }
  | { t: 'nick' } | { t: 'ban' } | { t: 'pin' } | { t: 'delete' }
  | { t: 'void'; grant: string };

export default function PlayerPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const s = useLoad(() => api.player(id), [id]);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const d = s.data?.data;
  const p = d?.profile;
  const close = () => setDlg(null);

  return (
    <>
      <p><Link to="/players">← 플레이어 목록</Link></p>
      <Loading s={s} />
      {p && d && (
        <>
          <h1>
            {p.nickname} <span className="ad-muted">학번 {p.login_id}</span>
            {p.banned && <span className="ad-tag bad">밴</span>}
          </h1>
          {p.banned && p.ban_reason && <p className="ad-err">밴 사유: {p.ban_reason}</p>}

          <h2>소지품</h2>
          <div className="ad-grid">
            {(['gold', 'ticket', 'charm_lo', 'charm_hi'] as Kind[]).map((k) => (
              <div className="ad-stat" key={k}>
                <div className="ad-stat-l">{KIND_LABEL[k]}</div>
                <div className="ad-stat-v">{fmt(p[k])}</div>
                <button className="ad-btn small" onClick={() => setDlg({ t: 'grant', kind: k })}>지급 / 회수</button>
              </div>
            ))}
          </div>

          <h2>검 <button className="ad-btn small" onClick={() => setDlg({ t: 'give' })}>검 지급</button></h2>
          <table className="ad-table">
            <thead><tr><th>단계</th><th>각인</th><th>상태</th><th /></tr></thead>
            <tbody>
              {d.swords.map((w) => (
                <tr key={w.id}>
                  <td>+{w.step}</td><td>{w.engraved_name ?? '-'}</td>
                  <td>{w.is_equipped && <span className="ad-tag">장착</span>} {w.is_listed && <span className="ad-tag warn">매물</span>}</td>
                  <td className="r">
                    <button className="ad-btn small" onClick={() => setDlg({ t: 'step', sword: w })}>단계 변경</button>{' '}
                    <button className="ad-btn small danger" onClick={() => setDlg({ t: 'remove', sword: w })}>삭제</button>
                  </td>
                </tr>
              ))}
              {!d.swords.length && <tr><td colSpan={4} className="ad-muted">검이 없습니다.</td></tr>}
            </tbody>
          </table>

          <h2>통계</h2>
          <p className="ad-muted">강화 {fmt(p.tries)}회 · 성공 {fmt(p.succ)} · 대성공 {fmt(p.crit)} · 파괴 {fmt(p.destroyed)} · 가입 {when(p.created_at)}</p>

          <h2>지급 내역</h2>
          <table className="ad-table">
            <thead><tr><th>시각</th><th>종류</th><th className="r">수량</th><th>사유</th><th /></tr></thead>
            <tbody>
              {d.grants.map((g) => (
                <tr key={g.id} className={g.voided_at ? 'void' : ''}>
                  <td>{when(g.created_at)}</td><td>{KIND_LABEL[g.kind]}</td><td className="r">{fmt(g.amount)}</td><td>{g.reason}</td>
                  <td className="r">{g.voided_at ? <span className="ad-tag">취소됨</span> :
                    <button className="ad-btn small" onClick={() => setDlg({ t: 'void', grant: g.id })}>지급 취소</button>}</td>
                </tr>
              ))}
              {!d.grants.length && <tr><td colSpan={5} className="ad-muted">내역이 없습니다.</td></tr>}
            </tbody>
          </table>
          {d.trades.length > 0 && (<><h2>최근 거래</h2><ul>{d.trades.map((t) => <li key={t.id}>{when(t.created_at)} {t.text}</li>)}</ul></>)}

          <h2>계정 관리</h2>
          <div className="ad-row">
            <button className="ad-btn" onClick={() => setDlg({ t: 'nick' })}>닉네임 변경</button>
            <button className="ad-btn" onClick={() => setDlg({ t: 'pin' })}>PIN 재설정</button>
            <button className={`ad-btn ${p.banned ? '' : 'danger'}`} onClick={() => setDlg({ t: 'ban' })}>{p.banned ? '밴 해제' : '밴'}</button>
            <button className="ad-btn danger" onClick={() => setDlg({ t: 'delete' })}>계정 삭제</button>
          </div>

          {dlg && <Dialogs dlg={dlg} pid={p.id} loginId={p.login_id} nick={p.nickname} banned={p.banned} close={close}
            done={() => { void s.reload(); }} afterDelete={() => nav('/players')} />}
        </>
      )}
    </>
  );
}

function Dialogs({ dlg, pid, loginId, nick, banned, close, done, afterDelete }: {
  dlg: Dlg; pid: string; loginId: string; nick: string; banned: boolean; close: () => void; done: () => void; afterDelete: () => void;
}) {
  const [num, setNum] = useState('');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'give' | 'take'>('give');
  // 확인 창이 열려 있는 동안 같은 요청 번호를 쓴다 (더블클릭·재시도가 두 번 지급되지 않게)
  const rid = useRef(newRequestId());
  const n = Number(num);
  const intOk = num !== '' && Number.isInteger(n) && n > 0;

  switch (dlg.t) {
    case 'grant': {
      const amount = mode === 'give' ? n : -n;
      return (
        <ActionDialog title={`${KIND_LABEL[dlg.kind]} 지급 / 회수`} confirmText={mode === 'give' ? '지급' : '회수'} danger={mode === 'take'}
          canSubmit={intOk} onClose={close} onDone={done}
          run={(reason) => api.grant({ requestId: rid.current, player: pid, kind: dlg.kind, amount, reason })}>
          <div className="ad-row">
            <label><input type="radio" checked={mode === 'give'} onChange={() => setMode('give')} /> 지급</label>
            <label><input type="radio" checked={mode === 'take'} onChange={() => setMode('take')} /> 회수</label>
          </div>
          <Field label="수량"><input inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} autoFocus /></Field>
        </ActionDialog>
      );
    }
    case 'give': {
      const ok = num !== '' && Number.isInteger(n) && n >= 0 && n <= 140;
      return (
        <ActionDialog title="검 지급" confirmText="지급" canSubmit={ok} onClose={close} onDone={done}
          run={(reason) => api.giveSword({ requestId: rid.current, player: pid, step: n, reason })}>
          <Field label="단계 (0 ~ 140)"><input inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} autoFocus /></Field>
        </ActionDialog>
      );
    }
    case 'step': {
      const ok = num !== '' && Number.isInteger(n) && n >= 0 && n <= 140;
      return (
        <ActionDialog title={`검 단계 변경 (현재 +${dlg.sword.step})`} confirmText="변경" canSubmit={ok} onClose={close} onDone={done}
          run={(reason) => api.setSwordStep(dlg.sword.id, n, reason)}>
          <Field label="새 단계 (0 ~ 140)"><input inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} autoFocus /></Field>
        </ActionDialog>
      );
    }
    case 'remove':
      return (
        <ActionDialog title="검 삭제" confirmText="삭제" danger onClose={close} onDone={done} run={(reason) => api.removeSword(dlg.sword.id, reason)}>
          <p>+{dlg.sword.step} 검을 삭제합니다. {dlg.sword.is_listed && '매물로 올라간 검이라 매물도 함께 취소됩니다. '}되돌릴 수 없습니다.</p>
        </ActionDialog>
      );
    case 'nick':
      return (
        <ActionDialog title="닉네임 변경" confirmText="변경" canSubmit={text.trim().length >= 2} onClose={close} onDone={done}
          run={(reason) => api.setNickname(pid, text, reason)}>
          <Field label={`새 닉네임 (현재: ${nick})`} hint="2~10자. 서버가 규칙과 중복을 검사합니다.">
            <input value={text} maxLength={10} onChange={(e) => setText(e.target.value)} autoFocus />
          </Field>
        </ActionDialog>
      );
    case 'ban':
      return (
        <ActionDialog title={banned ? '밴 해제' : '밴'} confirmText={banned ? '해제' : '밴'} danger={!banned} onClose={close} onDone={done}
          run={(reason) => api.ban(pid, !banned, reason)}>
          <p>{banned ? '이 플레이어가 다시 게임을 할 수 있게 됩니다.' : '이 플레이어는 강화·거래·구매를 할 수 없게 됩니다. 적은 사유는 본인 화면에 그대로 보입니다.'}</p>
        </ActionDialog>
      );
    case 'pin': {
      const ok = /^[0-9]{6}$/.test(text);
      return (
        <ActionDialog title="PIN 재설정" confirmText="재설정" canSubmit={ok} onClose={close} onDone={done}
          run={(reason) => api.resetPin(pid, text, reason)}>
          <Field label="새 PIN (숫자 6자리)" hint="본인에게 직접 알려 주세요. 기록에는 PIN이 남지 않습니다.">
            <input inputMode="numeric" maxLength={6} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} autoFocus />
          </Field>
        </ActionDialog>
      );
    }
    case 'delete':
      return (
        <ActionDialog title="계정 삭제" confirmText="영구 삭제" danger canSubmit={text.trim() === loginId} onClose={close}
          onDone={afterDelete} run={(reason) => api.deleteAccount(pid, text, reason)}>
          <p className="ad-err">되돌릴 수 없습니다. 이 계정의 검·골드·기록이 모두 사라집니다.</p>
          <Field label={`확인을 위해 학번(${loginId})을 입력`}><input value={text} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
        </ActionDialog>
      );
    case 'void':
      return (
        <ActionDialog title="지급 취소" confirmText="취소하기" danger onClose={close} onDone={done} run={(reason) => api.voidGrant(dlg.grant, reason)}>
          <p>준 만큼 회수합니다. 이미 써서 모자라면 가진 만큼만 회수됩니다.</p>
        </ActionDialog>
      );
  }
}
