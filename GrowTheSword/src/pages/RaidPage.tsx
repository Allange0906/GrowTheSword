import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import RankModal from '../raid/RankModal';
import SwordPicker from '../raid/SwordPicker';
import FxCanvas, { type FxHandle } from '../raid/fx/FxCanvas';
import { HIT_AT, pickMove, type Move } from '../raid/fx/motions';
import { tierOf } from '../raid/fx/presets';
import { loadEquipId, loadSwords, saveEquipId } from '../raid/inventory';
import { artFor, kangFor, swordImg, swordName } from '../raid/swords';
import { useRaid } from '../raid/useRaid';
import type { RaidSword } from '../raid/types';
import '../raid/raid.css';

interface Floater { id: number; text: string; crit: boolean; x: number }

const fmtTime = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
};

/** 레이드: 모두의 공용 보스를 터치해서 장착한 검으로 친다. 하루 두 번 정해진 시각에 열린다 */
export default function RaidPage() {
  // 페이지가 늘 마운트돼 있으므로, 이 탭을 보고 있을 때만 갱신한다
  const active = useParams().page === 'raid';
  const { snap, left, strike } = useRaid(active);
  const { open, defeated, nextIn, lastHit } = snap;

  const [swords, setSwords] = useState<RaidSword[]>([]);
  const [equipped, setEquipped] = useState<RaidSword | null>(null);
  const [picking, setPicking] = useState(false);
  const [ranking, setRanking] = useState(false);
  const [swing, setSwing] = useState<{ n: number; move: Move | null }>({ n: 0, move: null }); // n이 바뀌면 모션을 처음부터 다시 재생
  const [shake, setShake] = useState(0);
  const [quake, setQuake] = useState({ n: 0, px: 0 });
  const [title, setTitle] = useState({ n: 0, text: '' });
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [hint, setHint] = useState('');
  const fid = useRef(0);
  const stageEl = useRef<HTMLDivElement>(null);
  const bossEl = useRef<HTMLButtonElement>(null);
  const fx = useRef<FxHandle>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // 보스가 맞아 흔들리는 동작 (엘리먼트를 다시 만들지 않고 웹 애니메이션으로 재생)
  useEffect(() => {
    if (shake === 0) return;
    bossEl.current?.animate(
      [{ translate: '0 0' }, { translate: '-5px 0' }, { translate: '5px -2px' }, { translate: '-3px 0' }, { translate: '0 0' }],
      { duration: 220, easing: 'steps(4)' },
    );
  }, [shake]);

  // 큰 타격에는 화면 전체가 흔들린다 (세기 = quake.px)
  useEffect(() => {
    if (quake.n === 0) return;
    const p = Math.min(10, quake.px);
    stageEl.current?.animate(
      [{ translate: '0 0' }, { translate: `${-p}px ${p * 0.4}px` }, { translate: `${p}px ${-p * 0.6}px` }, { translate: `${-p * 0.8}px 0` }, { translate: `${p * 0.5}px ${p * 0.4}px` }, { translate: '0 0' }],
      { duration: 300, easing: 'steps(6)' },
    );
  }, [quake]);

  // 이 탭에 들어올 때마다 서버의 내 검을 다시 읽는다 (그 사이 팔았거나 강화했을 수 있다). 장착한 검이 사라졌으면 해제
  useEffect(() => {
    if (!active) return;
    let gone = false;
    loadSwords().then((list) => {
      if (gone) return;
      setSwords(list);
      const eid = loadEquipId();
      setEquipped(list.find((s) => s.id === eid) ?? null);
    });
    return () => { gone = true; };
  }, [active]);

  const openPicker = () => {
    loadSwords().then((list) => { setSwords(list); setPicking(true); });
  };

  const pick = (s: RaidSword) => {
    saveEquipId(s.id);
    setEquipped(s);
    setPicking(false);
    setHint('');
  };

  const onHit = useCallback(() => {
    if (!equipped) { setHint('먼저 [참여하기]로 검을 장착하세요.'); return; }
    const r = strike(equipped);
    if (!r) return; // 간격 안의 연타·끝난 레이드
    const kang = kangFor(equipped.lvl);
    const move = pickMove(kang, r.crit, swing.move);
    setSwing((w) => ({ n: w.n + 1, move }));
    // 칼날이 보스에 닿는 순간에 이펙트·피해 숫자·보스 흔들림이 터진다
    const t = window.setTimeout(() => {
      fx.current?.play(kang, r.crit);
      setShake((n) => n + 1);
      const id = ++fid.current;
      setFloaters((l) => [...l.slice(-5), { id, text: r.damage.toLocaleString(), crit: r.crit, x: 35 + Math.random() * 30 }]);
      timers.current.push(window.setTimeout(() => setFloaters((l) => l.filter((x) => x.id !== id)), 900));
      if (r.crit && tierOf(kang) >= 3) setTitle((v) => ({ n: v.n + 1, text: swordName(equipped.lvl, equipped.sp) }));
    }, HIT_AT[move] * 1000);
    timers.current.push(t);
  }, [equipped, strike, swing.move]);

  // 아직 열린 레이드가 없으면 체력을 모르므로 숫자 대신 '대기 중'을 보여 준다
  const pct = snap.boss.maxHp ? Math.max(0, Math.min(100, (snap.boss.hp / snap.boss.maxHp) * 100)) : 100;

  return (
    <div className="rd">
      <div className="px rd-top">
        <div className="row between">
          <h2 className="h2">{snap.boss.name}</h2>
          <button className="btn sm" onClick={() => setRanking(true)}>기여 랭킹</button>
        </div>
        <div className="rd-hp" role="progressbar" aria-valuemin={0} aria-valuemax={snap.boss.maxHp} aria-valuenow={snap.boss.hp} aria-label="보스 체력">
          <div className="rd-hpfill" style={{ width: pct + '%' }} />
          <span className="rd-hptxt">{snap.boss.maxHp ? `${snap.boss.hp.toLocaleString()} / ${snap.boss.maxHp.toLocaleString()}` : '대기 중'}</span>
        </div>
        <div className="rd-time">{open ? `남은 시간 ${fmtTime(left)}` : nextIn > 0 ? `다음 레이드까지 ${fmtTime(nextIn)}` : '예정된 레이드가 없어요'}</div>
      </div>

      <div className="px rd-stage" ref={stageEl} style={{ ['--glow' as string]: snap.boss.glow }}>
        <button key={'boss' + snap.boss.id} ref={bossEl} className="rd-boss" onPointerDown={onHit} aria-label="보스 공격">
          <img className="rd-art" src={snap.boss.img} alt={snap.boss.name} draggable={false} />
        </button>
        <FxCanvas ref={fx} onShake={(px) => setQuake((q) => ({ n: q.n + 1, px }))} />
        {/* 내 검: 장착하면 치기 전에도 보스 옆에 서 있고(살짝 떠다님), 터치하면 검마다 다른 동작으로 휘두른다 */}
        {equipped && (
          <div className="rd-hero" aria-hidden="true">
            <img key={'s' + swing.n} className={'rd-blade' + (swing.move ? ' ' + swing.move : '')} src={swordImg(artFor(equipped.lvl, equipped.sp))} alt="" />
          </div>
        )}
        {floaters.map((f) => (
          <span key={f.id} className={'rd-float' + (f.crit ? ' crit' : '')} style={{ left: f.x + '%' }}>{f.text}</span>
        ))}
        {title.n > 0 && <span key={'t' + title.n} className="rd-title">{title.text}</span>}
        {!open && (
          <div className="rd-over">
            <div>{defeated ? '보스를 처치했어요!' : '지금은 레이드 시간이 아니에요'}</div>
            {defeated && lastHit && <div className="rd-next">막타: {lastHit}</div>}
          </div>
        )}
      </div>

      <div className="px rd-me">
        <div className="row between">
          <div className="rd-eq">
            {equipped ? (
              <>
                <img src={swordImg(artFor(equipped.lvl, equipped.sp))} alt="" />
                <div><b>{swordName(equipped.lvl, equipped.sp)}</b> <span className="desc">+{equipped.lvl}</span><div className="desc">내 누적 피해 {snap.myDamage.toLocaleString()}</div></div>
              </>
            ) : (
              <span className="desc">장착한 검이 없어요</span>
            )}
          </div>
          <button className="btn hot" onClick={openPicker}>
            {equipped ? '검 교체' : '참여하기'}
          </button>
        </div>
        <p className="desc rd-hint">{hint || (equipped ? '보스를 터치해서 공격하세요!' : '참여하기로 검을 장착하면 공격할 수 있어요.')}</p>
      </div>

      {picking && <SwordPicker swords={swords} equippedId={equipped?.id ?? null} onPick={pick} onClose={() => setPicking(false)} />}
      {ranking && <RankModal ranking={snap.ranking} onClose={() => setRanking(false)} />}
    </div>
  );
}
