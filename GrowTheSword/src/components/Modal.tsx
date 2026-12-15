import { memo } from 'react';

/** 확인 창 (엔진의 confirmBox가 제목·본문을 채워 연다) */
export default memo(function Modal() {
  return (
    <div id="modal" role="dialog" aria-modal="true" aria-labelledby="mTitle"><div className="px">
      <h3 id="mTitle" style={{ fontSize: 15 }}>제목</h3><div id="mBody"></div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" id="mCancel">취소</button><button className="btn hot" id="mOk">확인</button></div>
    </div></div>
  );
});
