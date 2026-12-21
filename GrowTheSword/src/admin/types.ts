/** 관리자 페이지에서 쓰는 자료 모양. 서버 함수의 입출력은 docs/admin-contract.md */

export type Kind = 'gold' | 'ticket' | 'charm_lo' | 'charm_hi';
export const KIND_LABEL: Record<Kind, string> = {
  gold: '골드', ticket: '파괴 방지권', charm_lo: '초급 부적', charm_hi: '고급 부적',
};

export type Fail = { ok: false; error: string; message?: string };
export type Res<T = object> = (T & { ok: true }) | Fail;

export const ERR_TEXT: Record<string, string> = {
  not_admin: '관리자 권한이 없습니다.', bad_reason: '사유를 2자 이상 적어 주세요.', bad_amount: '수량이 맞지 않습니다. (회수는 가진 양까지만)',
  no_player: '플레이어를 찾지 못했습니다.', no_sword: '검을 찾지 못했습니다.', no_booth: '부스를 찾지 못했습니다.',
  cap_per_student: '이 부스에서 학생 1명에게 줄 수 있는 횟수를 넘었습니다.', cap_amount: '부스의 1회 지급 한도를 넘었습니다.',
  banned: '밴된 계정입니다.', bad_item: '알 수 없는 아이템입니다.', bad_value: '값이 허용 범위를 벗어났습니다.',
  bad_nick: '쓸 수 없는 닉네임입니다.', nick_taken: '이미 쓰는 닉네임입니다.', already: '이미 처리되었습니다.',
  sold_out: '재고가 부족합니다.', no_gold: '플레이어의 골드가 부족합니다.', max: '이미 최고 단계입니다.',
  use_quick_forge: '빠른 단조를 쓸 수 있는 검입니다. 게임에서 빠른 단조를 먼저 해 주세요.', no_material: '재료로 쓸 검이 보관함에 없습니다.',
  busy: '잠시 뒤 다시 해 주세요.', slots_full: '보관함이 가득 찼습니다.', network: '서버에 연결하지 못했습니다.',
  not_signed_in: '로그인이 필요합니다.', self: '자기 자신에게는 할 수 없습니다.', mismatch: '학번이 일치하지 않습니다.',
};
export const errText = (f: Fail) => f.message ?? ERR_TEXT[f.error] ?? `실패했습니다 (${f.error})`;

/** 플레이어 목록 한 페이지의 인원 */
export const PAGE_SIZE = 30;

export type PlayerRow = { id: string; login_id: string; nickname: string; gold: number; banned: boolean; created_at: string };

export type Profile = PlayerRow & {
  ticket: number; charm_lo: number; charm_hi: number; ban_reason: string | null;
  tries: number; succ: number; crit: number; destroyed: number;
};
export type SwordRow = { id: string; step: number; engraved_name: string | null; is_equipped: boolean; is_listed: boolean };

export type GrantRow = {
  id: string; created_at: string; student_id: string; student_name: string; staff_id: string;
  booth_id: string | null; kind: Kind; amount: number; reason: string; voided_at: string | null;
};
export type TradeRow = { id: string; created_at: string; text: string };
export type PlayerDetail = { profile: Profile; swords: SwordRow[]; grants: GrantRow[]; trades: TradeRow[] };

export type Dashboard = {
  players: number; banned: number; gold_total: number; gold_avg: number;
  ticket_total: number; charm_lo_total: number; charm_hi_total: number;
  listings: number; trades_24h: number; furnace: { state: string; heat: number; fuel: number };
  steps: { step: number; count: number }[];
};

export type Config = {
  engrave_price: number; mega_price: number; log_price: number; water_price: number;
  quick_fee: number; charm_rate: number;
};
/** 허용 열과 범위. 서버도 같은 범위로 검사한다 (docs/admin-contract.md 4장) */
export const CONFIG_FIELDS: { key: keyof Config; label: string; hint: string; min: number; max: number; step: number }[] = [
  { key: 'log_price', label: '장작 가격', hint: '상점 · 골드', min: 0, max: 10_000_000, step: 100 },
  { key: 'water_price', label: '물 가격', hint: '상점 · 골드', min: 0, max: 10_000_000, step: 100 },
  { key: 'engrave_price', label: '각인 가격', hint: '상점 · 골드', min: 0, max: 10_000_000, step: 1000 },
  { key: 'mega_price', label: '확성기 가격', hint: '상점 · 골드', min: 0, max: 10_000_000, step: 1000 },
  { key: 'quick_fee', label: '빠른 단조 수수료', hint: '골드', min: 0, max: 10_000_000, step: 500 },
  { key: 'charm_rate', label: '부적 하락 방지 확률', hint: '0 ~ 1 (0.5 = 50%)', min: 0, max: 1, step: 0.05 },
];

export type Booth = { id: string; name: string; presets: number[]; max_per_student: number; max_amount: number };
export type LogRow = { id: number; created_at: string; admin: string; action: string; target: string | null; detail: unknown };
export type ConfigChange = { at: string; admin: string; reason: string; changes: Record<string, [number, number]> };

/** 전체 공지. level: info(일반) / warn(주의) / urgent(긴급, 닫을 수 없는 배너로 쓰기) */
export type Level = 'info' | 'warn' | 'urgent';
export const LEVEL_LABEL: Record<Level, string> = { info: '일반', warn: '주의', urgent: '긴급' };
export type Announcement = {
  id: string; title: string; body: string; level: Level; active: boolean;
  starts_at: string | null; ends_at: string | null; created_at: string; admin: string;
};
export type AnnounceInput = Omit<Announcement, 'id' | 'created_at' | 'admin'> & { id?: string };
export type AppStatus = { maintenance: boolean; message: string };
export type ListingRow = { id: string; created_at: string; seller: string; step: number; price: number };

/** 부스 화면: 특수 강화 결과와 실물 상점 */
export type BoostResult = {
  result: 'up' | 'stay' | 'down' | 'charm' | 'saved' | 'destroy'; from: number; to: number; up: number; crit: boolean;
  cost: number; gold: number; nickname: string; special: boolean; miss: boolean;
  charm_key: 'lo' | 'hi' | null; ticket: number; charm_lo: number; charm_hi: number; state: string;
  material_id: string | null; swing_ms: number;
};
/** 특수 강화 화면용: 플레이어·장착한 검·이 검을 배수 강화할 때의 확률과 필요한 것 */
export type BoostView = {
  nickname: string; banned: boolean; gold: number; ticket: number; charm_lo: number; charm_hi: number;
  step: number; special: number | null; engraved: string | null; max_step: number; maxed: boolean; quick: boolean;
  state: string; state_name: string; succ: number; succ_base: number; destroy: number; drop: number; crit: number;
  cost: number; need_ticket: number; need_charm: number; charm_kind: 'lo' | 'hi' | null; charm_rate: number;
  ticket_from: number; ticket_to: number; mat_needed: boolean; mat_have: boolean;
  heat: number; fuel: number; event: 'blue' | 'black' | null; reached5: boolean;
  tries: number; wins: number; crit_n: number; destroyed: number; sword_id: string;
  swords: { id: string; step: number; engraved: string | null; special: number | null; equipped: boolean; listed: boolean }[];
};
export const GIVE_LABEL: Record<string, string> = { ticket: '파괴 방지권', charm_lo: '초급 부적', charm_hi: '고급 부적' };
export type ShopItem = { id: string; name: string; price: number; stock: number; give_kind: 'ticket' | 'charm_lo' | 'charm_hi' | null; give_amount: number; active: boolean;
  kind: 'normal' | 'auction' | 'prize'; round: 1 | 2 | 3; unlimited: boolean;
  image: string | null; prize_rank: 1 | 2 | 3 | null; revealed: boolean;
  bidding: boolean; bids?: number };
export type BidRow = { player: string; login_id: string; nickname: string; amount: number; gold: number; created_at: string };
export type ShopSale = { id: number; created_at: string; item_name: string; qty: number; total: number; nickname: string };
export type ShopItemInput = Omit<ShopItem, 'id' | 'bidding' | 'bids'> & { id?: string };
