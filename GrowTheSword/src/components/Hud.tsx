import { memo } from 'react';

/** 상단 HUD: 로고·화로 상태·소리·DEV / GOLD·방지권·부적·접속자 */
export default memo(function Hud() {
  return (
    <header className="px hud">
      <div className="hrow">
        <canvas id="mini" width="18" height="18" aria-hidden="true"></canvas>
        <h1>불꽃 대장간</h1>
        <span className="statepill" id="hudState"><i></i><span>안정</span></span>
        <span className="spacer"></span>
        <button className="btn sm" id="muteBtn" aria-pressed="false">소리 켜짐</button>
        <button className="btn sm" id="devbtn" aria-expanded="false" aria-controls="dev">DEV</button>
      </div>
      <div className="hrow stats">
        <div className="stat" title="보유 GOLD"><i className="coin"></i><b className="num" id="hudGold">0</b><span className="muted">G</span></div>
        <div className="stat" title="파괴 방지권"><i className="ticket"></i><b className="num" id="hudTicket">0</b></div>
        <div className="stat" title="하락 방지 부적 (초급+고급)"><i className="charmi"></i><b className="num" id="hudCharm">0</b></div>
        <span className="spacer"></span>
        <small className="muted hudnick" id="hudNick"></small>
        <small className="muted">접속 <span id="online" className="num">487</span>명</small>
      </div>
    </header>
  );
});
