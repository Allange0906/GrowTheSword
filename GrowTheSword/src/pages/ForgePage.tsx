/** 강화: 대장간 장면(화로 조작 포함) · 검 정보 · 서버 소식 */
export default function ForgePage() {
  return (
    <>
      <div id="golden" className="banner"><b>대장장이의 시간</b><span id="goldenTxt">-</span></div>
      <div className="px scenebox" id="scenebox">
        <canvas id="bg3" className="lay" aria-hidden="true"></canvas><canvas id="fl2" className="lay" width="320" height="180" aria-hidden="true"></canvas><div className="lay dimmer" aria-hidden="true"></div><canvas id="fg3" className="lay" aria-hidden="true"></canvas>
        <canvas id="scene" width="320" height="180" aria-label="화로와 모루가 있는 대장간 장면"></canvas>
        <div className="ov tl"><span className="statepill" id="sceneState"><i></i><span>안정</span></span></div>
        {/* 지금 검을 지키는 데 필요한 방지권·부적 (엔진이 채운다) */}
        <div className="ov tm" id="sceneNeed"></div>
        <div className="ov tr">
          <div className="lvlbig num" id="sceneLvl">+0</div>
          {/* 검 이름 뒤에 같은 검 안에서의 단계(로마자)를 연하게 깐다 */}
          <div className="tiername" id="sceneTierBox"><b className="tgr" id="sceneGr" aria-hidden="true">I</b><span id="sceneName">나뭇가지</span></div>
        </div>
        {/* 화로 조작: 장면 속 소품 위에 붙는 이름표 (엔진이 3D 위치를 따라 옮긴다). 소품을 직접 눌러도 된다 */}
        <div className="ov props" id="props">
          <button className="ftag" id="tagLog" data-ft="log" aria-label="장작 넣기: 연료 증가, 열기가 천천히 오름"><i className="fi fi-log"></i><span><b>장작</b><small>-</small></span></button>
          <button className="ftag" id="tagWater" data-ft="water" aria-label="물 붓기: 열기 5 감소"><i className="fi fi-water"></i><span><b>물</b><small>-</small></span></button>
          <button className="ftag" id="tagBellows" data-ft="bellows" aria-label="풀무질: 무료, 열기 조금 증가"><i className="fi fi-bellows"></i><span><b>풀무</b><small>-</small></span></button>
          <button className="twig off" id="freshTwig" type="button" aria-label="새 나뭇가지 받기: 지금 검은 보관함에 넣습니다"><img src="img/sword_1.png" alt="" /><b>새 나뭇가지</b></button>
          <div className="heatg" id="heatG" role="meter" aria-valuemin={0} aria-valuemax={100}>
            <span className="hl">열기</span>
            <div className="tube"><i id="heatFill"></i><em style={{ bottom: '20%' }}></em><em style={{ bottom: '50%' }}></em><em style={{ bottom: '80%' }}></em></div>
            <b className="num" id="heatTxt">40</b>
          </div>
        </div>
        <div className="ov" id="floats" style={{ inset: 0 }}></div>
        {/* 살펴보기 시네마틱: 위아래 검은 띠와 검 이름 자막 */}
        <div className="ov cine" id="cine" aria-hidden="true"><i className="lb lbt"></i><i className="lb lbb"></i><div className="ctitle"><b id="cineName"></b><small id="cineSub"></small></div></div>
        <div className="ov hint">검을 누르면 집중 강화</div><div className="ov fhint2">검을 누르면 강화 · 망치를 누르면 돌리기</div>
      </div>

      <div className="px" id="swPanel">
        <div className="row between">
          <div><h2 className="swname" id="swName">나뭇가지 +0</h2><span className="muted num small" id="swGrade"></span> <span className="muted num small" id="swEng"></span></div>
          <button className="btn sm" id="swapBtn">검 교체 <span className="muted" id="swapCnt">0</span></button>
        </div>
        <div className="raterow"><span className="rate num" id="rate">95%</span><span className="muted small">성공률</span><span className="base num" id="rateBase"></span><button className="btn sm odtbtn" id="oddsBtn" type="button">확률표</button></div>
        <div className="odds" id="odds" aria-hidden="true"><i className="o-c"></i><i className="o-s"></i><i className="o-k"></i><i className="o-d"></i><i className="o-x"></i></div>
        <div className="oddsl num" id="oddsl"></div>
        <div className="stats4 num">
          <div><span>강화 시간</span><b id="swing">1.5초</b></div>
          <div><span>강화 비용</span><b id="cost">10G</b></div>
          <div><span>검 원가</span><b id="price">100G</b></div>
          <div><span>감정 기준가</span><b id="sell">100G</b></div>
        </div>
        <p className="desc num" id="nextSell" style={{ margin: '6px 0 0' }}></p>
        <div className="effects" id="effects"></div>
        <p className="desc" id="stateDesc" style={{ margin: '6px 0 0' }}></p>
        <div className="row" id="extraBtns">
          <button className="btn" id="jobBtn" style={{ display: 'none' }}>잡일 +50G</button>
        </div>
        <div className="owned" id="owned">
          <span>방지권 <b id="oTicket">0</b></span><span>초급 부적 <b id="oCharmLo">0</b></span><span>고급 부적 <b id="oCharmHi">0</b></span>
        </div>
      </div>

      <div className="px">
        <h3 className="h3">서버 소식</h3>
        <div className="feed" id="feed" aria-live="polite"></div>
      </div>
    </>
  );
}
