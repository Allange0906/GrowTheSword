import { memo } from 'react';

/** 튜토리얼 층: 스포트라이트 · 픽셀 연결선 · 설명 팝업. 내용과 위치는 엔진(startTutorial)이 채운다 */
export default memo(function Tutorial() {
  return (
    <div id="tut" className="tut" role="dialog" aria-modal="true" aria-labelledby="tutTitle" aria-describedby="tutBody">
      <div className="tut-hole" id="tutHole" aria-hidden="true"></div>
      <canvas className="tut-line" id="tutLine" aria-hidden="true"></canvas>
      <div className="px tut-pop" id="tutPop">
        <div className="tut-head"><b id="tutTitle">-</b><span className="num" id="tutStep">1/6</span></div>
        <p id="tutBody"></p>
        <div className="tut-btns">
          <button className="btn sm" id="tutSkip">건너뛰기</button>
          <button className="btn hot" id="tutNext">확인</button>
        </div>
      </div>
    </div>
  );
});
