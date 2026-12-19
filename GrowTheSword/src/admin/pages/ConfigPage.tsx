import { useEffect, useState } from 'react';
import { api } from '../adminApi';
import { CONFIG_FIELDS, type Config } from '../types';
import { ActionDialog, fmt, Loading, useLoad, when } from '../ui';

const LABEL = Object.fromEntries(CONFIG_FIELDS.map((f) => [f.key, f.label]));

export default function ConfigPage() {
  const s = useLoad(() => api.getConfig(), []);
  const hist = useLoad(() => api.configHistory(), []);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const cfg = s.data?.config;

  useEffect(() => {
    if (cfg) setDraft(Object.fromEntries(CONFIG_FIELDS.map((f) => [f.key, String(cfg[f.key])])));
  }, [cfg]);

  const changes: Partial<Config> = {};
  let invalid = false;
  if (cfg) for (const f of CONFIG_FIELDS) {
    const raw = draft[f.key];
    if (raw === undefined) continue;
    const v = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(v) || v < f.min || v > f.max) { invalid = true; continue; }
    if (v !== cfg[f.key]) changes[f.key] = v;
  }
  const keys = Object.keys(changes) as (keyof Config)[];

  return (
    <>
      <h1>수치 관리</h1>
      <p className="ad-warn">⚠️ 바꾸면 <b>즉시 모든 플레이어에게</b> 적용됩니다. 지금은 인게임 화면의 표시 가격이 서버 값을 따라가지 않을 수 있습니다 (docs/admin-contract.md 4장).</p>
      <Loading s={s} />
      {cfg && (
        <>
          <table className="ad-table">
            <thead><tr><th>항목</th><th>설명</th><th className="r">현재</th><th>새 값</th></tr></thead>
            <tbody>
              {CONFIG_FIELDS.map((f) => (
                <tr key={f.key}>
                  <td>{f.label}</td><td className="ad-muted">{f.hint}</td><td className="r">{f.key === 'charm_rate' ? cfg[f.key] : fmt(cfg[f.key])}</td>
                  <td><input className="ad-num" inputMode="decimal" value={draft[f.key] ?? ''}
                    onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                    {changes[f.key] !== undefined && <span className="ad-tag warn">변경</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {invalid && <p className="ad-err">범위를 벗어났거나 숫자가 아닌 칸이 있습니다.</p>}
          <div className="ad-row">
            <button className="ad-btn primary" disabled={!keys.length || invalid} onClick={() => setOpen(true)}>변경 사항 저장 ({keys.length})</button>
            <button className="ad-btn" disabled={!keys.length} onClick={() => void s.reload()}>되돌리기</button>
          </div>
          {open && (
            <ActionDialog title="수치 변경 확인" confirmText="적용" onClose={() => setOpen(false)}
              onDone={() => { void s.reload(); void hist.reload(); }} run={(reason) => api.setConfig(changes, reason)}>
              <ul>{keys.map((k) => <li key={k}>{LABEL[k]}: {cfg[k]} → <b>{changes[k]}</b></li>)}</ul>
            </ActionDialog>
          )}
        </>
      )}
      <h2>변경 이력</h2>
      <Loading s={hist} />
      <table className="ad-table">
        <thead><tr><th>시각</th><th>관리자</th><th>변경</th><th>사유</th></tr></thead>
        <tbody>
          {hist.data?.rows.map((h, i) => (
            <tr key={i}>
              <td>{when(h.at)}</td><td>{h.admin}</td>
              <td>{Object.entries(h.changes).map(([k, [a, b]]) => <div key={k}>{LABEL[k] ?? k}: {a} → {b}</div>)}</td><td>{h.reason}</td>
            </tr>
          ))}
          {hist.data && !hist.data.rows.length && <tr><td colSpan={4} className="ad-muted">변경 이력이 없습니다.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
