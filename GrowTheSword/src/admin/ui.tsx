import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { errText, type Fail, type Res } from './types';

export const fmt = (n: number) => n.toLocaleString('ko-KR');
export const when = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** 화면에 들어올 때 한 번 불러오고, reload()로 다시 불러온다 */
export function useLoad<T>(fn: () => Promise<Res<T>>, deps: unknown[]) {
  const [state, set] = useState<{ loading: boolean; data?: T; error?: Fail }>({ loading: true });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    const r = await fnRef.current();
    set(r.ok ? { loading: false, data: r } : { loading: false, error: r });
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { set((s) => ({ ...s, loading: true })); void reload(); }, deps);
  return { ...state, reload };
}

export function Loading({ s }: { s: { loading: boolean; error?: Fail } }) {
  if (s.loading) return <p className="ad-muted">불러오는 중…</p>;
  if (s.error) return <p className="ad-err">{errText(s.error)}</p>;
  return null;
}

/**
 * 값을 바꾸는 모든 동작이 거치는 확인 창. 사유를 반드시 적게 한다.
 * run이 성공하면 닫히고 onDone이 불린다. 실패하면 창을 닫지 않고 오류를 보여 준다.
 */
export function ActionDialog({
  title, children, confirmText, danger, needReason = true, canSubmit = true, run, onClose, onDone,
}: {
  title: string; children?: ReactNode; confirmText: string; danger?: boolean; needReason?: boolean; canSubmit?: boolean;
  run: (reason: string) => Promise<Res>; onClose: () => void; onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    const r = await run(reason.trim());
    setBusy(false);
    if (r.ok) { onDone(); onClose(); } else setErr(errText(r));
  };
  return (
    <div className="ad-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="ad-dialog" role="dialog" aria-label={title}>
        <h3>{title}</h3>
        {children}
        {needReason && (
          <label className="ad-field">
            <span>사유 (기록에 남습니다)</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 체육 부스 보상 누락" maxLength={100} />
          </label>
        )}
        {err && <p className="ad-err">{err}</p>}
        <div className="ad-row end">
          <button className="ad-btn" onClick={onClose} disabled={busy}>취소</button>
          <button className={`ad-btn ${danger ? 'danger' : 'primary'}`} onClick={submit}
            disabled={busy || !canSubmit || (needReason && reason.trim().length < 2)}>
            {busy ? '처리 중…' : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="ad-field">
      <span>{label}</span>
      {children}
      {hint && <small className="ad-muted">{hint}</small>}
    </label>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="ad-stat">
      <div className="ad-stat-l">{label}</div>
      <div className="ad-stat-v">{value}</div>
      {sub && <div className="ad-muted">{sub}</div>}
    </div>
  );
}
