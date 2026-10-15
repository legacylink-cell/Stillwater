# RevenueCat — integrated (2026-06)
This file is supposed to serve as a memory to you if you have to interact with user's RevenueCat account via integration proxy at any later point in time.

## Identifiers (from /setup response — copy verbatim)
- rc_project_id: projed458671
- apple_app_id: appc988731e33
- play_app_id: app22c067cdbd
- bundle_id / package: com.emergent.appstorejourney.jd3ibu
- entitlement_lookup_key: pro
- offering_lookup_key: default
- Packages (package -> product_id, current price):
  - $rc_monthly -> prod2069891f62   ($9.99 / P1M, trial: none)
  - $rc_annual  -> prod5b9f48580e   ($79.99 / P1Y, trial: none)
- Entitlement "pro" attached products: prod2069891f62, prod99fe8470ec, prodfd27158463, prod5b9f48580e, prod58571bff4e, prodf94d33fee0
- Dashboard: https://app.revenuecat.com/projects/projed458671
- SDK keys live in /app/frontend/.env (EXPO_PUBLIC_REVENUECAT_*)

## Premium gating in app (client-side only via customerInfo.entitlements.active["pro"])
- Kids tab (stories + kids breathing games)
- AI voice narration in sessions

## Products: both $rc_monthly and $rc_annual now have a 7-day free trial (trial P1W, set Jun 2026 via /products)

## Check for project_state in revenuecat status api response. if the project_state is less then project_created, re-fetch RevenueCat playbook via the integration expert tool.
Status check:
`curl -sS -H "$AUTH" "$INTEGRATION_PROXY_URL/internal/revenuecat/projects/90947722-be59-4ee2-8797-f0306489254f/status"`

## Later updates to user's products (integration proxy apis ONLY — NEVER call the RevenueCat REST API)
- Change price/duration/trial OR add a package (upsert):
  POST $INTEGRATION_PROXY_URL/internal/revenuecat/projects/90947722-be59-4ee2-8797-f0306489254f/products
  body: {"products":[{"package":"$rc_monthly","price":14.99,"currency":"USD","period":"P1M","trial":"P1W","prices":[{"amount_micros":14990000,"currency":"USD"}]}]}
  (amount_micros = price × 1,000,000; omit "trial" for none)
- Remove a package: DELETE .../products/%24rc_monthly
- Recover identifiers / repopulate .env: re-run the idempotent /setup call.

## Taking in-app purchases LIVE — store-side steps (USER does these)
- Step 1 — Upload App Store (.p8 IAP key + App Store Connect API key) / Play service-account JSON to RevenueCat dashboard
- Step 2 — Set up payment profiles in App Store Connect and Play Console
- Step 3 — Create matching subscription products in App Store Connect / Google Play with the SAME product IDs shown in RevenueCat
- Step 4 — Release build, test via TestFlight / Play internal testing, submit for review
All steps are in the FAQ section of the payments panel.
