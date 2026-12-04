-- Two satka states (2026-12): На суша (on_land) and На вода (in_water).
-- The former Новосортирана (newly_sorted) and Сортирана (sorted) both become На вода.
-- Run in Supabase → SQL Editor after 0001–0004. Safe to run more than once.

-- 'sorted' is renamed, so every row and history entry that used it now reads 'in_water'.
do $$
begin
  if exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
             where t.typname = 'satka_status' and e.enumlabel = 'sorted') then
    alter type public.satka_status rename value 'sorted' to 'in_water';
  end if;
end $$;

-- PostgreSQL cannot remove an enum value, so 'newly_sorted' stays in the type.
-- A trigger turns it into 'in_water' on every write (e.g. a change queued on a
-- phone by an older app version), and a check makes sure it is never stored.
create or replace function public.satka_two_states()
returns trigger language plpgsql as $$
begin
  if new.status = 'newly_sorted' then new.status := 'in_water'; end if;
  return new;
end $$;

drop trigger if exists satki_two_states on public.satki;
create trigger satki_two_states before insert or update on public.satki
  for each row execute function public.satka_two_states();

-- Every satka in water gets the new value. The update also marks the rows as
-- changed, so phones download them again.
update public.satki set status = 'in_water' where status in ('in_water', 'newly_sorted');

alter table public.satki drop constraint if exists status_two_states;
alter table public.satki add constraint status_two_states check (status in ('on_land', 'in_water'));
