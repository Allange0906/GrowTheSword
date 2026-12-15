import { memo } from 'react';

/** 집중 강화 화면 (검을 누르면 열림) */
export default memo(function FocusOverlay() {
  return (
    <div id="focus" className="focus" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="fName">
      <div className="fstage" id="fstage"><canvas id="fcan" width="160" height="160" aria-label="집중 모드의 검"></canvas><div className="ov" id="ffloats" style={{ inset: 0 }}></div>
        <div className="ov ftop"><span className="statepill" id="fState"><i></i><span>안정</span></span></div><div className="ov fhint">검을 누르면 이리저리 살펴봐요</div></div>
      <div className="px finfo">
        <div className="row between"><h2 className="swname" id="fName">나뭇가지 +0</h2><span className="muted small" id="fEng"></span></div>
        <p className="lore" id="fLore"></p>
        <p className="desc" id="fNext" style={{ margin: '0 0 6px' }}></p>
        <div className="raterow"><span className="rate num" id="fRate">95%</span><span className="muted small">성공률</span><span className="base num" id="fRateBase"></span></div>
        <div className="odds" id="fOdds" aria-hidden="true"><i className="o-c"></i><i className="o-s"></i><i className="o-k"></i><i className="o-d"></i><i className="o-x"></i></div>
        <div className="oddsl num" id="fOddsl"></div>
        <div className="stats4 num">
          <div><span>강화 비용</span><b id="fCost">30G</b></div><div><span>강화 시간</span><b id="fSwing">1.5초</b></div>
          <div><span>검 원가</span><b id="fPrice">100G</b></div><div><span>감정 기준가</span><b id="fSell">100G</b></div>
        </div>
        <div className="enhstat" id="fEnh" role="status" aria-live="polite">검을 누르면 강화</div>
        <div className="fbar"><button className="btn" id="fClose">닫기</button><button className="btn" id="fInspect">검 살펴보기</button></div>
      </div>
    </div>
  );
});
