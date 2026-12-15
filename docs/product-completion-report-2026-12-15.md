# Purday: product completion and activation report (2026-12-15)

Status key: **Implemented** = code merged · **Tested** = automated tests pass ·
**Deployed** = live on production Supabase / pushed · **Verified operational** =
observed working end to end · **Blocked** = waiting on something only the owner can do.

Nothing below is claimed beyond the evidence listed. Payment gateways were not touched.

## 1. Summary

| Area | Implemented | Tested | Deployed | Verified operational | Blocked on |
|---|---|---|---|---|---|
| Merge `app-completion` → master | ✅ | ✅ 5/5 suites | ✅ `cc0350f` | — | — |
| First tester APK (SDK 54) | ✅ | bundle secret scan clean | ✅ EAS build `932716b8` | install not yet reported | owner's Google redirect check |
| Expo SDK 54 → 58 | ✅ | ✅ doctor + suites + Android/web export per step | ✅ master `1df9f55` | web boots to Discover; **no device run on 58 yet** | a device test |
| Push notifications | ✅ | ✅ auth tests, cron runs | ✅ migration, 2 edge fns, 3 cron jobs | server pipeline only; **no message has reached a phone** | Firebase/FCM, APNs, device build |
| Radar | ✅ | ✅ 11 model tests, screen render, headless browser run | ✅ RPC + edge fn, merged | ✅ in a browser (Algiers + Harare, live data) | device test of alerts |
| Outing expenses (Money tab) | ✅ | ✅ 8 maths tests, 9/9 RLS checks, render | ✅ migration + merged | RLS verified on prod; **UI not yet used by a real group** | — |
| Line-ending hygiene | ✅ `.gitattributes` | — | ✅ `9455c80` | — | — |
| Payment gateways | ❌ deliberately excluded | — | — | — | owner decision |
| Desktop-wide redesign | partial (Radar has a real two-pane desktop layout) | — | — | — | not done — see §7 |

Commits: `cc0350f` (merge app-completion), `e935676` / `4984fc6` / `0d95815` / `8375146` /
`08d91fe` (SDK steps 0, 55, 56, 57, 58), `1df9f55` (merge SDK 58), `db56dc5` (push + Radar),
`9455c80` + `dac8d17` (LF normalisation), `ca4e4ec` (expenses), `3c90c26` (merge to master).

## 2. Tester build

- APK: https://expo.dev/artifacts/eas/brf4WYC3QLHuM5bEAE8zM5aYJwB_2SqwYCAV_vBcYho.apk
- Build log: https://expo.dev/accounts/4forty4_events/projects/temp-app/builds/932716b8-53c2-473e-8420-ca0fb67aff36
- Built on SDK 54 (before the upgrade). Production Supabase URL + **anon** key only (decoded
  role = anon). The bundle scan found no service-role key, no `sk-` keys, no other secrets.
- APK vs TestFlight: see `docs/sdk-58-upgrade-plan.md`. Neither needs SDK 58.
- A new SDK 58 APK has **not** been built yet. It is the next build to give testers, because
  it includes Radar, push registration and the Money tab.

## 3. SDK 58

Each step was gated by `expo-doctor`, all suites, an Android export and a two-boot web
check. Notable changes: `Swipeable` → `ReanimatedSwipeable`, expo-blur `blurMethod`,
`react-native-worklets` pinned as a direct dependency per SDK. iOS minimum is now 16.4
(approved). Still needs a phone: gestures, maps, release-build (R8) behaviour, iOS OAuth.

## 4. Push notifications

- Migration `20261215100000_push_activation` applied. Existing notifications were marked
  delivered so turning push on never sends a backlog.
- `register_push_token` / `unregister_push_token` (sign-out detaches the device).
- `deliver-push` and `run-schedulers` deployed. Both **fail closed**: 401 without the
  scheduler secret, 200 with it.
- pg_cron: deliver-push every minute (23 runs, all HTTP 200 when checked), run-schedulers
  every 15 min (ran, 200), radar position pruning daily.
- **Not yet verified on a phone.** That needs:
  1. Android: a Firebase project, `google-services.json` (`android.googleServicesFile` in
     app.json), and FCM V1 service-account credentials uploaded to EAS (`eas credentials`).
  2. iOS: an Apple Developer account (US$99/yr) and an APNs key in EAS.
  3. A dev or standalone build on a real device (Expo Go cannot receive remote push on SDK 53+).

## 5. Radar

- Data sources, each labelled on screen:
  - **Purday listings** (`radar_scan` RPC): imported or curated, shown with their date.
  - **Events**: on now, or starting within 24 h. There are currently 0 upcoming events in
    production, so this lane is honestly empty.
  - **OpenStreetMap**: fetched by the device, cached 7 days, labelled
    "saved X ago / fetched now", attributed ODbL.
- Overpass bans Supabase edge IPs, which is why OpenStreetMap is fetched on the device.
  A mirror fallback was added because overpass-api.de often returns 502/504.
- Venues sharing placeholder coordinates are marked "location approximate" and never plotted.
- Verified in headless Edge:
  - Algiers: 100+ listings plus 79 OpenStreetMap places, with correct distances and walk times.
  - Harare (0 listings): 21 real OpenStreetMap places.
  - Desktop two-pane layout at 1440 px.
- Alerts: opt-in per device. A foreground location watch calls the `radar-scan` edge
  function → `evaluate_radar_proximity` → push. Not yet tested with a real signed-in phone.
- Removed: the fake "You're on the list" waitlist modal, and the simulator.

## 6. Traveller research → Money tab

Sources: Experian group-travel survey (June 2025), an AAU master's thesis (94 respondents),
and vendor writing about group planning. These are mostly vendor-adjacent, so they are weighed
accordingly. The consistent pain points are cost-splitting, decisions getting lost in group
chats, and one person carrying the planning. Purday already covers shared itineraries and chat,
so the gap was money. Built:

- `trip_expenses` with members-only RLS. The payer and everyone in the split must be on the
  outing. Exact integer maths, and the fewest transfers to settle up.
- The UI states that Purday records money and never moves it. No gateway is involved.

Candidates not built this pass, ranked: offline outing pack (saved itinerary + map
tiles); decision polls inside trip chat; per-person dietary/budget preferences feeding the
outing builder.

## 7. What was NOT done (honest list)

- **A design-system overhaul and desktop layouts for every module.** Only Radar got a
  purpose-built desktop layout. A per-module redesign needs its own spec → UX → UI pass
  (Dev workflow memory). It was not started rather than half-done.
- WCAG 2.2 AA audit across the app. The new screens use roles, states, labels and ≥32 px hit
  areas, but no full audit was run.
- No device testing of anything on SDK 58.

## 8. Owner actions required

1. Supabase → Authentication → URL Configuration → Redirect URLs: confirm
   `fourty4://auth-callback` (or `fourty4://**`) is listed. Without it, Google sign-in fails
   in the APK. (Not changed by me, per instruction.)
2. Firebase project + `google-services.json` + FCM V1 credentials in EAS (Android push).
3. Apple Developer account + APNs key (iOS push and TestFlight).
4. Merch Manager: replace the **sample** CCP details in production with real ones. Algeria
   checkout stays closed until then.
5. Google Cloud: restrict the Maps API key in app.json to the package name + SHA-1.
6. Install the next SDK 58 APK on a phone and test sign-in, maps, gestures, Radar alerts,
   push, and the Money tab with two accounts.
7. Payment gateways: remain off until you decide otherwise.
