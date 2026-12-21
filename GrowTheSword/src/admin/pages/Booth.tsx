import { useEffect, useRef, useState } from 'react';
import { api, newRequestId } from '../adminApi';
import type { BoostResult, PlayerRow, ShopItem, SwordRow } from '../types';
import { errText, GIVE_LABEL } from '../types';
import { ActionDialog, Field, fmt, useLoad, when } from '../ui';

/** 학번으로 플레이어를 찾는다. 학번이 정확히 같은 한 명만 돌려준다 */
async function lookup(q: string): Promise<PlayerRow | null> {
  const t = q.trim();
  if (!t) return null;
  const r = await api.findPlayers(t, 0);
  return r.ok ? r.rows.find((p) => p.login_id === t) ?? null : null;
}

/** 입력한 학번에 해당하는 플레이어 (입력을 멈추고 0.3초 뒤에 찾는다) */
function useStudent(q: string) {
  const [p, setP] = useState<PlayerRow | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'none'>('idle');
  useEffect(() => {
    let dead = false;
    if (!q.trim()) { setP(null); setState('idle'); return; }
    setState('loading');
    const t = setTimeout(async () => {
      const r = await lookup(q);
      if (dead) return;
      setP(r); setState(r ? 'idle' : 'none');
    }, 300);
    return () => { dead = true; clearTimeout(t); };
  }, [q]);
  return { p, state, set: setP };
}

const RESULT: Record<BoostResult['result'], { text: string; cls: string }> = {
  up: { text: '성공!', cls: 'good' }, stay: { text: '실패 · 유지', cls: 'mute' }, down: { text: '실패 · 한 단계 하락', cls: 'bad' },
  charm: { text: '부적이 하락을 막았습니다', cls: 'good' }, saved: { text: '방지권이 파괴를 막았습니다', cls: 'good' }, destroy: { text: '검이 파괴되었습니다', cls: 'bad' },
};

function SpecialPanel() {
  const [q, setQ] = useState('');
  const { p, state } = useStudent(q);
  const [sword, setSword] = useState<SwordRow | null>(null);
  const [gold, setGold] = useState(0);
  const [free, setFree] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<BoostResult | null>(null);

  // 플레이어를 찾으면 장착한 검과 골드를 읽는다
  useEffect(() => {
    let dead = false;
    setSword(null); setRes(null); setErr('');
    if (!p) return;
    void api.player(p.id).then((r) => {
      if (dead) return;
      if (!r.ok) { setErr(errText(r)); return; }
      setSword(r.data.swords.find((s) => s.is_equipped) ?? null);
      setGold(r.data.profile.gold);
    });
    return () => { dead = true; };
  }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = async () => {
    if (!p || busy) return;
    setBusy(true); setErr('');
    const r = await api.boostEnhance({ requestId: newRequestId(), player: p.id, mult: 2, free, reason: '부스 특수 강화 (성공 확률 2배)' });
    setBusy(false);
    if (!r.ok) { setErr(errText(r)); return; }
    setRes(r); setGold(r.gold);
    setSword((s) => (s ? { ...s, step: r.to } : s));
  };

  return (
    <section className="bs-card">
      <h2>특수 강화 <span className="bs-badge">성공 확률 ×2</span></h2>
      {/* 학번은 개인정보라 화면에 ●로 가려서 보인다 */}
      <div className="ad-row">
        <input className="ad-search bs-input bs-mask" inputMode="numeric" placeholder="학번을 입력하세요" value={q}
          onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} autoFocus />
      </div>
      {state === 'none' && <p className="ad-err">그 학번의 플레이어가 없습니다.</p>}
      {p && (
        <div className="bs-player">
          <div className="bs-name">{p.nickname}</div>
          <div className="ad-muted">
            {sword ? <>장착한 검 <b className="bs-step">+{sword.step}</b></> : '장착한 검이 없습니다'} · 골드 {fmt(gold)}
          </div>
          <div className="ad-row" style={{ marginTop: 12, alignItems: 'center' }}>
            <button className="ad-btn primary bs-go" disabled={busy || !sword} onClick={go}>{busy ? '강화 중…' : '특수 강화'}</button>
            <label className="ad-small"><input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} /> 강화비 받지 않음</label>
          </div>
          {err && <p className="ad-err">{err}</p>}
        </div>
      )}
      {res && (
        <div className={`bs-result ${RESULT[res.result].cls}`}>
          <div className="bs-rtitle">{res.crit ? '대성공!' : RESULT[res.result].text}</div>
          <div className="bs-rstep">+{res.from} → <b>+{res.to}</b></div>
          {res.cost > 0 && <div className="ad-muted">강화비 {fmt(res.cost)}G 사용</div>}
        </div>
      )}
    </section>
  );
}

function SellDialog({ item, onClose, onDone }: { item: ShopItem; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('');
  const { p, state } = useStudent(q);
  const [qty, setQty] = useState('1');
  const n = Number(qty);
  const valid = !!p && Number.isInteger(n) && n >= 1 && n <= 20 && n <= item.stock;
  const rid = useRef(newRequestId());
  return (
    <ActionDialog title={`판매: ${item.name}`} confirmText="판매" needReason={false} canSubmit={valid} onClose={onClose} onDone={onDone}
      run={() => api.sellShopItem({ requestId: rid.current, player: p!.id, item: item.id, qty: n, reason: `부스 판매: ${item.name} ${n}개` })}>
      <Field label="학번"><input className="bs-mask" inputMode="numeric" value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} autoFocus /></Field>
      {p && <p>받는 사람: <b>{p.nickname}</b> · 보유 골드 {fmt(p.gold)}</p>}
      {state === 'none' && <p className="ad-err">그 학번의 플레이어가 없습니다.</p>}
      <Field label={`수량 (남은 ${item.stock}개)`}><input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} /></Field>
      <p>결제 골드: <b>{fmt(item.price * (valid ? n : 1))}G</b>{item.give_kind && ` · 게임 아이템 ${GIVE_LABEL[item.give_kind]} ${item.give_amount * (valid ? n : 1)}개도 함께 지급`}</p>
      {p && valid && p.gold < item.price * n && <p className="ad-err">골드가 부족합니다.</p>}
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
  const ok = name.trim() !== '' && [price, stock, amt].every((x) => /^\d+$/.test(x));
  return (
    <ActionDialog title={init.id ? '상품 수정' : '상품 추가'} confirmText="저장" canSubmit={ok} onClose={onClose} onDone={onDone}
      run={(reason) => api.saveShopItem({
        id: init.id, name: name.trim(), price: +price, stock: +stock, give_kind: (kind || null) as ShopItem['give_kind'],
        give_amount: kind ? +amt : 0, active,
      }, reason)}>
      <Field label="상품 이름"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      <Field label="가격 (골드)"><input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      <Field label="남은 수량"><input inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} /></Field>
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

function ShopPanel({ share }: { share: boolean }) {
  const s = useLoad(() => api.listShop(), []);
  const [sell, setSell] = useState<ShopItem | null>(null);
  const [edit, setEdit] = useState<Partial<ShopItem> | null>(null);
  // 다른 관리자가 판매해도 화면에 반영되도록 10초마다 다시 읽는다
  useEffect(() => { const t = setInterval(() => { void s.reload(); }, 10000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = (s.data?.rows ?? []).filter((i) => share ? i.active : true);

  return (
    <section className="bs-card">
      <h2>부스 상점 <span className="bs-badge">남은 상품</span>
        {!share && <button className="ad-btn small" style={{ marginLeft: 10 }} onClick={() => setEdit({ price: 0, stock: 1, active: true, give_kind: null, give_amount: 0 })}>상품 추가</button>}
      </h2>
      {s.error && <p className="ad-err">{errText(s.error)}</p>}
      <div className="bs-items">
        {rows.map((i) => (
          <div key={i.id} className={`bs-item${i.stock === 0 ? ' out' : ''}${i.active ? '' : ' off'}`}>
            <div className="bs-iname">{i.name}{!i.active && <span className="ad-tag"> 숨김</span>}</div>
            <div className="bs-iprice">{fmt(i.price)}G</div>
            <div className="bs-istock">{i.stock === 0 ? '품절' : <>남은 수량 <b>{i.stock}</b></>}</div>
            {i.give_kind && <div className="ad-muted ad-small">{GIVE_LABEL[i.give_kind]} {i.give_amount}개 포함</div>}
            {!share && (
              <div className="ad-row" style={{ marginTop: 8 }}>
                <button className="ad-btn small primary" disabled={i.stock === 0 || !i.active} onClick={() => setSell(i)}>판매</button>
                <button className="ad-btn small" onClick={() => setEdit(i)}>수정</button>
              </div>
            )}
          </div>
        ))}
        {s.data && !rows.length && <p className="ad-muted bs-big">진열된 상품이 없습니다.</p>}
      </div>
      {!share && !!s.data?.sales.length && (
        <>
          <h3>최근 판매</h3>
          <table className="ad-table">
            <tbody>
              {s.data.sales.slice(0, 6).map((x) => (
                <tr key={x.id}><td>{when(x.created_at)}</td><td>{x.nickname}</td><td>{x.item_name} ×{x.qty}</td><td className="r">{fmt(x.total)}G</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {sell && <SellDialog item={sell} onClose={() => setSell(null)} onDone={() => void s.reload()} />}
      {edit && <ItemDialog init={edit} onClose={() => setEdit(null)} onDone={() => void s.reload()} />}
    </section>
  );
}

export default function Booth() {
  // 화면 공유용: 입력칸과 버튼, 메뉴를 숨기고 결과와 재고만 크게 보여 준다
  const [share, setShare] = useState(false);
  return (
    <div className={`bs-wrap${share ? ' share' : ''}`}>
      <div className="bs-top">
        <h1>부스 화면</h1>
        <div className="ad-row">
          <button className="ad-btn small" onClick={() => { void document.documentElement.requestFullscreen?.(); }}>전체 화면</button>
          <button className="ad-btn small" onClick={() => setShare((v) => !v)}>{share ? '조작 모드로' : '화면 공유 모드 (상점 버튼 숨김)'}</button>
        </div>
      </div>
      <div className="bs-cols">
        <SpecialPanel />
        <ShopPanel share={share} />
      </div>
    </div>
  );
}
