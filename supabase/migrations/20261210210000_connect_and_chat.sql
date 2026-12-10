-- SupaCity Connect: meet the right people in the room, then talk.

-- 1. What you are looking for + a short code others scan to prove you met.
alter table public.buildings
  add column looking_for text check (looking_for is null or char_length(looking_for) <= 140),
  add column meet_code text unique,
  add column links int not null default 0;

grant select (looking_for, links) on public.buildings to authenticated;
-- meet_code is NOT readable by others: you only get it by scanning the owner's QR.

create or replace function public.new_meet_code()
returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 5)
$$;

update public.buildings set meet_code = public.new_meet_code() where meet_code is null;

create or replace function public.set_meet_code()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.meet_code := public.new_meet_code();
  new.links := 0;
  return new;
end;
$$;
create trigger buildings_meet_code before insert on public.buildings
  for each row execute function public.set_meet_code();

-- moderation covers the new field too
create or replace function public.check_text()
returns trigger language plpgsql set search_path = '' as $$
declare
  t text := lower(new.nickname || ' ' || new.pitch || ' ' || coalesce(new.looking_for, ''));
begin
  if t ~ '(https?://|www\.|\.com\b|fuck|shit|cunt|nigg|fag|retard|whore|slut|porn|nazi|hitler|kill yourself|kys)' then
    raise exception 'Please keep it friendly — this goes on the big screen.' using errcode = 'P0001';
  end if;
  new.nickname := btrim(new.nickname);
  new.pitch := btrim(new.pitch);
  new.looking_for := nullif(btrim(coalesce(new.looking_for, '')), '');
  return new;
end;
$$;

-- my own code, to show as my QR
create or replace function public.my_meet_code()
returns text language sql stable security definer set search_path = '' as $$
  select meet_code from public.buildings where owner_id = auth.uid()
$$;

-- 2. Connections: two people who met (one scanned the other's QR).
create table public.connections (
  a uuid not null references public.buildings (id) on delete cascade,
  b uuid not null references public.buildings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
alter table public.connections enable row level security;
create policy "anyone signed in sees the bridges"
  on public.connections for select to authenticated using (true);

create or replace function public.connect(code text)
returns table (id uuid, nickname text) language plpgsql security definer set search_path = '' as $$
declare
  mine uuid;
  other public.buildings;
  inserted int;
begin
  select bd.id into mine from public.buildings bd where bd.owner_id = auth.uid();
  if mine is null then raise exception 'Raise your tower first.'; end if;
  select * into other from public.buildings bd where bd.meet_code = upper(btrim(code));
  if other.id is null then raise exception 'Unknown code.'; end if;
  if other.id = mine then raise exception 'That is your own code.'; end if;
  insert into public.connections (a, b) values (least(mine, other.id), greatest(mine, other.id))
    on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted > 0 then
    update public.buildings set links = links + 1 where public.buildings.id in (mine, other.id);
  end if;
  return query select other.id, other.nickname;
end;
$$;

-- 3. Three people you should meet: closest by meaning, not yet connected, not you.
create or replace function public.recommendations()
returns table (id uuid, nickname text, pitch text, looking_for text, color text, sign_path text, similarity real)
language sql stable security definer set search_path = '' as $$
  with me as (select bd.id, bd.embedding from public.buildings bd where bd.owner_id = auth.uid())
  select b.id, b.nickname, b.pitch, b.looking_for, b.color, b.sign_path,
         (1 - (b.embedding operator(extensions.<=>) me.embedding))::real
  from me join public.buildings b on b.id <> me.id and b.embedding is not null
  where me.embedding is not null
    and not exists (select 1 from public.connections c
                    where (c.a = least(me.id, b.id) and c.b = greatest(me.id, b.id)))
  order by b.embedding operator(extensions.<=>) me.embedding
  limit 3
$$;

-- 4. Chat: the room channel (recipient null) and direct messages.
create table public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipient uuid references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index messages_recipient_idx on public.messages (recipient, created_at);
create index messages_sender_idx on public.messages (sender, created_at);
alter table public.messages enable row level security;

create policy "read the room and your own conversations"
  on public.messages for select to authenticated
  using (recipient is null or sender = (select auth.uid()) or recipient = (select auth.uid()));

create policy "send as yourself, once you have a tower"
  on public.messages for insert to authenticated
  with check (
    sender = (select auth.uid())
    and exists (select 1 from public.buildings bd where bd.owner_id = (select auth.uid()))
    and (recipient is null or exists (select 1 from public.buildings bd where bd.owner_id = recipient))
  );

create or replace function public.check_message()
returns trigger language plpgsql set search_path = '' as $$
begin
  if lower(new.body) ~ '(fuck|shit|cunt|nigg|fag|retard|whore|slut|porn|nazi|hitler|kill yourself|kys)' then
    raise exception 'Please keep it friendly.' using errcode = 'P0001';
  end if;
  new.body := btrim(new.body);
  new.sender := auth.uid();
  return new;
end;
$$;
create trigger messages_check before insert on public.messages
  for each row execute function public.check_message();

revoke execute on function public.connect(text), public.recommendations(), public.my_meet_code() from public, anon;
grant execute on function public.connect(text), public.recommendations(), public.my_meet_code() to authenticated;
revoke execute on function public.new_meet_code(), public.set_meet_code(), public.check_message() from public, anon, authenticated;

alter publication supabase_realtime add table public.connections, public.messages;
