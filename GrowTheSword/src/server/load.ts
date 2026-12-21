/** 접속할 때 서버의 내 상태를 engine.ts가 쓰는 모양으로 읽어 온다. */
import { supabase } from './client';
import { getMyListings, getProfile, getSwords, type Sword } from './api';
import { BOOTH, boothCall } from './booth';

export interface ServerState {
  sid: string;
  nick: string;
  gold: number;
  /** 장착한 검 */
  sword: { id: string; lvl: number; name: string; sp: number | null };
  /** 보관함 (판매 등록 중인 검은 빠진다) */
  storage: { id: string; lvl: number; name: string; sp: number | null }[];
  /** 내가 판매 등록한 검 */
  listings: { id: string; mult: number; price: number; sword: ServerState['sword'] }[];
  items: { ticket: number; charmLo: number; charmHi: number };
  reached5: boolean;
  tutDone: boolean;
  stats: { tries: number; succ: number; destroyed: number; crit: number };
}

const toSword = (s: Sword) => ({ id: s.id, lvl: s.step, name: s.engraved_name ?? '', sp: s.special ?? null });

/** 로그인은 남아 있는데 서버에 계정이 없으면(삭제된 계정) null. 그 밖의 실패는 예외를 던진다. */
export async function loadServerState(): Promise<ServerState | null> {
  if (BOOTH) return boothCall<ServerState | null>('state');   // 부스 모드: 부모(관리자 페이지)가 지금 플레이어의 상태를 준다
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;

  let profile;
  try {
    profile = await getProfile();
  } catch (e) {
    if ((e as { code?: string }).code === 'PGRST116') return null; // 프로필 줄이 없음
    throw e;
  }
  // 화면의 보관함 순서가 읽을 때마다 바뀌지 않게 id 순으로 둔다
  const swords = (await getSwords()).sort((a, b) => a.id.localeCompare(b.id));
  const listings = await getMyListings();
  const equipped = swords.find((s) => s.is_equipped);
  if (!equipped) throw new Error('장착한 검이 없습니다');

  return {
    sid: (data.session.user.email ?? '').split('@')[0],
    nick: profile.nickname,
    gold: profile.gold,
    sword: toSword(equipped),
    storage: swords.filter((s) => !s.is_equipped && !s.is_listed).map(toSword),
    listings: listings.flatMap((l) => {
      const s = swords.find((w) => w.id === l.sword_id);
      return s ? [{ id: l.id, mult: Number(l.mult), price: l.price, sword: toSword(s) }] : [];
    }),
    items: { ticket: profile.ticket, charmLo: profile.charm_lo, charmHi: profile.charm_hi },
    reached5: profile.reached5,
    tutDone: profile.tut_done,
    stats: { tries: profile.tries, succ: profile.succ, destroyed: profile.destroyed, crit: profile.crit },
  };
}
