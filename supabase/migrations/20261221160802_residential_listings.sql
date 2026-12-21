-- Keep existing suites and storage paths intact. A house never borrows a tower location.
alter table public.listings
  alter column floor drop not null,
  alter column corridor drop not null,
  alter column exposure drop not null,
  add column property_type text not null default 'condo'
    check (property_type in ('condo','detached','semi','townhouse','condo-townhouse')),
  add constraint listing_location check (
    case when property_type='condo' then corridor is not null and floor is not null and exposure is not null
    else corridor is null and floor is null end
  ),
  add column bedrooms text check (bedrooms ~ '^[0-9]{1,2}( *[+] *[0-9]{1,2})?$'),
  add column bathrooms numeric check (bathrooms between 0 and 50 and mod(bathrooms,0.5)=0),
  add column area_sqft integer check (area_sqft between 1 and 999999),
  add column lot text check (length(lot)<=64),
  add column parking integer check (parking between 0 and 99),
  add column garage text check (length(garage)<=64),
  add column basement text check (length(basement)<=80),
  add column outdoor text check (length(outdoor)<=600),
  add column neighbourhood text check (length(neighbourhood)<=600),
  add column agent_name text check (length(agent_name)<=100),
  add column brokerage text check (length(brokerage)<=120),
  add column agent_email text check (length(agent_email)<=254 and agent_email ~ '^[^[:space:]@?#%]+@[^[:space:]@?#%]+$'),
  add column agent_phone text check (agent_phone ~ '^[+0-9() .-]{7,25}$'),
  drop constraint listings_media_check,
  add constraint listings_media_check check (cardinality(media)<=45 and array_position(media,null) is null),
  add column media_sections text[] not null default '{}',
  add constraint listing_sections check (
    (cardinality(media_sections)=0 or cardinality(media_sections)=cardinality(media))
    and media_sections <@ array['photo','living','kitchen','sleep','bath','yard','other','balcony','plan','upper','third','lower','video']
  );

grant insert (property_type,bedrooms,bathrooms,area_sqft,lot,parking,garage,basement,outdoor,neighbourhood,
              agent_name,brokerage,agent_email,agent_phone),
      update (property_type,bedrooms,bathrooms,area_sqft,lot,parking,garage,basement,outdoor,neighbourhood,
              agent_name,brokerage,agent_email,agent_phone,media_sections)
  on public.listings to authenticated;

-- Unbranded clients still use the original RPC. Both projections whitelist fields.
create or replace function propview_private.get_published_listing(listing_id uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',id,'title',title,'description',description,'price',price,
    'corridor',corridor,'floor',floor,'exposure',exposure,'lat',lat,'lng',lng,'media',media,
    'property_type',property_type,'bedrooms',bedrooms,'bathrooms',bathrooms,'area_sqft',area_sqft,
    'lot',lot,'parking',parking,'garage',garage,'basement',basement,'outdoor',outdoor,
    'neighbourhood',neighbourhood,'media_sections',media_sections)
  from public.listings where id = listing_id and status = 'published'
$$;

create function propview_private.get_branded_listing(listing_id uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select propview_private.get_published_listing(listing_id) ||
    jsonb_build_object('agent_name',agent_name,'brokerage',brokerage,'agent_email',agent_email,'agent_phone',agent_phone)
  from public.listings where id = listing_id and status = 'published'
$$;
create function public.get_branded_listing(listing_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$
    select propview_private.get_branded_listing(listing_id)
$$;
revoke all on function propview_private.get_branded_listing(uuid), public.get_branded_listing(uuid) from public;
grant execute on function propview_private.get_branded_listing(uuid), public.get_branded_listing(uuid) to anon, authenticated;
