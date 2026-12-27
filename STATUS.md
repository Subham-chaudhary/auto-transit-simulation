# Status, 26 December 2026
File names without a folder are in simulation/v2.
Page: https://claude.ai/artifact/6fvxb2UVigeCwqKABnQHak (version 13: real city mode, crash fixes, 58 lights). Build: `cd simulation && sh v2/build2.sh && sed '1,3d' v2/index.html > index.html`.
Modules and interfaces: simulation/v2/CONTRACT.md, CONTRACT2.md, CONTRACT3.md. Browser tests: simulation/v2/t_ui.js, simulation/v2/t_layout.js.

## Verdict against the four marks set in advance (three rounds done)
1. Highway, 35 cars per lane per km: PASS cars only (35; people 15, no network 20). With 12% trucks 25 (15, 15).
2. Junctions 15% better than the best-timed lights: PASS, +38 to +66%.
3. Busy city trips 15% faster, no permanent jams: small city PASS (3.15 against 4.72 min, -33%). Full map FAIL. Two trips at 30, 40, 50 and 60% traffic, one run each,
   with the truck-tail fix: network arrived 6 of 8 (1.1 to 5.0 times the expected time), people 2 of 8 (6.2 and 7.7). Runs are chaotic: single results move a lot.
4. Bad radio, no more crashes than without the network: PASS on seeds 41-46, never used for tuning: 0 crashes in 229,000 km over ten radio conditions (people 1 in 19,800, no network 0 in 19,900).
   Not covered: jams on the full map. After the truck-tail fix the network still had 15 crashes in those 8 runs, people 0. Cause of the rest not traced yet.
With half the vehicles driven by people there is no gain (4.94 min against 4.72).

## 25 December, later
New: peds.js (people crossing, bubble warning), drive.js (driving by hand, held to lanes), street.js (page part), routes by fastest / shortest / safest, Continue journey button, On foot mode.
Tests: test_people.js, t_street.js, syntax.js. People exist only on streets in detail; far traffic does not slow for them.
Jams on the full map came mostly from far traffic not knowing about jams in the detailed area (fixed, meso.crossT). Clean test on a frozen copy: network 18% faster over four city trips at 30 to 60%, no lock-ups.
Bad radio: 30% of links silent for 10 s still gives about 1 crash per 9,000 km; every other fault 0.

## Real city mode (Bhubaneswar), 25 December, night
tools/osm2city.py (OpenStreetMap to roads), tools/makecity_bhubaneswar.py (exits, places, stops, bus timetable) -> cities/bhubaneswar.json; realcity.js builds W; world switch in the page header.
44,167 points, 2,955 km of road. W.eoff0/eoff1 = real sideways distance of each side of a divided road. Other cities are road stubs (city.outside).
62 Ama Bus routes, 2,772 departures a day from the official timetable of 19 Aug 2025. Main points of each route were chosen by hand from the route descriptions; Cuttack/Puri-only routes left out.
Cars now book several short crossings ahead (sim.book). Six trips across the city at 35 and 70% traffic: all arrived, 1.0 to 1.7 times the estimate, 3 crashes, all glancing ones at busy crossings.
Estimates: traffic amounts, car parks, chargers, food, schools, houses. Tests: t_city.js, t_real.js, t_bus.js; CITY=bhubaneswar node test_full.js.
Newer official bus files exist (11 Dec 2026 times, 5 Aug 2026 stops) but could not be downloaded here.

## Bhubaneswar test campaign, 26 December
Results page: https://claude.ai/artifact/Ahk3t8tfr3P3v93mrA7Apv. Data and scripts: simulation/v2/tests_bbsr (res4.jsonl main and extras, resn.jsonl lights off).
No humans, lights kept +9.5% (range 6 to 13); smart lights with all human +6%; lights off +6 to +11% at every share of humans.
junction 'agree' with humans near = CFG.fallback: lights come back, stop-and-look at every junction without lights. Costs 14 to 18% from 90% to 40% human. NOT the effect of removing lights.
Radio fully down is worse than all human (-26%). 18 crashes in 945 main trips: 14 crossing at a junction, 4 braking too late.

## 26 December, driver groups
City > Settings > Whole network: "Always driven by people" per vehicle kind (CFG.manual, sim.isHuman). Test: test_manual.js. NOT on the live page yet: the user asked to hold.
With every two-wheeler human (72% of traffic) and all else on the network, 21 trips, average traffic: lights kept +3.1% (0.2 to 6), lights off +9.3% (5 to 14), careful rule -17.5%. Data: tests_bbsr/res5.jsonl (run5.js with a bikesHuman flag, now CFG.manual).

## Next
- Make the careful rule cheaper: slow and look only when a human is really on a crossing path. Then rerun 90 to 10%.
- Radio failure mode (same rule). Junction crossing crashes.
- Trace those crashes (node -r ./hook.js test_full.js .4 '[[10,60]]' '{}').
- Entry control: towers hold cars back before a full area (new, not built).
- One taxi fleet check fails; bikes do not filter; CSV download needs the downloads capability; service on his PC, WebAssembly.
