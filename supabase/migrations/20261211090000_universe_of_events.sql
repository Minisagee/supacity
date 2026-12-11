-- SupaCity Universe: every event is its own planet (city). People, likes, meetings and chat live per planet.

-- 1. Events (planets) ---------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  name text not null check (char_length(name) between 3 and 60),
  about text check (about is null or char_length(about) <= 200),
  color text not null default '#3ecf8e',
  px real not null default 0, py real not null default 0, pz real not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.events enable row level security;
-- planets are public: the universe and search engines can see them
create policy "everyone sees the planets" on public.events for select to anon, authenticated using (true);
grant select on public.events to anon, authenticated;

-- the planet where SupaCity was born
insert into public.events (slug, name, about, color, px, py, pz)
values ('supabase-builder-day-london', 'Supabase Builder Day London',
        'Where SupaCity was born: 90-minute build night, 10 December 2026.', '#3ecf8e', 0, 0, 0);

-- 2. Buildings belong to a planet; one tower per person per planet -------------
alter table public.buildings add column event_id uuid references public.events (id) on delete cascade;
update public.buildings set event_id = (select id from public.events where slug = 'supabase-builder-day-london');
alter table public.buildings alter column event_id set not null;
alter table public.buildings drop constraint buildings_owner_id_key;
alter table public.buildings add constraint buildings_event_owner_key unique (event_id, owner_id);
create index buildings_event_idx on public.buildings (event_id);
grant select (event_id) on public.buildings to authenticated;
grant select (id, nickname, pitch, looking_for, shape, base_floors, color, likes, links, x, z, sign_path, created_at, event_id)
  on public.buildings to anon;  -- public planet pages (no owner ids, no embeddings)
create policy "everyone sees planet towers" on public.buildings for select to anon using (true);

alter table public.meet_codes drop constraint meet_codes_owner_id_key;

-- spiral slots are per planet
create or replace function public.design_building()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  h bigint := abs(hashtext(lower(new.pitch)));
  n int;
  ang real;
  r real;
  p text := lower(new.pitch);
begin
  new.owner_id := auth.uid();
  new.likes := 0;
  new.links := 0;
  new.shape := case
    when p ~ '(ai|agent|llm|gpt|model|brain)' then 'spire'
    when p ~ '(game|play|fun|music)' then 'twist'
    when p ~ '(pay|bank|money|shop|stripe|fin)' then 'block'
    when p ~ '(chat|social|friend|community|people)' then 'dome'
    else (array['tower','spire','twist','block','dome'])[1 + (h % 5)]
  end;
  new.base_floors := 3 + (char_length(new.pitch) / 10) + (h % 5)::int;
  new.color := (array['#3ecf8e','#7c5cff','#ff6b9a','#ffb347','#4cc9f0','#f72585','#b8f35a','#ffd166'])[1 + ((h / 7) % 8)];
  select count(*) into n from public.buildings where event_id = new.event_id;
  ang := n * 2.399963;
  r := 2.2 * sqrt(n + 1);
  new.x := r * cos(ang);
  new.z := r * sin(ang);
  return new;
end;
$$;

-- 3. Create a planet ------------------------------------------------------------
create or replace function public.create_event(name text, about text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  base text;
  s text;
  n int;
  i int := 0;
  t text := lower(name || ' ' || coalesce(about, ''));
begin
  if me is null then raise exception 'sign in first'; end if;
  if char_length(btrim(name)) < 3 then raise exception 'Name your event (3+ letters).'; end if;
  if t ~ '(https?://|www\.|fuck|shit|cunt|nigg|fag|retard|whore|slut|porn|nazi|hitler)' then
    raise exception 'Please keep it friendly.';
  end if;
  if (select count(*) from public.events e where e.created_by = me and e.created_at > now() - interval '1 day') >= 3 then
    raise exception 'You can create up to 3 planets a day.';
  end if;
  base := trim(both '-' from regexp_replace(lower(btrim(name)), '[^a-z0-9]+', '-', 'g'));
  if char_length(base) < 3 then base := 'event'; end if;
  base := left(base, 48);
  s := base;
  while exists (select 1 from public.events e where e.slug = s) loop
    i := i + 1;
    s := base || '-' || i;
  end loop;
  select count(*) into n from public.events;
  insert into public.events (slug, name, about, color, px, py, pz, created_by)
  values (s, btrim(name), nullif(btrim(coalesce(about, '')), ''),
          (array['#3ecf8e','#7c5cff','#ff6b9a','#ffb347','#4cc9f0','#f72585','#b8f35a','#ffd166'])[1 + (n % 8)],
          -- planets on a golden-angle spiral, gently tilted
          (8 * sqrt(n)) * cos(n * 2.399963), (n % 5 - 2) * 1.5, (8 * sqrt(n)) * sin(n * 2.399963),
          me);
  return s;
end;
$$;

-- universe overview: public counts per planet
create or replace function public.universe()
returns table (id uuid, slug text, name text, about text, color text, px real, py real, pz real,
               people int, meetings int, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.id, e.slug, e.name, e.about, e.color, e.px, e.py, e.pz,
         (select count(*)::int from public.buildings b where b.event_id = e.id),
         (select count(*)::int from public.connections c join public.buildings b on b.id = c.a where b.event_id = e.id),
         e.created_at
  from public.events e
  order by e.created_at
$$;

-- 4. Per-planet versions of the game functions ------------------------------------
create or replace function public.likes_left(ev uuid)
returns int language sql stable security definer set search_path = '' as $$
  select greatest(0,
    3 + 2 * coalesce((select bd.links from public.buildings bd where bd.owner_id = auth.uid() and bd.event_id = ev), 0)
      - (select count(*)::int from public.likes l join public.buildings t on t.id = l.building_id
         where l.user_id = auth.uid() and t.event_id = ev))
$$;
drop function public.likes_left();

create or replace function public.like_building(target uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ev uuid;
  total int;
begin
  if me is null then raise exception 'sign in first'; end if;
  select event_id into ev from public.buildings where id = target;
  if ev is null then raise exception 'unknown tower'; end if;
  if exists (select 1 from public.buildings where id = target and owner_id = me) then
    raise exception 'you cannot like your own tower';
  end if;
  if public.likes_left(ev) <= 0 then
    raise exception 'out of likes' using hint = 'meet someone to earn 2 more';
  end if;
  insert into public.likes (user_id, building_id) values (me, target);
  update public.buildings set likes = likes + 1 where id = target returning likes into total;
  return total;
end;
$$;

drop function public.my_meet_code();
create or replace function public.my_meet_code(ev uuid)
returns text language sql stable security definer set search_path = '' as $$
  select mc.code from public.meet_codes mc join public.buildings b on b.id = mc.building_id
  where b.owner_id = auth.uid() and b.event_id = ev
$$;

-- which planet a scanned code belongs to (so the app can open it)
create or replace function public.meet_event(code text)
returns text language sql stable security definer set search_path = '' as $$
  select e.slug from public.meet_codes mc
  join public.buildings b on b.id = mc.building_id join public.events e on e.id = b.event_id
  where mc.code = upper(btrim(meet_event.code))
$$;

drop function public.connect(text);
create or replace function public.connect(code text)
returns table (id uuid, nickname text, slug text) language plpgsql security definer set search_path = '' as $$
declare
  mine uuid;
  other_id uuid;
  ev uuid;
  inserted int;
begin
  select mc.building_id, b.event_id into other_id, ev
  from public.meet_codes mc join public.buildings b on b.id = mc.building_id
  where mc.code = upper(btrim(connect.code));
  if other_id is null then raise exception 'Unknown code.'; end if;
  select bd.id into mine from public.buildings bd where bd.owner_id = auth.uid() and bd.event_id = ev;
  if mine is null then raise exception 'Raise your tower on this planet first.'; end if;
  if other_id = mine then raise exception 'That is your own code.'; end if;
  insert into public.connections (a, b) values (least(mine, other_id), greatest(mine, other_id))
    on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted > 0 then
    update public.buildings set links = links + 1 where public.buildings.id in (mine, other_id);
  end if;
  return query select bd.id, bd.nickname, e.slug from public.buildings bd join public.events e on e.id = bd.event_id
    where bd.id = other_id;
end;
$$;

drop function public.recommendations();
create or replace function public.recommendations(ev uuid)
returns table (id uuid, nickname text, pitch text, looking_for text, color text, sign_path text, similarity real)
language sql stable security definer set search_path = '' as $$
  with me as (select bd.id, bd.embedding from public.buildings bd where bd.owner_id = auth.uid() and bd.event_id = ev)
  select b.id, b.nickname, b.pitch, b.looking_for, b.color, b.sign_path,
         (1 - (b.embedding operator(extensions.<=>) me.embedding))::real
  from me join public.buildings b on b.event_id = ev and b.id <> me.id and b.embedding is not null
  where me.embedding is not null
    and not exists (select 1 from public.connections c
                    where c.a = least(me.id, b.id) and c.b = greatest(me.id, b.id))
  order by b.embedding operator(extensions.<=>) me.embedding
  limit 3
$$;

create or replace function public.closest_builder(target uuid)
returns table (id uuid, nickname text, pitch text, similarity real)
language sql stable security definer set search_path = '' as $$
  select b.id, b.nickname, b.pitch, (1 - (b.embedding operator(extensions.<=>) t.embedding))::real
  from public.buildings t
  join public.buildings b on b.id <> t.id and b.event_id = t.event_id and b.embedding is not null
  where t.id = target and t.embedding is not null
  order by b.embedding operator(extensions.<=>) t.embedding
  limit 1
$$;

drop function public.set_sign(text);
create or replace function public.set_sign(path text, ev uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first'; end if;
  if path is null or path !~ ('^' || me::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'invalid sign path';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'signs' and name = path) then
    raise exception 'upload the image first';
  end if;
  update public.buildings set sign_path = path where owner_id = me and event_id = ev;
end;
$$;

-- 5. Chat rooms per planet --------------------------------------------------------
alter table public.messages add column event_id uuid references public.events (id) on delete cascade;
update public.messages set event_id = (select id from public.events where slug = 'supabase-builder-day-london');
alter table public.messages alter column event_id set not null;
create index messages_event_idx on public.messages (event_id, created_at);

drop policy "send as yourself, once you have a tower" on public.messages;
create policy "send as yourself on a planet where you have a tower"
  on public.messages for insert to authenticated
  with check (
    sender = (select auth.uid())
    and exists (select 1 from public.buildings bd where bd.owner_id = (select auth.uid()) and bd.event_id = messages.event_id)
    and (recipient is null or exists (select 1 from public.buildings bd where bd.owner_id = recipient and bd.event_id = messages.event_id))
  );

-- 6. Grants ---------------------------------------------------------------------
revoke execute on function public.create_event(text, text), public.likes_left(uuid), public.my_meet_code(uuid),
  public.meet_event(text), public.connect(text), public.recommendations(uuid), public.set_sign(text, uuid) from public, anon;
grant execute on function public.create_event(text, text), public.likes_left(uuid), public.my_meet_code(uuid),
  public.meet_event(text), public.connect(text), public.recommendations(uuid), public.set_sign(text, uuid) to authenticated;
grant execute on function public.universe() to anon, authenticated;

alter publication supabase_realtime add table public.events;
