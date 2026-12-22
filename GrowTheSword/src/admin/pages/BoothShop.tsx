import { useEffect, useRef, useState } from 'react';
import { api, newRequestId } from '../adminApi';
import type { BidRow, ShopItem } from '../types';
import { errText, GIVE_LABEL } from '../types';
import { ActionDialog, Field, fmt, Loading, useLoad, when } from '../ui';
import { useStudent } from './Booth';

const ROUND_TXT = { 1: '1차', 2: '2차', 3: '3차' } as const;

function SellDialog({ item, onClose, onDone, initial }: { item: ShopItem; onClose: () => void; onDone: () => void; initial?: { login: string; price: number } }) {
  const [q, setQ] = useState(initial?.login ?? '');
  const { p, state } = useStudent(q);
  const [qty, setQty] = useState('1');
  const n = Number(qty);
  const [bid, setBid] = useState(initial ? String(initial.price) : '');   // 경매 낙찰가 (개당). 비우면 상품 가격
  const price = item.kind === 'auction' && /^\d+$/.test(bid) ? +bid : item.price;
  const valid = !!p && Number.isInteger(n) && n >= 1 && n <= 10000 && (item.unlimited || n <= item.stock);
  const rid = useRef(newRequestId());
  return (
    <ActionDialog title={`판매: ${item.name}`} confirmText="판매" needReason={false} canSubmit={valid && (item.kind !== 'auction' || /^\d+$/.test(bid))} onClose={onClose} onDone={onDone}
      run={() => api.sellShopItem({ requestId: rid.current, player: p!.id, item: item.id, qty: n, price: item.kind === 'auction' ? price : undefined, reason: `부스 ${item.kind === 'auction' ? '경매 낙찰' : '판매'}: ${item.name} ${n}개` })}>
      <Field label="학번"><input className="bs-mask" inputMode="numeric" value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} autoFocus /></Field>
      {p && <p>받는 사람: <b>{p.nickname}</b> · 보유 골드 {fmt(p.gold)}</p>}
      {state === 'none' && <p className="ad-err">그 학번의 플레이어가 없습니다.</p>}
      {item.kind === 'auction' && <Field label="낙찰가 (골드)" hint="경매 마감 때 가장 높게 부른 금액"><input inputMode="numeric" value={bid} onChange={(e) => setBid(e.target.value.replace(/\D/g, ''))} /></Field>}
      <Field label={item.unlimited ? '수량 (무제한)' : `수량 (남은 ${item.stock}개)`}><input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} /></Field>
      {n > 10000 && <p className="ad-err">한 번에 10,000개까지 팔 수 있습니다.</p>}
      {!item.unlimited && n > item.stock && <p className="ad-err">남은 수량보다 많습니다.</p>}
      <p>결제 골드: <b>{fmt(price * (valid ? n : 1))}G</b>{item.give_kind && ` · 게임 아이템 ${GIVE_LABEL[item.give_kind]} ${item.give_amount * (valid ? n : 1)}개도 함께 지급`}</p>
      {p && valid && p.gold < price * n && <p className="ad-err">골드가 부족합니다.</p>}
    </ActionDialog>
  );
}

function ItemDialog({ init, onClose, onDone }: { init: Partial<ShopItem>; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(init.name ?? '');
  const [price, setPrice] = useState(String(init.price ?? 0));
  const [stock, setStock] = useState(String(init.stock ?? 1));
  const [kind, setKind] = useState<string>(init.give_kind ?? '');
  const [amt, setAmt] = useState(String(init.give_amount ?? 0));
  const [active, setActive] = useState(init.active ?? true);
  const [sk, setSk] = useState<ShopItem['kind']>(init.kind ?? 'normal');
  const [round, setRound] = useState<ShopItem['round']>(init.round ?? 1);
  const [unl, setUnl] = useState(init.unlimited ?? false);
  const [image, setImage] = useState(init.image ?? '');
  const [rank, setRank] = useState<string>(init.prize_rank ? String(init.prize_rank) : '1');
  const [rev, setRev] = useState(init.revealed ?? false);
  const prize = sk === 'prize';
  const ok = name.trim() !== '' && [price, stock, amt].every((x) => /^\d+$/.test(x));
  return (
    <ActionDialog title={init.id ? '상품 수정' : '상품 추가'} confirmText="저장" canSubmit={ok} onClose={onClose} onDone={onDone}
      run={(reason) => api.saveShopItem({
        id: init.id, name: name.trim(), price: +price, stock: +stock, give_kind: (kind || null) as ShopItem['give_kind'],
        give_amount: kind ? +amt : 0, active, kind: sk, round, unlimited: unl,
        image: image.trim() || null, prize_rank: prize ? (+rank as 1 | 2 | 3) : null, revealed: prize && rev,
      }, reason)}>
      <Field label="상품 이름"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      {prize && <Field label="몇 등 상품"><select value={rank} onChange={(e) => setRank(e.target.value)}><option value="1">1등</option><option value="2">2등</option><option value="3">3등</option></select></Field>}
      {prize && <label className="ad-small"><input type="checkbox" checked={rev} onChange={(e) => setRev(e.target.checked)} /> 게임 화면에 공개 (켜기 전에는 학생에게 안 보임)</label>}
      <Field label="상품 사진 파일 (선택)" hint="public/img/booth/ 폴더 안의 파일 이름. 예: mouse.jpg"><input value={image} onChange={(e) => setImage(e.target.value)} /></Field>
      <Field label="가격 (골드)"><input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      <Field label="판매 방식">
        <select value={sk} onChange={(e) => setSk(e.target.value as ShopItem['kind'])}>
          <option value="normal">일반 (골드로 바로 구매)</option><option value="auction">경매 (마감 때 최고가)</option><option value="prize">강화 랭킹 상품 (팔지 않고 보여주기만)</option>
        </select>
      </Field>
      <Field label="처음 열리는 상점" hint="1차 10~11시 · 2차 11시~2시 · 3차 2시~2시 30분. 팔리지 않으면 다음 차수에도 같은 가격으로 이어서 판매">
        <select value={round} onChange={(e) => setRound(+e.target.value as ShopItem['round'])}>
          <option value={1}>1차</option><option value={2}>2차</option><option value={3}>3차</option>
        </select>
      </Field>
      <label className="ad-small"><input type="checkbox" checked={unl} onChange={(e) => setUnl(e.target.checked)} /> 수량 무제한 (반값 파방권 등)</label>
      {!unl && <Field label="남은 수량"><input inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} /></Field>}
      <Field label="사면 게임 아이템도 지급 (선택)" hint="할인 파방권처럼 게임 안 아이템이 붙는 상품일 때만">
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">없음 (실물만)</option>
          <option value="ticket">파괴 방지권</option><option value="charm_lo">초급 부적</option><option value="charm_hi">고급 부적</option>
        </select>
      </Field>
      {kind && <Field label="상품 1개당 지급 개수"><input inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>}
      <label className="ad-small"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> 진열 (끄면 화면에서 숨김)</label>
    </ActionDialog>
  );
}


/** 경매 입찰 현황: 높은 금액 순. 한 줄을 눌러 그 사람에게 낙찰 처리 */
function BidsDialog({ item, onClose, onPick }: { item: ShopItem; onClose: () => void; onPick: (b: BidRow) => void }) {
  const s = useLoad(() => api.listBids(item.id), [item.id]);
  return (
    <div className="ad-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ad-dialog" role="dialog" aria-label="입찰 현황" style={{ maxWidth: 560 }}>
        <h3>입찰 현황: {item.name}</h3>
        <Loading s={s} />
        <table className="ad-table">
          <thead><tr><th>순위</th><th>학번</th><th>닉네임</th><th className="r">입찰가</th><th className="r">현재 골드</th><th /></tr></thead>
          <tbody>
            {s.data?.rows.map((b, n) => (
              <tr key={b.player}>
                <td>{n + 1}</td><td>{b.login_id}</td><td>{b.nickname}</td><td className="r"><b>{fmt(b.amount)}G</b></td>
                <td className="r" style={b.gold < b.amount ? { color: '#ff8080' } : undefined}>{fmt(b.gold)}G</td>
                <td className="r"><button className="ad-btn small primary" onClick={() => onPick(b)}>낙찰</button></td>
              </tr>
            ))}
            {s.data && !s.data.rows.length && <tr><td colSpan={6} className="ad-muted">아직 입찰이 없습니다.</td></tr>}
          </tbody>
        </table>
        <p className="ad-muted">입찰은 골드를 미리 빼지 않습니다. 낙찰 처리할 때 골드가 부족하면 판매가 되지 않으니, 현재 골드가 모자란 사람(빨간색)은 건너뛰세요.</p>
        <div className="ad-row end"><button className="ad-btn" onClick={() => void s.reload()}>새로고침</button><button className="ad-btn" onClick={onClose}>닫기</button></div>
      </div>
    </div>
  );
}

/** 부스 상점 관리: 상품·가격·수량을 고치고, 다 팔렸는지 한눈에 본다. 학생에게 판매(골드 차감)도 여기서 한다 */
export default function BoothShop() {
  const s = useLoad(() => api.listShop(), []);
  const [sell, setSell] = useState<ShopItem | null>(null);
  const [edit, setEdit] = useState<Partial<ShopItem> | null>(null);
  const [toggle, setToggle] = useState<ShopItem | null>(null);   // 랭킹 상품 공개 전환
  const [bids, setBids] = useState<ShopItem | null>(null);       // 경매 입찰 현황
  const [bidOn, setBidOn] = useState<ShopItem | null>(null);      // 경매 시작/마감
  const [win, setWin] = useState<{ item: ShopItem; b: BidRow } | null>(null);   // 입찰 현황에서 고른 낙찰자
  useEffect(() => { const t = setInterval(() => { void s.reload(); }, 10000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = s.data?.rows ?? [];
  const live = rows.filter((i) => i.active && i.kind !== 'prize');
  const sold = live.filter((i) => !i.unlimited && i.stock === 0).length;
  return (
    <>
      <h1>부스 상점</h1>
      <p className="ad-muted">
        게임 화면의 "부스 상점 가격표"에 그대로 나옵니다. 일반 상품은 골드로 바로 구매, 경매 상품은 마감 때 최고가로 낙찰합니다.
        팔리지 않은 상품은 다음 차수에도 같은 가격으로 이어집니다. 가격이 0이면 게임에 "가격 미정"으로 보입니다.
      </p>
      <p><b>진열 {live.length}개</b> · 모두 팔림 {sold}개 · 판매 중 {live.length - sold}개
        <button className="ad-btn small" style={{ marginLeft: 12 }} onClick={() => setEdit({ price: 0, stock: 1, active: true, give_kind: null, give_amount: 0, kind: 'normal', round: 1, unlimited: false, image: null, prize_rank: null, revealed: false })}>＋ 상품 추가</button></p>
      <Loading s={s} />
      {s.error && <p className="ad-err">{errText(s.error)}</p>}
      <table className="ad-table">
        <thead><tr><th>상품</th><th>방식</th><th>열리는 상점</th><th className="r">가격</th><th className="r">남은 수량</th><th>상태</th><th /></tr></thead>
        <tbody>
          {rows.map((i) => {
            const prize = i.kind === 'prize';
            const out = !prize && !i.unlimited && i.stock === 0;
            return (
              <tr key={i.id} style={i.active ? undefined : { opacity: .5 }}>
                <td><b>{i.name}</b>{!i.active && ' (숨김)'}{i.give_kind && <small> · {GIVE_LABEL[i.give_kind]} {i.give_amount}개 포함</small>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{prize ? `${i.prize_rank}등 상품` : i.kind === 'auction' ? '경매' : '일반'}</td>
                <td>{prize ? '-' : `${ROUND_TXT[i.round]}부터`}</td>
                <td className="r">{prize ? '-' : i.price ? `${fmt(i.price)}G` : '미정'}</td>
                <td className="r">{prize ? '-' : i.unlimited ? '무제한' : i.stock}</td>
                <td style={{ color: prize ? (i.revealed ? '#8fd18f' : '#c9c2dd') : out ? '#ff8080' : '#8fd18f', fontWeight: 700 }}>{prize ? (i.revealed ? '공개됨' : '비공개') : out ? (i.kind === 'auction' ? '낙찰 완료' : '품절') : (i.kind === 'auction' ? (i.bidding ? `경매 중 (입찰 ${i.bids ?? 0})` : '경매 준비 중') : '판매 중')}</td>
                <td className="r">
                  {prize
                    ? <button className="ad-btn small" onClick={() => setToggle(i)}>{i.revealed ? '숨기기' : '공개하기'}</button>
                    : i.kind === 'auction'
                      ? <>
                          <button className={`ad-btn small${i.bidding ? ' danger' : ' primary'}`} disabled={out || !i.active} onClick={() => setBidOn(i)}>{i.bidding ? '경매 마감' : '경매 시작'}</button>{' '}
                          <button className="ad-btn small" onClick={() => setBids(i)}>입찰 현황</button>{' '}
                          <button className="ad-btn small" disabled={out || !i.active} onClick={() => setSell(i)}>낙찰 처리</button>
                        </>
                      : <button className="ad-btn small" disabled={out || !i.active} onClick={() => setSell(i)}>판매</button>}{' '}
                  <button className="ad-btn small" onClick={() => setEdit(i)}>수정</button>
                </td>
              </tr>
            );
          })}
          {s.data && !rows.length && <tr><td colSpan={7} className="ad-muted">상품이 없습니다.</td></tr>}
        </tbody>
      </table>
      {!!s.data?.sales.length && (
        <>
          <h2>판매 내역 ({s.data.sales.length}건)</h2>
          <table className="ad-table">
            <thead><tr><th>시각</th><th>구매자</th><th>상품</th><th className="r">수량</th><th className="r">골드</th></tr></thead>
            <tbody>{s.data.sales.map((x) => <tr key={x.id}><td>{when(x.created_at)}</td><td>{x.nickname}</td><td>{x.item_name}</td><td className="r">{x.qty}</td><td className="r">{fmt(x.total)}</td></tr>)}</tbody>
          </table>
        </>
      )}
      {toggle && (
        <ActionDialog title={`${toggle.name} ${toggle.revealed ? '숨기기' : '공개하기'}`} confirmText={toggle.revealed ? '숨기기' : '공개'} needReason={false} onClose={() => setToggle(null)} onDone={() => void s.reload()}
          run={() => api.saveShopItem({ ...toggle, revealed: !toggle.revealed }, `랭킹 ${toggle.prize_rank}등 상품 ${toggle.revealed ? '숨김' : '공개'}`)}>
          <p>{toggle.revealed ? '게임 화면에서 이 상품을 내립니다.' : `게임 화면의 부스 상점에 "강화 랭킹 ${toggle.prize_rank}등 상품"으로 이름과 사진이 공개됩니다.`}</p>
        </ActionDialog>
      )}
      {bidOn && (
        <ActionDialog title={`${bidOn.name} ${bidOn.bidding ? '경매 마감' : '경매 시작'}`} confirmText={bidOn.bidding ? '마감' : '시작'} needReason={false} onClose={() => setBidOn(null)} onDone={() => void s.reload()}
          run={() => api.setBidding(bidOn.id, !bidOn.bidding, `경매 ${bidOn.bidding ? '마감' : '시작'}: ${bidOn.name}`)}>
          <p>{bidOn.bidding ? '입찰을 더 받지 않습니다. 입찰 현황은 그대로 남습니다.' : '게임 화면에 "경매 중"으로 보이고, 학생이 지금 가진 골드까지 입찰할 수 있습니다.'}</p>
        </ActionDialog>
      )}
      {bids && <BidsDialog item={bids} onClose={() => setBids(null)} onPick={(b) => { setWin({ item: bids, b }); setBids(null); }} />}
      {win && <SellDialog item={win.item} initial={{ login: win.b.login_id, price: win.b.amount }} onClose={() => setWin(null)} onDone={() => void s.reload()} />}
      {sell && <SellDialog item={sell} onClose={() => setSell(null)} onDone={() => void s.reload()} />}
      {edit && <ItemDialog init={edit} onClose={() => setEdit(null)} onDone={() => void s.reload()} />}
    </>
  );
}
