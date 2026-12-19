import { useState } from 'react';
import { api } from '../adminApi';
import { KIND_LABEL, type Booth } from '../types';
import { ActionDialog, Field, fmt, Loading, useLoad, when } from '../ui';

export default function Grants() {
  const booths = useLoad(() => api.listBooths(), []);
  const grants = useLoad(() => api.listGrants(), []);
  const [edit, setEdit] = useState<Partial<Booth> | null>(null);

  return (
    <>
      <h1>부스·지급</h1>
      <h2>부스 <button className="ad-btn small" onClick={() => setEdit({ name: '', presets: [], max_per_student: 1, max_amount: 10000 })}>부스 추가</button></h2>
      <Loading s={booths} />
      <table className="ad-table">
        <thead><tr><th>이름</th><th>프리셋 금액</th><th className="r">학생당 횟수</th><th className="r">1회 한도</th><th /></tr></thead>
        <tbody>
          {booths.data?.rows.map((b) => (
            <tr key={b.id}>
              <td>{b.name}</td><td>{b.presets.map(fmt).join(', ')}</td>
              <td className="r">{b.max_per_student}</td><td className="r">{fmt(b.max_amount)}</td>
              <td className="r"><button className="ad-btn small" onClick={() => setEdit(b)}>수정</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ad-muted ad-small">부스는 삭제하지 않습니다(지급 기록이 참조). 안 쓰는 부스는 학생당 횟수를 0으로 두세요.</p>

      <h2>최근 지급 내역</h2>
      <Loading s={grants} />
      <table className="ad-table">
        <thead><tr><th>시각</th><th>받은 사람</th><th>종류</th><th className="r">수량</th><th>사유</th><th /></tr></thead>
        <tbody>
          {grants.data?.rows.map((g) => (
            <tr key={g.id} className={g.voided_at ? 'void' : ''}>
              <td>{when(g.created_at)}</td><td>{g.student_name}</td><td>{KIND_LABEL[g.kind]}</td>
              <td className="r">{fmt(g.amount)}</td><td>{g.reason}</td><td>{g.voided_at ? <span className="ad-tag">취소됨</span> : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {edit && <BoothDialog init={edit} onClose={() => setEdit(null)} onDone={() => void booths.reload()} />}
    </>
  );
}

function BoothDialog({ init, onClose, onDone }: { init: Partial<Booth>; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(init.name ?? '');
  const [presets, setPresets] = useState((init.presets ?? []).join(', '));
  const [per, setPer] = useState(String(init.max_per_student ?? 1));
  const [max, setMax] = useState(String(init.max_amount ?? 10000));
  const list = presets.split(',').map((x) => x.trim()).filter(Boolean).map(Number);
  const valid = name.trim() !== '' && list.every((x) => Number.isInteger(x) && x > 0) && Number.isInteger(+per) && +per >= 0 && Number.isInteger(+max) && +max >= 0;
  return (
    <ActionDialog title={init.id ? '부스 수정' : '부스 추가'} confirmText="저장" canSubmit={valid} onClose={onClose} onDone={onDone}
      run={(reason) => api.upsertBooth({ id: init.id, name, presets: list, max_per_student: +per, max_amount: +max }, reason)}>
      <Field label="이름"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      <Field label="프리셋 금액" hint="쉼표로 구분. 예: 5000, 10000, 20000"><input value={presets} onChange={(e) => setPresets(e.target.value)} /></Field>
      <Field label="학생 1명에게 줄 수 있는 횟수"><input inputMode="numeric" value={per} onChange={(e) => setPer(e.target.value)} /></Field>
      <Field label="1회 지급 한도 (골드)"><input inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} /></Field>
    </ActionDialog>
  );
}
