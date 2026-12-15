/** 서버 랭킹 (더미 데이터): 강화 랭킹 / 골드 랭킹 */
export default function RankPage() {
  return (
    <div className="px">
      <div className="row between">
        <h2 className="h2">서버 랭킹</h2>
        <div className="rtabs" role="tablist" aria-label="랭킹 종류">
          <button className="rtab" role="tab" data-rank="lvl" aria-selected="true">강화</button>
          <button className="rtab" role="tab" data-rank="gold" aria-selected="false">골드</button>
        </div>
      </div>
      <p className="desc" id="rankDesc" style={{ margin: '2px 0 8px' }}>최고 강화 단계 순</p>
      <div className="list rk" id="rank"></div>
    </div>
  );
}
