import { useState } from 'react';
import { api } from '../adminApi';
import { Loading, useLoad, when } from '../ui';

const ACTIONS: Record<string, string> = {
  grant: '지급/회수', void_grant: '지급 취소', give_sword: '검 지급', remove_sword: '검 삭제', set_sword_step: '검 단계 변경',
  ban: '밴', unban: '밴 해제', set_nickname: '닉네임 변경', reset_pin: 'PIN 재설정', delete_account: '계정 삭제',
  set_config: '수치 변경', upsert_booth: '부스 저장', save_announcement: '공지 저장', announcement_active: '공지 노출 변경',
  delete_announcement: '공지 삭제', set_maintenance: '점검 모드', cancel_listing: '매물 취소',
};

export default function LogPage() {
  const [action, setAction] = useState('');
  const s = useLoad(() => api.listLog(action || undefined), [action]);
  return (
    <>
      <h1>관리 기록</h1>
      <p className="ad-muted">관리자가 한 모든 변경이 남습니다. 지우거나 고칠 수 없습니다. 최근 200건.</p>
      <select className="ad-search" value={action} onChange={(e) => setAction(e.target.value)}>
        <option value="">전체</option>
        {Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <Loading s={s} />
      <table className="ad-table">
        <thead><tr><th>시각</th><th>관리자</th><th>동작</th><th>대상</th><th>내용</th></tr></thead>
        <tbody>
          {s.data?.rows.map((l) => (
            <tr key={l.id}>
              <td>{when(l.created_at)}</td><td>{l.admin}</td><td>{ACTIONS[l.action] ?? l.action}</td>
              <td className="ad-small">{l.target?.slice(0, 8) ?? '-'}</td><td className="ad-small"><code>{JSON.stringify(l.detail)}</code></td>
            </tr>
          ))}
          {s.data && !s.data.rows.length && <tr><td colSpan={5} className="ad-muted">기록이 없습니다.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
