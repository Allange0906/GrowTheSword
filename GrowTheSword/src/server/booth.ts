/**
 * 부스 모드: 관리자 페이지(/admin/#/booth)가 이 게임 화면을 iframe으로 띄워 특수 강화 화면으로 쓴다.
 * 주소가 ?booth=1이고 iframe 안일 때만 켜진다. 이때 게임은 서버를 직접 부르지 않고 부모(관리자 페이지)에게 부탁한다.
 *   - 부모가 현재 플레이어의 상태를 주고(state), 강화를 대신 실행하고(enhance), 화로 상태를 준다(furnace).
 *   - 그 밖의 동작(판매·상점·장터·알바 등)은 모두 not_available로 막는다.
 * 같은 출처의 부모가 보낸 메시지만 믿는다. 학생이 주소만 바꿔 열어도(iframe이 아니면) 아무 일도 하지 않는다.
 */
export const BOOTH: boolean = (() => {
  try { return window.parent !== window && new URLSearchParams(location.search).has('booth'); } catch { return false; }
})();

/** 특수 강화의 성공 확률 배수 (서버 admin_boost_enhance에 보내는 값과 같다) */
export const BOOTH_MULT = 2;

if (BOOTH) {
  // 이 브라우저에 저장된 게임 저장·로그인을 건드리지 않도록 저장소를 메모리로 바꾼다
  const mem = new Map<string, string>();
  const fake = {
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); },
    removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null,
    get length() { return mem.size; },
  };
  try { Object.defineProperty(window, 'localStorage', { value: fake, configurable: true }); } catch { /* 안 되면 그대로 둔다 */ }
  document.documentElement.classList.add('booth');
}

const waiting = new Map<number, (v: unknown) => void>();
let seq = 0;
if (BOOTH) {
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const m = e.data as { booth?: string; id?: number; data?: unknown } | null;
    if (!m) return;
    if (m.booth === 'res' && typeof m.id === 'number') { waiting.get(m.id)?.(m.data); waiting.delete(m.id); }
    if (m.booth === 'player') window.dispatchEvent(new Event('booth-player'));   // 플레이어가 바뀌었다
  });
}

/** 부모에게 부탁하고 답을 기다린다. 15초 안에 답이 없으면 network 오류 */
export function boothCall<T>(type: string): Promise<T> {
  return new Promise((resolve) => {
    const id = ++seq;
    waiting.set(id, resolve as (v: unknown) => void);
    window.parent.postMessage({ booth: 'req', id, type }, location.origin);
    setTimeout(() => { if (waiting.delete(id)) resolve({ ok: false, error: 'network' } as T); }, 15000);
  });
}
