-- Column-level read access: clients read every column except the embedding.
revoke select on public.buildings from anon, authenticated;
grant select (id, owner_id, nickname, pitch, shape, base_floors, color, likes, x, z, created_at)
  on public.buildings to authenticated;
