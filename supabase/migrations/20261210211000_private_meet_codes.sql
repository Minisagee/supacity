-- Realtime sends whole buildings rows, so the secret meet code lives in its own owner-only table.
create table public.meet_codes (
  building_id uuid primary key references public.buildings (id) on delete cascade,
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  code text not null unique
);
alter table public.meet_codes enable row level security;
create policy "only you see your code"
  on public.meet_codes for select to authenticated using (owner_id = (select auth.uid()));

insert into public.meet_codes (building_id, owner_id, code)
  select id, owner_id, meet_code from public.buildings where meet_code is not null;

drop trigger buildings_meet_code on public.buildings;
alter table public.buildings drop column meet_code;

create or replace function public.set_meet_code()
returns trigger language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  loop
    c := public.new_meet_code();
    begin
      insert into public.meet_codes (building_id, owner_id, code) values (new.id, new.owner_id, c);
      exit;
    exception when unique_violation then
      -- extremely rare code clash: try another
    end;
  end loop;
  return new;
end;
$$;
create trigger buildings_meet_code after insert on public.buildings
  for each row execute function public.set_meet_code();

create or replace function public.my_meet_code()
returns text language sql stable security definer set search_path = '' as $$
  select code from public.meet_codes where owner_id = auth.uid()
$$;

create or replace function public.connect(code text)
returns table (id uuid, nickname text) language plpgsql security definer set search_path = '' as $$
declare
  mine uuid;
  other_id uuid;
  other_name text;
  inserted int;
begin
  select bd.id into mine from public.buildings bd where bd.owner_id = auth.uid();
  if mine is null then raise exception 'Raise your tower first.'; end if;
  select mc.building_id into other_id from public.meet_codes mc where mc.code = upper(btrim(connect.code));
  if other_id is null then raise exception 'Unknown code.'; end if;
  if other_id = mine then raise exception 'That is your own code.'; end if;
  insert into public.connections (a, b) values (least(mine, other_id), greatest(mine, other_id))
    on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted > 0 then
    update public.buildings set links = links + 1 where public.buildings.id in (mine, other_id);
  end if;
  select bd.nickname into other_name from public.buildings bd where bd.id = other_id;
  return query select other_id, other_name;
end;
$$;

revoke execute on function public.set_meet_code() from public, anon, authenticated;
