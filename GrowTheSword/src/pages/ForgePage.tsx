/** 강화: 대장간 장면 · 검 정보 · 화로 조작 · 서버 소식 */
export default function ForgePage() {
  return (
    <>
      <div id="golden" className="banner"><b>대장장이의 시간</b><span id="goldenTxt">-</span></div>
      <div className="px scenebox" id="scenebox">
        <canvas id="bg3" className="lay" aria-hidden="true"></canvas><canvas id="fl2" className="lay" width="320" height="180" aria-hidden="true"></canvas><div className="lay dimmer" aria-hidden="true"></div><canvas id="fg3" className="lay" aria-hidden="true"></canvas>
        <canvas id="scene" width="320" height="180" aria-label="화로와 모루가 있는 대장간 장면"></canvas>
        <div className="ov tl"><span className="statepill" id="sceneState"><i></i><span>안정</span></span><span className="statepill num" id="sceneHeat">열기 40</span></div>
        <div className="ov tr"><div className="lvlbig num" id="sceneLvl">+0</div><div className="tiername" id="sceneTier">나뭇가지</div></div>
        <div className="ov" id="floats" style={{ inset: 0 }}></div>
        <div className="ov hint">검을 누르면 집중 강화</div><div className="ov fhint2">검을 누르면 강화 · 망치를 누르면 돌리기</div>
      </div>

      <div className="px">
        <div className="row between">
          <div><h2 className="swname" id="swName">나뭇가지 +0</h2><span className="muted num small" id="swEng"></span></div>
          <button className="btn sm" id="swapBtn">검 교체 <span className="muted" id="swapCnt">0</span></button>
        </div>
        <div className="raterow"><span className="rate num" id="rate">95%</span><span className="muted small">성공률</span><span className="base num" id="rateBase"></span></div>
        <div className="odds" id="odds" aria-hidden="true"><i className="o-c"></i><i className="o-s"></i><i className="o-k"></i><i className="o-d"></i><i className="o-x"></i></div>
        <div className="oddsl num" id="oddsl"></div>
        <div className="stats4 num">
          <div><span>강화 시간</span><b id="swing">1.5초</b></div>
          <div><span>강화 비용</span><b id="cost">30G</b></div>
          <div><span>검 원가</span><b id="price">100G</b></div>
          <div><span>감정 기준가</span><b id="sell">100G</b></div>
        </div>
        <div className="row" id="extraBtns">
          <button className="btn" id="jobBtn" style={{ display: 'none' }}>잡일 +50G</button>
        </div>
        <div className="owned">
          <span>방지권 <b id="oTicket">0</b></span><span>부적 <b id="oCharm">0</b></span><span>파편 <b id="oShard">0</b></span>
        </div>
      </div>

      <div className="px">
        <div className="gauge" aria-label="화로 열기"><div className="fill" id="gFill"></div>
          <div className="tick" style={{ left: '20%' }}></div><div className="tick" style={{ left: '50%' }}></div><div className="tick" style={{ left: '80%' }}></div>
          <div className="lbl num" id="gLbl">열기 40 / 연료 55</div></div>
        <div className="bands"><span>잔불</span><span>안정</span><span>맹렬</span><span>과열</span></div>
        <div className="fbtns">
          <button className="btn" id="bellows">풀무질 <span className="muted">무료</span></button>
          <button className="btn" id="logBtn">장작 <span className="muted">1,000G</span></button>
          <button className="btn" id="waterBtn">물 <span className="muted">500G</span></button>
        </div>
        <div className="effects" id="effects"></div>
        <p className="desc" id="stateDesc" style={{ margin: '8px 0 0' }}></p>
        <div id="fcBox" style={{ display: 'none', marginTop: 8 }}><span className="desc">화로 예보 (앞으로 10분, 30초 단위)</span><div className="forecast" id="fcStrip"></div></div>
      </div>

      <div className="px">
        <h3 className="h3">서버 소식</h3>
        <div className="feed" id="feed" aria-live="polite"></div>
      </div>
    </>
  );
}
