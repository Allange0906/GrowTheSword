import BoothPrices from '../components/BoothPrices';

/** 상점: 게임 안 상품 카드(엔진이 채운다) + 아래에 부스 상점 */
export default function ShopPage() {
  return (
    <>
      <div className="shopgrid" id="shop"></div>
      <BoothPrices />
    </>
  );
}
