# Rida — deploy & test checklist

## 1. Database (Supabase → SQL Editor), run once each, in order
1. `migrations/002_shops_and_errands.sql`
2. `migrations/003_driver_phone.sql`
3. `migrations/004_shop_sees_orders.sql`

All three only add things, so they are safe on the live database.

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
2. **Customer (C):** tap "Order from here", write what to buy, a limit, a fee and a landmark → "Send to riders".
3. **Rider (B):** the errand appears (tagged "Near you" if areas match) → **Accept**.
4. **Customer (C):** status changes to "Rider is going to the shop"; a **Call rider** button appears.
5. **Shop (A):** the order shows under "Orders for my shop".
6. **Rider (B):** enter the real price + fee → **I've bought it**.
7. **Customer (C):** sees "Items paid by rider" and "You pay on delivery: total".
8. **Rider (B):** **Delivered & paid** → order moves to History for all three.

## 4. Also try
- Two riders tap Accept at the same moment → one gets "another rider just took that one".
- Customer cancels while "Waiting for a rider" → it disappears from the rider's list.
- Rider taps "I can't do this one" → it goes back to the waiting list.
- Price above the customer's limit → rider sees a warning.

## 5. Things to watch with real people
- Can they sign up without help? Where do they stop?
- Do shops keep "what I sell" up to date?
- Do customers still call the rider/shop instead of using the app — and does that matter?
