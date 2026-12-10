-- SupaCity: every citizen raises one tower; likes add floors.

create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 20),
  pitch text not null check (char_length(pitch) between 1 and 140),
  shape text not null default 'tower',
  base_floors int not null default 5,
  color text not null default '#3ecf8e',
  likes int not null default 0,
  x real not null default 0,
  z real not null default 0,
  created_at timestamptz not null default now()
);

create table public.likes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  building_id uuid not null references public.buildings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, building_id)
);
create index likes_building_id_idx on public.likes (building_id);

alter table public.buildings enable row level security;
alter table public.likes enable row level security;

create policy "anyone signed in sees the city"
  on public.buildings for select to authenticated using (true);

create policy "citizens raise their own tower"
  on public.buildings for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "citizens see their own likes"
  on public.likes for select to authenticated
  using ((select auth.uid()) = user_id);

-- Architecture from the pitch: deterministic, no client control.
create or replace function public.design_building()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  h bigint := abs(hashtext(lower(new.pitch)));
  n int;
  ang real;
  r real;
  p text := lower(new.pitch);
begin
  new.owner_id := auth.uid();
  new.likes := 0;
  new.shape := case
    when p ~ '(ai|agent|llm|gpt|model|brain)' then 'spire'
    when p ~ '(game|play|fun|music)' then 'twist'
    when p ~ '(pay|bank|money|shop|stripe|fin)' then 'block'
    when p ~ '(chat|social|friend|community|people)' then 'dome'
    else (array['tower','spire','twist','block','dome'])[1 + (h % 5)]
  end;
  new.base_floors := 3 + (char_length(new.pitch) / 10) + (h % 5)::int;
  new.color := (array['#3ecf8e','#7c5cff','#ff6b9a','#ffb347','#4cc9f0','#f72585','#b8f35a','#ffd166'])[1 + ((h / 7) % 8)];
  select count(*) into n from public.buildings;
  ang := n * 2.399963; -- golden angle spiral
  r := 2.2 * sqrt(n + 1);
  new.x := r * cos(ang);
  new.z := r * sin(ang);
  return new;
end;
$$;

create trigger buildings_design
  before insert on public.buildings
  for each row execute function public.design_building();

-- Like a tower: 3 likes per citizen, not your own, once per tower.
create or replace function public.like_building(target uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  used int;
  total int;
begin
  if me is null then raise exception 'sign in first'; end if;
  if exists (select 1 from public.buildings where id = target and owner_id = me) then
    raise exception 'you cannot like your own tower';
  end if;
  select count(*) into used from public.likes where user_id = me;
  if used >= 3 then raise exception 'no likes left'; end if;
  insert into public.likes (user_id, building_id) values (me, target);
  update public.buildings set likes = likes + 1 where id = target returning likes into total;
  return total;
end;
$$;

revoke execute on function public.like_building(uuid) from public, anon;
grant execute on function public.like_building(uuid) to authenticated;
revoke execute on function public.design_building() from public, anon, authenticated;

alter publication supabase_realtime add table public.buildings;
