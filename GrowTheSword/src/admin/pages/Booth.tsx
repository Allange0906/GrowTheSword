import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, newRequestId } from '../adminApi';
import type { BoostView, PlayerRow } from '../types';
import type { ServerState } from '../../server/load';

/** 학번으로 플레이어를 찾는다. 학번이 정확히 같은 한 명만 돌려준다 */
async function lookup(q: string): Promise<PlayerRow | null> {
  const t = q.trim();
  if (!t) return null;
  const r = await api.findPlayers(t, 0);
  return r.ok ? r.rows.find((p) => p.login_id === t) ?? null : null;
}

/** 입력한 학번에 해당하는 플레이어 (입력을 멈추고 0.3초 뒤에 찾는다) */
export function useStudent(q: string) {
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
 * 전자 칠판에 화면 공유로 띄우는 특수 강화 화면.
 * 게임의 강화 화면을 그대로 전체 화면에 깔고(iframe, 주소 ?booth=1), 강화·상태 조회는 이 페이지가 관리자 권한으로 대신 한다.
 */
export default function Booth() {
  const nav = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [q, setQ] = useState('');
  const { p, state } = useStudent(q);
  // 화면 키패드: USB 빅 엔터키를 꽂으면 전자칠판의 화면 키보드가 안 뜨므로 직접 띄운다. 학생을 찾으면 접는다
  const [pad, setPad] = useState(true);
  useEffect(() => { if (p) setPad(false); }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const press = (k: string) => setQ((v) => (k === 'clear' ? '' : k === 'back' ? v.slice(0, -1) : (v + k).slice(0, 5)));
  const target = useRef<string | null>(null);
  const qRef = useRef<HTMLInputElement>(null);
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
    // 버튼을 눌러도 초점이 옮겨 가지 않게 한다: 초점이 버튼에 남으면 빅 엔터키가 강화 대신 그 버튼을 누른다
    <div className="bs-stage" onMouseDown={(e) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
      <div className="bs-bar">
        {/* 학번은 개인정보라 ●로 가려서 보인다. 찾으면 닉네임만 보인다 */}
        <input ref={qRef} className="bs-input bs-mask" inputMode="none" onClick={() => setPad(true)} placeholder="학번 입력" value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} autoFocus />
        {state === 'none' && <span className="bs-bad">그 학번의 플레이어가 없습니다.</span>}
        {p && <span className="bs-pill">{info?.nick ?? p.nickname} · 성공 확률 ×{MULT}</span>}
        <button className={`bs-mini${pad ? ' on' : ''}`} onClick={() => setPad((v) => !v)}>키패드</button>
        <span className="bs-grow" />
        {p && <span className="bs-keyhint">Enter = 강화</span>}
        <button className="bs-mini" onClick={() => { void document.documentElement.requestFullscreen?.(); }}>전체 화면</button>
        <button className="bs-mini" onClick={() => nav('/')}>← 관리자 메뉴</button>
      </div>
      <div className="bs-gamebox">
        <iframe ref={frame} className={`bs-game${p ? '' : ' idle'}`} src="../?booth=1#/forge" title="강화 화면" />
        {!p && <div className="bs-hint">학번을 입력하면 강화할 수 있습니다</div>}
        {pad && (
          <div className="bs-pad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'].map((k) => (
              <button key={k} className={k.length > 1 ? 'fn' : undefined} onClick={() => press(k)}>{k === 'clear' ? '지움' : k === 'back' ? '⌫' : k}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
