import { useState } from 'react';
import { api, MOCK, type EnrollData } from '../adminApi';

export default function Login({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<'pw' | 'verify' | 'enroll'>('pw');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [enroll, setEnroll] = useState<EnrollData | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true); setErr('');
    if (step === 'pw') {
      const r = await api.signIn(email, pw);
      if (!r.ok) setErr(r.message ?? '로그인하지 못했습니다.');
      else if (r.next === 'done') onDone();
      else if (r.next === 'enroll') {
        const e = await api.mfaEnroll();
        if (e.ok) { setEnroll(e); setStep('enroll'); } else setErr('2단계 인증을 준비하지 못했습니다.');
      } else setStep('verify');
    } else {
      const r = await api.mfaVerify(code, enroll?.factorId);
      if (r.ok) onDone(); else setErr(r.message ?? '인증 코드가 맞지 않습니다.');
    }
    setBusy(false);
  };

  return (
    <div className="ad-center">
      <form className="ad-card" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <h2>🔥 BADA Forge 관리자</h2>
        {step === 'pw' && (
          <>
            <label className="ad-field"><span>관리자 이메일</span>
              <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
            <label className="ad-field"><span>비밀번호</span>
              <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          </>
        )}
        {step === 'enroll' && enroll && (
          <>
            <p>처음 로그인입니다. 인증 앱(Google Authenticator 등)에 등록해 주세요.</p>
            {enroll.qr && <img className="ad-qr" src={enroll.qr} alt="2단계 인증 QR" />}
            <p className="ad-muted ad-small">QR이 안 되면 직접 입력: <code>{enroll.secret}</code></p>
          </>
        )}
        {step !== 'pw' && (
          <label className="ad-field"><span>인증 앱의 6자리 코드</span>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus /></label>
        )}
        {err && <p className="ad-err">{err}</p>}
        <button className="ad-btn primary" disabled={busy || (step === 'pw' ? !email || !pw : code.length !== 6)}>
          {busy ? '확인 중…' : step === 'pw' ? '다음' : '로그인'}
        </button>
        {MOCK && <p className="ad-muted ad-small">모의 모드: 아무 이메일 + 8자 이상 비밀번호, 인증 코드 000000</p>}
      </form>
    </div>
  );
}
