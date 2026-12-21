/** 진짜 서버(Supabase) 구현. 함수 이름·입출력은 docs/admin-contract.md */
import { supabase } from './client';
import type { AdminApi } from './adminApi';
import type { Fail, Res } from './types';
import { PAGE_SIZE } from './types';

const net: Fail = { ok: false, error: 'network' };

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<Res<T>> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) { console.error(fn, error); return net; }
  return data as Res<T>;
}

const ok = <T extends object>(v: T): Res<T> => ({ ok: true, ...v });

const api: AdminApi = {
  async signIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return { ok: false, error: 'login', message: '이메일 또는 비밀번호가 맞지 않습니다.' };
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel === 'aal2') return { ok: true, next: 'done' };
    return { ok: true, next: aal?.nextLevel === 'aal2' ? 'verify' : 'enroll' };
  },
  async mfaEnroll() {
    // 등록하다 만 인증 수단이 남아 있으면 다시 등록이 안 되므로 먼저 지운다
    const { data: had } = await supabase.auth.mfa.listFactors();
    for (const f of had?.all ?? []) if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
    if (error || !data) return net;
    return ok({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  },
  async mfaVerify(code, factorId) {
    let id = factorId;
    if (!id) {
      const { data } = await supabase.auth.mfa.listFactors();
      id = data?.totp[0]?.id;
    }
    if (!id) return net;
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.trim() });
    return error ? { ok: false, error: 'code', message: '인증 코드가 맞지 않습니다.' } : { ok: true };
  },
  async me() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return ok({ signedIn: false, isAdmin: false, email: null });
    // 2단계 인증을 마치기 전이면 로그인 화면을 다시 보여 준다
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== 'aal2') return ok({ signedIn: false, isAdmin: false, email: null });
    const r = await rpc<{ is_admin: boolean }>('admin_me');
    return ok({ signedIn: true, isAdmin: r.ok && r.is_admin, email: data.session.user.email ?? null });
  },
  async signOut() { await supabase.auth.signOut(); },

  dashboard: async () => {
    const r = await rpc<Record<string, unknown>>('admin_dashboard');
    if (!r.ok) return r;
    const { ok: _ok, ...data } = r;
    return ok({ data: data as never });
  },
  findPlayers: (q, page) => rpc('admin_find_players', { p_q: q, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE }),
  player: async (id) => {
    const r = await rpc<Record<string, unknown>>('admin_player', { p_id: id });
    if (!r.ok) return r;
    const { ok: _ok, ...data } = r;
    return ok({ data: data as never });
  },

  grant: (a) => rpc('admin_grant', {
    p_request_id: a.requestId, p_player: a.player, p_kind: a.kind, p_amount: a.amount, p_reason: a.reason, p_booth: a.booth ?? null,
  }),
  voidGrant: (g, reason) => rpc('admin_void_grant', { p_grant: g, p_reason: reason }),
  giveSword: (a) => rpc('admin_give_sword', { p_request_id: a.requestId, p_player: a.player, p_step: a.step, p_reason: a.reason }),
  removeSword: (s, reason) => rpc('admin_remove_sword', { p_sword: s, p_reason: reason }),
  setSwordStep: (s, step, reason) => rpc('admin_set_sword_step', { p_sword: s, p_step: step, p_reason: reason }),

  ban: (p, banned, reason) => rpc('admin_ban', { p_player: p, p_banned: banned, p_reason: reason }),
  setNickname: (p, nick, reason) => rpc('admin_set_nickname', { p_player: p, p_nick: nick, p_reason: reason }),
  async resetPin(player, newPin, reason) {
    const { data, error } = await supabase.functions.invoke('admin-reset-pin', { body: { player, new_pin: newPin, reason } });
    return error ? net : (data as Res);
  },
  async deleteAccount(player, confirmLoginId, reason) {
    const { data, error } = await supabase.functions.invoke('admin-delete-account', {
      body: { player, confirm_login_id: confirmLoginId, reason },
    });
    return error ? net : (data as Res);
  },

  getConfig: async () => {
    const r = await rpc<{ config: never }>('admin_get_config');
    return r;
  },
  setConfig: (changes, reason) => rpc('admin_set_config', { p_changes: changes, p_reason: reason }),
  configHistory: () => rpc('admin_config_history'),

  listAnnouncements: () => rpc('admin_list_announcements'),
  saveAnnouncement: (a, reason) => rpc('admin_save_announcement', {
    p_id: a.id ?? null, p_title: a.title, p_body: a.body, p_level: a.level, p_active: a.active,
    p_starts_at: a.starts_at, p_ends_at: a.ends_at, p_reason: reason,
  }),
  setAnnouncementActive: (id, active, reason) => rpc('admin_set_announcement_active', { p_id: id, p_active: active, p_reason: reason }),
  deleteAnnouncement: (id, reason) => rpc('admin_delete_announcement', { p_id: id, p_reason: reason }),
  getStatus: () => rpc('admin_get_status'),
  setMaintenance: (on, message, reason) => rpc('admin_set_maintenance', { p_on: on, p_message: message, p_reason: reason }),
  listListings: () => rpc('admin_list_listings'),
  cancelListing: (id, reason) => rpc('admin_cancel_listing', { p_listing: id, p_reason: reason }),

  boostEnhance: (a) => rpc('admin_boost_enhance', {
    p_request_id: a.requestId, p_player: a.player, p_mult: a.mult, p_reason: a.reason,
  }),
  boostView: async (player, mult) => {
    const r = await rpc<Record<string, unknown>>('admin_boost_view', { p_player: player, p_mult: mult });
    if (!r.ok) return r;
    const { ok: _ok, ...data } = r;
    return ok(data as never);
  },
  listShop: () => rpc('admin_shop_list'),
  saveShopItem: (i, reason) => rpc('admin_shop_save', {
    p_id: i.id ?? null, p_name: i.name, p_price: i.price, p_stock: i.stock, p_give_kind: i.give_kind,
    p_give_amount: i.give_amount, p_active: i.active, p_reason: reason,
    p_kind: i.kind, p_round: i.round, p_unlimited: i.unlimited,
    p_image: i.image, p_prize_rank: i.prize_rank, p_revealed: i.revealed,
  }),
  listBids: (item) => rpc('admin_shop_bids', { p_item: item }),
  setBidding: (item, on, reason) => rpc('admin_shop_bidding', { p_item: item, p_on: on, p_reason: reason }),
  sellShopItem: (a) => rpc('admin_shop_sell', {
    p_request_id: a.requestId, p_player: a.player, p_item: a.item, p_qty: a.qty, p_reason: a.reason, p_price: a.price ?? null,
  }),

  async listBooths() {
    const { data, error } = await supabase.from('booths').select('id,name,presets,max_per_student,max_amount').order('name');
    return error ? net : ok({ rows: data as never });
  },
  upsertBooth: (b, reason) => rpc('admin_upsert_booth', {
    p_id: b.id ?? null, p_name: b.name, p_presets: b.presets, p_max_per_student: b.max_per_student, p_max_amount: b.max_amount, p_reason: reason,
  }),
  listGrants: () => rpc('admin_list_grants'),
  listLog: (action) => rpc('admin_list_log', { p_action: action ?? null }),
};

export default api;
