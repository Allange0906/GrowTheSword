import type { RaidSword } from './types';

/**
 * 내 검 목록을 게임 저장(localStorage)에서 **읽기만** 한다. 인벤은 절대 고치지 않는다 (장착 = 복사).
 * 엔진 저장 형식(forge-v2)이 바뀌면 이 파일만 고치면 된다.
 */
const SAVE_KEY = 'forge-v2';
const EQUIP_KEY = 'raid-equip';

interface SavedSword { id: string; lvl: number }

export function loadSwords(): RaidSword[] {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return [];
    const o = JSON.parse(raw) as { sword?: SavedSword; storage?: SavedSword[] };
    const out: RaidSword[] = [];
    if (o.sword && typeof o.sword.lvl === 'number') out.push({ id: o.sword.id, lvl: o.sword.lvl, from: 'forge' });
    for (const s of o.storage ?? []) if (s && typeof s.lvl === 'number') out.push({ id: s.id, lvl: s.lvl, from: 'storage' });
    return out;
  } catch {
    return [];
  }
}

export const saveEquipId = (id: string | null) => {
  try { id ? localStorage.setItem(EQUIP_KEY, id) : localStorage.removeItem(EQUIP_KEY); } catch { /* 저장 불가 환경 */ }
};
export const loadEquipId = (): string | null => {
  try { return localStorage.getItem(EQUIP_KEY); } catch { return null; }
};

/** 닉네임 (가입 정보에서 읽기만) */
export function myNick(): string {
  try {
    const a = JSON.parse(localStorage.getItem('forge-account') || 'null');
    return a?.nick || '나';
  } catch {
    return '나';
  }
}
