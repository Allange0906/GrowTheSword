-- 레이드 타격 피해를 5배로: (20 + 단계×6) → (100 + 단계×30). src/raid/config.ts와 같은 식
create or replace function public.raid_hit(p_sword_id uuid, p_count int) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_raid bigint;
  v_step int;
  v_last timestamptz;
  v_n    int;
  v_dmg  bigint;
  v_hp   bigint;
  v_mine bigint;
  v_nick text;
  v_ban  boolean;
  c_gap  constant interval := interval '450 milliseconds';
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select nickname, banned into v_nick, v_ban from public.profiles where id = v_uid;
  if not found then
    raise exception 'no profile' using errcode = '28000';
  end if;
  if v_ban then
    return jsonb_build_object('ok', false, 'error', 'banned');
  end if;
  select step into v_step from public.swords where id = p_sword_id and owner_id = v_uid and not is_listed;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_sword');
  end if;
  v_raid := private.raid_current();
  if v_raid is null then
    return jsonb_build_object('ok', false, 'error', 'raid_closed');
  end if;

  insert into public.raid_players (raid_id, user_id, last_at)
  values (v_raid, v_uid, now() - interval '5 seconds') on conflict do nothing;
  select greatest(last_at, now() - interval '5 seconds') into v_last
    from public.raid_players where raid_id = v_raid and user_id = v_uid for update;

  v_n := greatest(0, least(coalesce(p_count, 0), 10,
                           floor(extract(epoch from (now() - v_last)) / extract(epoch from c_gap))::int));

  -- 타격 하나: (20 + 단계×6) ±15%, 10% 확률로 2배. src/raid/config.ts와 같은 식
  select coalesce(sum(round((100 + v_step * 30) * (0.85 + random() * 0.3)
                            * case when random() < 0.1 then 2 else 1 end)), 0)::bigint
    into v_dmg from generate_series(1, v_n);

  -- 모두가 함께 쓰는 보스 줄은 마지막에 잠깐만 잠근다
  select hp into v_hp from public.raids where id = v_raid for update;
  if v_hp <= 0 then
    return jsonb_build_object('ok', false, 'error', 'raid_closed');
  end if;
  v_dmg := least(v_dmg, v_hp);
  update public.raids
     set hp = v_hp - v_dmg,
         killed_at   = case when v_dmg = v_hp then now() end,
         last_hit_by = case when v_dmg = v_hp then v_uid end
   where id = v_raid;

  update public.raid_players
     set damage = damage + v_dmg, last_at = v_last + v_n * c_gap
   where raid_id = v_raid and user_id = v_uid
  returning damage into v_mine;

  if v_dmg = v_hp then
    insert into public.feed (kind, message, user_id)
    values ('pin', format('%s님의 막타로 레이드 보스가 쓰러졌습니다', v_nick), v_uid);
  end if;

  return jsonb_build_object('ok', true, 'damage', v_dmg, 'hp', v_hp - v_dmg, 'my_damage', v_mine);
end;
$$;
