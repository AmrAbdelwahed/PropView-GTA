-- Keep imports owner-scoped. Neither public projection selects the MLS number.
alter table public.listings
  add column mls_number text check (mls_number ~ '^[A-Z]{0,4}[0-9]{5,12}$'),
  drop constraint listings_media_check,
  add constraint listings_media_check check (cardinality(media)<=65 and array_position(media,null) is null);
grant insert (mls_number), update (mls_number) on public.listings to authenticated;
create unique index listings_active_mls on public.listings (owner_id,mls_number)
  where mls_number is not null and status <> 'archived';
