-- Keep the projector clean: reject obvious abuse and links before a tower is raised.
create or replace function public.check_text()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  t text := lower(new.nickname || ' ' || new.pitch);
begin
  if t ~ '(https?://|www\.|\.com\b|fuck|shit|cunt|nigg|fag|retard|whore|slut|porn|nazi|hitler|kill yourself|kys)' then
    raise exception 'Please keep it friendly — this goes on the big screen.' using errcode = 'P0001';
  end if;
  new.nickname := btrim(new.nickname);
  new.pitch := btrim(new.pitch);
  return new;
end;
$$;

create trigger buildings_check_text
  before insert on public.buildings
  for each row execute function public.check_text();
