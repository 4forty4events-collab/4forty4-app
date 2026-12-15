# Purday SDK 58: phone test checklist

For: anyone testing the Android preview APK on a real phone. No developer knowledge needed.

## Before you start

- An Android phone with location turned on.
- Two Google accounts, called **Account A** and **Account B** below. For the Money tab tests
  you need a second phone, or sign out and back in on the same phone.
- Install the APK from the link you were sent. If Android blocks it, allow "Install unknown
  apps" for your browser. If an older Purday test build is installed, uninstall it first.

## How to record results

Put **P** (pass) or **F** (fail) in the Result column. For every **F**, write in Notes what
you did, what you expected, and what happened, and take a screenshot. If the app closes by
itself, write **CRASH** and the step number.

Tester: ________  Phone model / Android version: ________  Date: ________  Build link: ________

## 1. Registration and sign-in

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 1.1 | Open the app for the first time | Country picker appears. Choose Algeria. Discover loads with real places | | |
| 1.2 | Browse without signing in | You can scroll Discover and open a place. Nothing crashes | | |
| 1.3 | Close the app completely and reopen it | It opens on Discover without asking for the country again | | |

## 2. Google sign-in

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 2.1 | You tab → Sign in → Continue with Google → pick Account A | A Google page opens, then you return to Purday **signed in** with your name shown | | |
| 2.2 | Close and reopen the app | Still signed in | | |
| 2.3 | Settings → Sign out | Back to signed-out state, with no error | | |
| 2.4 | Sign in again with Account A | Works again | | |

If 2.1 leaves you on a browser page or says "redirect" or "invalid": stop, record **F**, and
tell the developer. The redirect allow-list in Supabase needs fixing.

## 3. Maps and location permission

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 3.1 | Discover → Map | Android asks for location permission. Choose "While using the app" | | |
| 3.2 | After allowing | A map appears with place pins near you or near Algiers | | |
| 3.3 | On a second fresh install, choose "Don't allow" | The app still works and shows a clear message, not a blank screen | | |

## 4. Map interactions and navigation

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 4.1 | Pinch to zoom and drag the map | Smooth, with no freezing | | |
| 4.2 | Tap a pin | The place's name and details show. Tapping through opens the place page | | |
| 4.3 | On a place page, tap Directions | Google Maps opens with the route to that place | | |
| 4.4 | Use the phone's Back button / back gesture | Returns to the previous screen each time and never exits the app unexpectedly | | |

## 5. Swipe to delete

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 5.1 | In an outing with at least 2 stops (see section 6), swipe a stop to the left | A delete action appears | | |
| 5.2 | Tap delete | The stop disappears and stays gone after you leave and come back | | |
| 5.3 | Swipe a little, then let go | It springs back with nothing deleted | | |

## 6. Outings and outing chat

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 6.1 | Outings tab → create a new outing with a title | The outing opens | | |
| 6.2 | Add a place → pick 2–3 places | They appear in the itinerary | | |
| 6.3 | Chat tab → send a message | It appears right away | | |
| 6.4 | Invite Account B (share or invite link), and have B send a message | A sees B's message without restarting the app | | |

## 7. PlanIt (inside an outing)

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 7.1 | Tap a stop | The stop sheet opens with its details | | |
| 7.2 | Tap "What if…?" and try a change | It shows the change before you apply it. Applying updates the plan | | |
| 7.3 | Set a time on a stop that clashes with another | A clash warning appears | | |
| 7.4 | Start the outing (live mode), then check in at a stop | The stop is marked done and progress updates | | |

## 8. Radar: opening, permission and opt-in

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 8.1 | Discover → Radar card (or You tab → Radar) | Radar opens and asks for location if not yet allowed | | |
| 8.2 | With location denied | Radar says location is off and offers "Scan Algiers instead". It works when tapped | | |
| 8.3 | Signed in, turn on "Radar alerts" | The switch stays on after leaving and returning | | |

## 9. Radar scanning and nearby results

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 9.1 | Open Radar with location on | Dots appear on the circle and lists appear below: "Standouts nearby", "Around you", … | | |
| 9.2 | Check one result's distance against Google Maps | Roughly the same, within ~100 m | | |
| 9.3 | Change the radius to 500 m, then 2 km | The number of results changes to match | | |
| 9.4 | Look at the grey lines under each result | Each says where it came from, e.g. "Imported listing · Jul 2026" or "OpenStreetMap · saved …" | | |
| 9.5 | Turn on aeroplane mode and tap Scan again | A clear "unavailable" message. Results already saved may still show, labelled as saved. No crash | | |
| 9.6 | Tap a Purday result | Its place page opens | | |

## 10. Radar proximity alerts

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 10.1 | With alerts on and the app open, walk (or ride) past a highly rated place | A heads-up appears for that place, and only once | | |
| 10.2 | Turn alerts off and repeat | No heads-up | | |

Alerts only work while the app is open on screen. That is expected in this build.

## 11–12. Money tab: two accounts, expenses and splits

Do these in one outing that has both Account A and Account B on it.

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 11.1 | Open the outing → Money tab | "Spent together 0" and an "Add an expense" button | | |
| 11.2 | A: add "Dinner", 3000, paid by A, split between A and B | The list shows Dinner 3000. "You're owed 1500" | | |
| 11.3 | B opens the same Money tab | B sees Dinner, "You owe 1500", and "B pays A 1500" | | |
| 12.1 | B: add "Taxi", 1000, paid by B, split A and B | A now shows "You're owed 1000" (1500 − 500), with one transfer: B pays A 1000 | | |
| 12.2 | Add an expense split only to yourself | Totals change, but nobody owes anyone for it | | |
| 12.3 | Add 1000 split three ways (needs 3 people) or an odd amount like 1001 between two | The shares add up exactly to the total (e.g. 501 + 500) | | |
| 12.4 | B tries to delete A's expense | B has no delete button on it (unless B is an editor of the outing) | | |
| 12.5 | A deletes their own expense | It disappears for both A and B | | |
| 12.6 | Someone not on the outing opens it | There is no Money tab, or it says only members can see it | | |

To change an expense, delete it and add it again. There is no edit yet. Purday only records
who owes whom. No money moves.

## 13. General navigation and responsiveness

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 13.1 | Tap through all five bottom tabs quickly | Each opens within about a second, with no blank screens | | |
| 13.2 | Scroll Discover top to bottom | Smooth enough. Images load | | |
| 13.3 | Rotate the phone, or use split screen if available | The layout adjusts with no overlapping text | | |
| 13.4 | Search for a known café name | It is found | | |

## 14. Stability

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 14.1 | Use the app for 15 minutes across all areas | No crash | | |
| 14.2 | Switch to another app for a few minutes, then come back | Purday resumes where you were | | |
| 14.3 | Turn on aeroplane mode and open a few screens | Clear "offline" or empty messages, no crash. Works again when back online | | |

## 15. Web app and PWA (phone browser and desktop)

Preview web build: https://4forty4-events-temp-app--6r51h4wta5.expo.app

Signing in with Google will not work on this address until it is added to the Supabase
redirect allow-list. Test everything else as a guest.

| # | Do this | Expected | Result | Notes |
|---|---|---|---|---|
| 15.1 | Phone (Chrome on Android): open the link, then use the browser menu and choose Install app / Add to Home screen | A Purday icon appears and opens full screen, with no browser bar | | |
| 15.2 | iPhone (Safari): Share, then Add to Home Screen | Purday icon; it opens full screen | | |
| 15.3 | Desktop (Chrome or Edge): click the install icon in the address bar | Purday opens in its own window, with the left navigation rail | | |
| 15.4 | Desktop: open Map | An interactive street map with pins, and the list beside it | | |
| 15.5 | Desktop: open a place | Details on the left. Add to outing, Share and Getting there on the right | | |
| 15.6 | Desktop: navigate using only the Tab and Enter keys | A visible focus ring on every control; nothing invisible receives focus | | |
| 15.7 | Reload the page while on Radar | Radar reloads (not an error page) | | |

## Not in this round

**Push notifications** are excluded until push is confirmed configured (Firebase and FCM V1
credentials) for the build you received. The developer will say when to test them.
