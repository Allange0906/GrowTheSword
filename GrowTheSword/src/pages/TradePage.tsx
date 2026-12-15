/** 거래: 보관함 · 시장 매물 · 내놓기 · 최근 체결 */
export default function TradePage() {
  return (
    <>
      <div className="px">
        <div className="row between"><h2 className="h2">보관함</h2><span className="muted small">장착한 검만 강화 · 5칸</span></div>
        <div className="slots" id="slots"></div>
      </div>
      <div className="px">
        <div className="row between"><h2 className="h2">시장 매물</h2>
          <div className="row"><label htmlFor="mkFilter" className="sr">단계</label><select id="mkFilter" defaultValue="all"><option value="all">전체</option><option value="0">+0~26</option><option value="27">+27~41</option><option value="42">+42 이상</option></select>
            <label htmlFor="mkSort" className="sr">정렬</label><select id="mkSort" defaultValue="lvl"><option value="lvl">단계순</option><option value="price">가격순</option></select></div></div>
        <div className="list" id="market"></div>
      </div>
      <div className="px">
        <h2 className="h2">시장에 내놓기</h2>
        <p className="desc" style={{ margin: '4px 0 8px' }}>원가의 1.10~1.40배로 값을 정합니다. 낮게 매길수록 빨리 팔립니다. (테스트용 가상 구매자)</p>
        <label htmlFor="listSel" className="sr">검</label><select id="listSel" style={{ width: '100%' }}></select>
        <div className="row between" style={{ marginTop: 8 }}><label htmlFor="listMul">배율 <b id="listMulTxt" className="num">×1.20</b></label><b className="num" id="listPrice">-</b></div>
        <input type="range" id="listMul" min="1.10" max="1.40" step="0.05" defaultValue="1.20" />
        <button className="btn hot wide" id="listBtn">등록하기</button>
        <div id="myList" style={{ marginTop: 10 }}></div>
      </div>
      <div className="px">
        <h2 className="h2">최근 체결</h2>
        <div className="list" id="trades"></div>
      </div>
    </>
  );
}
