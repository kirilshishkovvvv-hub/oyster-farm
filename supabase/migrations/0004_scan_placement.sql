-- Placement by scanning (2026-12).
-- 1. A satka can exist without a position: it is created on shore, labelled,
--    and placed at sea by scanning the position's QR code and its own.
-- 2. Moving onto an occupied position never decides on its own: the app asks
--    the user, then sends p_occupied:
--      'error'   refuse (POSITION_TAKEN)                     — default
--      'swap'    the satka already there takes the mover's old position
--      'unplace' the satka already there is left without a position
-- Run in Supabase → SQL Editor after 0001–0003. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- create_satka: the position is now optional (all three values or none).
-- ---------------------------------------------------------------------------
create or replace function public.create_satka(
  p_op_id uuid, p_satka_id uuid, p_size public.satka_size, p_status public.satka_status,
  p_line smallint, p_section smallint, p_slot smallint,
  p_processed_on date, p_performed_at timestamptz, p_note text default '')
returns public.satki language plpgsql security definer set search_path = public as $$
declare v_user text; v_row satki;
begin
  v_user := require_active();
  select * into v_row from satki where id = p_satka_id;
  if found then return v_row; end if;

  if p_line is not null or p_section is not null or p_slot is not null then
    perform check_position(p_line, p_section, p_slot);
  end if;
  perform check_processed_on(p_processed_on);

  begin
    insert into satki (id, size, status, line_no, section, slot, last_processed_on, created_by)
    values (p_satka_id, p_size, p_status, p_line, p_section, p_slot, p_processed_on, auth.uid())
    returning * into v_row;
  exception when unique_violation then
    raise exception 'POSITION_TAKEN';
  end;

  insert into satka_events (id, satka_id, kind, before, after, note, performed_at, user_id, user_name)
  values (p_op_id, v_row.id, 'created', null, satka_snapshot(v_row), left(coalesce(p_note, ''), 1000),
          clamp_performed_at(p_performed_at), auth.uid(), v_user);
  return v_row;
end $$;

-- ---------------------------------------------------------------------------
-- move_satka: new last parameter p_occupied replaces p_swap.
-- ---------------------------------------------------------------------------
drop function if exists public.move_satka(uuid, uuid, smallint, smallint, smallint, timestamptz, text, boolean);

create or replace function public.move_satka(
  p_op_id uuid, p_satka_id uuid, p_line smallint, p_section smallint, p_slot smallint,
  p_performed_at timestamptz, p_note text default '', p_occupied text default 'error')
returns public.satki language plpgsql security definer set search_path = public as $$
declare v_user text; v_row satki; v_other satki; v_before jsonb; v_other_before jsonb; v_at timestamptz;
begin
  v_user := require_active();
  select * into v_row from replayed(p_op_id);
  if v_row.id is not null then return v_row; end if;

  if coalesce(p_occupied, '') not in ('error', 'swap', 'unplace') then raise exception 'INVALID_POSITION'; end if;
  perform check_position(p_line, p_section, p_slot);
  select * into v_row from satki where id = p_satka_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_row.archived_at is not null then raise exception 'ARCHIVED'; end if;
  if v_row.line_no is not distinct from p_line and v_row.section is not distinct from p_section
     and v_row.slot is not distinct from p_slot then
    raise exception 'SAME_POSITION';
  end if;

  v_at := clamp_performed_at(p_performed_at);
  v_before := satka_snapshot(v_row);
  select * into v_other from satki
    where line_no = p_line and section = p_section and slot = p_slot
      and archived_at is null and id <> p_satka_id
    for update;

  if v_other.id is not null then
    if p_occupied = 'error' then raise exception 'POSITION_TAKEN'; end if;
    v_other_before := satka_snapshot(v_other);
    -- Free the mover's slot first so the unique index is never violated.
    update satki set line_no = null, section = null, slot = null where id = v_row.id;
    if p_occupied = 'swap' then
      -- If the mover had no position, "swap" leaves the other one without a position too.
      update satki set line_no = v_row.line_no, section = v_row.section, slot = v_row.slot
        where id = v_other.id returning * into v_other;
    else
      update satki set line_no = null, section = null, slot = null
        where id = v_other.id returning * into v_other;
    end if;
    insert into satka_events (id, satka_id, kind, before, after, note, performed_at, user_id, user_name)
    values (gen_random_uuid(), v_other.id, 'moved', v_other_before, satka_snapshot(v_other),
            case when p_occupied = 'swap' then 'Размяна с ' else 'Позицията е заета от ' end || v_row.code,
            v_at, auth.uid(), v_user);
  end if;

  update satki set line_no = p_line, section = p_section, slot = p_slot
    where id = p_satka_id returning * into v_row;
  insert into satka_events (id, satka_id, kind, before, after, note, performed_at, user_id, user_name)
  values (p_op_id, p_satka_id, 'moved', v_before, satka_snapshot(v_row),
          left(coalesce(p_note, ''), 1000), v_at, auth.uid(), v_user);
  return v_row;
end $$;

revoke execute on function public.move_satka(uuid, uuid, smallint, smallint, smallint, timestamptz, text, text) from public, anon;
grant execute on function public.move_satka(uuid, uuid, smallint, smallint, smallint, timestamptz, text, text) to authenticated;
