-- Clients never supply the owner or listing ID. Only the exact published
-- link can resolve a listing outside its owner's dashboard.
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  title text not null check (length(btrim(title)) between 1 and 160),
  price text not null check (length(btrim(price)) between 1 and 72),
  description text not null default '' check (length(description) <= 2000),
  corridor text not null check (corridor in ('square-one','port-credit','toronto-harbourfront','king-west','absolute-world')),
  floor integer not null check (floor between 1 and 100),
  exposure text not null check (exposure in ('N','NE','E','SE','S','SW','W','NW')),
  lat double precision check (lat between 42 and 45),
  lng double precision check (lng between -81 and -77),
  media text[] not null default '{}',
  updated_at timestamptz not null default now(),
  check ((lat is null) = (lng is null)),
  check (cardinality(media) <= 15 and array_position(media,null) is null),
  check (status <> 'published' or cardinality(media) > 0)
);
create index listings_owner_time on public.listings(owner_id, updated_at desc);
alter table public.listings enable row level security;
revoke all on public.listings from public, anon, authenticated;
grant select, delete on public.listings to authenticated;
grant insert (title,price,description,corridor,floor,exposure,lat,lng),
      update (title,price,description,corridor,floor,exposure,lat,lng,media,status)
  on public.listings to authenticated;
create policy "Manage own listings" on public.listings for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create schema if not exists propview_private;
revoke all on schema propview_private from public;
grant usage on schema propview_private to anon, authenticated;

create function propview_private.check_listing() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.media) as m
      where m !~ '^(photo|plan|balcony|video)-[a-f0-9-]{36}[.](jpg|png|webp|mp4)$'
        or not exists (select from storage.objects o where o.bucket_id = 'listing-media'
          and o.name = new.id::text || '/' || m)) then
    raise exception 'Upload media to this listing first';
  end if;
  new.updated_at = clock_timestamp();
  return new;
end $$;
create trigger check_listing before update on public.listings
  for each row execute function propview_private.check_listing();

create function public.get_published_listing(listing_id uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',id,'title',title,'description',description,'price',price,
    'corridor',corridor,'floor',floor,'exposure',exposure,'lat',lat,'lng',lng,'media',media)
  from public.listings where id = listing_id and status = 'published'
$$;
revoke all on function public.get_published_listing(uuid) from public;
grant execute on function public.get_published_listing(uuid) to anon, authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('listing-media','listing-media',false,52428800,array['image/jpeg','image/png','image/webp','video/mp4']);

create function propview_private.published_media(path text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select from public.listings
    where id = case when split_part(path,'/',1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then split_part(path,'/',1)::uuid end and status = 'published'
    and path = id::text || '/' || split_part(path,'/',2)
    and split_part(path,'/',2) = any(media))
$$;
revoke all on function propview_private.published_media(text) from public;
grant execute on function propview_private.published_media(text) to anon, authenticated;

create policy "Owner reads own media" on storage.objects for select to authenticated
  using (bucket_id = 'listing-media' and (storage.foldername(name))[1] in
    (select id::text from public.listings where owner_id = (select auth.uid())));
create policy "Sign published files only" on storage.objects for select to anon,authenticated
  using (bucket_id = 'listing-media' and storage.allow_any_operation(array['object.sign','object.sign_many'])
    and propview_private.published_media(name));
create policy "Upload to own draft" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-media'
    and name ~ '^[a-f0-9-]{36}/(photo|plan|balcony|video)-[a-f0-9-]{36}[.](jpg|png|webp|mp4)$'
    and (storage.foldername(name))[1] in
      (select id::text from public.listings where owner_id = (select auth.uid()) and status = 'draft'));
create policy "Remove unused private media" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-media' and exists (
    select from public.listings l where l.id::text = (storage.foldername(name))[1]
    and l.owner_id = (select auth.uid()) and not (storage.filename(name) = any(l.media))));
