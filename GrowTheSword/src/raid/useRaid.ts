import { useCallback, useEffect, useRef, useState } from 'react';
import { RAID } from './config';
import { connect, getSnapshot, hit } from './raidApi';
import type { HitResult, RaidSnapshot, RaidSword } from './types';

/**
 * 레이드 상태 훅.
 * active=false(다른 탭을 보고 있을 때)에는 서버 연결과 타이머를 끊는다 — 페이지들이 늘 마운트돼 있어서 필요하다.
 */
export function useRaid(active: boolean) {
  const [snap, setSnap] = useState<RaidSnapshot>(() => getSnapshot());
  const [now, setNow] = useState(() => Date.now());
  const lastHit = useRef(0);

  useEffect(() => {
    if (!active) return;
    const off = connect();
    const update = () => { setSnap(getSnapshot()); setNow(Date.now()); };
    update();
    const t = setInterval(update, RAID.uiTickMs);
    return () => { clearInterval(t); off(); };
  }, [active]);

  const left = Math.max(0, snap.boss.endAt - now);

  /** 터치 한 번. 간격 안의 연타·닫힌 레이드면 null */
  const strike = useCallback((sword: RaidSword): HitResult | null => {
    const t = performance.now();
    if (!snap.open || t - lastHit.current < RAID.hitIntervalMs) return null;
    lastHit.current = t;
    return hit(sword.id, sword.lvl);
  }, [snap.open]);

  return { snap, left, strike };
}
