import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import BossArt from '../raid/BossArt';
import RankModal from '../raid/RankModal';
import SwordPicker from '../raid/SwordPicker';
import { loadEquipId, loadSwords, saveEquipId } from '../raid/inventory';
import { kangFor, swordImg, swordName } from '../raid/swords';
import { useRaid } from '../raid/useRaid';
import type { RaidSword } from '../raid/types';
import '../raid/raid.css';

interface Floater { id: number; text: string; crit: boolean; x: number }

/** 타격 모션 5종. 이름은 raid.css의 .rd-blade.<이름> / .rd-fx.<이름>과 같다 */
const MOVES = ['chop', 'rise', 'thrust', 'combo', 'spin'] as const;
type Move = (typeof MOVES)[number];
/** 직전과 다른 모션을 고른다. 치명타는 늘 회전베기 */
const pickMove = (prev: Move | null, crit: boolean): Move => {
  if (crit) return 'spin';
  const pool = MOVES.filter((m) => m !== prev && m !== 'spin');
  return pool[Math.floor(Math.random() * pool.length)];
};

const fmtTime = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
};

/** 레이드: 공용 보스를 터치해서 장착한 검으로 친다. 지금은 목 데이터(src/raid/raidApi.ts) */
export default function RaidPage() {
  // 페이지가 늘 마운트돼 있으므로, 이 탭을 보고 있을 때만 갱신한다
  const active = useParams().page === 'raid';
  const { snap, left, over, defeated, strike } = useRaid(active);

  const [swords, setSwords] = useState<RaidSword[]>([]);
  const [equipped, setEquipped] = useState<RaidSword | null>(null);
  const [picking, setPicking] = useState(false);
  const [ranking, setRanking] = useState(false);
  const [swing, setSwing] = useState<{ n: number; move: Move | null }>({ n: 0, move: null }); // n이 바뀌면 모션을 처음부터 다시 재생
  const [shake, setShake] = useState(0);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [hint, setHint] = useState('');
  const fid = useRef(0);

  // 이 탭에 들어올 때마다 인벤을 다시 읽는다 (그 사이 팔았거나 강화했을 수 있다). 장착한 검이 사라졌으면 해제
  useEffect(() => {
    if (!active) return;
    const list = loadSwords();
    setSwords(list);
    const eid = loadEquipId();
    setEquipped(list.find((s) => s.id === eid) ?? null);
  }, [active]);

  const pick = (s: RaidSword) => {
    saveEquipId(s.id);
    setEquipped(s);
    setPicking(false);
    setHint('');
  };

  const onHit = useCallback(() => {
    if (!equipped) { setHint('먼저 [참여하기]로 검을 장착하세요.'); return; }
    const r = strike(equipped.lvl);
    if (!r) return; // 간격 안의 연타·끝난 레이드
    setSwing((w) => ({ n: w.n + 1, move: pickMove(w.move, r.crit) }));
    setShake((n) => n + 1);
    const id = ++fid.current;
    const f: Floater = { id, text: r.damage.toLocaleString(), crit: r.crit, x: 35 + Math.random() * 30 };
    setFloaters((l) => [...l.slice(-5), f]);
    setTimeout(() => setFloaters((l) => l.filter((x) => x.id !== id)), 900);
  }, [equipped, strike]);

  const pct = Math.max(0, Math.min(100, (snap.boss.hp / snap.boss.maxHp) * 100));

  return (
    <div className="rd">
      <div className="px rd-top">
        <div className="row between">
          <h2 className="h2">{snap.boss.name}</h2>
          <button className="btn sm" onClick={() => setRanking(true)}>기여 랭킹</button>
        </div>
        <div className="rd-hp" role="progressbar" aria-valuemin={0} aria-valuemax={snap.boss.maxHp} aria-valuenow={snap.boss.hp} aria-label="보스 체력">
          <div className="rd-hpfill" style={{ width: pct + '%' }} />
          <span className="rd-hptxt">{snap.boss.hp.toLocaleString()} / {snap.boss.maxHp.toLocaleString()}</span>
        </div>
        <div className="rd-time">{defeated ? '처치 완료!' : over ? '이벤트 종료' : `남은 시간 ${fmtTime(left)}`}</div>
      </div>

      <div className="px rd-stage">
        <button className="rd-boss" key={'b' + shake} data-shake={shake > 0} onPointerDown={onHit} aria-label="보스 공격">
          <BossArt />
        </button>
        {swing.move && <span key={'f' + swing.n} className={'rd-fx ' + swing.move} aria-hidden="true" />}
        {/* 내 검: 장착하면 치기 전에도 보스 옆에 서 있고(살짝 떠다님), 터치하면 위 모션 중 하나로 휘두른다 */}
        {equipped && (
          <div className="rd-hero" aria-hidden="true">
            <img key={'s' + swing.n} className={'rd-blade' + (swing.move ? ' ' + swing.move : '')} src={swordImg(kangFor(equipped.lvl))} alt="" />
          </div>
        )}
        {floaters.map((f) => (
          <span key={f.id} className={'rd-float' + (f.crit ? ' crit' : '')} style={{ left: f.x + '%' }}>{f.text}</span>
        ))}
        {over && <div className="rd-over">{defeated ? '보스를 처치했어요!' : '이벤트가 끝났어요'}</div>}
      </div>

      <div className="px rd-me">
        <div className="row between">
          <div className="rd-eq">
            {equipped ? (
              <>
                <img src={swordImg(kangFor(equipped.lvl))} alt="" />
                <div><b>{swordName(equipped.lvl)}</b> <span className="desc">+{equipped.lvl}</span><div className="desc">내 누적 피해 {snap.myDamage.toLocaleString()}</div></div>
              </>
            ) : (
              <span className="desc">장착한 검이 없어요</span>
            )}
          </div>
          <button className="btn hot" onClick={() => { setSwords(loadSwords()); setPicking(true); }} disabled={over}>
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
