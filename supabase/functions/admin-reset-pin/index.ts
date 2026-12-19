// Supabase Edge Function: admin-reset-pin — 학생의 PIN을 새로 정한다
// 비밀 키는 Supabase가 함수 안에 넣어 주는 환경 변수만 쓴다. 저장소나 브라우저에 넣지 않는다.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...cors, 'content-type': 'application/json' } });
const fail = (error: string) => reply({ ok: false, error });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('bad_value');
  const url = Deno.env.get('SUPABASE_URL')!;

  // 부른 사람이 2단계 인증까지 마친 관리자인지 DB에 묻는다
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: me } = await caller.rpc('admin_me');
  if (!me?.is_admin) return fail('not_admin');
  const { data: who } = await caller.auth.getUser((req.headers.get('Authorization') ?? '').replace('Bearer ', ''));
  if (!who.user) return fail('not_admin');

  const body = await req.json().catch(() => null);
  const reason = String(body?.reason ?? '').trim();
  if (reason.length < 2) return fail('bad_reason');

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  // 학생 계정만 대상이다 (관리자 계정은 profiles에 없다)
  const { data: p } = await db.from('profiles').select('id,login_id,nickname').eq('id', String(body.player)).maybeSingle();
  if (!p) return fail('no_player');
  const log = (action: string, detail: Record<string, unknown>) =>
    db.from('admin_log').insert({ admin_id: who.user.id, action, target_id: p.id, detail });

  const pin = String(body.new_pin ?? '');
  if (!/^[0-9]{6}$/.test(pin)) return fail('bad_value');
  // 기록을 남기지 못하면 바꾸지 않는다. PIN은 기록하지 않는다
  const { error: logError } = await log('reset_pin', { login_id: p.login_id, reason });
  if (logError) return fail('busy');
  const { error } = await db.auth.admin.updateUserById(p.id, { password: pin });
  if (error) { await log('reset_pin_failed', { message: error.message }); return fail('busy'); }
  return reply({ ok: true });
});
