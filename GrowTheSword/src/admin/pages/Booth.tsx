import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, newRequestId } from '../adminApi';
import type { BoostResult, BoostView, PlayerRow, ShopItem } from '../types';
import { errText, GIVE_LABEL } from '../types';
import { ActionDialog, Field, fmt, useLoad, when } from '../ui';
import { artFor, swordName } from '../../raid/swords';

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


const MULT = 2;
/** 관리자 페이지는 /admin/ 아래라 게임의 img 폴더는 한 칸 위다 */
const img = (step: number, sp: number | null) => `../img/sword_${artFor(step, sp)}.png`;

const RESULT: Record<BoostResult['result'], { text: string; tone: 'good' | 'mute' | 'bad' }> = {
  up: { text: '강화 성공!', tone: 'good' }, stay: { text: '실패 · 유지', tone: 'mute' }, down: { text: '실패 · 하락', tone: 'bad' },
  charm: { text: '부적이 하락을 막았습니다', tone: 'good' }, saved: { text: '방지권이 파괴를 막았습니다', tone: 'good' }, destroy: { text: '검이 파괴되었습니다', tone: 'bad' },
};
const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;

/** 확률: 성공 확률 S에서, 대성공은 성공의 일부, 파괴·하락은 실패한 것 중에서 나뉜다 (서버 enhance와 같은 계산) */
function odds(v: BoostView) {
  const fail = 1 - v.succ;
  const crit = v.succ * v.crit, ok = v.succ - crit;
  const destroy = fail * v.destroy, drop = (fail - destroy) * v.drop;
  return { crit, ok, drop, destroy, stay: Math.max(0, fail - destroy - drop) };
}

/** 대장간 배경: 벽돌 벽, 화로 불빛, 모루, 떠오르는 불티 */
function Forge({ phase, tone, step, sp, broken }: { phase: 'idle' | 'hit' | 'reveal'; tone: string; step: number | null; sp: number | null; broken: boolean }) {
  const embers = useMemo(() => Array.from({ length: 22 }, () => ({
    left: Math.random() * 100, delay: Math.random() * 6, dur: 4 + Math.random() * 5, size: 2 + Math.random() * 4,
  })), []);
  const sparks = useMemo(() => Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2 + Math.random() * 0.4, d = 90 + Math.random() * 160;
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 40 };
  }), []);
  return (
    <div className="bs-bg" aria-hidden="true">
      <div className="bs-wall" />
      <div className="bs-furnace"><i className="bs-fire" /><i className="bs-fire f2" /><i className="bs-fire f3" /></div>
      <div className="bs-floor" />
      {embers.map((e, i) => <i key={i} className="bs-ember" style={{ left: `${e.left}%`, animationDelay: `${e.delay}s`, animationDuration: `${e.dur}s`, width: e.size, height: e.size }} />)}
      <div className="bs-anvil">
        <svg viewBox="0 0 220 110" width="100%"><path d="M10 16h160c14 0 24 8 40 14-14 8-30 12-44 12h-18c-6 10-4 26 6 36v12H64V78c10-10 12-26 6-36H44C28 42 16 30 10 16z" fill="#2c2a38" stroke="#0a0912" strokeWidth="4" /><path d="M16 20h150" stroke="#6b6a82" strokeWidth="5" strokeLinecap="round" /></svg>
      </div>
      {step !== null && (
        <div className={`bs-sword${phase === 'hit' ? ' shake' : ''}${broken ? ' broken' : ''}`} key={`${step}-${sp ?? 0}`}>
          <img src={img(step, sp)} alt="" draggable={false} />
        </div>
      )}
      <div className={`bs-hammer${phase === 'hit' ? ' swing' : ''}`}>
        <svg viewBox="0 0 120 220" width="100%"><rect x="54" y="60" width="14" height="160" rx="5" fill="#8a5a3c" stroke="#3a2418" strokeWidth="4" /><rect x="14" y="8" width="92" height="56" rx="8" fill="#5b5f73" stroke="#161722" strokeWidth="5" /><rect x="22" y="16" width="76" height="12" rx="5" fill="#8c91ab" /></svg>
      </div>
      <div className={`bs-flash ${phase === 'reveal' ? tone : ''}`} />
      {phase === 'reveal' && sparks.map((s, i) => <i key={i} className={`bs-spark ${tone}`} style={{ ['--dx' as string]: `${s.dx}px`, ['--dy' as string]: `${s.dy}px` }} />)}
    </div>
  );
}

function Enhancer() {
  const [q, setQ] = useState('');
  const { p, state } = useStudent(q);
  const [v, setV] = useState<BoostView | null>(null);
  const [err, setErr] = useState('');
  const [phase, setPhase] = useState<'idle' | 'hit' | 'reveal'>('idle');
  const [res, setRes] = useState<BoostResult | null>(null);
  const [shown, setShown] = useState<number | null>(null);   // 화면의 검 단계 (연출 중에는 결과가 나온 뒤에 바뀐다)
  const [broken, setBroken] = useState(false);
  const busy = useRef(false);

  const load = async (id: string) => {
    const r = await api.boostView(id, MULT);
    if (!r.ok) { setErr(errText(r)); setV(null); setShown(null); return; }
    setErr(''); setV(r); setShown(r.step);
  };
  useEffect(() => {
    setRes(null); setErr(''); setPhase('idle'); setBroken(false);
    if (!p) { setV(null); setShown(null); return; }
    void load(p.id);
  }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const blocked = !v ? '' : v.banned ? '밴된 계정입니다' : v.maxed ? '최고 단계입니다' : v.quick ? '게임에서 빠른 단조를 먼저 해야 합니다'
    : v.mat_needed && !v.mat_have ? '재료 검이 없습니다' : v.gold < v.cost ? '골드가 부족합니다' : '';

  const go = async () => {
    if (!p || !v || busy.current || blocked) return;
    busy.current = true; setErr(''); setRes(null); setPhase('hit'); setBroken(false);
    const t0 = Date.now();
    const r = await api.boostEnhance({ requestId: newRequestId(), player: p.id, mult: MULT, reason: `부스 특수 강화 (성공 확률 ×${MULT})` });
    await new Promise((ok) => setTimeout(ok, Math.max(0, 1000 - (Date.now() - t0))));   // 망치질이 끝난 뒤에 결과를 보여 준다
    if (!r.ok) { setErr(errText(r)); setPhase('idle'); busy.current = false; return; }
    setRes(r); setPhase('reveal');
    if (r.result === 'destroy') { setBroken(true); setTimeout(() => setShown(r.to), 700); } else setShown(r.to);
    setTimeout(() => { setPhase('idle'); void load(p.id).then(() => { busy.current = false; }); }, 2600);
  };

  const o = v ? odds(v) : null;
  const tone = res ? RESULT[res.result].tone : 'mute';
  const needTicket = !!v && v.destroy > 0 && v.step >= v.ticket_from && v.step <= v.ticket_to;
  const needCharm = !!v && v.drop > 0 && !!v.charm_kind;
  const charmHave = v ? (v.charm_kind === 'lo' ? v.charm_lo : v.charm_hi) : 0;

  return (
    <>
      <Forge phase={phase} tone={tone} step={shown} sp={v?.special ?? null} broken={broken} />
      {res && phase === 'reveal' && (
        <div className={`bs-float ${tone}`}>
          <b>{res.crit ? '대성공!' : RESULT[res.result].text}</b>
          <span>+{res.from} → +{res.to}{res.cost > 0 && ` · 강화비 ${fmt(res.cost)}G`}</span>
        </div>
      )}
      {v && shown !== null && (
        <div className="bs-name">
          <span>{p?.nickname}</span>
          <b>+{shown}</b>
          <small>{swordName(shown, v.special)}{v.engraved ? ` · "${v.engraved}"` : ''}</small>
        </div>
      )}
      <div className="bs-info">
        <div className="bs-row">
          <input className="bs-input bs-mask" inputMode="numeric" placeholder="학번을 입력하세요" value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} autoFocus />
          {state === 'none' && <span className="bs-bad">그 학번의 플레이어가 없습니다.</span>}
          {v && <span className="bs-pill">{v.state_name} 화로 · 골드 {fmt(v.gold)}</span>}
        </div>
        {v && o && (
          <>
            <div className="bs-rate"><span>성공률</span><b>{pct(v.succ)}</b><small>원래 {pct(v.succ_base)} → ×{MULT}</small></div>
            <div className="bs-bar" aria-hidden="true">
              <i className="c-crit" style={{ flex: o.crit }} /><i className="c-ok" style={{ flex: o.ok }} /><i className="c-stay" style={{ flex: o.stay }} />
              <i className="c-drop" style={{ flex: o.drop }} /><i className="c-des" style={{ flex: o.destroy }} />
            </div>
            <div className="bs-legend">
              {o.crit > 0 && <span className="c-crit">대성공 {pct(o.crit)}</span>}<span className="c-ok">성공 {pct(o.ok)}</span><span className="c-stay">유지 {pct(o.stay)}</span>
              {o.drop > 0 && <span className="c-drop">하락 {pct(o.drop)}</span>}{o.destroy > 0 && <span className="c-des">파괴 {pct(o.destroy)}</span>}
            </div>
            <div className="bs-needs">
              <span className={v.gold < v.cost ? 'bad' : ''}>강화비 <b>{fmt(v.cost)}G</b></span>
              {needTicket && <span className={v.ticket >= v.need_ticket ? 'good' : 'warn'}>방지권 필요 {v.need_ticket}장 · 보유 {fmt(v.ticket)}</span>}
              {needCharm && <span className={charmHave >= v.need_charm ? 'good' : 'warn'}>{v.charm_kind === 'lo' ? '초급' : '고급'} 부적 필요 {v.need_charm}개 · 보유 {fmt(charmHave)}</span>}
              {v.mat_needed && <span className={v.mat_have ? 'good' : 'bad'}>재료 검 {v.mat_have ? '있음' : '없음'}</span>}
            </div>
          </>
        )}
        {err && <p className="bs-bad">{err}</p>}
        {v && (
          <button className="bs-go" disabled={phase !== 'idle' || !!blocked} onClick={go}>
            {phase === 'hit' ? '강화 중…' : blocked || `특수 강화 (성공 확률 ×${MULT})`}
          </button>
        )}
      </div>
    </>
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

function ShopFloat() {
  const s = useLoad(() => api.listShop(), []);
  const [open, setOpen] = useState(true);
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

/** 전자 칠판에 화면 공유로 띄우는 부스 화면: 대장간을 전체 화면으로 깔고, 상점은 작게 떠 있다 */
export default function Booth() {
  const nav = useNavigate();
  return (
    <div className="bs-stage">
      <Enhancer />
      <ShopFloat />
      <div className="bs-tools">
        <button className="bs-mini" onClick={() => { void document.documentElement.requestFullscreen?.(); }}>전체 화면</button>
        <button className="bs-mini" onClick={() => nav('/')}>← 관리자 메뉴</button>
      </div>
    </div>
  );
}
