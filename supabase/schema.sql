-- =====================================================================
-- Lands n Lords: database setup for Supabase
--
-- How to use: Supabase dashboard > SQL Editor > New query > paste this
-- whole file > Run. It is safe to run again after changes.
--
-- What it does
--   * Creates the tables the app uses (listings, listing_contacts, admins)
--     if they do not exist yet, and adds any missing columns.
--   * Replaces ALL access rules (row level security policies) on those
--     three tables with the rules below, so no older, looser rule is left.
--   * Keeps owners' phone numbers private: anyone can read a phone number
--     only for LIVE rent and lease listings (the "directContact" setting
--     in index.html). Sale and BnB numbers are visible only to the owner
--     and to admins; those enquiries come to you.
--   * Makes sure owners cannot approve their own listings: every listing
--     an owner creates or edits goes to "pending" until an admin approves.
--   * Protects locations: for sale and BnB listings the map pin is moved
--     200-350 m from the real spot. The real spot is kept in hidden columns
--     that only the owner and admins can read.
--   * Sets up the public "photos" storage bucket; owners can upload only
--     into their own folder.
--   * Sets up the public "videos" bucket for video tours (one short video per
--     listing, up to 50 MB), with the same owner-folder rule as photos.
--   * Adds an admin-only "reel" link: the Instagram reel you post from your
--     own account as the listing's video tour.
--   * Adds an admin-only "verified" flag (shows a Verified badge once you
--     have checked the documents).
--   * Creates the "enquiries" table where the AI assistant saves buyers'
--     and guests' names and numbers for you to call back. Visitors can also
--     add two kinds directly from the app: site-visit bookings and
--     "alert me" requests. Only admins can read them.
--   * Keeps the map fresh: a live listing expires automatically (house for
--     rent after 15 days; house for sale or lease after 30; land for sale or
--     lease after 60; BnB stays never expire) unless the owner taps "Still
--     available". Owners can mark a listing sold / rented, which takes it off
--     the map, and put it back with "Available again".
--   * BnB availability (like Airbnb): owners and admins mark occupied periods;
--     visitors see "Available now" / "Occupied until ..." and can request
--     free nights. Check-in is from 2 PM, check-out by 11 AM.
--   * Reviews: anyone can rate a listing (1-5 stars + comment); the phone
--     number they give is never shown; reviews appear only after an admin
--     approves them; admins can reply publicly.
--   * Stores structured details (price as a number, BHK, size, facing...)
--     so visitors can filter and sort.
--   * Counts listing views, contact taps, searches and visits per day
--     (numbers only, nothing about who the visitor is) for the owners'
--     view counts and your dashboard.
--
-- If you change "directContact" in index.html, change is_public_contact()
-- below to match.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tables ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.listings (
  id          uuid primary key default gen_random_uuid(),
  public_id   text unique,
  owner_id    uuid references auth.users (id) on delete cascade,
  category    text not null check (category in ('house', 'land')),
  deal        text not null check (deal in ('rent', 'sale', 'lease', 'bnb')),
  title       text not null check (char_length(title) between 1 and 80),
  area        text not null check (char_length(area) between 1 and 60),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  price       text check (char_length(price) <= 40),
  details     text check (char_length(details) <= 140),
  description text check (char_length(description) <= 600),
  video       text check (char_length(video) <= 200),
  photos      text[] not null default '{}',
  status      text not null default 'pending' check (status in ('pending', 'active', 'rejected')),
  review_note text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint land_deals check (category = 'house' or deal in ('sale', 'lease'))
);
-- PG / hostel listings (added later): allow the 'pg' deal type on existing databases too.
alter table public.listings drop constraint if exists listings_deal_check;
alter table public.listings add constraint listings_deal_check check (deal in ('rent', 'sale', 'lease', 'bnb', 'pg'));
-- Columns added after the first version of the app
alter table public.listings add column if not exists review_note text;
alter table public.listings add column if not exists updated_at timestamptz not null default now();
alter table public.listings add column if not exists photos text[] not null default '{}';
alter table public.listings add column if not exists video text;
-- Real location of sale and BnB listings (lat/lng is the public, shifted pin).
alter table public.listings add column if not exists exact_lat double precision;
alter table public.listings add column if not exists exact_lng double precision;
-- Set by admins after checking documents; shows a "Verified" badge.
alter table public.listings add column if not exists verified boolean not null default false;
-- When the admin was emailed about this listing (so each alert is sent once).
alter table public.listings add column if not exists notified_at timestamptz;
-- Instagram reel (video tour) posted from your own account; only admins set it.
alter table public.listings add column if not exists reel text check (char_length(reel) <= 300);
-- Price as a number (rupees) for filtering and sorting; "price" keeps the display text.
alter table public.listings add column if not exists price_value numeric(14, 0) check (price_value >= 0);
-- Structured details: BHK, size, type, facing, furnishing, approval... (used by filters).
alter table public.listings add column if not exists specs jsonb not null default '{}'::jsonb
  check (pg_column_size(specs) < 4000);
-- Freshness: when the listing went live or the owner last confirmed it, and when it expires.
alter table public.listings add column if not exists confirmed_at timestamptz;
alter table public.listings add column if not exists expires_at timestamptz;
-- Sold / rented / leased / booked / withdrawn, when an owner or admin closes a listing.
alter table public.listings add column if not exists closed_reason text
  check (closed_reason in ('sold', 'rented', 'leased', 'booked', 'withdrawn'));
alter table public.listings add column if not exists closed_at timestamptz;
-- Featured (paid) listings show first until this time. Only admins set it.
alter table public.listings add column if not exists featured_until timestamptz;
-- When phone notifications about this listing were sent (once, after approval).
alter table public.listings add column if not exists pushed_at timestamptz;
-- Plot boundary drawn by the owner: corners as [lat, lng]. Private, like exact_lat/exact_lng.
-- The guard below derives boundary_shape (the outline in metres, no position: safe for
-- sale listings) and boundary_map (the real outline, only for rent and lease).
alter table public.listings add column if not exists boundary jsonb;
alter table public.listings add column if not exists boundary_shape jsonb;
alter table public.listings add column if not exists boundary_map jsonb;
-- Documents the admin has checked (e.g. {ec, passbook}). Only admins set it.
alter table public.listings add column if not exists docs_verified text[] not null default '{}';

-- Allowed statuses (older databases may have a narrower rule; replace it).
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.listings'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%' and conname <> 'listings_status_valid'
  loop
    execute format('alter table public.listings drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'listings_status_valid') then
    alter table public.listings add constraint listings_status_valid
      check (status in ('pending', 'active', 'rejected', 'closed'));
  end if;
end $$;

create index if not exists listings_status_idx on public.listings (status);
create index if not exists listings_owner_idx on public.listings (owner_id);
create index if not exists listings_expires_idx on public.listings (expires_at);

create table if not exists public.listing_contacts (
  listing_id  uuid primary key references public.listings (id) on delete cascade,
  owner_name  text check (char_length(owner_name) <= 60),
  owner_phone text check (char_length(owner_phone) <= 15)
);
-- Land records: kept with the owner's contact, so for sales only the owner and admins see them.
alter table public.listing_contacts add column if not exists survey_no text check (char_length(survey_no) <= 60);
alter table public.listing_contacts add column if not exists layout_no text check (char_length(layout_no) <= 60);

-- ---------- Helper functions ----------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Phone numbers that visitors may see: live rent and lease listings only.
create or replace function public.is_public_contact(lid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.listings l
    where l.id = lid and l.status = 'active'
      and (l.expires_at is null or l.expires_at > now())
      and l.deal in ('rent', 'lease', 'pg')
  );
$$;

-- How long a listing stays live before the owner must confirm it is still available.
-- null = never expires (BnB stays and PGs run continuously until the owner stops them).
create or replace function public.listing_lifetime(p_category text, p_deal text)
returns interval language sql immutable as $$
  select case
    when p_deal in ('bnb', 'pg') then null
    when p_category = 'house' and p_deal = 'rent' then interval '15 days'
    when p_category = 'land' then interval '60 days'
    else interval '30 days'
  end;
$$;

create or replace function public.owns_listing(lid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.listings l where l.id = lid and l.owner_id = auth.uid());
$$;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_public_contact(uuid) to anon, authenticated;
grant execute on function public.owns_listing(uuid) to anon, authenticated;

-- ---------- Rules enforced on every write ----------
-- Changes made in the Supabase dashboard (no signed-in app user) are left alone.
create or replace function public.listings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  app_user boolean := auth.uid() is not null;
  -- Set only inside renew_listing() and close_listing() below.
  owner_action boolean := coalesce(current_setting('landsnlords.owner_action', true), '') = 'on';
  renewing boolean := coalesce(current_setting('landsnlords.renew', true), '') = 'on';
  candidate text;
  ang double precision;
  dist double precision;
  ok boolean;
  clat double precision;
  clng double precision;
begin
  if tg_op = 'INSERT' then
    if app_user then new.owner_id := auth.uid(); end if;
    if app_user and not public.is_admin() then
      new.status := 'pending';
      new.review_note := null;
      new.verified := false;
      new.reel := null;
      new.closed_reason := null;
      new.featured_until := null;
      new.docs_verified := '{}';
    end if;
    if app_user then new.notified_at := null; new.pushed_at := null; end if;
    if new.public_id is null or new.public_id = '' then
      -- e.g. HR-48213 = House for Rent, LS-90412 = Land for Sale
      loop
        candidate := upper(left(new.category, 1)) || upper(left(new.deal, 1)) || '-'
                     || (10000 + floor(random() * 90000))::int;
        exit when not exists (select 1 from public.listings where public_id = candidate);
      end loop;
      new.public_id := candidate;
    end if;
  else
    new.id := old.id;
    new.owner_id := old.owner_id;
    new.public_id := old.public_id;
    new.created_at := old.created_at;
    new.updated_at := now();
    if app_user then new.notified_at := old.notified_at; new.pushed_at := old.pushed_at; end if;
    -- Only admins feature a listing (owners pay you first).
    if app_user and not public.is_admin() then
      new.featured_until := old.featured_until;
      -- An owner's edit means the documents need checking again.
      new.docs_verified := case when owner_action then old.docs_verified else '{}' end;
    end if;
    if app_user and not public.is_admin() and not owner_action then
      -- An owner's edit goes back for review before it shows on the map again,
      -- and the documents need checking again before it is marked verified.
      new.status := 'pending';
      new.review_note := null;
      new.verified := false;
      new.notified_at := null; -- so you get an email about the edit too
      new.reel := old.reel;     -- only admins attach or change the Instagram reel
    end if;
  end if;

  -- Location. The app always sends the real spot in lat/lng; it is copied to
  -- exact_lat/exact_lng. Rent and lease show the real spot. Sale and BnB show a
  -- point 200-350 m away in a random direction, chosen again only when the real
  -- spot or the deal type changes, so the pin does not jump on every edit.
  if tg_op = 'INSERT' or old.exact_lat is null
     or new.lat is distinct from old.lat or new.lng is distinct from old.lng then
    new.exact_lat := new.lat;
    new.exact_lng := new.lng;
  else
    new.exact_lat := old.exact_lat;
    new.exact_lng := old.exact_lng;
  end if;
  if new.deal in ('rent', 'lease', 'pg') then
    new.lat := new.exact_lat;
    new.lng := new.exact_lng;
  elsif tg_op = 'INSERT' or old.deal in ('rent', 'lease', 'pg')
        or new.exact_lat is distinct from old.exact_lat or new.exact_lng is distinct from old.exact_lng then
    ang := random() * 2 * pi();
    dist := 200 + random() * 150;
    new.lat := new.exact_lat + dist * cos(ang) / 111320.0;
    new.lng := new.exact_lng + dist * sin(ang) / (111320.0 * cos(radians(new.exact_lat)));
  else
    new.lat := old.lat;
    new.lng := old.lng;
  end if;

  -- Plot boundary: 3 to 40 corners, all within about 3 km of the real location.
  if new.boundary is not null then
    if jsonb_typeof(new.boundary) <> 'array' or jsonb_array_length(new.boundary) not between 3 and 40 then
      new.boundary := null;
    else
      select bool_and(jsonb_typeof(p) = 'array' and jsonb_array_length(p) = 2
                      and jsonb_typeof(p->0) = 'number' and jsonb_typeof(p->1) = 'number'
                      and abs((p->>0)::float8 - new.exact_lat) < 0.03 and abs((p->>1)::float8 - new.exact_lng) < 0.03)
        into ok from jsonb_array_elements(new.boundary) p;
      if not coalesce(ok, false) then new.boundary := null; end if;
    end if;
  end if;
  if new.boundary is null then
    new.boundary_shape := null;
    new.boundary_map := null;
  else
    select avg((p->>0)::float8), avg((p->>1)::float8) into clat, clng from jsonb_array_elements(new.boundary) p;
    select jsonb_agg(jsonb_build_array(
             round((((p->>1)::float8 - clng) * 111320 * cos(radians(clat)))::numeric, 1),
             round((((p->>0)::float8 - clat) * 110574)::numeric, 1)) order by ord)
      into new.boundary_shape from jsonb_array_elements(new.boundary) with ordinality as e(p, ord);
    new.boundary_map := case when new.deal in ('rent', 'lease', 'pg') then new.boundary else null end;
  end if;

  -- Freshness. The clock (re)starts when a listing goes live and when the owner
  -- confirms it is still available; it runs for listing_lifetime().
  if new.status = 'active' then
    if tg_op = 'INSERT' or old.status is distinct from 'active' or old.confirmed_at is null or renewing then
      new.confirmed_at := now();
    else
      new.confirmed_at := old.confirmed_at;
    end if;
    new.expires_at := new.confirmed_at + public.listing_lifetime(new.category, new.deal);
    new.closed_reason := null;
    new.closed_at := null;
  elsif new.status = 'closed' then
    if tg_op = 'INSERT' or old.status is distinct from 'closed' then new.closed_at := now(); end if;
  end if;
  return new;
end;
$$;

drop trigger if exists listings_guard on public.listings;
create trigger listings_guard before insert or update on public.listings
  for each row execute function public.listings_guard();

-- Fill in hidden real locations for listings made before this version
-- (this also moves existing sale and BnB pins).
update public.listings set lat = lat where exact_lat is null;

-- Visitors and signed-in users can read every column except the real location.
-- The app asks for columns by name; if you add a column, add it here too.
revoke select on public.listings from anon, authenticated;
grant select (id, public_id, owner_id, category, deal, title, area, lat, lng, price, details,
              description, video, photos, status, review_note, verified, reel, created_at, updated_at,
              price_value, specs, confirmed_at, expires_at, closed_reason, closed_at, featured_until,
              boundary_shape, boundary_map, docs_verified)
  on public.listings to anon, authenticated;

-- Real locations, for the listing's owner and for admins only.
create or replace function public.exact_locations(ids uuid[])
returns table (id uuid, lat double precision, lng double precision)
language sql stable security definer set search_path = public as $$
  select l.id, coalesce(l.exact_lat, l.lat), coalesce(l.exact_lng, l.lng)
  from public.listings l
  where l.id = any(ids) and (l.owner_id = auth.uid() or public.is_admin());
$$;
revoke execute on function public.exact_locations(uuid[]) from public, anon;
grant execute on function public.exact_locations(uuid[]) to authenticated;

-- Owner (or admin) confirms a live listing is still available: restarts its clock.
create or replace function public.renew_listing(lid uuid)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare until timestamptz;
begin
  if not exists (select 1 from public.listings
                 where id = lid and status = 'active' and (owner_id = auth.uid() or public.is_admin())) then
    raise exception 'Only the owner can renew a live listing.';
  end if;
  perform set_config('landsnlords.owner_action', 'on', true);
  perform set_config('landsnlords.renew', 'on', true);
  update public.listings set updated_at = now() where id = lid returning expires_at into until;
  perform set_config('landsnlords.owner_action', '', true);
  perform set_config('landsnlords.renew', '', true);
  return until;
end;
$$;

-- Owner (or admin) marks a listing sold / rented / leased / booked / withdrawn.
create or replace function public.close_listing(lid uuid, reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if reason not in ('sold', 'rented', 'leased', 'booked', 'withdrawn') then
    raise exception 'Unknown reason.';
  end if;
  if not exists (select 1 from public.listings
                 where id = lid and (owner_id = auth.uid() or public.is_admin())) then
    raise exception 'Only the owner can close this listing.';
  end if;
  perform set_config('landsnlords.owner_action', 'on', true);
  update public.listings set status = 'closed', closed_reason = reason where id = lid;
  perform set_config('landsnlords.owner_action', '', true);
end;
$$;
-- Owner (or admin) puts a sold / rented listing back on the map ("Available again").
-- It was approved before, so it goes straight back live with a fresh clock.
create or replace function public.reopen_listing(lid uuid)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare until timestamptz;
begin
  if not exists (select 1 from public.listings
                 where id = lid and status = 'closed' and (owner_id = auth.uid() or public.is_admin())) then
    raise exception 'Only the owner can put this listing back.';
  end if;
  perform set_config('landsnlords.owner_action', 'on', true);
  update public.listings set status = 'active' where id = lid returning expires_at into until;
  perform set_config('landsnlords.owner_action', '', true);
  return until;
end;
$$;
revoke execute on function public.reopen_listing(uuid) from public, anon;
grant execute on function public.reopen_listing(uuid) to authenticated;
revoke execute on function public.renew_listing(uuid) from public, anon;
revoke execute on function public.close_listing(uuid, text) from public, anon;
grant execute on function public.renew_listing(uuid) to authenticated;
grant execute on function public.close_listing(uuid, text) to authenticated;

-- ---------- Row level security ----------
alter table public.listings enable row level security;
alter table public.listing_contacts enable row level security;
alter table public.admins enable row level security;

-- Remove every existing rule on these tables, so only the rules below apply.
do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('listings', 'listing_contacts', 'admins')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- listings
create policy "listings: read live, own, or as admin" on public.listings
  for select using ((status = 'active' and (expires_at is null or expires_at > now()))
                    or owner_id = auth.uid() or public.is_admin());
create policy "listings: signed-in users add their own" on public.listings
  for insert to authenticated with check (owner_id = auth.uid());
create policy "listings: owner or admin edits" on public.listings
  for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());
create policy "listings: owner or admin deletes" on public.listings
  for delete to authenticated using (owner_id = auth.uid() or public.is_admin());

-- listing_contacts (owner names and phone numbers)
create policy "contacts: public only for live rent/lease, else owner or admin" on public.listing_contacts
  for select using (public.is_public_contact(listing_id) or public.owns_listing(listing_id) or public.is_admin());
create policy "contacts: owner adds" on public.listing_contacts
  for insert to authenticated with check (public.owns_listing(listing_id) or public.is_admin());
create policy "contacts: owner or admin edits" on public.listing_contacts
  for update to authenticated
  using (public.owns_listing(listing_id) or public.is_admin())
  with check (public.owns_listing(listing_id) or public.is_admin());
create policy "contacts: owner or admin deletes" on public.listing_contacts
  for delete to authenticated using (public.owns_listing(listing_id) or public.is_admin());

-- admins: each user can only check whether they themselves are an admin.
-- Add admins from the SQL editor (see README).
create policy "admins: see yourself" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- ---------- Photo storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 6291456,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "photos: owners upload to own folder" on storage.objects;
drop policy if exists "photos: owners or admins delete" on storage.objects;
drop policy if exists "photos: owners or admins list" on storage.objects;

-- Photos are public through their links; this rule only lets owners and
-- admins look up files so they can delete them.
create policy "photos: owners or admins list" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create policy "photos: owners upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos: owners or admins delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- Video tours ----------
-- Free Supabase plans allow files up to 50 MB and 1 GB of storage in total.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', true, 52428800,
        array['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'video/x-m4v'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "videos: owners upload to own folder" on storage.objects;
drop policy if exists "videos: owners or admins delete" on storage.objects;
drop policy if exists "videos: owners or admins list" on storage.objects;
create policy "videos: owners upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "videos: owners or admins list" on storage.objects
  for select to authenticated
  using (bucket_id = 'videos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "videos: owners or admins delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'videos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- Enquiries saved by the AI assistant ----------
create table if not exists public.enquiries (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  name           text not null check (char_length(name) between 1 and 80),
  phone          text not null check (char_length(phone) between 10 and 20),
  listing_id     text check (char_length(listing_id) <= 20),
  message        text check (char_length(message) <= 1000),
  preferred_time text check (char_length(preferred_time) <= 120),
  source         text not null default 'assistant',
  status         text not null default 'new' check (status in ('new', 'handled'))
);
-- enquiry = saved by the assistant; visit = site visit booked in the app; alert = "tell me when
-- something like this comes up", with the visitor's wishes in criteria; booking = a BnB stay request.
alter table public.enquiries add column if not exists kind text not null default 'enquiry';
alter table public.enquiries drop constraint if exists enquiries_kind_check;
alter table public.enquiries add constraint enquiries_kind_check check (kind in ('enquiry', 'visit', 'alert', 'booking', 'offer', 'service'));
-- offer = "Make an offer" on a sale listing; service = a call-back request for one of the services
-- (home loan, advocate check, rent agreement, tenant police verification, packers and movers,
-- valuation, NRI help).
alter table public.enquiries add column if not exists offer_amount numeric(14, 0) check (offer_amount > 0);
alter table public.enquiries add column if not exists service text;
alter table public.enquiries drop constraint if exists enquiries_service_check;
alter table public.enquiries add constraint enquiries_service_check
  check (service in ('loan', 'legal', 'agreement', 'tenant_verification', 'movers', 'valuation', 'nri'));
-- Deal tracker (admin only): where each lead is, and what it earned.
alter table public.enquiries add column if not exists stage text not null default 'new'
  check (stage in ('new', 'contacted', 'visit', 'negotiating', 'won', 'lost'));
alter table public.enquiries add column if not exists stage_at timestamptz;
alter table public.enquiries add column if not exists deal_value numeric(14, 0) check (deal_value >= 0);
alter table public.enquiries add column if not exists commission numeric(14, 0) check (commission >= 0);
alter table public.enquiries add column if not exists notes text check (char_length(notes) <= 1000);
alter table public.enquiries add column if not exists stay_from date;
alter table public.enquiries add column if not exists stay_to date;
alter table public.enquiries add column if not exists guests int check (guests between 1 and 30);
alter table public.enquiries add column if not exists criteria jsonb check (pg_column_size(criteria) < 2000);
alter table public.enquiries add column if not exists visit_date date;
alter table public.enquiries add column if not exists visit_slot text check (char_length(visit_slot) <= 40);
alter table public.enquiries add column if not exists notified_at timestamptz;
create index if not exists enquiries_created_idx on public.enquiries (created_at desc);
alter table public.enquiries enable row level security;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'enquiries' loop
    execute format('drop policy %I on public.enquiries', p.policyname);
  end loop;
end $$;
-- Only admins read and update enquiries. The assistant (server side) adds enquiries;
-- visitors can add site visits, alerts and BnB booking requests from the app, but never read any back.
create policy "enquiries: visitors book visits and set alerts" on public.enquiries
  for insert to anon, authenticated
  with check (kind in ('visit', 'alert', 'booking', 'offer', 'service') and status = 'new' and source = 'app' and notified_at is null
              and stage = 'new' and stage_at is null and deal_value is null and commission is null and notes is null
              and (kind <> 'offer' or (listing_id is not null and offer_amount is not null))
              and (kind <> 'service' or service is not null)
              and (kind <> 'visit' or (visit_date between current_date and current_date + 60))
              and (kind <> 'booking' or (stay_from >= current_date and stay_to > stay_from
                                         and stay_to <= stay_from + 60 and stay_from <= current_date + 365)));
create policy "enquiries: admins read" on public.enquiries for select to authenticated using (public.is_admin());
create policy "enquiries: admins update" on public.enquiries for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "enquiries: admins delete" on public.enquiries for delete to authenticated using (public.is_admin());

-- ---------- BnB availability ----------
-- Occupied periods of a BnB stay. Visitors see only the times (to show "Occupied until ..."
-- and grey out booked nights); the owner and admins add and remove them.
create table if not exists public.bnb_blocks (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  constraint bnb_block_order check (ends_at > starts_at and ends_at - starts_at <= interval '370 days')
);
create index if not exists bnb_blocks_listing_idx on public.bnb_blocks (listing_id, ends_at);
alter table public.bnb_blocks enable row level security;

create or replace function public.is_public_bnb(lid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.listings l
                 where l.id = lid and l.deal = 'bnb' and l.status = 'active');
$$;
grant execute on function public.is_public_bnb(uuid) to anon, authenticated;

do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'bnb_blocks' loop
    execute format('drop policy %I on public.bnb_blocks', p.policyname);
  end loop;
end $$;
create policy "bnb: anyone sees occupied times of live stays" on public.bnb_blocks
  for select using (public.is_public_bnb(listing_id) or public.owns_listing(listing_id) or public.is_admin());
create policy "bnb: owner or admin marks occupied" on public.bnb_blocks
  for insert to authenticated
  with check ((public.owns_listing(listing_id) or public.is_admin())
              and exists (select 1 from public.listings l where l.id = listing_id and l.deal = 'bnb'));
create policy "bnb: owner or admin frees dates" on public.bnb_blocks
  for delete to authenticated using (public.owns_listing(listing_id) or public.is_admin());

-- ---------- Reviews ----------
create table if not exists public.reviews (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  rating     int  not null check (rating between 1 and 5),
  comment    text check (char_length(comment) <= 600),
  name       text not null check (char_length(name) between 1 and 60),
  phone      text check (char_length(phone) between 10 and 20),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reply      text check (char_length(reply) <= 400),
  created_at timestamptz not null default now()
);
-- The owner of the listing can answer a published review.
alter table public.reviews add column if not exists owner_reply text check (char_length(owner_reply) <= 400);
alter table public.reviews add column if not exists owner_reply_at timestamptz;
create index if not exists reviews_listing_idx on public.reviews (listing_id, status);
alter table public.reviews enable row level security;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'reviews' loop
    execute format('drop policy %I on public.reviews', p.policyname);
  end loop;
end $$;
-- Visitors add reviews (waiting for approval) on live listings; everyone reads approved ones.
create policy "reviews: anyone writes one for a live listing" on public.reviews
  for insert to anon, authenticated
  with check (status = 'pending' and reply is null
              and exists (select 1 from public.listings l where l.id = listing_id and l.status = 'active'));
create policy "reviews: approved are public, admins see all" on public.reviews
  for select using (status = 'approved' or public.is_admin());
create policy "reviews: admins approve and reply" on public.reviews
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "reviews: owners answer published reviews of their listings" on public.reviews
  for update to authenticated using (status = 'approved' and public.owns_listing(listing_id))
  with check (status = 'approved' and public.owns_listing(listing_id));
create policy "reviews: admins delete" on public.reviews
  for delete to authenticated using (public.is_admin());
-- The reviewer's phone number is only for checking that a review is genuine: never public.
revoke select on public.reviews from anon, authenticated;
grant select (id, listing_id, rating, comment, name, status, reply, created_at, owner_reply, owner_reply_at) on public.reviews to anon, authenticated;
-- Owners can change only their own reply. For sale and BnB the owner stays private,
-- so a reply with a phone number, email or link is refused.
create or replace function public.reviews_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.id := old.id; new.listing_id := old.listing_id; new.rating := old.rating; new.comment := old.comment;
    new.name := old.name; new.phone := old.phone; new.status := old.status; new.reply := old.reply;
    new.created_at := old.created_at;
    new.owner_reply := nullif(btrim(new.owner_reply), '');
    if new.owner_reply is not null
       and not exists (select 1 from public.listings l where l.id = new.listing_id and l.deal in ('rent', 'lease', 'pg'))
       and (new.owner_reply ~* '(@|wa\.me|https?://|www\.)' or new.owner_reply ~ '(\d[\s().+-]*){10,}') then
      raise exception 'Please do not put phone numbers, emails or links in your reply.';
    end if;
  end if;
  if new.owner_reply is distinct from old.owner_reply then
    new.owner_reply_at := case when new.owner_reply is null then null else now() end;
  end if;
  return new;
end;
$$;
drop trigger if exists reviews_guard on public.reviews;
create trigger reviews_guard before update on public.reviews
  for each row execute function public.reviews_guard();
create or replace function public.review_phones(ids uuid[])
returns table (id uuid, phone text)
language sql stable security definer set search_path = public as $$
  select r.id, r.phone from public.reviews r where r.id = any(ids) and public.is_admin();
$$;
revoke execute on function public.review_phones(uuid[]) from public, anon;
grant execute on function public.review_phones(uuid[]) to authenticated;

-- ---------- Daily chat limit per visitor (keeps AI costs predictable) ----------
create table if not exists public.assistant_usage (
  key   text not null,
  day   date not null default current_date,
  count int  not null default 0,
  primary key (key, day)
);
alter table public.assistant_usage enable row level security;
create or replace function public.assistant_hit(p_key text)
returns int language sql volatile security definer set search_path = public as $$
  insert into public.assistant_usage as u (key, day, count) values (p_key, current_date, 1)
  on conflict (key, day) do update set count = u.count + 1
  returning count;
$$;
revoke execute on function public.assistant_hit(text) from public, anon, authenticated;

-- ---------- Counts for view numbers and your dashboard ----------
-- One row per day, kind and listing/search word. Nothing about who the visitor is.
create table if not exists public.daily_stats (
  day   date not null default current_date,
  kind  text not null,
  key   text not null default '',
  count int  not null default 0,
  primary key (day, kind, key)
);
alter table public.daily_stats enable row level security;

create or replace function public.track(p_kind text, p_key text default '')
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if p_kind not in ('visit', 'view', 'contact', 'chat', 'search', 'share') then return; end if;
  p_key := left(regexp_replace(lower(trim(coalesce(p_key, ''))), '[^a-z0-9 ._-]', '', 'g'), 60);
  insert into public.daily_stats as s (day, kind, key, count) values (current_date, p_kind, p_key, 1)
  on conflict (day, kind, key) do update set count = s.count + 1;
end;
$$;
grant execute on function public.track(text, text) to anon, authenticated;

-- Each owner sees the totals for their own listings (admins see all).
create or replace function public.my_listing_stats()
returns table (public_id text, views bigint, contacts bigint, shares bigint)
language sql stable security definer set search_path = public as $$
  select l.public_id,
         coalesce(sum(s.count) filter (where s.kind = 'view'), 0),
         coalesce(sum(s.count) filter (where s.kind = 'contact'), 0),
         coalesce(sum(s.count) filter (where s.kind = 'share'), 0)
  from public.listings l
  left join public.daily_stats s on s.key = lower(l.public_id) and s.kind in ('view', 'contact', 'share')
  where l.owner_id = auth.uid() or public.is_admin()
  group by l.public_id;
$$;
revoke execute on function public.my_listing_stats() from public, anon;
grant execute on function public.my_listing_stats() to authenticated;

-- Admin dashboard: totals, busiest listings, top searches, listings and enquiries.
create or replace function public.admin_stats(p_days int default 30)
returns json language plpgsql stable security definer set search_path = public as $$
declare since date := current_date - greatest(1, least(p_days, 365)) + 1;
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  return json_build_object(
    'totals', (select coalesce(json_object_agg(kind, n), '{}') from
                (select kind, sum(count) n from public.daily_stats where day >= since group by kind) t),
    'daily', (select coalesce(json_agg(json_build_object('day', day, 'visits', n) order by day), '[]') from
                (select day, sum(count) n from public.daily_stats where kind = 'visit' and day >= since group by day) d),
    'top_listings', (select coalesce(json_agg(x), '[]') from
                (select l.public_id, l.title, l.area,
                        coalesce(sum(s.count) filter (where s.kind = 'view'), 0) as views,
                        coalesce(sum(s.count) filter (where s.kind = 'contact'), 0) as contacts
                 from public.daily_stats s join public.listings l on lower(l.public_id) = s.key
                 where s.day >= since and s.kind in ('view', 'contact')
                 group by l.public_id, l.title, l.area order by 4 desc, 5 desc limit 10) x),
    'top_searches', (select coalesce(json_agg(x), '[]') from
                (select key, sum(count) as n from public.daily_stats
                 where kind = 'search' and day >= since and key <> '' group by key order by 2 desc limit 10) x),
    'listings', (select coalesce(json_object_agg(st, n), '{}') from
                (select case when status = 'active' and expires_at <= now() then 'expired' else status end as st,
                        count(*) as n from public.listings group by 1) x),
    'enquiries', (select coalesce(json_object_agg(kind, n), '{}') from
                (select kind, count(*) as n from public.enquiries where created_at::date >= since group by kind) x)
  );
end;
$$;
revoke execute on function public.admin_stats(int) from public, anon;
grant execute on function public.admin_stats(int) to authenticated;

-- ---------- Make yourself an admin (run once, with your own email) ----------
-- insert into public.admins (user_id)
-- select id from auth.users where email = 'you@example.com'
-- on conflict do nothing;

-- ---------- Phone notifications ("Alert me" on this phone) ----------
-- A phone's push address and what the visitor is looking for. Nobody reads these from the
-- app; the assistant function (server side) sends a notification when a matching listing
-- is approved. Visitors add and remove them only through the two functions below.
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  endpoint   text not null check (char_length(endpoint) between 20 and 1000 and endpoint ~ '^https://'),
  p256dh     text not null check (char_length(p256dh) between 40 and 200),
  auth       text not null check (char_length(auth) between 10 and 100),
  criteria   jsonb not null default '{}'::jsonb check (pg_column_size(criteria) < 2000),
  lang       text not null default 'en' check (lang in ('en', 'te', 'hi')),
  created_at timestamptz not null default now(),
  unique (endpoint, criteria)
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_criteria jsonb, p_lang text default 'en')
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.push_subscriptions (endpoint, p256dh, auth, criteria, lang)
  values (p_endpoint, p_p256dh, p_auth, coalesce(p_criteria, '{}'::jsonb), coalesce(p_lang, 'en'))
  on conflict (endpoint, criteria) do update set p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, created_at = now();
  update public.push_subscriptions set p256dh = p_p256dh, auth = p_auth, lang = coalesce(p_lang, 'en') where endpoint = p_endpoint;
  -- At most 5 alerts per phone: keep the newest.
  delete from public.push_subscriptions where endpoint = p_endpoint and id not in
    (select id from public.push_subscriptions where endpoint = p_endpoint order by created_at desc limit 5);
end;
$$;
create or replace function public.push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;
grant execute on function public.push_subscribe(text, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.push_unsubscribe(text) to anon, authenticated;

-- Keys the assistant function creates for itself (the notification signing key).
-- Readable only with the server's secret key, never from the app.
create table if not exists public.app_keys (
  name  text primary key,
  value text not null
);
alter table public.app_keys enable row level security;
revoke all on public.app_keys from anon, authenticated;

-- ---------- Plot boundary for the owner's own edit form ----------
create or replace function public.my_boundary(lid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select l.boundary from public.listings l where l.id = lid and (l.owner_id = auth.uid() or public.is_admin());
$$;
revoke execute on function public.my_boundary(uuid) from public, anon;
grant execute on function public.my_boundary(uuid) to authenticated;

-- ---------- Owners who confirmed their phone number with a code (OTP) ----------
create or replace function public.owner_phone_verified(ids uuid[])
returns table (id uuid) language sql stable security definer set search_path = public as $$
  select l.id from public.listings l join auth.users u on u.id = l.owner_id
  where l.id = any(ids) and u.phone_confirmed_at is not null
    and (l.status = 'active' or l.owner_id = auth.uid() or public.is_admin());
$$;
grant execute on function public.owner_phone_verified(uuid[]) to anon, authenticated;

-- ---------- Deal tracker: note when a lead moves to a new stage ----------
create or replace function public.enquiries_stage()
returns trigger language plpgsql as $$
begin
  if new.stage is distinct from old.stage then new.stage_at := now(); end if;
  return new;
end;
$$;
drop trigger if exists enquiries_stage on public.enquiries;
create trigger enquiries_stage before update on public.enquiries
  for each row execute function public.enquiries_stage();

-- =====================================================================
-- People ratings: after a rental arranged through you (deal tracker "Deal done"),
-- the owner rates the tenant and the tenant rates the owner.
-- - Only real rentals: the admin creates the rental record; the tenant joins it with
--   a one-time link. Nobody can rate someone they never rented to or from.
-- - Blind: a rating shows only after both have rated, or 14 days after it was given,
--   so nobody rates in revenge. The admin approves every rating first.
-- - Owners' ratings show as a summary on their rent and lease listings. A tenant's
--   ratings are never public: the tenant shares a private profile link with owners.
-- =====================================================================
create table if not exists public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 60),
  share_code   text not null unique default substr(md5(random()::text || clock_timestamp()::text), 1, 12),
  created_at   timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;

create table if not exists public.rentals (
  id                uuid primary key default gen_random_uuid(),
  listing_id        uuid references public.listings (id) on delete set null,
  listing_public_id text check (char_length(listing_public_id) <= 20),
  listing_title     text check (char_length(listing_title) <= 120),
  owner_id          uuid not null references auth.users (id) on delete cascade,
  owner_name        text check (char_length(owner_name) <= 60),
  tenant_id         uuid references auth.users (id) on delete set null,
  tenant_name       text check (char_length(tenant_name) <= 80),
  invite_code       text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  started_on        date not null default current_date,
  created_at        timestamptz not null default now()
);
alter table public.rentals enable row level security;
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' and tablename in ('rentals', 'person_ratings') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;
create policy "rentals: the owner, the tenant and admins see it" on public.rentals
  for select to authenticated using (owner_id = auth.uid() or tenant_id = auth.uid() or public.is_admin());
create policy "rentals: admins remove" on public.rentals for delete to authenticated using (public.is_admin());
revoke insert, update on public.rentals from anon, authenticated;

create table if not exists public.person_ratings (
  id         uuid primary key default gen_random_uuid(),
  rental_id  uuid not null references public.rentals (id) on delete cascade,
  about      text not null check (about in ('tenant', 'owner')),
  rater_id   uuid not null references auth.users (id) on delete cascade,
  ratee_id   uuid not null references auth.users (id) on delete cascade,
  stars      int  not null check (stars between 1 and 5),
  tags       text[] not null default '{}' check (tags <@ array['rent_on_time', 'clean', 'easy', 'left_well', 'deposit', 'repairs', 'as_listed', 'respectful']),
  comment    text check (char_length(comment) <= 300),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reply      text check (char_length(reply) <= 300),
  created_at timestamptz not null default now(),
  unique (rental_id, about)
);
create index if not exists person_ratings_ratee_idx on public.person_ratings (ratee_id, about, status);
alter table public.person_ratings enable row level security;

-- Shown once both sides have rated, or 14 days after this rating was given.
create or replace function public.rating_revealed(rid uuid, given timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select given < now() - interval '14 days' or (select count(*) from public.person_ratings where rental_id = rid) >= 2;
$$;
grant execute on function public.rating_revealed(uuid, timestamptz) to anon, authenticated;

create policy "person ratings: rate the other side of your own rental" on public.person_ratings
  for insert to authenticated
  with check (rater_id = auth.uid() and status = 'pending' and reply is null
              and exists (select 1 from public.rentals r where r.id = rental_id and r.tenant_id is not null
                          and ((about = 'tenant' and r.owner_id = auth.uid() and ratee_id = r.tenant_id)
                            or (about = 'owner' and r.tenant_id = auth.uid() and ratee_id = r.owner_id))));
create policy "person ratings: yours, revealed ones about you, or as admin" on public.person_ratings
  for select to authenticated
  using (rater_id = auth.uid() or public.is_admin()
         or (ratee_id = auth.uid() and status = 'approved' and public.rating_revealed(rental_id, created_at)));
create policy "person ratings: admins approve" on public.person_ratings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "person ratings: admins delete" on public.person_ratings
  for delete to authenticated using (public.is_admin());

-- Admin: record a rental arranged through you; returns the tenant's invite code.
create or replace function public.create_rental(p_public_id text, p_tenant_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l record; c record; code text;
begin
  if not public.is_admin() then raise exception 'Only admins can do this.'; end if;
  select * into l from public.listings where public_id = p_public_id and deal in ('rent', 'lease', 'pg');
  if not found then raise exception 'No rent or lease listing with that ID.'; end if;
  select owner_name, owner_phone into c from public.listing_contacts where listing_id = l.id;
  insert into public.rentals (listing_id, listing_public_id, listing_title, owner_id, owner_name, tenant_name)
  values (l.id, l.public_id, l.title, l.owner_id, c.owner_name, left(p_tenant_name, 80))
  returning invite_code into code;
  return jsonb_build_object('code', code, 'owner_name', c.owner_name, 'owner_phone', c.owner_phone);
end;
$$;
revoke execute on function public.create_rental(text, text) from public, anon;
grant execute on function public.create_rental(text, text) to authenticated;

-- Tenant: join the rental from the invite link (once).
create or replace function public.claim_rental(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); rid uuid; tname text;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  update public.rentals set tenant_id = uid
   where invite_code = upper(btrim(p_code)) and tenant_id is null and owner_id <> uid
   returning id, tenant_name into rid, tname;
  if rid is null then
    select id into rid from public.rentals where invite_code = upper(btrim(p_code)) and tenant_id = uid;
    if rid is null then raise exception 'This link is not valid or was already used.'; end if;
  end if;
  insert into public.profiles (user_id, display_name) values (uid, nullif(btrim(coalesce(tname, '')), ''))
  on conflict (user_id) do update set display_name = coalesce(public.profiles.display_name, excluded.display_name);
  return rid;
end;
$$;
revoke execute on function public.claim_rental(text) from public, anon;
grant execute on function public.claim_rental(text) to authenticated;

-- The person rated can answer a published rating about them.
create or replace function public.reply_person_rating(p_id uuid, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.person_ratings set reply = nullif(left(btrim(p_reply), 300), '')
   where id = p_id and ratee_id = auth.uid() and status = 'approved';
  if not found then raise exception 'You can only answer published ratings about you.'; end if;
end;
$$;
revoke execute on function public.reply_person_rating(uuid, text) from public, anon;
grant execute on function public.reply_person_rating(uuid, text) to authenticated;

-- Summary of what people said about someone (published, revealed ratings only).
create or replace function public.person_summary(p_user uuid, p_about text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'stars', round(avg(pr.stars), 1), 'n', count(*),
    'tags', (select coalesce(jsonb_object_agg(tag, c), '{}'::jsonb) from (
               select unnest(p2.tags) as tag, count(*) as c from public.person_ratings p2
               where p2.ratee_id = p_user and p2.about = p_about and p2.status = 'approved'
                 and public.rating_revealed(p2.rental_id, p2.created_at) group by 1) x))
  from public.person_ratings pr
  where pr.ratee_id = p_user and pr.about = p_about and pr.status = 'approved'
    and public.rating_revealed(pr.rental_id, pr.created_at);
$$;
revoke execute on function public.person_summary(uuid, text) from public, anon, authenticated;

-- Owner ratings for rent and lease listings on the map.
create or replace function public.owner_rating_summaries(ids uuid[])
returns table (listing_id uuid, summary jsonb)
language sql stable security definer set search_path = public as $$
  select l.id, public.person_summary(l.owner_id, 'owner')
  from public.listings l
  where l.id = any(ids) and l.status = 'active' and l.deal in ('rent', 'lease', 'pg')
    and (public.person_summary(l.owner_id, 'owner')->>'n')::int > 0;
$$;
grant execute on function public.owner_rating_summaries(uuid[]) to anon, authenticated;

-- Your own profile: share code and your tenant rating.
create or replace function public.my_profile()
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p record;
begin
  if uid is null then return null; end if;
  insert into public.profiles (user_id) values (uid) on conflict (user_id) do nothing;
  select * into p from public.profiles where user_id = uid;
  return jsonb_build_object('share_code', p.share_code, 'display_name', p.display_name,
                            'tenant', public.person_summary(uid, 'tenant'), 'owner', public.person_summary(uid, 'owner'));
end;
$$;
revoke execute on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

create or replace function public.set_display_name(p_name text)
returns void language sql security definer set search_path = public as $$
  insert into public.profiles (user_id, display_name) values (auth.uid(), nullif(left(btrim(p_name), 60), ''))
  on conflict (user_id) do update set display_name = excluded.display_name;
$$;
revoke execute on function public.set_display_name(text) from public, anon;
grant execute on function public.set_display_name(text) to authenticated;

-- A tenant's profile, for owners the tenant shared the private link with.
create or replace function public.tenant_profile(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', coalesce(p.display_name, 'Tenant'),
    'since', p.created_at,
    'summary', public.person_summary(p.user_id, 'tenant'),
    'ratings', (select coalesce(jsonb_agg(jsonb_build_object('stars', pr.stars, 'tags', pr.tags, 'comment', pr.comment,
                                                             'reply', pr.reply, 'created_at', pr.created_at) order by pr.created_at desc), '[]'::jsonb)
                from public.person_ratings pr
                where pr.ratee_id = p.user_id and pr.about = 'tenant' and pr.status = 'approved'
                  and public.rating_revealed(pr.rental_id, pr.created_at)))
  from public.profiles p where p.share_code = p_code;
$$;
grant execute on function public.tenant_profile(text) to anon, authenticated;

-- =====================================================================
-- Spam limits: stop one phone number (or account) flooding you with requests.
-- =====================================================================
create or replace function public.phone_key(p text)
returns text language sql immutable as $$ select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10) $$;

create or replace function public.limit_enquiries()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'app' then
    if (select count(*) from public.enquiries
        where public.phone_key(phone) = public.phone_key(new.phone) and created_at > now() - interval '1 day') >= 10 then
      raise exception 'Too many requests from this number today. Please WhatsApp or call us.';
    end if;
    if (select count(*) from public.enquiries where source = 'app' and created_at > now() - interval '1 minute') >= 30 then
      raise exception 'Too many requests right now. Please try again in a minute.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists limit_enquiries on public.enquiries;
create trigger limit_enquiries before insert on public.enquiries for each row execute function public.limit_enquiries();

create or replace function public.limit_reviews()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.reviews where listing_id = new.listing_id and public.phone_key(phone) = public.phone_key(new.phone)) then
    raise exception 'You have already reviewed this listing.';
  end if;
  if (select count(*) from public.reviews
      where public.phone_key(phone) = public.phone_key(new.phone) and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Too many reviews from this number today.';
  end if;
  return new;
end;
$$;
drop trigger if exists limit_reviews on public.reviews;
create trigger limit_reviews before insert on public.reviews for each row execute function public.limit_reviews();

create or replace function public.limit_listings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and (select count(*) from public.listings where owner_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have posted many listings today. Please try again tomorrow or contact us.';
  end if;
  return new;
end;
$$;
drop trigger if exists limit_listings on public.listings;
create trigger limit_listings before insert on public.listings for each row execute function public.limit_listings();

-- =====================================================================
-- Setup from the admin panel (My account > Setup & settings)
-- =====================================================================
-- Business details shown in the app (WhatsApp and call numbers, RERA number, Instagram,
-- featured price, Google verification...) and your setup checklist. Everyone can read
-- them (the app needs them); only admins change them.
create table if not exists public.app_settings (
  key        text primary key check (key ~ '^[a-z_]{2,40}$'),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'app_settings' loop
    execute format('drop policy %I on public.app_settings', p.policyname);
  end loop;
end $$;
create policy "settings: everyone reads" on public.app_settings for select using (true);
create policy "settings: admins add" on public.app_settings for insert to authenticated with check (public.is_admin());
create policy "settings: admins change" on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "settings: admins remove" on public.app_settings for delete to authenticated using (public.is_admin());

-- Keys (Claude API key, Resend key, alert email) saved from the admin panel. Write-only:
-- they go into app_keys, which only the server can read; the app shows just the last 4 characters.
create or replace function public.set_app_secret(p_name text, p_value text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only admins can do this.'; end if;
  if p_name not in ('anthropic_api_key', 'resend_api_key', 'alert_email') then raise exception 'Unknown setting.'; end if;
  if nullif(btrim(coalesce(p_value, '')), '') is null then
    delete from public.app_keys where name = p_name;
  else
    insert into public.app_keys (name, value) values (p_name, btrim(p_value))
    on conflict (name) do update set value = excluded.value;
  end if;
end;
$$;
revoke execute on function public.set_app_secret(text, text) from public, anon;
grant execute on function public.set_app_secret(text, text) to authenticated;

create or replace function public.app_secret_status()
returns table (name text, hint text) language sql stable security definer set search_path = public as $$
  select k.name, case when k.name = 'alert_email' then k.value else '••••' || right(k.value, 4) end
  from public.app_keys k
  where k.name in ('anthropic_api_key', 'resend_api_key', 'alert_email') and public.is_admin();
$$;
revoke execute on function public.app_secret_status() from public, anon;
grant execute on function public.app_secret_status() to authenticated;

-- One-tap backup: everything in the database (except keys) as one file, for admins only.
create or replace function public.admin_export()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not public.is_admin() then raise exception 'Only admins can do this.'; end if;
  select jsonb_build_object(
    'app', 'Lands n Lords', 'format', 1, 'exported_at', now(),
    'listings',         (select coalesce(jsonb_agg(x), '[]') from public.listings x),
    'listing_contacts', (select coalesce(jsonb_agg(x), '[]') from public.listing_contacts x),
    'enquiries',        (select coalesce(jsonb_agg(x), '[]') from public.enquiries x),
    'reviews',          (select coalesce(jsonb_agg(x), '[]') from public.reviews x),
    'bnb_blocks',       (select coalesce(jsonb_agg(x), '[]') from public.bnb_blocks x),
    'rentals',          (select coalesce(jsonb_agg(x), '[]') from public.rentals x),
    'person_ratings',   (select coalesce(jsonb_agg(x), '[]') from public.person_ratings x),
    'profiles',         (select coalesce(jsonb_agg(x), '[]') from public.profiles x),
    'daily_stats',      (select coalesce(jsonb_agg(x), '[]') from public.daily_stats x),
    'app_settings',     (select coalesce(jsonb_agg(x), '[]') from public.app_settings x),
    'admins',           (select coalesce(jsonb_agg(x), '[]') from public.admins x),
    'accounts',         (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'phone', u.phone, 'created_at', u.created_at)), '[]') from auth.users u)
  ) into out;
  return out;
end;
$$;
revoke execute on function public.admin_export() from public, anon;
grant execute on function public.admin_export() to authenticated;

-- =====================================================================
-- PG / hostel: the owner (or admin) updates how many beds are vacant, any time,
-- without sending the listing back for approval.
-- =====================================================================
create or replace function public.set_pg_beds(lid uuid, beds int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if beds is null or beds < 0 or beds > 1000 then raise exception 'Enter the number of vacant beds.'; end if;
  if not exists (select 1 from public.listings
                 where id = lid and deal = 'pg' and (owner_id = auth.uid() or public.is_admin())) then
    raise exception 'Only the owner can update this PG.';
  end if;
  perform set_config('landsnlords.owner_action', 'on', true);
  update public.listings
     set specs = coalesce(specs, '{}'::jsonb) || jsonb_build_object('beds_free', beds, 'beds_at', now())
   where id = lid;
  perform set_config('landsnlords.owner_action', '', true);
end;
$$;
revoke execute on function public.set_pg_beds(uuid, int) from public, anon;
grant execute on function public.set_pg_beds(uuid, int) to authenticated;
