-- The anonymous tour reader is deliberately limited to one published UUID.
-- Keep the privileged implementation outside the schemas exposed to PostgREST.
alter function public.get_published_listing(uuid) set schema propview_private;
revoke all on function propview_private.get_published_listing(uuid) from public;
grant execute on function propview_private.get_published_listing(uuid) to anon, authenticated;

create function public.get_published_listing(listing_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select propview_private.get_published_listing(listing_id)
$$;
revoke all on function public.get_published_listing(uuid) from public;
grant execute on function public.get_published_listing(uuid) to anon, authenticated;
