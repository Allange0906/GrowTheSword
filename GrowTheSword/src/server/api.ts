/**
 * engine.ts가 서버를 부를 때 쓰는 함수 모음. 자세한 설명은 docs/frontend-contract.md
 *
 * 골드·검·아이템을 바꾸는 함수는 예외를 던지지 않고 결과를 돌려준다.
 *   const r = await enhance();
 *   if (!r.ok) { ... r.error ... } else { ... r.result, r.to, r.gold ... }
 * 읽기 함수(get...)는 실패하면 예외를 던진다.
 */
import { supabase } from './client';
import { BOOTH, boothCall } from './booth';

export type ApiError =
  | 'network' | 'banned' | 'no_sword' | 'no_gold' | 'too_fast' | 'max' | 'use_quick_forge' | 'not_available' | 'job_cap' | 'night'
  | 'step_too_low' | 'bad_text' | 'busy' | 'unknown_item' | 'listed' | 'bad_mult' | 'too_many' | 'slots_full'
  | 'gone' | 'own_listing' | 'cooldown' | 'keep_reserve' | 'unknown_action' | 'not_needed'
  | 'not_sellable' | 'no_material' | 'already_sent' | 'own_break' | 'raid_closed';

export type Failed = { ok: false; error: ApiError; left_ms?: number; reserve?: number };
export type Result<T> = (T & { ok: true }) | Failed;

export type FurnaceState = 'ember' | 'steady' | 'blaze' | 'overheat' | 'blue' | 'black';

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<Result<T>> {
  if (BOOTH) return { ok: false, error: 'not_available' };   // 부스 모드는 강화만 한다 (boothCall로 따로 처리)
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(fn, error);
    return { ok: false, error: 'network' };
  }
  return data as Result<T>;
}

/* ===================== 강화 ===================== */
export type EnhanceData = {
  result: 'up' | 'stay' | 'charm' | 'down' | 'saved' | 'destroy';
  from: number; to: number; up: number; crit: boolean;
  cost: number; gold: number; state: FurnaceState; swing_ms: number;
  charm_key: 'lo' | 'hi' | null; miss: boolean;
  ticket: number; charm_lo: number; charm_hi: number;
  /** 이번에 재료로 쓴 보관함 검 */
  material_id: string | null;
};
export const enhance = (): Promise<Result<EnhanceData>> => (BOOTH ? boothCall<Result<EnhanceData>>('enhance') : call<EnhanceData>('enhance'));
export const quickForge = () => call<{ from: number; to: number; cost: number; gold: number }>('quick_forge');

/* ===================== 판매·알바·상점 ===================== */
export type SellData = {
  step: number; base: number; kind: 'jackpot' | 'cheap' | 'normal'; mult: number; got: number; gold: number;
};
export const sellEquipped = () => call<SellData>('sell_equipped');
export const sellStored = (swordId: string) => call<SellData>('sell_stored', { p_sword_id: swordId });
export const job = () => call<{ pay: number; gold: number }>('job');
export const claimAid = () => call<{ added: number; gold: number }>('claim_aid');

export type ShopItem = 'charmLo' | 'charmHi' | 'ticket' | 'engrave';
export const shopBuy = (item: ShopItem, text?: string) =>
  call<{ item: ShopItem; price: number; gold: number; charm_lo: number; charm_hi: number; ticket: number }>(
    'shop_buy', { p_item: item, p_text: text ?? null });

/** 방지권·부적을 여러 개 한 번에 산다 (다 살 수 없으면 하나도 사지 않는다) */
export const shopBuyMany = (item: ShopItem, count: number) =>
  call<{ item: ShopItem; price: number; gold: number; charm_lo: number; charm_hi: number; ticket: number }>(
    'shop_buy_many', { p_item: item, p_count: count });

export const finishTutorial = () => call<object>('finish_tutorial');

/* ===================== 보관함·장터 ===================== */
/** 지금 검을 보관함에 넣고 새 +0 검을 장착한다 */
export const takeNewSword = () => call<{ sword_id: string }>('new_sword');
export const equip = (swordId: string) => call<{ sword_id: string; step: number }>('equip', { p_sword_id: swordId });
export const listSword = (swordId: string, mult: number) =>
  call<{ listing_id: string; step: number; price: number; mult: number }>(
    'list_sword', { p_sword_id: swordId, p_mult: mult });
export const cancelListing = (listingId: string) =>
  call<{ sword_id: string }>('cancel_listing', { p_listing_id: listingId });
export const buyListing = (listingId: string) =>
  call<{ sword_id: string; step: number; engraved_name: string | null; price: number; seller: string; gold: number }>(
    'buy_listing', { p_listing_id: listingId });

/* ===================== 화로 ===================== */
export const furnaceAction = (kind: 'bellows' | 'log' | 'water') =>
  call<{ kind: string; gold: number; heat: number; fuel: number; state: FurnaceState }>(
    'furnace_action', { p_kind: kind });

export type FurnaceTick = {
  heat: number; fuel: number; state: FurnaceState;
  event: 'blue' | 'black' | null; pending: 'blue' | 'black' | null;
};

/** 서버가 5초마다 보내는 화로 상태를 받는다. 돌려받은 함수를 부르면 그만 받는다. */
export function subscribeFurnace(onTick: (t: FurnaceTick) => void): () => void {
  if (BOOTH) return () => {};
  const channel = supabase
    .channel('furnace')
    .on('broadcast', { event: 'tick' }, ({ payload }) => onTick(payload as FurnaceTick))
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}

/* ===================== 읽기 ===================== */
async function myId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('로그인이 필요합니다');
  return data.session.user.id;
}

function must<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error;
  return data as T;
}

export type Profile = {
  nickname: string; gold: number; ticket: number; charm_lo: number; charm_hi: number;
  reached5: boolean; tut_done: boolean; banned: boolean;
  tries: number; succ: number; crit: number; destroyed: number;
};
export const getProfile = async () =>
  must<Profile>(await supabase.from('profiles').select('*').eq('id', await myId()).single());

export type Sword = {
  /** 레이드 특수검 번호 1~5 (일반 검은 null) */
  special?: number | null;
  id: string; step: number; engraved_name: string | null; is_equipped: boolean; is_listed: boolean;
};
/** 내 검 전체. is_equipped = 장착, is_listed = 판매 등록 중, 둘 다 아니면 보관함 */
export const getSwords = async () =>
  must<Sword[]>(await supabase.from('swords').select('*').eq('owner_id', await myId()));

export type Furnace = {
  heat: number; fuel: number; state: FurnaceState;
  event: 'blue' | 'black' | null; pending_event: 'blue' | 'black' | null;
};
export const getFurnace = async () =>
  BOOTH ? await boothCall<Furnace>('furnace') : must<Furnace>(await supabase.from('furnace').select('*').single());

export type FeedLine = { id: number; kind: string; message: string; created_at: string };
export const getFeed = async (limit = 30) =>
  BOOTH ? ([] as FeedLine[]) : must<FeedLine[]>(await supabase.from('feed').select('id,kind,message,created_at')
    .order('id', { ascending: false }).limit(limit));

export type MarketListing = {
  special?: number | null;
  id: string; step: number; engraved_name: string | null; price: number; mult: number;
  seller_nickname: string; created_at: string;
};
export const MARKET_PAGE = 10;
/** 장터 한 페이지. 거르기·정렬·페이지 나눔은 서버에서 한다. total = 조건에 맞는 전체 매물 수 */
export const getMarket = async (filter: string, sort: string, page: number) => {
  let q = supabase.from('market_listings').select('*', { count: 'exact' });
  if (filter === '0') q = q.lt('step', 27);
  if (filter === '27') q = q.gte('step', 27).lt('step', 42);
  if (filter === '42') q = q.gte('step', 42);
  if (sort === 'lvl') q = q.order('step', { ascending: false });
  const { data, error, count } = await q.order('price', { ascending: true }).order('id')
    .range(page * MARKET_PAGE, (page + 1) * MARKET_PAGE - 1);
  // 매물이 줄어 없는 페이지를 읽으면 빈 목록으로 돌려준다
  if (error && error.code !== 'PGRST103') throw error;
  return { rows: (data ?? []) as MarketListing[], total: count ?? 0 };
};

export type MyListing = { id: string; sword_id: string; price: number; mult: number; created_at: string };
export const getMyListings = async () =>
  must<MyListing[]>(await supabase.from('listings').select('*')
    .eq('seller_id', await myId()).eq('status', 'open'));

export type Trade = {
  special?: number | null;
  step: number; price: number; seller_nickname: string | null; buyer_nickname: string | null; created_at: string;
};
export const getRecentTrades = async () =>
  BOOTH ? ([] as Trade[]) : must<Trade[]>(await supabase.from('recent_trades').select('*'));

export type RankRow = {
  rank: number; nickname: string; step: number; gold: number; engraved_name: string | null; me: boolean;
};
export type Ranking = { mode: 'step' | 'gold'; total: number; updated_at: string; top: RankRow[]; me: RankRow | null };
export const getRanking = async (mode: 'step' | 'gold', limit = 50) =>
  must<Ranking>(await supabase.rpc('get_ranking', { p_mode: mode, p_limit: limit }));

/* ===================== 위로 ===================== */
export type Break = {
  id: number; nickname: string; step: number; comforts: number; age_ms: number; mine: boolean; sent: boolean;
};
/** 최근 10분 안에 깨진 +80 이상 검 */
export const getBreaks = async () => BOOTH ? ([] as Break[]) : must<Break[]>(await supabase.rpc('get_breaks'));
/** 1G를 보내 위로한다 */
export const condole = (brokenId: number) => call<{ gold: number }>('condole', { p_broken_id: brokenId });

/* ===================== 레이드 ===================== */
export type RaidState = {
  raid: { id: number; boss: number; max_hp: number; hp: number; ends_in_ms: number; last_hit: string | null } | null;
  next_in_ms: number | null; next_boss: number; my_damage: number; my_rank: number | null;
  ranking: { nickname: string; damage: number; me: boolean }[];
};
export const getRaidState = async () => must<RaidState>(await supabase.rpc('raid_state'));
/** 모아 둔 타격을 보낸다. 피해는 서버가 계산한다 */
export const raidHit = (swordId: string, count: number) =>
  call<{ damage: number; hp: number; my_damage: number }>('raid_hit', { p_sword_id: swordId, p_count: count });

/** 보스 체력 방송 (2초마다) */
export function subscribeRaid(onTick: (t: { id: number; hp: number }) => void): () => void {
  if (BOOTH) return () => {};
  const channel = supabase
    .channel('raid')
    .on('broadcast', { event: 'tick' }, ({ payload }) => onTick(payload as { id: number; hp: number }))
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}

/* ===================== 부스 상점 가격표 ===================== */
export type BoothItem = { id: string; name: string; price: number; stock: number; unlimited: boolean; kind: 'normal' | 'auction' | 'prize'; round: 1 | 2 | 3; image: string | null; prize_rank: 1 | 2 | 3 | null; bidding: boolean; top_bid?: number | null };
export const getBoothShop = async (): Promise<BoothItem[]> => {
  if (BOOTH) return [];
  const { data, error } = await supabase.rpc('booth_shop_public');
  if (error) throw error;
  return (data ?? []) as BoothItem[];
};

/** 내 골드와 내가 넣은 입찰 */
export const getMyBids = async (): Promise<{ gold: number; bids: { item_id: string; amount: number }[] }> => {
  const { data, error } = await supabase.rpc('booth_my_bids');
  if (error) throw error;
  return data as never;
};
/** 경매 입찰. 지금 가진 골드까지만 가능. 서버가 내 학번과 함께 기록해서 관리자가 본다 */
export const placeBid = async (item: string, amount: number): Promise<{ ok: true; amount: number } | { ok: false; error: 'closed' | 'bad_amount' | 'no_gold' | 'banned' | 'network'; gold?: number }> => {
  if (BOOTH) return { ok: false, error: 'closed' };
  const { data, error } = await supabase.rpc('booth_bid', { p_item: item, p_amount: amount });
  if (error) return { ok: false, error: 'network' };
  return data as never;
};
