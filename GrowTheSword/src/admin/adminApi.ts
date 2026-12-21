/**
 * 관리자 페이지가 서버를 부르는 유일한 통로. 화면은 이 파일의 `api`만 쓴다.
 * 서버 함수가 아직 없으면 모의(mock) 구현이 돈다. 서버가 준비되면 .env에 VITE_ADMIN_MOCK=0
 * 입출력은 docs/admin-contract.md
 */
import type {
  Announcement, AnnounceInput, AppStatus, BidRow, Booth, BoostResult, BoostView, ShopItem, ShopItemInput, ShopSale, Config, ConfigChange, Dashboard, Fail, Kind, LogRow, GrantRow, ListingRow,
  PlayerDetail, PlayerRow, Res,
} from './types';

export type SignInResult = { ok: true; next: 'done' | 'verify' | 'enroll' } | Fail;
export type EnrollData = { factorId: string; qr: string; secret: string };

export interface AdminApi {
  /* 로그인 (관리자 이메일 + 비밀번호 + 2단계 인증) */
  signIn(email: string, password: string): Promise<SignInResult>;
  mfaEnroll(): Promise<Res<EnrollData>>;
  mfaVerify(code: string, factorId?: string): Promise<Res>;
  /** 로그인 상태와 관리자 여부 */
  me(): Promise<Res<{ signedIn: boolean; isAdmin: boolean; email: string | null }>>;
  signOut(): Promise<void>;

  /* 읽기 */
  dashboard(): Promise<Res<{ data: Dashboard }>>;
  /** page는 0부터. total = 검색에 걸린 전체 인원 */
  findPlayers(q: string, page: number): Promise<Res<{ rows: PlayerRow[]; total: number }>>;
  player(id: string): Promise<Res<{ data: PlayerDetail }>>;

  /* 지급·회수 (requestId: 같은 값이면 다시 적용하지 않음) */
  grant(a: { requestId: string; player: string; kind: Kind; amount: number; reason: string; booth?: string }): Promise<Res<{ after: number }>>;
  voidGrant(grant: string, reason: string): Promise<Res<{ short: number }>>;
  giveSword(a: { requestId: string; player: string; step: number; reason: string }): Promise<Res>;
  removeSword(sword: string, reason: string): Promise<Res>;
  setSwordStep(sword: string, step: number, reason: string): Promise<Res>;

  /* 계정 */
  ban(player: string, banned: boolean, reason: string): Promise<Res>;
  setNickname(player: string, nick: string, reason: string): Promise<Res>;
  resetPin(player: string, newPin: string, reason: string): Promise<Res>;
  deleteAccount(player: string, confirmLoginId: string, reason: string): Promise<Res>;

  /* 수치 */
  getConfig(): Promise<Res<{ config: Config }>>;
  setConfig(changes: Partial<Config>, reason: string): Promise<Res>;
  configHistory(): Promise<Res<{ rows: ConfigChange[] }>>;

  /* 공지·점검 */
  listAnnouncements(): Promise<Res<{ rows: Announcement[] }>>;
  saveAnnouncement(a: AnnounceInput, reason: string): Promise<Res>;
  setAnnouncementActive(id: string, active: boolean, reason: string): Promise<Res>;
  deleteAnnouncement(id: string, reason: string): Promise<Res>;
  getStatus(): Promise<Res<{ status: AppStatus }>>;
  setMaintenance(on: boolean, message: string, reason: string): Promise<Res>;

  /* 거래소 */
  listListings(): Promise<Res<{ rows: ListingRow[] }>>;
  cancelListing(id: string, reason: string): Promise<Res>;

  /* 부스 화면: 특수 강화(성공 확률 배수)와 실물 상점 */
  boostEnhance(a: { requestId: string; player: string; mult: number; reason: string }): Promise<Res<BoostResult>>;
  boostView(player: string, mult: number): Promise<Res<BoostView>>;
  listShop(): Promise<Res<{ rows: ShopItem[]; sales: ShopSale[] }>>;
  saveShopItem(i: ShopItemInput, reason: string): Promise<Res>;
  listBids(item: string): Promise<Res<{ rows: BidRow[] }>>;
  setBidding(item: string, on: boolean, reason: string): Promise<Res>;
  sellShopItem(a: { requestId: string; player: string; item: string; qty: number; reason: string; price?: number }): Promise<Res<{ gold: number; stock: number; total: number }>>;

  /* 부스·지급 내역·기록 */
  listBooths(): Promise<Res<{ rows: Booth[] }>>;
  upsertBooth(b: Omit<Booth, 'id'> & { id?: string }, reason: string): Promise<Res>;
  listGrants(): Promise<Res<{ rows: GrantRow[] }>>;
  listLog(action?: string): Promise<Res<{ rows: LogRow[] }>>;
}

export const MOCK = import.meta.env.VITE_ADMIN_MOCK !== '0';

// 진짜 구현은 supabase 클라이언트를 불러온다(.env가 없으면 예외). 모의 모드에서는 아예 불러오지 않는다.
let impl: Promise<AdminApi> | null = null;
const load = () =>
  (impl ??= (MOCK ? import('./mockApi') : import('./realApi')).then((m) => m.default));

export const api = new Proxy({} as AdminApi, {
  get: (_t, name: string) => (...args: unknown[]) =>
    load().then((a) => (a[name as keyof AdminApi] as (...x: unknown[]) => unknown)(...args)),
});

export const newRequestId = () => crypto.randomUUID();
