/** 모의 서버. 브라우저(localStorage)에 저장하며, 서버 함수가 생기기 전 화면 개발·시연용 */
import type { AdminApi } from './adminApi';
import type {
  Announcement, AppStatus, Booth, BoostResult, BoostView, Config, ShopItem, ShopSale, ConfigChange, Fail, GrantRow, Kind, ListingRow, LogRow, Profile, Res, SwordRow, TradeRow,
} from './types';
import { CONFIG_FIELDS, PAGE_SIZE } from './types';

const KEY = 'admin-mock-v1';
type DB = {
  signed: boolean; mfa: boolean;
  players: Profile[]; swords: Record<string, SwordRow[]>; grants: GrantRow[]; booths: Booth[];
  log: LogRow[]; cfg: Config; reqs: Record<string, unknown>; seq: number;
  news: Announcement[]; status: AppStatus;
  shop?: ShopItem[]; sales?: ShopSale[];
};

const uid = () => crypto.randomUUID();
const ago = (m: number) => new Date(Date.now() - m * 60000).toISOString();

function seed(): DB {
  const names = ['불꽃지기', '대장장이', '모루', '쇠망치', '강철', '화로', '달빛검', '참새', '새벽', '여울', '파도', '은행나무'];
  const ids = ['10101', '10215', '10307', '20104', '20218', '20322', '30105', '30219', '30301', '10412', '20506', '30612'];
  const players: Profile[] = names.map((n, i) => ({
    id: uid(), login_id: ids[i], nickname: n, gold: Math.round(Math.random() * 400000), banned: i === 7,
    ban_reason: i === 7 ? '부적절한 닉네임 신고' : null, created_at: ago(60 * 24 * (i + 1)),
    ticket: i % 4, charm_lo: i % 3, charm_hi: i % 2, tries: 40 + i * 53, succ: 20 + i * 21, crit: i * 2, destroyed: i,
  }));
  const swords: Record<string, SwordRow[]> = {};
  players.forEach((p, i) => {
    swords[p.id] = [
      { id: uid(), step: 3 + i * 4, engraved_name: i % 3 === 0 ? '새벽의 검' : null, is_equipped: true, is_listed: false },
      { id: uid(), step: i, engraved_name: null, is_equipped: false, is_listed: i % 5 === 0 },
    ];
  });
  const booths: Booth[] = [
    { id: uid(), name: '체육 부스', presets: [5000, 10000, 20000], max_per_student: 3, max_amount: 20000 },
    { id: uid(), name: '퀴즈 부스', presets: [3000, 8000], max_per_student: 2, max_amount: 10000 },
  ];
  return {
    signed: false, mfa: false, players, swords, grants: [], booths, log: [], reqs: {}, seq: 1,
    status: { maintenance: false, message: '' },
    news: [{ id: uid(), title: 'BADA Forge 오픈!', body: '많이 즐겨 주세요.', level: 'info', active: true, starts_at: null, ends_at: null, created_at: ago(300), admin: 'mock-admin@forge.test' }],
    cfg: { engrave_price: 30000, mega_price: 15000, log_price: 2000, water_price: 1000, quick_fee: 5000, charm_rate: 0.5 },
  };
}

let db: DB = (() => {
  try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s) as DB; } catch { /* 새로 만든다 */ }
  return seed();
})();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* 무시 */ } };
const wait = () => new Promise((r) => setTimeout(r, 120));
const fail = (error: string): Fail => ({ ok: false, error });
const okv = <T extends object>(v: T): Res<T> => ({ ok: true, ...v });
const okEmpty = (): Res => ({ ok: true });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const ADMIN = 'mock-admin@forge.test';
const needAdmin = () => (db.signed && db.mfa ? null : fail('not_admin'));
const badReason = (r: string) => (r.trim().length < 2 ? fail('bad_reason') : null);
const find = (id: string) => db.players.find((p) => p.id === id);

function logIt(action: string, target: string | null, detail: unknown) {
  db.log.unshift({ id: db.seq++, created_at: new Date().toISOString(), admin: ADMIN, action, target, detail });
}
/** 같은 requestId가 다시 오면 처음 결과를 그대로 돌려준다 */
function once<T>(rid: string, run: () => T): T {
  if (rid in db.reqs) return db.reqs[rid] as T;
  const r = run();
  db.reqs[rid] = r;
  return r;
}

const shopOf = () => (db.shop ??= [
  { id: uid(), name: '랜덤박스', price: 300_000, stock: 5, give_kind: null, give_amount: 0, active: true, kind: 'normal', round: 1, unlimited: false, image: null, prize_rank: null, revealed: false, bidding: false },
  { id: uid(), name: '마이쮸', price: 100_000, stock: 410, give_kind: null, give_amount: 0, active: true, kind: 'normal', round: 1, unlimited: false, image: null, prize_rank: null, revealed: false, bidding: false },
  { id: uid(), name: '반값 파방권', price: 50_000, stock: 0, give_kind: 'ticket', give_amount: 1, active: true, kind: 'normal', round: 1, unlimited: true, image: null, prize_rank: null, revealed: false, bidding: false },
  { id: uid(), name: '마우스(경매)', price: 1_000_000, stock: 1, give_kind: null, give_amount: 0, active: true, kind: 'auction', round: 2, unlimited: false, image: 'mouse.jpg', prize_rank: null, revealed: false, bidding: true },
  { id: uid(), name: '예시 상품', price: 0, stock: 0, give_kind: null, give_amount: 0, active: true, kind: 'prize', round: 1, unlimited: false, image: null, prize_rank: 1, revealed: false, bidding: false },
]);

const api: AdminApi = {
  async signIn(email, password) {
    await wait();
    if (!email.includes('@') || password.length < 8) return { ok: false, error: 'login', message: '이메일 또는 비밀번호가 맞지 않습니다. (모의: 비밀번호 8자 이상)' };
    db.signed = true; db.mfa = false; save();
    return { ok: true, next: 'verify' };
  },
  async mfaEnroll() {
    await wait();
    return okv({ factorId: 'mock', secret: 'MOCKSECRET', qr: '' });
  },
  async mfaVerify(code) {
    await wait();
    if (code.trim() !== '000000') return { ok: false, error: 'code', message: '인증 코드가 맞지 않습니다. (모의: 000000)' };
    db.mfa = true; save();
    return okEmpty();
  },
  async me() { return okv({ signedIn: db.signed && db.mfa, isAdmin: db.signed && db.mfa, email: db.signed ? ADMIN : null }); },
  async signOut() { db.signed = false; db.mfa = false; save(); },

  async dashboard() {
    await wait();
    const e = needAdmin(); if (e) return e;
    const ps = db.players;
    const steps = new Map<number, number>();
    Object.values(db.swords).flat().forEach((s) => steps.set(s.step, (steps.get(s.step) ?? 0) + 1));
    const gold = ps.reduce((a, p) => a + p.gold, 0);
    return okv({ data: {
      players: ps.length, banned: ps.filter((p) => p.banned).length, gold_total: gold, gold_avg: Math.round(gold / Math.max(1, ps.length)),
      ticket_total: ps.reduce((a, p) => a + p.ticket, 0), charm_lo_total: ps.reduce((a, p) => a + p.charm_lo, 0),
      charm_hi_total: ps.reduce((a, p) => a + p.charm_hi, 0),
      listings: Object.values(db.swords).flat().filter((s) => s.is_listed).length, trades_24h: 7,
      furnace: { state: 'steady', heat: 46, fuel: 58 },
      steps: [...steps].map(([step, count]) => ({ step, count })).sort((a, b) => a.step - b.step),
    } });
  },
  async findPlayers(q, page) {
    await wait();
    const e = needAdmin(); if (e) return e;
    const t = q.trim().toLowerCase();
    const rows = db.players.filter((p) => !t || p.login_id.includes(t) || p.nickname.toLowerCase().includes(t))
      .sort((a, b) => a.login_id.localeCompare(b.login_id));
    return okv({ rows: clone(rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)), total: rows.length });
  },
  async player(id) {
    await wait();
    const e = needAdmin(); if (e) return e;
    const p = find(id); if (!p) return fail('no_player');
    const trades: TradeRow[] = [{ id: 't1', created_at: ago(90), text: '검 +12 판매 (매물) 48,000G' }];
    return okv({ data: {
      profile: clone(p), swords: clone(db.swords[id] ?? []),
      grants: clone(db.grants.filter((g) => g.student_id === id).slice(0, 20)), trades,
    } });
  },

  async grant(a) {
    await wait();
    const e = needAdmin() ?? badReason(a.reason); if (e) return e;
    return once(a.requestId, (): Res<{ after: number }> => {
      const p = find(a.player); if (!p) return fail('no_player');
      if (!Number.isInteger(a.amount) || a.amount === 0 || Math.abs(a.amount) > 100_000_000) return fail('bad_amount');
      if (p.banned) return fail('banned');
      if (a.booth) {
        const b = db.booths.find((x) => x.id === a.booth); if (!b) return fail('no_booth');
        if (a.amount < 0 || a.amount > b.max_amount) return fail('cap_amount');
        const used = db.grants.filter((g) => g.booth_id === b.id && g.student_id === p.id && !g.voided_at).length;
        if (used >= b.max_per_student) return fail('cap_per_student');
      }
      if (p[a.kind] + a.amount < 0) return fail('bad_amount');
      p[a.kind] += a.amount;
      const gid = uid();
      db.grants.unshift({
        id: gid, created_at: new Date().toISOString(), student_id: p.id, student_name: `${p.nickname} (${p.login_id})`,
        staff_id: ADMIN, booth_id: a.booth ?? null, kind: a.kind, amount: a.amount, reason: a.reason, voided_at: null,
      });
      logIt('grant', p.id, { kind: a.kind, amount: a.amount, after: p[a.kind], reason: a.reason });
      save();
      return okv({ after: p[a.kind] });
    });
  },
  async voidGrant(grant, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    const g = db.grants.find((x) => x.id === grant); if (!g) return fail('no_player');
    if (g.voided_at) return fail('already');
    const p = find(g.student_id);
    let short = 0;
    if (p) {
      const take = Math.min(p[g.kind], g.amount);
      short = Math.max(0, g.amount - take);
      p[g.kind] -= take;
    }
    g.voided_at = new Date().toISOString();
    logIt('void_grant', g.student_id, { grant, short, reason });
    save();
    return okv({ short });
  },
  async giveSword(a) {
    await wait();
    const e = needAdmin() ?? badReason(a.reason); if (e) return e;
    return once(a.requestId, (): Res => {
      const p = find(a.player); if (!p) return fail('no_player');
      if (a.step < 0 || a.step > 140) return fail('bad_value');
      const list = (db.swords[p.id] ??= []);
      if (list.length >= 30) return fail('slots_full');
      list.push({ id: uid(), step: a.step, engraved_name: null, is_equipped: false, is_listed: false });
      logIt('give_sword', p.id, { step: a.step, reason: a.reason });
      save();
      return okEmpty();
    });
  },
  async removeSword(sword, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    for (const [pid, list] of Object.entries(db.swords)) {
      const i = list.findIndex((s) => s.id === sword);
      if (i >= 0) { const [s] = list.splice(i, 1); logIt('remove_sword', pid, { step: s.step, reason }); save(); return okEmpty(); }
    }
    return fail('no_sword');
  },
  async setSwordStep(sword, step, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    if (!Number.isInteger(step) || step < 0 || step > 140) return fail('bad_value');
    for (const [pid, list] of Object.entries(db.swords)) {
      const s = list.find((x) => x.id === sword);
      if (s) { logIt('set_sword_step', pid, { from: s.step, to: step, reason }); s.step = step; save(); return okEmpty(); }
    }
    return fail('no_sword');
  },

  async ban(player, banned, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    const p = find(player); if (!p) return fail('no_player');
    p.banned = banned; p.ban_reason = banned ? reason : null;
    logIt(banned ? 'ban' : 'unban', p.id, { reason });
    save();
    return okEmpty();
  },
  async setNickname(player, nick, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    const p = find(player); if (!p) return fail('no_player');
    const n = nick.trim();
    if (n.length < 2 || n.length > 10) return fail('bad_nick');
    if (db.players.some((x) => x.id !== p.id && x.nickname === n)) return fail('nick_taken');
    logIt('set_nickname', p.id, { from: p.nickname, to: n, reason });
    p.nickname = n; save();
    return okEmpty();
  },
  async resetPin(player, newPin, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    const p = find(player); if (!p) return fail('no_player');
    if (!/^[0-9]{6}$/.test(newPin)) return fail('bad_value');
    logIt('reset_pin', p.id, { reason }); save();
    return okEmpty();
  },
  async deleteAccount(player, confirmLoginId, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    const p = find(player); if (!p) return fail('no_player');
    if (p.login_id !== confirmLoginId.trim()) return fail('mismatch');
    db.players = db.players.filter((x) => x.id !== p.id);
    delete db.swords[p.id];
    logIt('delete_account', p.id, { login_id: p.login_id, reason }); save();
    return okEmpty();
  },

  async getConfig() { await wait(); const e = needAdmin(); if (e) return e; return okv({ config: clone(db.cfg) }); },
  async setConfig(changes, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    const diff: Record<string, [number, number]> = {};
    for (const [k, v] of Object.entries(changes)) {
      const f = CONFIG_FIELDS.find((x) => x.key === k);
      if (!f || typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) return fail('bad_value');
      if (db.cfg[f.key] !== v) diff[k] = [db.cfg[f.key], v];
    }
    if (!Object.keys(diff).length) return fail('already');
    for (const [k, [, to]] of Object.entries(diff)) db.cfg[k as keyof Config] = to;
    logIt('set_config', null, { changes: diff, reason }); save();
    return okEmpty();
  },
  async configHistory() {
    await wait();
    const e = needAdmin(); if (e) return e;
    const rows: ConfigChange[] = db.log.filter((l) => l.action === 'set_config').map((l) => {
      const d = l.detail as { changes: Record<string, [number, number]>; reason: string };
      return { at: l.created_at, admin: l.admin, reason: d.reason, changes: d.changes };
    });
    return okv({ rows });
  },

  async listAnnouncements() { await wait(); const e = needAdmin(); if (e) return e; return okv({ rows: clone(db.news) }); },
  async saveAnnouncement(a, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    if (!a.title.trim() || a.title.length > 40 || a.body.length > 500) return fail('bad_value');
    if (a.starts_at && a.ends_at && a.ends_at <= a.starts_at) return fail('bad_value');
    const ex = a.id ? db.news.find((x) => x.id === a.id) : undefined;
    const v = { title: a.title.trim(), body: a.body.trim(), level: a.level, active: a.active, starts_at: a.starts_at, ends_at: a.ends_at };
    if (ex) Object.assign(ex, v);
    else db.news.unshift({ id: uid(), created_at: new Date().toISOString(), admin: ADMIN, ...v });
    logIt('save_announcement', null, { title: v.title, level: v.level, reason }); save();
    return okEmpty();
  },
  async setAnnouncementActive(id, active, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    const n = db.news.find((x) => x.id === id); if (!n) return fail('no_player');
    n.active = active; logIt('announcement_active', null, { title: n.title, active, reason }); save();
    return okEmpty();
  },
  async deleteAnnouncement(id, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    const n = db.news.find((x) => x.id === id); if (!n) return fail('no_player');
    db.news = db.news.filter((x) => x.id !== id); logIt('delete_announcement', null, { title: n.title, reason }); save();
    return okEmpty();
  },
  async getStatus() { await wait(); const e = needAdmin(); if (e) return e; return okv({ status: clone(db.status) }); },
  async setMaintenance(on, message, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    if (message.length > 200) return fail('bad_value');
    db.status = { maintenance: on, message: message.trim() };
    logIt('set_maintenance', null, { on, message, reason }); save();
    return okEmpty();
  },
  async listListings() {
    await wait();
    const e = needAdmin(); if (e) return e;
    const rows: ListingRow[] = [];
    for (const p of db.players) for (const s of db.swords[p.id] ?? [])
      if (s.is_listed) rows.push({ id: s.id, created_at: ago(30), seller: `${p.nickname} (${p.login_id})`, step: s.step, price: 1000 * (s.step + 1) });
    return okv({ rows });
  },
  async cancelListing(id, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    for (const [pid, list] of Object.entries(db.swords)) {
      const s = list.find((x) => x.id === id && x.is_listed);
      if (s) { s.is_listed = false; logIt('cancel_listing', pid, { step: s.step, reason }); save(); return okEmpty(); }
    }
    return fail('no_sword');
  },

  async boostEnhance(a) {
    await wait();
    const e = needAdmin() ?? badReason(a.reason); if (e) return e;
    return once(a.requestId, (): Res<BoostResult> => {
      const p = find(a.player); if (!p) return fail('no_player');
      if (p.banned) return fail('banned');
      const sw = (db.swords[p.id] ?? []).find((x) => x.is_equipped); if (!sw) return fail('no_sword');
      const from = sw.step, cost = 100 + from * 40;
      if (p.gold < cost) return fail('no_gold');
      p.gold -= cost;
      const base = Math.max(0.2, 0.9 - from * 0.01);
      const roll = Math.random(), win = roll < Math.min(0.99, base * a.mult);
      let result: BoostResult['result'] = win ? 'up' : roll < 0.97 ? 'stay' : 'down';
      if (!win && from > 20 && roll >= 0.97) result = 'destroy';
      sw.step = result === 'up' ? from + 1 : result === 'down' ? Math.max(0, from - 1) : result === 'destroy' ? 0 : from;
      logIt('boost_enhance', p.id, { mult: a.mult, result, from, to: sw.step, reason: a.reason });
      save();
      return okv({ result, from, to: sw.step, up: result === 'up' ? 1 : 0, crit: false, cost, gold: p.gold, nickname: p.nickname, special: false, miss: false, charm_key: null, ticket: p.ticket, charm_lo: p.charm_lo, charm_hi: p.charm_hi, state: 'steady', material_id: null, swing_ms: 460 });
    });
  },
  async boostView(player, mult) {
    await wait();
    const e = needAdmin(); if (e) return e;
    const p = find(player); if (!p) return fail('no_player');
    const sw = (db.swords[p.id] ?? []).find((x) => x.is_equipped); if (!sw) return fail('no_sword');
    const base = Math.max(0.2, 0.9 - sw.step * 0.01);
    const v: BoostView = {
      nickname: p.nickname, banned: p.banned, gold: p.gold, ticket: p.ticket, charm_lo: p.charm_lo, charm_hi: p.charm_hi,
      step: sw.step, special: null, engraved: sw.engraved_name, max_step: 140, maxed: sw.step >= 140, quick: false,
      state: 'steady', state_name: '안정', succ: Math.min(0.99, base * mult), succ_base: base, destroy: sw.step > 20 ? 0.04 : 0.01, drop: sw.step > 12 ? 0.22 : 0,
      crit: 0.035, cost: 100 + sw.step * 40, need_ticket: Math.max(1, Math.round(sw.step / 20)), need_charm: Math.max(1, Math.round(sw.step / 20)),
      charm_kind: sw.step >= 12 ? (sw.step < 42 ? 'lo' : 'hi') : null, charm_rate: 1, ticket_from: 1, ticket_to: 140,
      heat: 46, fuel: 58, event: null, reached5: false, tries: p.tries, wins: p.succ, crit_n: p.crit, destroyed: p.destroyed, sword_id: sw.id,
      swords: (db.swords[p.id] ?? []).map((w) => ({ id: w.id, step: w.step, engraved: w.engraved_name, special: null, equipped: w.is_equipped, listed: w.is_listed })),
      mat_needed: [46, 51, 56, 61, 66].includes(sw.step), mat_have: (db.swords[p.id] ?? []).some((x) => !x.is_equipped && !x.is_listed && x.step <= sw.step && x.step >= sw.step - 4),
    };
    return okv(v);
  },
  async listShop() { await wait(); const e = needAdmin(); if (e) return e; return okv({ rows: clone(shopOf()), sales: clone((db.sales ??= []).slice(0, 15)) }); },
  async saveShopItem(i, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    if (!i.name.trim() || i.price < 0 || i.stock < 0) return fail('bad_value');
    const list = shopOf(), ex = i.id ? list.find((x) => x.id === i.id) : undefined;
    if (ex) Object.assign(ex, { ...i, id: ex.id }); else list.push({ ...i, id: uid(), bidding: false });
    logIt('shop_save', null, { name: i.name, price: i.price, stock: i.stock, reason }); save();
    return okEmpty();
  },
  async listBids(item) {
    await wait(); const e = needAdmin(); if (e) return e;
    const it = shopOf().find((x) => x.id === item); if (!it) return fail('bad_item');
    const rows = db.players.slice(0, 3).map((p, n) => ({ player: p.id, login_id: p.login_id, nickname: p.nickname, amount: 900_000 - n * 150_000, gold: p.gold, created_at: new Date().toISOString() }));
    return okv({ rows });
  },
  async setBidding(item, on, reason) {
    await wait(); const e = needAdmin() ?? badReason(reason); if (e) return e;
    const it = shopOf().find((x) => x.id === item); if (!it || it.kind !== 'auction') return fail('bad_item');
    it.bidding = on; save(); return okEmpty();
  },
  async sellShopItem(a) {
    await wait();
    const e = needAdmin() ?? badReason(a.reason); if (e) return e;
    return once(a.requestId, (): Res<{ gold: number; stock: number; total: number }> => {
      const p = find(a.player); if (!p) return fail('no_player');
      if (p.banned) return fail('banned');
      const it = shopOf().find((x) => x.id === a.item); if (!it || !it.active) return fail('bad_item');
      if (!Number.isInteger(a.qty) || a.qty < 1 || a.qty > 10000) return fail('bad_value');
      if (!it.unlimited && it.stock < a.qty) return fail('sold_out');
      const total = (a.price ?? it.price) * a.qty; if (p.gold < total) return fail('no_gold');
      p.gold -= total; if (!it.unlimited) it.stock -= a.qty;
      if (it.give_kind) p[it.give_kind] += it.give_amount * a.qty;
      (db.sales ??= []).unshift({ id: db.seq++, created_at: new Date().toISOString(), item_name: it.name, qty: a.qty, total, nickname: p.nickname });
      logIt('shop_sell', p.id, { name: it.name, qty: a.qty, total, reason: a.reason }); save();
      return okv({ gold: p.gold, stock: it.stock, total });
    });
  },
  async listBooths() { await wait(); const e = needAdmin(); if (e) return e; return okv({ rows: clone(db.booths) }); },
  async upsertBooth(b, reason) {
    await wait();
    const e = needAdmin() ?? badReason(reason); if (e) return e;
    if (!b.name.trim() || b.max_per_student < 0 || b.max_amount < 0) return fail('bad_value');
    const ex = b.id ? db.booths.find((x) => x.id === b.id) : undefined;
    if (ex) Object.assign(ex, { name: b.name.trim(), presets: b.presets, max_per_student: b.max_per_student, max_amount: b.max_amount });
    else db.booths.push({ id: uid(), name: b.name.trim(), presets: b.presets, max_per_student: b.max_per_student, max_amount: b.max_amount });
    logIt('upsert_booth', null, { name: b.name, reason }); save();
    return okEmpty();
  },
  async listGrants() { await wait(); const e = needAdmin(); if (e) return e; return okv({ rows: clone(db.grants.slice(0, 200)) }); },
  async listLog(action) {
    await wait();
    const e = needAdmin(); if (e) return e;
    return okv({ rows: clone(db.log.filter((l) => !action || l.action === action).slice(0, 200)) });
  },
};

/** 개발 중 되돌리기용: 콘솔에서 window.__adminMockReset() */
(window as unknown as { __adminMockReset: () => void }).__adminMockReset = () => { db = seed(); save(); location.reload(); };

export default api;
export type { Kind };
