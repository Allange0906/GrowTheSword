/** 서버 랭킹 (더미 데이터) */
export default function RankPage() {
  return (
    <div className="px">
      <h2 className="h2">서버 랭킹</h2>
      <p className="desc" style={{ margin: '2px 0 8px' }}>검 단계 높은 순, 같으면 GOLD 많은 순 · 더미 데이터</p>
      <div className="list rk" id="rank"></div>
    </div>
  );
}
