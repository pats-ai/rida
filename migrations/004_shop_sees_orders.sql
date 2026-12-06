-- ═══════════════════════════════════════════════════════════
-- RIDA — Migration 004: shops can see orders for their shop
-- Run in Supabase → SQL Editor → Run. Safe on your live database.
-- ═══════════════════════════════════════════════════════════

-- When a customer picks Mama R's shop for an errand, the errand stores
-- her id in shop_id. This lets HER (and only her) see those errands,
-- so she knows a rider is coming for an order.
drop policy if exists "Shops see errands for their shop" on ride_requests;
create policy "Shops see errands for their shop"
  on ride_requests for select
  using (auth.uid() = shop_id);
