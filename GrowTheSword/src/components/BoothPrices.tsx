import { useEffect, useState } from 'react';
import { getBoothShop, type BoothItem } from '../server/api';

/** 부스 상점 3회의 시간 (시, 분). 끝나면 다음 상점이 이어서 열린다 */
const ROUNDS = [
  { no: 1 as const, label: '1차 상점', time: '10:00 ~ 11:00', from: 10 * 60, to: 11 * 60, add: '일반 판매 + 랜덤박스' },
  { no: 2 as const, label: '2차 상점', time: '11:00 ~ 14:00', from: 11 * 60, to: 14 * 60, add: '+ 마우스 경매' },
  { no: 3 as const, label: '3차 상점', time: '14:00 ~ 14:30', from: 14 * 60, to: 14 * 60 + 30, add: '+ 앨범 경매' },
];

const photo = (f: string | null) => (f ? `${import.meta.env.BASE_URL}img/booth/${f}` : null);
const fmt = (n: number) => n.toLocaleString('ko-KR');

/** 지금 몇 차 상점인지: 1~3, 아직이면 0, 끝났으면 4 (기기 시각 기준) */
function nowRound(): 0 | 1 | 2 | 3 | 4 {
  const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  if (m < ROUNDS[0].from) return 0;
  for (const r of ROUNDS) if (m < r.to) return r.no;
  return 4;
}

function status(i: BoothItem): { text: string; cls: string } {
  if (!i.unlimited && i.stock <= 0) return { text: i.kind === 'auction' ? '낙찰 완료' : '품절', cls: 'out' };
  if (i.kind === 'auction') return { text: '경매 중', cls: 'on' };
  return { text: i.unlimited ? '무제한' : `남은 ${fmt(i.stock)}개`, cls: 'on' };
}

/** 상점 탭 위쪽에 나오는 "부스 상점 가격표": 부스에서 파는 실물 상품과 남은 수량 */
export default function BoothPrices() {
  const [items, setItems] = useState<BoothItem[] | null>(null);
  const [bad, setBad] = useState(false);
  const [now, setNow] = useState(nowRound);
  useEffect(() => {
    let dead = false;
    const load = () => { getBoothShop().then((r) => { if (!dead) { setItems(r); setBad(false); } }).catch(() => { if (!dead) setBad(true); }); };
    load();
    const t = setInterval(() => { load(); setNow(nowRound()); }, 15000);
    return () => { dead = true; clearInterval(t); };
  }, []);

  return (
    <div className="px booth-prices">
      <h2 className="h2">부스 상점</h2>
      <p className="desc" style={{ margin: '2px 0 8px' }}>동아리 부스에서 파는 실물 상품입니다. 모든 상품은 <b>부스에 직접 와서</b> 보유 골드로 구매합니다.</p>
      <div className="bp-rounds">
        {ROUNDS.map((r) => (
          <div key={r.no} className={`bp-round${now === r.no ? ' now' : ''}`}>
            <b>{r.label}</b><span>{r.time}</span><small>{r.add}</small>
            {now === r.no && <em>진행 중</em>}
          </div>
        ))}
      </div>
      {bad && <p className="desc">가격표를 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.</p>}
      <div className="bp-list">
        {items?.filter((i) => i.kind !== 'prize').map((i) => {
          const st = status(i);
          const later = i.round > now && now !== 4;   // 아직 열리기 전인 상점의 상품
          return (
            <div key={i.id} className={`bp-item ${st.cls}`}>
              {photo(i.image) && <img className="bp-img" src={photo(i.image)!} alt={i.name} loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              <div className="bp-name">
                <b>{i.name}</b>
                {i.kind === 'auction' && <span className="chip up">경매</span>}
                {later && <span className="chip">{i.round}차부터</span>}
              </div>
              <div className="bp-price">{i.kind === 'auction' ? (i.price ? `시작가 ${fmt(i.price)}G` : '최고가 낙찰') : i.price ? `${fmt(i.price)}G` : '가격 미정'}</div>
              <div className={`bp-st ${st.cls}`}>{st.text}</div>
            </div>
          );
        })}
        {items && !items.length && <p className="desc">진열된 상품이 없습니다.</p>}
      </div>
      <ul className="bp-notes">
        <li>경매로 표시된 상품 외에는 모두 골드로 구매합니다.</li>
        <li>경매는 해당 상점이 끝날 때 가장 높은 가격을 부른 사람이 가져갑니다.</li>
        <li>지난 상점에서 팔리지 않은 상품은 다음 상점으로 이월되며, 가격은 그대로입니다.</li>
        <li>랜덤박스는 1차, 마우스 경매는 2차, 앨범 경매는 3차 상점에서 열립니다. 일반 판매 상품은 열려 있는 동안 자유롭게 살 수 있습니다.</li>
      </ul>
      {!!items?.some((i) => i.kind === 'prize') && (
        <div className="bp-prize">
          <b>🏆 강화 랭킹 상품</b>
          <div className="bp-prizes">
            {items.filter((i) => i.kind === 'prize').map((i) => (
              <div key={i.id} className="bp-pz">
                {photo(i.image) && <img src={photo(i.image)!} alt={i.name} loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                <span>{i.prize_rank}등</span><b>{i.name}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
