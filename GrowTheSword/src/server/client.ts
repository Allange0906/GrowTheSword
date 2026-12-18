/** Supabase 클라이언트. 서버를 부르는 코드는 모두 src/server 안에 둔다. */
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  throw new Error('.env에 VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY가 필요합니다 (.env.example 참고)');
}

// 로그인 상태는 기기에 저장하고, 만료되는 토큰은 알아서 갱신한다. 로그아웃 버튼은 두지 않는다.
export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
});
