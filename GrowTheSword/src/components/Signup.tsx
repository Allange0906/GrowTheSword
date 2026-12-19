import { useState, type FormEvent } from 'react';
import { isStudentId, nicknameAvailable, signIn, signUp } from '../server/auth';

/** engine.ts가 닉네임을 읽는 자리. 접속할 때마다 서버 값으로 다시 쓴다. */
export const ACCOUNT_KEY = 'forge-account';

/**
 * 첫 접속 회원가입 (학번 + PIN). 다른 기기에서 가입한 사람은 '로그인'으로 바꿔 들어온다.
 * 로그아웃 기능은 일부러 두지 않는다 (한 사람 = 한 계정).
 */
export default function Signup({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [sid, setSid] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [nick, setNick] = useState('');
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const joining = mode === 'signup';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const k = nick.trim();
    if (!isStudentId(sid)) return setErr('학번 5자리를 입력하세요. (학년·반·번호, 예: 00000)');
    if (pin.length !== 6) return setErr('PIN은 숫자 6자리입니다.');
    if (joining) {
      if (pin !== pin2) return setErr('PIN 두 칸이 서로 다릅니다.');
      if (k.length < 2 || k.length > 10) return setErr('닉네임은 2~10자로 입력하세요.');
      if (!agree) return setErr('주의 사항 확인란에 체크해 주세요.');
    }
    setErr('');
    setBusy(true);
    try {
      if (joining && !(await nicknameAvailable(k))) return setErr('이미 쓰는 닉네임이거나 사용할 수 없는 닉네임입니다.');
      const r = joining ? await signUp(sid, pin, k) : await signIn(sid, pin);
      if (!r.ok) return setErr(r.message);
      onDone();
    } catch {
      setErr('서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const digits = (v: string) => v.replace(/\D/g, '');

  return (
    <div className="signup" role="dialog" aria-modal="true" aria-labelledby="suTitle">
      <form className="px supanel" onSubmit={submit} noValidate>
        <div className="sulogo" aria-hidden="true"><i></i><i></i><i></i></div>
        <h1 id="suTitle">BADA Forge {joining ? '회원가입' : '로그인'}</h1>

        <label className="sufield">
          <span>학번</span>
          <input inputMode="numeric" autoComplete="off" maxLength={5} value={sid} onChange={(e) => setSid(digits(e.target.value))} placeholder="예: 00000" required />
        </label>
        <label className="sufield">
          <span>PIN (숫자 6자리)</span>
          <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(digits(e.target.value))} required />
        </label>
        {joining && (
          <>
            <label className="sufield">
              <span>PIN 다시 입력</span>
              <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin2} onChange={(e) => setPin2(digits(e.target.value))} required />
            </label>
            <label className="sufield">
              <span>닉네임</span>
              <input autoComplete="off" maxLength={10} value={nick} onChange={(e) => setNick(e.target.value)} placeholder="랭킹·소식에 보이는 이름" required />
            </label>

            <div className="suwarn" role="note">
              <b>로그아웃할 수 없습니다</b>
              <p>가입하면 이 기기와 브라우저에 로그인이 계속 남습니다. PIN은 잊지 않게 기억해 두세요.</p>
            </div>
            <div className="suwarn bad" role="note">
              <b>본인 학번으로만 가입하세요</b>
              <p>다른 사람의 학번으로 가입하면 학칙 등에 따라 처벌받을 수 있습니다.</p>
            </div>

            <label className="suagree">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>위 내용을 확인했습니다.</span>
            </label>
          </>
        )}
        {err && <p className="suerr" role="alert">{err}</p>}
        <button className="btn hot big" type="submit" disabled={busy}>{busy ? '확인하는 중…' : joining ? '가입' : '로그인'}</button>
        <button className="btn sm" type="button" disabled={busy} onClick={() => { setMode(joining ? 'login' : 'signup'); setErr(''); }}>
          {joining ? '이미 가입했어요' : '처음이에요 (회원가입)'}
        </button>
      </form>
    </div>
  );
}
