-- ═══════════════════════════════════════════════════════════
-- RIDA — Migration 005: saved places + guide fees
-- Run in Supabase → SQL Editor → Run. Safe on your live database
-- (it only adds columns).
-- ═══════════════════════════════════════════════════════════

-- Places a customer is often at, so they can pick one instead of typing.
-- Stored as a small list on their own profile, e.g.
--   [{"name":"Home","area":"Kianga","landmark":"near the white mosque"}]
alter table profiles add column if not exists saved_places jsonb not null default '[]'::jsonb;

-- The "usual fee" range that was shown when the order was placed.
-- Stored on the order so the customer, rider and shop all see the SAME
-- numbers, even if you change the fee table later.
alter table ride_requests add column if not exists guide_fee_min integer;
alter table ride_requests add column if not exists guide_fee_max integer;

-- The fee the rider actually received (he records it at "Delivered & paid").
-- This is just a record — over time it shows what people really pay,
-- so you can improve the guide fees.
alter table ride_requests add column if not exists final_fee integer;
