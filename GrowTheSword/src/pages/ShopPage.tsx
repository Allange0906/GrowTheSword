/** 상점: 카드 목록은 엔진이 채운다 */
export default function ShopPage() {
  return (
    <>
      <p className="desc" style={{ margin: '0 4px' }}>상점은 시간·리스크·정보·과시를 팝니다. 성공률은 화로만 바꿉니다.</p>
      <div className="shopgrid" id="shop"></div>
    </>
  );
}
