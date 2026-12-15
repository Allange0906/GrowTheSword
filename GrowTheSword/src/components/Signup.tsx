import { useState, type FormEvent } from 'react';

export interface Account {
  sid: string;
  name: string;
  nick: string;
  at: number;
}

export const ACCOUNT_KEY = 'forge-account';

export function loadAccount(): Account | null {
  try {
    const a = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
    return a && a.sid && a.nick ? a : null;
  } catch {
    return null;
  }
}

/**
 * 첫 접속 회원가입. 아직 서버(DB)가 없어서 이 브라우저에만 저장한다.
 * 로그아웃 기능은 일부러 두지 않는다 (한 사람 = 한 계정).
 */
export default function Signup({ onDone }: { onDone: (a: Account) => void }) {
  const [sid, setSid] = useState('');
  const [name, setName] = useState('');
  const [nick, setNick] = useState('');
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const s = sid.trim(), n = name.trim(), k = nick.trim();
    if (!/^\d{5,10}$/.test(s)) return setErr('학번은 숫자 5~10자리로 입력하세요.');
    if (n.length < 2 || n.length > 10) return setErr('이름은 2~10자로 입력하세요.');
    if (k.length < 2 || k.length > 10) return setErr('닉네임은 2~10자로 입력하세요.');
    if (k === '나') return setErr('사용할 수 없는 닉네임입니다.');
    if (!agree) return setErr('주의 사항 확인란에 체크해 주세요.');
    const a: Account = { sid: s, name: n, nick: k, at: Date.now() };
    try {
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a));
    } catch {
      return setErr('브라우저에 저장하지 못했습니다. 시크릿 모드라면 끄고 다시 시도하세요.');
    }
    onDone(a);
  }

  return (
    <div className="signup" role="dialog" aria-modal="true" aria-labelledby="suTitle">
      <form className="px supanel" onSubmit={submit} noValidate>
        <div className="sulogo" aria-hidden="true"><i></i><i></i><i></i></div>
        <h1 id="suTitle">불꽃 대장간 회원가입</h1>

        <label className="sufield">
          <span>학번</span>
          <input inputMode="numeric" autoComplete="off" maxLength={10} value={sid} onChange={(e) => setSid(e.target.value.replace(/\D/g, ''))} placeholder="예: 20240123" required />
        </label>
        <label className="sufield">
          <span>이름</span>
          <input autoComplete="name" maxLength={10} value={name} onChange={(e) => setName(e.target.value)} placeholder="실명" required />
        </label>
        <label className="sufield">
          <span>닉네임</span>
          <input autoComplete="off" maxLength={10} value={nick} onChange={(e) => setNick(e.target.value)} placeholder="랭킹·소식에 보이는 이름" required />
        </label>

        <div className="suwarn" role="note">
          <b>로그아웃할 수 없습니다</b>
          <p>가입한 계정은 이 기기와 브라우저에 고정되며, 로그아웃하거나 다른 계정으로 바꿀 수 없습니다.</p>
        </div>
        <div className="suwarn bad" role="note">
          <b>본인 학번으로만 가입하세요</b>
          <p>다른 사람의 학번으로 가입하면 학칙 등에 따라 처벌받을 수 있습니다.</p>
        </div>

        <label className="suagree">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>위 내용을 확인했습니다.</span>
        </label>
        {err && <p className="suerr" role="alert">{err}</p>}
        <button className="btn hot big" type="submit">가입</button>
      </form>
    </div>
  );
}
