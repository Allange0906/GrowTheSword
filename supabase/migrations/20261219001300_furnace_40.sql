-- 화로가 평균적으로 40(안정)에 머물게 한다.

create or replace function private.furnace_tick() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  f       public.furnace%rowtype;
  c       public.game_config%rowtype;
  dt      double precision;
  v_fuel  real;
  v_heat  real;
  v_band  text;
  v_state text;
  v_event text;
  v_ends  timestamptz;
  v_pend  text;
  v_pend_at timestamptz;
  v_over  timestamptz;
  v_tried boolean;
  v_npc   timestamptz;
  v_add   int;
  v_name  text;
  v_dur   double precision;
begin
  select * into f from public.furnace where id = 1 for update;
  if not found then
    return;
  end if;
  select * into c from public.game_config where id = 1;

  dt := least(30, greatest(0, extract(epoch from (now() - f.updated_at))));
  if dt < 0.5 then
    return;
  end if;

  -- 아무도 건드리지 않으면 연료는 40으로 돌아간다 (1분에 3씩). 장작으로 올리면 다시 40까지 식는다
  v_fuel := case when f.fuel > 40 then greatest(40, f.fuel - 0.05 * dt)
                 else least(40, f.fuel + 0.05 * dt) end;
  v_heat := f.heat + (v_fuel - f.heat) * 0.012 * dt + (random() - 0.5) * 0.6 * sqrt(dt);
  v_heat := greatest(0, least(100, v_heat));

  v_npc := f.next_npc_at;   -- NPC 장작은 넣지 않는다 (평균이 40보다 올라간다)

  v_event := f.event; v_ends := f.event_ends_at;
  v_pend := f.pending_event; v_pend_at := f.pending_at;
  v_over := f.over_since; v_tried := f.over_tried;

  if v_event is not null and now() > v_ends then
    v_event := null;
  end if;
  if v_pend is not null and now() >= v_pend_at then
    v_event := v_pend;            -- 끝나는 시각(v_ends)은 알릴 때 이미 정해 두었다
    v_pend := null;
    v_pend_at := null;
  end if;

  v_band := case when v_heat < 20 then 'ember' when v_heat < 50 then 'steady'
                 when v_heat < 80 then 'blaze' else 'overheat' end;

  if v_band = 'overheat' then
    if v_over is null then
      v_over := now(); v_tried := false;
    end if;
    if not v_tried and now() - v_over > interval '180 seconds' then
      v_tried := true;
      if v_event is null and v_pend is null and random() < 0.25 then
        v_dur := 60 + random() * 30;
        v_pend := 'blue'; v_pend_at := now() + interval '10 seconds';
        v_ends := v_pend_at + make_interval(secs => v_dur);
        insert into public.feed (kind, message) values ('sys', '잠시 뒤 청염이 시작됩니다');
      end if;
    end if;
  else
    v_over := null;
  end if;

  if v_event is null and v_pend is null and random() < dt * 1.5 / 3600 then
    v_pend := 'black'; v_pend_at := now() + interval '10 seconds';
    v_ends := v_pend_at + interval '90 seconds';
    insert into public.feed (kind, message) values ('sys', '잠시 뒤 흑염이 시작됩니다');
  end if;

  if c.golden_hour and extract(minute from (now() at time zone 'Asia/Seoul')) < 5 then
    v_state := 'blue';
  elsif v_event is not null then
    v_state := v_event;
  else
    v_state := v_band;
  end if;

  if v_state <> f.state then
    select name into v_name from public.furnace_states where state = v_state;
    insert into public.feed (kind, message) values ('sys', format('화로가 %s 상태가 되었습니다', v_name));
  end if;

  update public.furnace
     set heat = v_heat, fuel = v_fuel, state = v_state,
         event = v_event, event_ends_at = v_ends,
         pending_event = v_pend, pending_at = v_pend_at,
         over_since = v_over, over_tried = v_tried,
         next_npc_at = v_npc, updated_at = now()
   where id = 1;

  -- 접속한 모두에게 알린다 (Realtime 방송). 방송이 안 되어도 화로 계산은 계속한다.
  begin
    perform realtime.send(
      jsonb_build_object('heat', round(v_heat::numeric, 1), 'fuel', round(v_fuel::numeric, 1),
                         'state', v_state, 'event', v_event, 'pending', v_pend),
      'tick', 'furnace', false);
  exception when others then
    null;
  end;
end;
$$;
