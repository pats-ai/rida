# Rida — deploy & test checklist

## 1. Database (Supabase → SQL Editor), run once each, in order
1. `migrations/002_shops_and_errands.sql`
2. `migrations/003_driver_phone.sql`
3. `migrations/004_shop_sees_orders.sql`
4. `migrations/005_saved_places_and_fees.sql`  ← new: saved places + guide fees

All of them only add things, so they are safe on the live database.
**Run 005 BEFORE merging**, or ordering will fail (the new form saves columns that 005 creates).

## 2. Deploy
- Netlify builds this branch / pull request as a **deploy preview** — test there first.
- Happy with it? Merge the pull request into `main` and Netlify updates the live site.
- Netlify needs the same environment variables as before
  (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and the Firebase ones).

## 3. Test with three phones (or three browser profiles)
Make three NEW accounts so their areas come from the dropdown:

| Phone | Sign up as | Area |
|-------|-----------|------|
| A | **Shop** — name, area, "what I sell" | e.g. Mjini |
| B | **Rider** | same area as the shop |
| C | **Customer** | any area |

Then walk through it:
1. **Customer (C):** shop A appears under "Shops in town". Search an item you typed for the shop.
2. **Customer (C):** tap "Order from here". Tap items from the shop's list, tap a spending limit, choose the area + a landmark (tick "Save this place" and name it). The **usual delivery fee** shows before you send. → "Send to riders".
   Try a second order: your saved place is now a button — one tap, no typing.
3. **Rider (B):** the errand appears (tagged "Near you" if areas match) → **Accept**.
4. **Customer (C):** status changes to "Rider is going to the shop"; a **Call rider** button appears.
5. **Shop (A):** the order shows under "Orders for my shop".
6. **Rider (B):** enter the real price of the items → **I've bought it**.
7. **Customer (C):** sees "Items paid by rider", the usual fee, and "You pay about: …" (a range).
8. **Rider (B):** enter the fee actually received (prefilled) → **Delivered & paid** → order moves to History for all three.
9. **Customer (C):** History → **Order again** fills the form with the same items and shop.

## 4. Fees
The usual fee comes from `src/lib/fees.ts` (shop area ↔ delivery area). Only the pairs
listed there show a number; others say "agree with the rider". Add pairs as you research them.
Test pairs already in: Kianga ↔ Shangani (2,000) and Kambarage ↔ Shangani (1,000–1,500).

**Fees by distance:** for any pair not listed, the fee is worked out from distance, using
Shangani ↔ Mjini = 3,000 as the yardstick. This only starts working once you add each area's
position to `AREA_POINTS` in `src/lib/fees.ts` (Google Maps: press and hold on the area, copy the
two numbers shown). Shangani and Mjini (town centre) are needed first.

## 5. Also try
- Two riders tap Accept at the same moment → one gets "another rider just took that one".
- Customer cancels while "Waiting for a rider" → it disappears from the rider's list.
- Rider taps "I can't do this one" → it goes back to the waiting list.
- Price above the customer's limit → rider sees a warning.
- Shop in an area with no fee listed → "Agree with the rider" shows, and the rider types the fee he received.

## 6. Things to watch with real people
- Can they sign up without help? Where do they stop?
- Do shops keep "what I sell" up to date?
- Do customers still call the rider/shop instead of using the app — and does that matter?
