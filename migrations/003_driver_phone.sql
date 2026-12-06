-- ═══════════════════════════════════════════════════════════
-- RIDA — Migration 003: rider phone on requests
-- Run in Supabase → SQL Editor → Run. Safe on your live database.
-- ═══════════════════════════════════════════════════════════

-- When a rider accepts an errand, his phone is copied onto the request
-- so the customer can call him to agree the fee.
-- (Same reason as customer_phone: RLS stops people reading each
-- other's profiles, so we copy the number onto the request instead.)
alter table ride_requests add column if not exists driver_phone text;
