-- Vector: every tower's sentence as a 384-dim embedding (gte-small, filled by the `embed` Edge Function).
create extension if not exists vector with schema extensions;

alter table public.buildings add column embedding extensions.vector(384);

-- Clients never see or write embeddings directly.
revoke select (embedding) on public.buildings from anon, authenticated;
revoke update on public.buildings from anon, authenticated;

-- The nearest other builder by meaning (cosine distance).
create or replace function public.closest_builder(target uuid)
returns table (id uuid, nickname text, pitch text, similarity real)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.nickname, b.pitch,
         (1 - (b.embedding operator(extensions.<=>) t.embedding))::real
  from public.buildings t
  join public.buildings b on b.id <> t.id and b.embedding is not null
  where t.id = target and t.embedding is not null
  order by b.embedding operator(extensions.<=>) t.embedding
  limit 1;
$$;

revoke execute on function public.closest_builder(uuid) from public, anon;
grant execute on function public.closest_builder(uuid) to authenticated;
