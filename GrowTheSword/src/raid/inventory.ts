import { getSwords } from '../server/api';
import type { RaidSword } from './types';

/**
 * 내 검 목록은 **서버**에서 읽기만 한다 (src/server/api.ts의 getSwords). 인벤은 절대 고치지 않는다 (장착 = 복사).
 * 판매 등록 중인 검은 레이드에 낼 수 없어 뺀다. id는 서버 검 id라 나중에 레이드 서버 호출에 그대로 쓸 수 있다.
 */
const EQUIP_KEY = 'raid-equip';

export async function loadSwords(): Promise<RaidSword[]> {
  try {
    const list = await getSwords();
    return list
      .filter((s) => !s.is_listed)
      .map((s): RaidSword => ({ id: s.id, lvl: s.step, from: s.is_equipped ? 'forge' : 'storage' }))
      // 강화 중인 검을 맨 앞, 그다음 높은 단계 순
      .sort((a, b) => (a.from === b.from ? b.lvl - a.lvl : a.from === 'forge' ? -1 : 1));
  } catch {
    return []; // 아직 로그인 전이거나 서버에 닿지 못함
  }
}

export const saveEquipId = (id: string | null) => {
  try { id ? localStorage.setItem(EQUIP_KEY, id) : localStorage.removeItem(EQUIP_KEY); } catch { /* 저장 불가 환경 */ }
};
export const loadEquipId = (): string | null => {
  try { return localStorage.getItem(EQUIP_KEY); } catch { return null; }
};

/** 닉네임 (접속할 때 App이 저장해 둔 값을 읽기만) */
export function myNick(): string {
  try {
    const a = JSON.parse(localStorage.getItem('forge-account') || 'null');
    return a?.nick || '나';
  } catch {
    return '나';
  }
}
