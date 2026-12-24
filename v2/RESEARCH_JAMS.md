# Why it jams, and what to try (research only; no code changed)

**Own runs** (`bench_junction.js`, step 0.2 s, 5 measured minutes, one seed), total veh/h, car booking vs fixed lights: 1x1 2628 vs 2460; 2x2 4020 vs 4104; 2x1 3036 vs 3180. The queue engine assumes 7200 for 2x2, so it can feed junctions far more than the detailed engine passes.

## Junction control (all simulation or theory)
- FCFS reservation beats signals at one junction: three-lane approaches, 1000 veh/h each, delay 0.67-4.51 s by safety buffer (0.25-0.75 m) vs signal 9.11 s [1]. Buffer size matters a lot.
- It can lose badly on networks: at full demand, total travel time 8,679 vs 527 h (Lamar & 38th), 8,674 vs 4,038 h (Congress Ave). It won at 50% demand and on downtown Austin. Cause at Lamar: local roads get too much capacity, causing spillback [2].
- Turns from any lane slightly hurt FCFS [3].
- Batching: analysis of two single-lane roads shows capacity rising towards double that of lights as batches grow; one-at-a-time FCFS is only marginally above lights [4].
- Platoon reservation: capacity 1617 vs 1388 veh/h for fixed lights (+16%; paper states +13.8%), delay 6.6 vs 43 s; 500-800 veh/h/lane [5]. No FCFS comparison.
- Priority graphs give a test for whether a set of crossing priorities can deadlock; theory only, no throughput figures [6].
- Auctions: not researched.

## Network control
- **Max-pressure** (serve the movement with the largest upstream minus downstream queue) needs only neighbouring information. A field trial gave about 4% lower travel time than optimised fixed timing; another, at seven junctions in India and Indonesia, cut approach delay. Basic theory ignores finite road storage; zero weight for a full exit is a common fix [7].
- **MFD:** field data from Yokohama show a stable area-wide flow-density curve [8]. Gating cut delay "significantly" in a Chania simulation [9]; no figure seen. Daganzo proposes limiting accumulation per neighbourhood [10].
- **Blocking the box:** in a simulation, 1-3% aggressive drivers were enough to cause gridlock; none occurred when all kept clear [11].
- With local radio (my judgement): max-pressure and keep-clear yes; gating needs area counts, which towers or relayed counts could supply.

## Roads and lanes
HCM: capacity 2,250-2,400 pc/h/lane at 55-75 mph, at 45 pc/mi/lane (28 veh/km/lane) [12].

1,000 cars on 10 km, lanes split evenly, no junctions:

| Lanes in total | veh/km/lane | Expectation |
|---|---|---|
| 1 | 100 | Heavy jam (LOS F) |
| 2 | 50 | Congested (F) |
| 4 | 25 | Flows, near capacity, fragile (E) |
| 6 | 16.7 | Flows (D, near C) |

So jams with 1-2 lanes are correct behaviour. My calculation from our IDM settings (T=0.9 s): at 50 veh/km/lane cars should still do 38-49 km/h on 50-100 km/h roads; at 100, about 10 km/h. Peak flow is 1,960 (50 km/h) to 2,540 veh/h (100 km/h), so **car following is not too cautious**.

- Field (track): 22 cars on 230 m formed jams with no bottleneck [13]. One controlled car among about 20 humans cut speed variation 50-81%; throughput changed -2.5% to +14% [14].
- CACC: simulated lane capacity about 2,100 to 3,500-3,800 at full penetration, with gaps near 0.7 s [15].
- Adaptive ACC merging: simulated 16-21% more free-flow capacity at 50% penetration [16].
- Lane drops and variable speed limits: not researched further.

## Turn lanes
Coordinated lane assignment raised freeway diverge/weave throughput by "several percent" in simulation [17]. I found no solid figure for urban junction approaches.

## Ranked changes to micro2.js
Causes below are inferences from reading the code; I did not diagnose a lock-up.

1. **True platoon batches.** Let a queue book consecutive slots and roll through; end the turn on gap-out or N cars. Today booking is per car, and a "turn" mostly reorders requests. Expect up to about +15% at saturated junctions [4][5]. Risk: side-road starvation; cap N. Test: bench totals, stop-line headway (aim about 2 s), longest wait, crashes.
2. **Pick turns by pressure**, not longest wait, over compatible movements; zero if the exit is full. Expect small gains, more in unbalanced traffic [7]. Risk: starvation; keep a maximum wait. Test: side-light, 2x1 and a 3x3 grid.
3. **Deadlock detector and breaker.** Follow each car's `by`/`byWhy` chain; log cycles; give one car priority or reroute before the present 45 s detour. Should remove lock-ups; evidence is theory [6]. Risk: forced entry causes crashes. Test: seeded grid overload, then stop demand; every car must exit.
4. **Turn lanes earlier.** Choose the lane from the route before 250 m, ask others for gaps (now only for blocked lanes), and reroute rather than turn from the wrong lane. Modest gain [3][17]. Risk: cars stalled mid-road. Test: share of wrong-lane turns, throughput with 30-50% turning.
5. **Tighter slots.** Sweep the 3.5 m conflict radius, 0.5 s margin and 0.75a assumption; let cars cross without stopping where possible. Delay is very buffer-sensitive [1]. Risk: crashes. Test: thousands of seeded two-car and saturated cases, with radio loss.
6. **Area gating and a signal fallback.** Hold entries when an area exceeds its peak-flow car count; use signal-like phases where booking loses [2][9][10]. Risk: queues move outward. Test: plot each area's flow against car count, with and without.

First test with no junctions: ring roads at 16.7, 25, 50 and 100 veh/km/lane, against the table.

## Not verified
Tachet's delay table; gating percentages; HCM read through a course page, not the manual. Several numbers come from automated page summaries.

## Sources
1. https://artlab.unist.ac.kr/~chiu/paper/Fajardo11Automated.pdf
2. https://ctr.utexas.edu/wp-content/uploads/125.pdf
3. https://cs.utexas.edu/~aim/papers/JAIR08-dresner.pdf
4. https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0149607
5. https://par.nsf.gov/servlets/purl/10169684
6. https://arxiv.org/pdf/1310.7729
7. https://arxiv.org/pdf/2611.04029
8. https://its.berkeley.edu/publications/existence-urban-scale-macroscopic-fundamental-diagrams-some-experimental-findings-0
9. https://infoscience.epfl.ch/record/187685
10. https://ideas.repec.org/a/eee/transb/v41y2007i1p49-62.html
11. https://arxiv.org/pdf/2009.13722
12. https://swash17.github.io/Freeway-Operations-Simulation/04-HCM_BasicFwySeg.html
13. https://sciencedaily.com/releases/2008/03/080304075707.htm
14. https://arxiv.org/pdf/1705.01693
15. https://escholarship.org/content/qt8pw857gb/qt8pw857gb.pdf?t=p7p4uf
16. https://arxiv.org/pdf/0912.3613
17. https://repository.tudelft.nl/record/uuid:97458d5d-a371-49e6-90e6-5cd81adf6586
