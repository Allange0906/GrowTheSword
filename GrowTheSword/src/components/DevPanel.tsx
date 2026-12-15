import { memo } from 'react';

/** 개발자 패널 (DEV 버튼으로 열기) */
export default memo(function DevPanel() {
  return (
    <div id="dev" className="px">
      <div className="row between"><h3>개발자 패널 (테스트용)</h3><button className="btn sm" id="devClose">닫기</button></div>
      <div className="row"><label htmlFor="devState">화로</label><select id="devState" defaultValue=""><option value="">자동</option><option value="ember">잔불</option><option value="steady">안정</option><option value="blaze">맹렬</option><option value="overheat">과열</option><option value="blue">청염</option><option value="black">흑염</option></select>
        <label htmlFor="devHeat">열기</label><input type="range" id="devHeat" min="0" max="100" step="1" defaultValue="40" style={{ flex: 1, minWidth: 90 }} /></div>
      <div className="row"><button className="btn sm" id="devGold">+100,000G</button><button className="btn sm" id="devUp">등급 +1</button><button className="btn sm" id="devDown">등급 −1</button><button className="btn sm" id="devKUp">+1강</button><button className="btn sm" id="devKDown">−1강</button></div>
      <div className="row"><button className="btn sm" id="devSpeed">시간 ×1</button><button className="btn sm" id="devGolden">정각 청염 켜짐</button></div>
      <div className="row"><button className="btn sm" id="devAuto" aria-pressed="false">자동 강화 시작</button><label htmlFor="devTarget">목표</label><select id="devTarget" defaultValue="116"><option value="27">+10 I</option><option value="42">+15 I</option><option value="67">+20 I</option><option value="116">+20 L</option></select></div>
      <div className="row"><label><input type="checkbox" id="devAutoGold" defaultChecked /> 골드 부족하면 자동 지급</label></div>
      <div className="row muted small" id="devAutoStat"></div>
      <h3 style={{ marginTop: 6 }}>검 이미지 교체</h3>
      <p className="desc" style={{ margin: '2px 0 6px' }}>강마다 검 그림을 내 PNG로 바꿉니다(3D 복셀도 그 그림으로 다시 만듭니다). 64×64 투명 배경을 권장하며, 흰 배경은 자동으로 지웁니다. 이 브라우저에만 저장됩니다.</p>
      <div className="sprites" id="sprites"></div>
      <div className="row"><button className="btn sm" id="devTut">튜토리얼 다시 보기</button><button className="btn sm bad" id="devReset">저장 초기화</button>
        {/* 개발 서버(npm run dev)에서만 보인다. 배포판에는 로그아웃 수단이 없어야 한다 */}
        {import.meta.env.DEV && <button className="btn sm bad" id="devResetAcct">가입 초기화</button>}</div>
    </div>
  );
});
