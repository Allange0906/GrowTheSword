import { useState } from 'react';
import { api } from '../adminApi';
import { ActionDialog, fmt, Loading, useLoad, when } from '../ui';

export default function Market() {
  const s = useLoad(() => api.listListings(), []);
  const [target, setTarget] = useState<string | null>(null);
  return (
    <>
      <h1>거래소</h1>
      <p className="ad-muted">올라온 매물입니다. 이상한 가격·부적절한 각인 이름 등은 강제로 취소할 수 있습니다. 취소하면 검은 판매자에게 돌아갑니다.</p>
      <Loading s={s} />
      <table className="ad-table">
        <thead><tr><th>등록</th><th>판매자</th><th>검</th><th className="r">가격</th><th /></tr></thead>
        <tbody>
          {s.data?.rows.map((l) => (
            <tr key={l.id}>
              <td>{when(l.created_at)}</td><td>{l.seller}</td><td>+{l.step}</td><td className="r">{fmt(l.price)}</td>
              <td className="r"><button className="ad-btn small danger" onClick={() => setTarget(l.id)}>매물 취소</button></td>
            </tr>
          ))}
          {s.data && !s.data.rows.length && <tr><td colSpan={5} className="ad-muted">매물이 없습니다.</td></tr>}
        </tbody>
      </table>
      {target && (
        <ActionDialog title="매물 강제 취소" confirmText="취소" danger onClose={() => setTarget(null)} onDone={() => void s.reload()}
          run={(reason) => api.cancelListing(target, reason)}>
          <p>매물을 내리고 검을 판매자에게 돌려줍니다.</p>
        </ActionDialog>
      )}
    </>
  );
}
