/** 학번 + PIN 가입·로그인 */
import { supabase } from './client';

/** 학번을 이메일 모양의 내부 계정으로 바꾼다. 화면에는 보이지 않는다. */
const emailOf = (studentId: string) => `${studentId}@forge.local`;

/** 학년(1~3) + 반(01~99) + 번호(01~99). 예: 20306. 서버도 같은 형식을 검사한다. */
export const isStudentId = (v: string) => /^[1-3](0[1-9]|[1-9][0-9])(0[1-9]|[1-9][0-9])$/.test(v);

export const isPin = (v: string) => /^[0-9]{6}$/.test(v);

/** 같은 숫자 6개, 연속 숫자는 쓰지 못하게 한다 (화면에서만 막는 규칙) */
export const isWeakPin = (v: string) =>
  /^([0-9])\1{5}$/.test(v) || '01234567890'.includes(v) || '09876543210'.includes(v);

/** 닉네임이 규칙에 맞고 아직 아무도 안 쓰는지. 로그인 전에도 부를 수 있다. */
export async function nicknameAvailable(nickname: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('nickname_available', { nick: nickname.trim() });
  if (error) throw error;
  return data === true;
}

export type AuthResult = { ok: true } | { ok: false; message: string };

function fail(error: { message: string; code?: string; status?: number }): AuthResult {
  if (error.code === 'user_already_exists' || /already registered/i.test(error.message))
    return { ok: false, message: '이미 가입한 학번입니다.' };
  if (error.code === 'invalid_credentials') return { ok: false, message: '학번 또는 PIN이 맞지 않습니다.' };
  if (/database error saving new user/i.test(error.message))
    return { ok: false, message: '가입할 수 없습니다. 닉네임이 겹치거나 사용할 수 없는 닉네임입니다.' };
  if (error.status === 429) return { ok: false, message: '요청이 많습니다. 잠시 뒤 다시 해 주세요.' };
  return { ok: false, message: '서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.' };
}

/** 가입에 성공하면 바로 로그인된 상태가 된다. 프로필과 +0 검은 서버가 만든다. */
export async function signUp(studentId: string, pin: string, nickname: string): Promise<AuthResult> {
  if (!isStudentId(studentId)) return { ok: false, message: '학번 5자리를 확인해 주세요. (예: 20306)' };
  if (!isPin(pin)) return { ok: false, message: 'PIN은 숫자 6자리입니다.' };
  if (isWeakPin(pin)) return { ok: false, message: '너무 쉬운 PIN입니다.' };
  const { error } = await supabase.auth.signUp({
    email: emailOf(studentId),
    password: pin,
    options: { data: { nickname: nickname.trim() } },
  });
  return error ? fail(error) : { ok: true };
}

export async function signIn(studentId: string, pin: string): Promise<AuthResult> {
  const { error } = await supabase.auth.signInWithPassword({ email: emailOf(studentId), password: pin });
  return error ? fail(error) : { ok: true };
}

/**
 * 이 기기의 로그인만 지운다. 화면에 로그아웃 버튼은 없다.
 * 계정이 서버에서 삭제됐을 때와 DEV 패널의 가입 초기화에서만 쓴다.
 */
export async function signOutThisDevice(): Promise<void> {
  await supabase.auth.signOut({ scope: 'local' });
}

/** 이 기기에 로그인이 남아 있는지. 앱을 열 때 확인한다. */
export async function isSignedIn(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return data.session !== null;
}
