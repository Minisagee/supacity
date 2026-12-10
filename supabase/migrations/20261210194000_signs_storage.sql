-- Storage: each citizen can hang one image sign on their tower.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signs', 'signs', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Write only inside your own folder: signs/<auth.uid()>/...
create policy "citizens upload their own sign"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'signs' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "citizens see their own sign files"
  on storage.objects for select to authenticated
  using (bucket_id = 'signs' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "citizens replace their own sign"
  on storage.objects for update to authenticated
  using (bucket_id = 'signs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'signs' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter table public.buildings add column sign_path text;
grant select (sign_path) on public.buildings to authenticated;

-- Attach an uploaded sign to my tower; the path must be inside my folder.
create or replace function public.set_sign(path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  update public.buildings set sign_path = path where owner_id = me;
end;
$$;

revoke execute on function public.set_sign(text) from public, anon;
grant execute on function public.set_sign(text) to authenticated;
