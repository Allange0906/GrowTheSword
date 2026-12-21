import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, newRequestId } from '../adminApi';
import type { BoostView, PlayerRow, ShopItem } from '../types';
import { errText, GIVE_LABEL } from '../types';
import { ActionDialog, Field, fmt, useLoad, when } from '../ui';
import type { ServerState } from '../../server/load';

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

function ShopFloat() {
  const s = useLoad(() => api.listShop(), []);
  const [open, setOpen] = useState(() => window.innerWidth > 900);   // 좁은 창에서는 접어 두어 게임 화면을 가리지 않는다
  const [manage, setManage] = useState(false);
  const [sell, setSell] = useState<ShopItem | null>(null);
  const [edit, setEdit] = useState<Partial<ShopItem> | null>(null);
  // 다른 관리자가 판매해도 화면에 반영되도록 10초마다 다시 읽는다
  useEffect(() => { const t = setInterval(() => { void s.reload(); }, 10000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = (s.data?.rows ?? []).filter((i) => manage || i.active);

  return (
    <aside className={`bs-shop${open ? '' : ' closed'}`}>
      <header>
        <b>🛒 부스 상점</b>
        <span>
          {open && <button className="bs-mini" onClick={() => setManage((m) => !m)}>{manage ? '완료' : '관리'}</button>}
          <button className="bs-mini" onClick={() => setOpen((o) => !o)} aria-label={open ? '접기' : '펼치기'}>{open ? '–' : '＋'}</button>
        </span>
      </header>
      {open && (
        <div className="bs-shop-body">
          {s.error && <p className="bs-bad">{errText(s.error)}</p>}
          {rows.map((i) => (
            <div key={i.id} className={`bs-sitem${i.stock === 0 ? ' out' : ''}${i.active ? '' : ' off'}`}>
              <div><b>{i.name}</b>{!i.active && <em> 숨김</em>}<small>{fmt(i.price)}G{i.give_kind && ` · ${GIVE_LABEL[i.give_kind]} ${i.give_amount}개 포함`}</small></div>
              <div className="bs-stock">{i.stock === 0 ? '품절' : <>남은 <b>{i.stock}</b></>}</div>
              {manage && (
                <div className="bs-sbtns">
                  <button className="bs-mini on" disabled={i.stock === 0 || !i.active} onClick={() => setSell(i)}>판매</button>
                  <button className="bs-mini" onClick={() => setEdit(i)}>수정</button>
                </div>
              )}
            </div>
          ))}
          {s.data && !rows.length && <p className="bs-dim">진열된 상품이 없습니다.</p>}
          {manage && <button className="bs-mini on wide" onClick={() => setEdit({ price: 0, stock: 1, active: true, give_kind: null, give_amount: 0 })}>＋ 상품 추가</button>}
          {manage && !!s.data?.sales.length && (
            <div className="bs-sales">
              <small>최근 판매</small>
              {s.data.sales.slice(0, 4).map((x) => <div key={x.id}><span>{when(x.created_at)} {x.nickname}</span><span>{x.item_name} ×{x.qty}</span></div>)}
            </div>
          )}
        </div>
      )}
      {sell && <SellDialog item={sell} onClose={() => setSell(null)} onDone={() => void s.reload()} />}
      {edit && <ItemDialog init={edit} onClose={() => setEdit(null)} onDone={() => void s.reload()} />}
    </aside>
  );
}

/** 특수 강화의 성공 확률 배수. 게임 화면(src/server/booth.ts의 BOOTH_MULT)과 같은 값 */
const MULT = 2;

const PLACEHOLDER: ServerState = {
  sid: '', nick: '', gold: 0, sword: { id: 'demo', lvl: 0, name: '', sp: null }, storage: [], listings: [],
  items: { ticket: 0, charmLo: 0, charmHi: 0 }, reached5: false, tutDone: true, stats: { tries: 0, succ: 0, destroyed: 0, crit: 0 },
};
/** 관리자용 조회 결과를 게임 화면이 쓰는 모양으로 바꾼다 (학번은 넣지 않는다) */
function toState(v: BoostView): ServerState {
  const sw = (w: BoostView['swords'][number]) => ({ id: w.id, lvl: w.step, name: w.engraved ?? '', sp: w.special ?? null });
  const eq = v.swords.find((w) => w.equipped);
  return {
    sid: '', nick: v.nickname, gold: v.gold, sword: eq ? sw(eq) : PLACEHOLDER.sword,
    storage: v.swords.filter((w) => !w.equipped && !w.listed).map(sw), listings: [],
    items: { ticket: v.ticket, charmLo: v.charm_lo, charmHi: v.charm_hi }, reached5: v.reached5, tutDone: true,
    stats: { tries: v.tries, succ: v.wins, destroyed: v.destroyed, crit: v.crit_n },
  };
}

/**
 * 전자 칠판에 화면 공유로 띄우는 부스 화면.
 * 게임의 강화 화면을 그대로 전체 화면에 깔고(iframe, 주소 ?booth=1), 강화·상태 조회는 이 페이지가 관리자 권한으로 대신 한다.
 * 상점은 그 위에 작게 떠 있다.
 */
export default function Booth() {
  const nav = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [q, setQ] = useState('');
  const { p, state } = useStudent(q);
  const target = useRef<string | null>(null);
  const [info, setInfo] = useState<{ nick: string; gold: number } | null>(null);

  // 플레이어가 바뀌면 게임 화면에 알려서 그 사람의 검·골드를 다시 받게 한다
  useEffect(() => {
    target.current = p?.id ?? null;
    setInfo(null);
    frame.current?.contentWindow?.postMessage({ booth: 'player' }, location.origin);
  }, [p?.id]);

  // 엔터를 누르면 바로 강화한다 (학번 입력칸이나 빈 곳에서 누른 경우. 대화상자가 열려 있으면 하지 않는다)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || !target.current || document.querySelector('.ad-back')) return;
      const t = e.target as HTMLElement;
      if (t.closest('button, textarea, select') || (t.tagName === 'INPUT' && !t.classList.contains('bs-mask'))) return;
      e.preventDefault();
      frame.current?.contentWindow?.postMessage({ booth: 'key' }, location.origin);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // 게임 화면(iframe)의 부탁을 받아 관리자 권한으로 처리한다. 같은 출처의 그 iframe이 보낸 것만 받는다
  useEffect(() => {
    const on = async (e: MessageEvent) => {
      const win = frame.current?.contentWindow;
      const m = e.data as { booth?: string; id?: number; type?: string } | null;
      if (!win || e.origin !== location.origin || e.source !== win || m?.booth !== 'req') return;
      const reply = (data: unknown) => win.postMessage({ booth: 'res', id: m.id, data }, location.origin);
      const id = target.current;
      if (m.type === 'state') {
        if (!id) return reply(PLACEHOLDER);
        const r = await api.boostView(id, MULT);
        if (!r.ok) return reply(PLACEHOLDER);
        setInfo({ nick: r.nickname, gold: r.gold });
        return reply(toState(r));
      }
      if (m.type === 'furnace') {
        const r = id ? await api.boostView(id, MULT) : null;
        return reply(r && r.ok ? { heat: r.heat, fuel: r.fuel, state: r.state, event: r.event, pending_event: null }
          : { heat: 46, fuel: 58, state: 'steady', event: null, pending_event: null });
      }
      if (m.type === 'enhance') {
        if (!id) return reply({ ok: false, error: 'no_sword' });
        const r = await api.boostEnhance({ requestId: newRequestId(), player: id, mult: MULT, reason: `부스 특수 강화 (성공 확률 ×${MULT})` });
        if (r.ok) setInfo({ nick: r.nickname, gold: r.gold });
        return reply(r);
      }
      reply({ ok: false, error: 'not_available' });
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);

  return (
    <div className="bs-stage">
      <iframe ref={frame} className={`bs-game${p ? '' : ' idle'}`} src="../?booth=1#/forge" title="강화 화면" />
      {!p && <div className="bs-hint">학번을 입력하면 강화할 수 있습니다</div>}
      {p && <div className="bs-keyhint">Enter = 강화</div>}
      <div className="bs-who">
        {/* 학번은 개인정보라 ●로 가려서 보인다. 찾으면 닉네임만 보인다 */}
        <input className="bs-input bs-mask" inputMode="numeric" placeholder="학번 입력" value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} autoFocus />
        {state === 'none' && <span className="bs-bad">그 학번의 플레이어가 없습니다.</span>}
        {p && <span className="bs-pill">{info?.nick ?? p.nickname} · 성공 확률 ×{MULT}</span>}
      </div>
      <ShopFloat />
      <div className="bs-tools">
        <button className="bs-mini" onClick={() => { void document.documentElement.requestFullscreen?.(); }}>전체 화면</button>
        <button className="bs-mini" onClick={() => nav('/')}>← 관리자 메뉴</button>
      </div>
    </div>
  );
}
