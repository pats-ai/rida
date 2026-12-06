-- ═══════════════════════════════════════════════════════════
-- RIDA — Migration 002: shops + errands
-- Run in Supabase → SQL Editor → Run.
-- Safe to run on your live database: it only ADDS columns and
-- WIDENS two checks, so the current app keeps working.
-- ═══════════════════════════════════════════════════════════

-- ── 1. SHOP INFO ON PROFILES ───────────────────────────────
-- A shop is just a profile with role = 'business'.
-- shop_items = a short plain-text list of what the shop sells,
-- e.g. "hair conditioner, soap, rice, cooking oil".
alter table profiles add column if not exists shop_items text;

-- Customers need to be able to browse shops. Until now RLS only
-- let you read YOUR OWN profile, so a customer could never see a shop.
-- This adds a second rule: any logged-in user may read shop profiles.
-- (Other people's profiles stay private.)
drop policy if exists "Logged-in users can view shops" on profiles;
create policy "Logged-in users can view shops"
  on profiles for select
  using (auth.uid() is not null and role = 'business');


-- ── 2. ERRANDS ON ride_requests ────────────────────────────
-- An errand = "rider, please buy these things for me and bring them".
-- It reuses the existing table so accept / realtime / notifications
-- all keep working.

alter table ride_requests add column if not exists shop_id        uuid references auth.users(id) on delete set null;
alter table ride_requests add column if not exists shop_name      text;
alter table ride_requests add column if not exists items_wanted   text;     -- what the customer wants
alter table ride_requests add column if not exists max_spend      integer;  -- most the rider should spend on items (TSh)
alter table ride_requests add column if not exists offered_fee    integer;  -- fee the customer offers the rider (TSh)
alter table ride_requests add column if not exists item_cost      integer;  -- what the rider ACTUALLY paid (TSh)
alter table ride_requests add column if not exists customer_phone text;     -- copied in so the rider can call (RLS hides profiles)
alter table ride_requests add column if not exists customer_name  text;
alter table ride_requests add column if not exists customer_area  text;
alter table ride_requests add column if not exists shop_area      text;

-- New request type: 'errand'
alter table ride_requests drop constraint if exists ride_requests_type_check;
alter table ride_requests add constraint ride_requests_type_check
  check (type in ('ride', 'delivery', 'errand'));

-- New status: 'bought' (rider has the items and is on the way back)
alter table ride_requests drop constraint if exists ride_requests_status_check;
alter table ride_requests add constraint ride_requests_status_check
  check (status in ('pending','accepted','bought','in_progress','completed','cancelled','scheduled'));

-- Errand flow:  pending → accepted → bought → completed
--   pending   = waiting for a rider
--   accepted  = a rider took it and is heading to the shop
--   bought    = rider paid the shop, entered the real price, coming to you
--   completed = delivered and you paid the rider
