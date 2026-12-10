-- Likes are earned by meeting people: 3 to start, +2 for every person you met.

create or replace function public.likes_left()
returns int language sql stable security definer set search_path = '' as $$
  select greatest(0,
    3 + 2 * coalesce((select bd.links from public.buildings bd where bd.owner_id = auth.uid()), 0)
      - (select count(*)::int from public.likes l where l.user_id = auth.uid()))
$$;

create or replace function public.like_building(target uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  total int;
begin
  if me is null then raise exception 'sign in first'; end if;
  if exists (select 1 from public.buildings where id = target and owner_id = me) then
    raise exception 'you cannot like your own tower';
  end if;
  if public.likes_left() <= 0 then
    raise exception 'out of likes' using hint = 'meet someone to earn 2 more';
  end if;
  insert into public.likes (user_id, building_id) values (me, target);
  update public.buildings set likes = likes + 1 where id = target returning likes into total;
  return total;
end;
$$;

revoke execute on function public.likes_left() from public, anon;
grant execute on function public.likes_left() to authenticated;
