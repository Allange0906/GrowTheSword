-- 가입 트리거: 계정이 만들어지면 profiles 한 줄과 첫 검(나뭇가지, 장착)을 만든다.
--
-- 프런트는 가입할 때
--   email    = '학번@도메인'      (예: 20306@forge.local — 도메인은 프런트와 맞춘다)
--   password = PIN 6자리
--   options.data = { nickname: '닉네임' }
-- 을 supabase.auth.signUp()으로 보낸다.
-- 학번(login_id)은 이메일 앞부분에서 꺼낸다. 직접 받지 않아서 로그인 계정과 어긋날 수 없다.
--
-- 실패하면 가입 자체가 취소된다. (학번 형식 오류, 닉네임 규칙 위반, 닉네임 중복)
-- 같은 학번으로 두 번 가입하는 것은 Auth가 이메일 중복으로 막는다.

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_login text := split_part(new.email, '@', 1);
  v_nick  text := btrim(new.raw_user_meta_data ->> 'nickname');
begin
  if not private.nickname_ok(v_nick) then
    raise exception 'invalid nickname' using errcode = '22023';
  end if;

  -- 형식(학번 5자리)과 중복은 profiles의 check, unique 제약이 검사한다.
  insert into public.profiles (id, login_id, nickname) values (new.id, v_login, v_nick);
  insert into public.swords (owner_id, step, is_equipped) values (new.id, 0, true);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
