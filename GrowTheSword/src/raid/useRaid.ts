import { useCallback, useEffect, useRef, useState } from 'react';
import { RAID } from './config';
import { getSnapshot, hit } from './raidApi';
import type { HitResult, RaidSnapshot } from './types';

/**
 * 레이드 상태 훅.
 * active=false(다른 탭을 보고 있을 때)에는 갱신 타이머를 멈춘다 — 페이지들이 늘 마운트돼 있어서 필요하다.
 */
export function useRaid(active: boolean) {
  const [snap, setSnap] = useState<RaidSnapshot>(() => getSnapshot());
  const [now, setNow] = useState(() => Date.now());
  const lastHit = useRef(0);

  useEffect(() => {
    if (!active) return;
    setSnap(getSnapshot());
    setNow(Date.now());
    const t = setInterval(() => {
      setSnap(getSnapshot());
        setNow(Date.now());
    }, RAID.uiTickMs);
    return () => clearInterval(t);
  }, [active]);

  const left = Math.max(0, snap.boss.endAt - now);
  const over = left <= 0 || snap.boss.hp <= 0 || snap.nextIn > 0;

  /** 터치 한 번. 간격 안의 연타·끝난 레이드면 null */
  const strike = useCallback((swordLvl: number): HitResult | null => {
    const t = performance.now();
    if (over || t - lastHit.current < RAID.hitIntervalMs) return null;
    lastHit.current = t;
    const r = hit(swordLvl);
    setSnap(r.snapshot);
    return r;
  }, [over]);

  // nextIn은 getSnapshot()이 1초마다 새로 계산해 준다
  return { snap, left, over, defeated: snap.boss.hp <= 0, nextIn: snap.nextIn, strike };
}
